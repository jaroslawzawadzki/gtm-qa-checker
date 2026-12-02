// Markings ("not an error", thumbs) go to the Tracking Hub's knowledge base and come back for everybody.
//
// Behind a switch (Settings.hubSync, default OFF). With the switch off nothing is sent, fetched or queued.
// Without a connection a marking stays in the outbox (and, as before, in the local exception list) and is handed in
// later; the marking's id makes that idempotent on the Hub side.
//
// The extension stays read-only towards GTM. Towards the Hub it calls exactly two functions:
//   agenten_markierung_melden   one marking as a human verdict on the case (rule, container, reason, person, time)
//   agenten_markierungen_lesen  the active verdicts and exceptions for one container
//
// Login: the Hub's own login. There is no token in the code. The session (Hub address, the Hub's public client key,
// the user's access token) is handed over at runtime and kept in chrome.storage.session, i.e. in memory only.
import { abdrueckeAus, markierungsKennung, meldung, type HubMarkierung, type HubMeldung } from '../hub/markierungen.mjs';
import type { EntityRef, Finding } from '../qa/rules';

export interface HubTransport {
  rpc(name: string, args: Record<string, unknown>): Promise<unknown>;
}

/** A call the Hub answered with an error. status 0 = no connection. code = the database error code, when there is one. */
export class HubError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

/** Minimal key-value store (chrome.storage.local in the extension, a Map in tests). */
export interface KeyValue {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export interface OutboxEntry {
  meldung: HubMeldung;
  createdAt: number;
  /** Last error text, for display. */
  lastError?: string;
}

/** "wer" of a marking that is still in the outbox (the Hub has not named the person yet). */
export const PENDING = '(not sent yet)';
const OUTBOX = 'hubOutbox';
const REJECTED = 'hubRejected';
const marksKey = (container: string) => `hubMarks:${container}`;

/**
 * Errors after which sending again makes no sense: the Hub understood the marking and refused it (invalid, or the
 * user may not judge a critical finding). Everything else (no connection, not logged in, switch off in the Hub,
 * server error) keeps the marking in the outbox.
 */
const isRefusal = (e: unknown): boolean => e instanceof HubError && e.status >= 400 && e.status < 500 && ['22023', '23514', 'P0002'].includes(e.code ?? '');
const isRightsRefusal = (e: unknown): boolean => e instanceof HubError && e.code === '42501' && /Freigeber/.test(e.message);

export class HubSync {
  private readonly now: () => number;
  private readonly random: () => string;

