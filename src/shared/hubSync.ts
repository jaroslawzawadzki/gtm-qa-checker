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

/** The Hub session handed over after the user logged in at the Hub. Nothing of it is in the code. */
export interface HubSession {
  /** Address of the Hub's API, e.g. https://….supabase.co */
  url: string;
  /** The Hub's public client key (the same one the Hub's web page uses). */
  apikey: string;
  /** The logged-in user's access token. */
  accessToken: string;
}

/** Transport over the Hub's REST interface. session() returns null when the user is not logged in at the Hub. */
export function fetchTransport(session: () => Promise<HubSession | null>, doFetch: typeof fetch = fetch): HubTransport {
  return {
    async rpc(name, args) {
      const s = await session();
      if (!s) throw new HubError('not logged in at the Hub', 401);
      let res: Response;
      try {
        res = await doFetch(`${s.url.replace(/\/+$/, '')}/rest/v1/rpc/${name}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: s.apikey, Authorization: `Bearer ${s.accessToken}` },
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

const SESSION_KEY = 'hubSession';

/** The session handed over by the Hub login, from chrome.storage.session (memory only, gone when the browser closes). */
export async function loadHubSession(): Promise<HubSession | null> {
  const s = (await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY] as Partial<HubSession> | undefined;
  return s && typeof s.url === 'string' && typeof s.apikey === 'string' && typeof s.accessToken === 'string' ? (s as HubSession) : null;
}

/** The sync used by the extension's pages: chrome storage, real transport, the switch from the settings. */
export function extensionHubSync(enabled: () => boolean | Promise<boolean>): HubSync {
  return new HubSync({
    enabled,
    transport: fetchTransport(loadHubSession),
    store: {
      get: async (key) => (await chrome.storage.local.get(key))[key],
      set: async (key, value) => chrome.storage.local.set({ [key]: value }),
    },
  });
}