  constructor(
    private readonly o: {
      enabled: () => boolean | Promise<boolean>;
      transport: HubTransport;
      store: KeyValue;
      now?: () => number;
      random?: () => string;
    },
  ) {
    this.now = o.now ?? (() => Date.now());
    this.random = o.random ?? (() => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
  }

  private async list(key: string): Promise<OutboxEntry[]> {
    const v = await this.o.store.get(key);
    return Array.isArray(v) ? (v as OutboxEntry[]) : [];
  }

  outbox(): Promise<OutboxEntry[]> {
    return this.list(OUTBOX);
  }

  rejected(): Promise<OutboxEntry[]> {
    return this.list(REJECTED);
  }

  /**
   * A marking on a finding. verdict "wrong" = not an error, "correct" = it is an error (also takes a marking back).
   * entities limits it to some of the finding's elements. Returns what happened; never throws for a missing
   * connection (the marking then waits in the outbox).
   */
  async mark(input: { container: string | undefined; finding: Finding; entities?: EntityRef[]; verdict: 'wrong' | 'correct'; reason?: string }): Promise<{ queued: boolean; sent: boolean; why?: string }> {
    if (!(await this.o.enabled())) return { queued: false, sent: false, why: 'off' };
    const { finding: f } = input;
    const entities = input.entities ?? f.entities;
    const abdruecke = f.hubTreffer
      ? abdrueckeAus({ regel: f.rule, treffer: f.hubTreffer, nurTags: input.entities ? entities.map((e) => e.id) : null })
      : entities.length
        ? [...new Set(entities.map((e) => f.abdruecke?.[`${e.kind}:${e.id}`] ?? abdrueckeAus({ regel: f.rule, schluessel: f.key, elemente: [e] })[0]))].sort()
        : [f.abdruecke?.[''] ?? abdrueckeAus({ regel: f.rule, schluessel: f.key })[0]];
    let m: HubMeldung;
    try {
      m = meldung({
        container: input.container ?? '',
        regel: f.rule,
        abdruecke,
        ergebnis: input.verdict === 'wrong' ? 'widerlegt' : 'bestaetigt',
        begruendung: input.reason ?? '',
        kennung: markierungsKennung(this.now(), this.random()),
        tagIds: entities.filter((e) => e.kind === 'tag').map((e) => e.id),
      });
    } catch (e) {
      // Not sendable at all (no container id, no reason): say so instead of queueing something the Hub must refuse.
      return { queued: false, sent: false, why: e instanceof Error ? e.message : String(e) };
    }
    await this.o.store.set(OUTBOX, [...(await this.outbox()), { meldung: m, createdAt: this.now() }]);
    const r = await this.flush();
    return { queued: true, sent: r.left === 0 && r.refused === 0, why: r.lastError };
  }

  /** Hands in everything waiting in the outbox, oldest first. Stops at the first connection problem. */
  async flush(): Promise<{ sent: number; left: number; refused: number; lastError?: string }> {
    if (!(await this.o.enabled())) return { sent: 0, left: (await this.outbox()).length, refused: 0 };
    const waiting = await this.outbox();
    const left: OutboxEntry[] = [];
    const refused: OutboxEntry[] = [];
    let sent = 0;
    let lastError: string | undefined;
    let stopped = false;
    for (const entry of waiting) {
      if (stopped) {
        left.push(entry);
        continue;
      }
      try {
        await this.o.transport.rpc('agenten_markierung_melden', entry.meldung as unknown as Record<string, unknown>);
        sent++;
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
        if (isRefusal(e) || isRightsRefusal(e)) refused.push({ ...entry, lastError });
        else {
          left.push({ ...entry, lastError });
          stopped = true;
        }
      }
    }
    await this.o.store.set(OUTBOX, left);
    if (refused.length) await this.o.store.set(REJECTED, [...(await this.rejected()), ...refused]);
    return { sent, left: left.length, refused: refused.length, lastError };
  }

  /**
   * The active markings for a container. With a connection: fresh from the Hub (and remembered). Without: the last
   * known state, so a finding a colleague marked does not come back just because the Hub is unreachable.
   */
  async fetch(container: string | undefined): Promise<{ markings: HubMarkierung[]; fresh: boolean }> {
    if (!container || !(await this.o.enabled())) return { markings: [], fresh: false };
    let markings: HubMarkierung[];
    let fresh = true;
    try {
      const r = (await this.o.transport.rpc('agenten_markierungen_lesen', { p_container: container })) as { an?: boolean; markierungen?: HubMarkierung[] } | null;
      markings = r?.an === true && Array.isArray(r.markierungen) ? r.markierungen : [];
      await this.o.store.set(marksKey(container), markings);
    } catch {
      const cached = await this.o.store.get(marksKey(container));
      markings = Array.isArray(cached) ? (cached as HubMarkierung[]) : [];
      fresh = false;
    }
    // The user's own markings still waiting in the outbox count already, in the order they were made: what I marked
    // stays hidden for me without a connection, and what I took back is visible again.
    for (const entry of (await this.outbox()).filter((e) => e.meldung.p_container === container)) {
      const m = entry.meldung;
      markings = markings.filter((x) => !(x.art === 'urteil' && x.regel === m.p_regel && m.p_abdruecke.includes(x.abdruck)));
      if (m.p_ergebnis === 'widerlegt') {
        markings.push(...m.p_abdruecke.map((abdruck) => ({ art: 'urteil' as const, regel: m.p_regel, abdruck, wer: PENDING, wann: new Date(entry.createdAt).toISOString(), warum: m.p_begruendung, von_freigeber: false })));
      }
    }
    return { markings, fresh };
  }
}

/**
 * Where the Hub is: its API address and its public client key (the same pair the Hub's web page ships with; neither is
 * a secret). Both come from the settings. Nothing of it is in the code.
 */
export interface HubConfig {
  url: string;
  apikey: string;
}

/**
 * The setup text the Hub's page "Extension koppeln" shows for copying: the Hub's API address and its public client key
 * in one piece, so nobody types two fields. Format: "TH1." + base64url of the JSON {"u": address, "k": key}.
 * Returns null for anything else (so a pasted password, a URL alone or half a text is refused, not stored).
 */
export function parseSetupText(text: string): HubConfig | null {
  const m = /^TH1\.([A-Za-z0-9_-]+)$/.exec(text.trim());
  if (!m) return null;
  try {
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
    const v = JSON.parse(new TextDecoder().decode(bytes)) as { u?: unknown; k?: unknown };
    if (typeof v.u !== 'string' || typeof v.k !== 'string' || !v.k.trim()) return null;
    const url = new URL(v.u);
    if (url.protocol !== 'https:') return null;
    return { url: url.origin, apikey: v.k.trim() };
  } catch {
    return null;
  }
}

/** Plain call of a Hub function over its REST interface, without a person. */
export function rawTransport(config: () => Promise<HubConfig | null>, doFetch: typeof fetch = fetch): HubTransport {
  return {
    async rpc(name, args) {
      const c = await config();
      if (!c?.url || !c.apikey) throw new HubError('the Hub address is not set', 0);
      let res: Response;
      try {
        res = await doFetch(`${c.url.replace(/\/+$/, '')}/rest/v1/rpc/${name}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: c.apikey, Authorization: `Bearer ${c.apikey}` },
          body: JSON.stringify(args),
        });
      } catch (e) {
        throw new HubError(e instanceof Error ? e.message : 'no connection', 0);
      }
      const body = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
      if (!res.ok) throw new HubError(body?.message ?? `Hub answered ${res.status}`, res.status, body?.code);
      return body;
    },
  };
}

/** The Hub functions the extension may call as the linked person, and their device variants. */
const DEVICE_FUNCTION: Record<string, string> = {
  agenten_markierung_melden: 'agenten_geraet_markierung_melden',
  agenten_markierungen_lesen: 'agenten_geraet_markierungen_lesen',
  agenten_status: 'agenten_geraet_status',
  agenten_ergebnis: 'agenten_geraet_ergebnis',
  agenten_trennen: 'agenten_kopplung_trennen',
  // Step 6: team settings and team AI rules, and "also teach the AI" as a rule proposal.
  agenten_team: 'agenten_geraet_team',
  agenten_ki_regel_vorschlagen: 'agenten_geraet_ki_regel_vorschlagen',
  // Step 7: a container the Hub does not know, proposed for its inventory.
  agenten_container_vorschlagen: 'agenten_geraet_container_vorschlagen',
};

/**
 * Proposes a container the Hub does not know for the Hub's inventory, as the linked person. Only what is openly on
 * the container goes out: its public id and whether it is a web or a server container. The Hub counts a container
 * once; someone there assigns it to a shop. Nothing is checked or taken over by the proposal itself.
 */
export async function proposeContainer(device: HubTransport, container: string | undefined, art: 'web' | 'server'): Promise<{ neu: boolean; bekannt: boolean }> {
  if (!container || !/^GTM-[A-Z0-9]+$/.test(container)) throw new HubError('no container id', 0);
  const r = (await device.rpc('agenten_container_vorschlagen', { p_container: container, p_art: art, p_name: null })) as { neu?: boolean; bekannt?: boolean };
  return { neu: r?.neu === true, bekannt: r?.bekannt === true };
}

/**
 * Transport as the linked person: adds the device password this extension got when it was linked. Without a link the
 * call fails like a missing connection, so a marking waits in the outbox until the extension is linked.
 */
export function deviceTransport(raw: HubTransport, password: () => Promise<string | null>): HubTransport {
  return {
    async rpc(name, args) {
      const fn = DEVICE_FUNCTION[name];
      if (!fn) throw new Error(`not a device function: ${name}`);
      const p = await password();
      if (!p) throw new HubError('not linked to the Hub', 0);
      return raw.rpc(fn, { p_kennwort: p, ...args });
    },
  };
}

export interface HubLinkState {
  /** Linked: the person this extension acts as, and the device password (never shown, never logged). */
  linked?: { as: string; password: string; since: number };
  /** Linking in progress: the code to show, and the secret only this extension knows. */
  pending?: { code: string; secret: string; since: number };
}

/** What the Hub says about itself for the linked person. */
export interface HubStatus {
  verbunden_als: string;
  zugriff: boolean;
  regelstand: string;
  freigegebene_regeln: { regel: string; version: number; dringlichkeit: string | null }[];
}

const LINK = 'hubLink';
const STATUS = 'hubStatus';

/**
 * Links this extension to one person in the Hub, once. The Chrome profile is usually a shared Google account; the
 * verdicts must carry a person. So the extension shows a code, and the person confirms it in the Hub, in their own
 * Chrome profile with their own account. One profile belongs to one person: there is no switching and no second login.
 */
export class HubLink {
  constructor(
    private readonly o: { raw: HubTransport; store: KeyValue; now?: () => number; secret?: () => string; sha256?: (s: string) => Promise<string> },
  ) {}

  private now(): number {
    return (this.o.now ?? Date.now)();
  }

  async state(): Promise<HubLinkState> {
    const v = await this.o.store.get(LINK);
    return v && typeof v === 'object' ? (v as HubLinkState) : {};
  }

  async password(): Promise<string | null> {
    return (await this.state()).linked?.password ?? null;
  }

  /** "linked as …" for display, or null. */
  async linkedAs(): Promise<string | null> {
    return (await this.state()).linked?.as ?? null;
  }

  /** Step 1: ask the Hub for a code to show. A profile that is already linked stays linked (no second person). */
  async begin(): Promise<{ code: string } | { alreadyLinkedAs: string }> {
    const s = await this.state();
    if (s.linked) return { alreadyLinkedAs: s.linked.as };
    const secret =(this.o.secret ?? randomSecret)();
    const r = (await this.o.raw.rpc('agenten_kopplung_beginnen', { p_geheimnis_hash: await (this.o.sha256 ?? sha256Hex)(secret) })) as { code: string };
    await this.o.store.set(LINK, { pending: { code: r.code, secret, since: this.now() } } satisfies HubLinkState);
    return { code: r.code };
  }

  /** Step 3: fetch the device password once the person has confirmed the code in the Hub. */
  async poll(): Promise<{ linkedAs: string } | { waiting: true; code: string } | { failed: string }> {
    const s = await this.state();
    if (s.linked) return { linkedAs: s.linked.as };
    if (!s.pending) return { failed: 'not started' };
    const r = (await this.o.raw.rpc('agenten_kopplung_abholen', { p_geheimnis: s.pending.secret })) as { verbunden: boolean; grund?: string; verbunden_als?: string; kennwort?: string };
    if (r.verbunden && r.kennwort && r.verbunden_als) {
      await this.o.store.set(LINK, { linked: { as: r.verbunden_als, password: r.kennwort, since: this.now() } } satisfies HubLinkState);
      return { linkedAs: r.verbunden_als };
    }
    if (r.grund === 'wartet') return { waiting: true, code: s.pending.code };
    await this.o.store.set(LINK, {});
    return { failed: r.grund ?? 'unknown' };
  }

  /**
   * As whom the extension is linked, the Hub's rule state and the rules a human released (only those may show
   * "critical"). Remembered, so the last known answer is there without a connection. A password the Hub no longer
   * knows ends the link here too.
   */
  async refreshStatus(device: HubTransport): Promise<HubStatus | null> {
    try {
      const st = (await device.rpc('agenten_status', {})) as HubStatus;
      await this.o.store.set(STATUS, st);
      return st;
    } catch (e) {
      if (e instanceof HubError && e.code === '28000') await this.o.store.set(LINK, {});
      return this.lastStatus();
    }
  }

  async lastStatus(): Promise<HubStatus | null> {
    const v = await this.o.store.get(STATUS);
    return v && typeof v === 'object' ? (v as HubStatus) : null;
  }
}

function randomSecret(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Rule ids (as the linter names them) that a human released in the Hub with urgency "kritisch". */
export function approvedRules(status: HubStatus | null): Set<string> {
  // Only container rules can show "critical". A released AI rule (extension.ki.*) is a text for the AI: whatever the
  // Hub would send about it, it never makes a finding critical (decision Daniel, 2026-12-02).
  return new Set((status?.freigegebene_regeln ?? []).filter((r) => r.dringlichkeit === 'kritisch' && r.regel.startsWith('container.')).map((r) => `hub:${r.regel}`));
}

/** The Hub's verdict on one container, for display: container, version, rule state, time. */
export interface HubResult {
  bekannt: boolean;
  container: string;
  shop_host?: string;
  version_id?: string;
  regelstand?: string;
  regelstand_aktuell?: boolean;
  geprueft_am?: string;
  grund?: string;
}

const localStore: KeyValue = {
  get: async (key) => (await chrome.storage.local.get(key))[key],
  set: async (key, value) => chrome.storage.local.set({ [key]: value }),
};

/** Everything the extension's pages need to talk to the Hub: the link, the transport as the linked person, the sync. */
export function extensionHub(enabled: () => boolean | Promise<boolean>, config: () => Promise<HubConfig | null>) {
  const raw = rawTransport(config);
  const link = new HubLink({ raw, store: localStore });
  const device = deviceTransport(raw, () => link.password());
  return { link, device, store: localStore, sync: new HubSync({ enabled, transport: device, store: localStore }) };
}
