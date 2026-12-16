// Markings ("not an error", thumbs) go to the Tracking Hub's knowledge base and come back for everybody.
//
// Behind a switch (Settings.hubSync, default OFF). With the switch off nothing is sent, fetched or queued.
// Without a connection a marking stays in the outbox (and, as before, in the local exception list) and is handed in
// later; the marking's id makes that idempotent on the Hub side.
//
// The extension stays read-only towards GTM. For markings and counts it calls these Hub functions:
//   agenten_markierung_melden   one marking as a human verdict on the case (rule, container, reason, person, time)
//   agenten_markierungen_lesen  the active verdicts and exceptions for one container
//   agenten_befunde_zaehlen     after a full QA run: per rule only the number of findings, with the container id
//                               (no names, no values, no reasons)
//
// Login: there is no token in the code. The Hub address and the Hub's public client key (no secret) come from the
// settings. The profile is linked to one person once (HubLink below); the device password the Hub hands out then is
// kept in chrome.storage.local, i.e. it stays in the profile until the link is ended in the Hub. That is intended:
// link once per profile (decision Daniel, 2026-12-03).
import { localStore as storageArea } from './extensionContext';
import { abdrueckeAus, markierungsKennung, meldung, regelSchluessel, type HubMarkierung, type HubMeldung } from '../hub/markierungen.mjs';
import { ABLEHN_GRUENDE } from '../hub/ki-einschaetzung.mjs';
import type { LintResult } from '../qa/linter';
import type { EntityRef, Finding } from '../qa/rules';
import { leseAntwort, LEERE_ANTWORT, type VorschlaegeAntwort } from './vorschlaege';
import { versionKopf } from './erweiterungVersion';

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

/** One rule and how many elements its findings name (agenten_geraet_befunde_zaehlen, p_zaehlung). */
export interface ZaehlungEintrag {
  regel: string;
  anzahl: number;
}

/** Arguments of agenten_befunde_zaehlen (the device transport adds p_kennwort). */
export interface HubZaehlung {
  p_container: string;
  p_lauf_id: string;
  p_zaehlung: ZaehlungEintrag[];
  p_details: { regelstand: string; extension_version: string; modus: 'voll' };
}

/**
 * What waits in the outbox. `art` is missing in entries written by 0.5.0: those are markings and are sent as before.
 */
export type OutboxEntry =
  | { art?: 'markierung'; meldung: HubMeldung; createdAt: number; lastError?: string }
  | { art: 'zaehlung'; zaehlung: HubZaehlung; createdAt: number; lastError?: string }
  | { art: 'entscheidung'; entscheidung: HubEntscheidung; createdAt: number; lastError?: string }
  | { art: 'karte'; karte: HubKarteEntscheidung; createdAt: number; lastError?: string };
type MarkEntry = Extract<OutboxEntry, { meldung: HubMeldung }>;
type DecisionEntry = Extract<OutboxEntry, { art: 'entscheidung' }>;
type CardEntry = Extract<OutboxEntry, { art: 'karte' }>;
const isCount = (e: OutboxEntry): e is Extract<OutboxEntry, { art: 'zaehlung' }> => e.art === 'zaehlung';
const isDecision = (e: OutboxEntry): e is DecisionEntry => e.art === 'entscheidung' && !!(e as DecisionEntry).entscheidung;
const isCard = (e: OutboxEntry): e is CardEntry => e.art === 'karte' && !!(e as CardEntry).karte;
const isMark = (e: OutboxEntry): e is MarkEntry => !isCount(e) && !isCard(e) && !!(e as MarkEntry).meldung;

/**
 * Arguments of agenten_ki_karte_entscheiden (Hub contract 15.12.2026; the device transport adds p_kennwort). Decline
 * carries one of the four reasons and an optional text; Ignore carries neither (no verdict). Idempotent by p_kennung.
 */
export interface HubKarteEntscheidung {
  p_kennung: string;
  p_container: string;
  /** sha256 hex of the container state the card was shown for. */
  p_abdruck: string;
  p_karte: { befund: string; aktion: 'vorschlag' | 'von_hand'; ki_kennung: string; punkt: string | null; was: string };
  p_entscheidung: 'abgelehnt' | 'ignoriert';
  p_grund: string | null;
  p_text: string | null;
}

/** Arguments of agenten_vorschlag_entscheiden (the device transport adds p_kennwort). Idempotent by p_kennung. */
export interface HubEntscheidung {
  p_vorschlag: number;
  p_entscheidung: 'ja' | 'nein';
  p_grund: string;
  p_kennung: string;
}

/** Fixed reasons for No (plus free text). kein_fehler also becomes the marking "widerlegt" in the Hub. */
export const NEIN_GRUENDE = ['kein_fehler', 'vorschlag_falsch', 'kunde_entscheidet', 'spaeter', 'anderer_grund'] as const;
export type NeinGrund = (typeof NEIN_GRUENDE)[number];

/** p_grund of a No: the fixed reason first, free text after ": ". A Yes has an empty reason. */
export function grundText(grund: NeinGrund, frei: string): string {
  const f = frei.replace(/\s+/g, ' ').trim().slice(0, 500);
  return f ? `${grund}: ${f}` : grund;
}

/** "wer" of a marking that is still in the outbox (the Hub has not named the person yet). */
export const PENDING = '(not sent yet)';
const OUTBOX = 'hubOutbox';
const REJECTED = 'hubRejected';
const marksKey = (container: string) => `hubMarks:${container}`;
const vorschlaegeKey = (container: string) => `hubVorschlaege:${container}`;
/** At most this many counts wait in the outbox; the oldest drop out. Markings are never dropped. */
export const MAX_COUNTS = 50;
/** The Hub takes at most this many rules per count and numbers from 0 to 100000. */
const MAX_RULES = 200;
const MAX_ANZAHL = 100000;

/**
 * Per rule the number of distinct elements in its findings (Daniel, 2026-12-03: per rule by element, no duplicates).
 * A rule that reports one finding per field (ga4-pii, data-tag-purchase) counts the tag once. A finding without
 * elements counts as one of its own. The rule key is the Hub's (regelSchluessel): Hub rules keep "container.", the
 * extension's own rules become "extension." + id. Nothing else of a finding goes out.
 */
export function befundZaehlung(findings: readonly Finding[]): ZaehlungEintrag[] {
  const elemente = new Map<string, Set<string>>();
  for (const f of findings) {
    const regel = regelSchluessel(f.rule);
    const set = elemente.get(regel) ?? new Set<string>();
    for (const e of f.entities) set.add(`${e.kind}:${e.id}`);
    if (!f.entities.length) set.add(`befund:${f.key}`);
    elemente.set(regel, set);
  }
  return [...elemente]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, MAX_RULES)
    .map(([regel, set]) => ({ regel, anzahl: Math.min(set.size, MAX_ANZAHL) }));
}

/** The Hub's answer when counting is switched off there (setting extension_zaehlung, or markings off). */
const isCountOff = (e: unknown): boolean => e instanceof HubError && e.code === '55000';
const entryId = (e: OutboxEntry): string =>
  isCount(e) ? `z:${e.zaehlung.p_lauf_id}` : isDecision(e) ? `e:${e.entscheidung.p_kennung}` : isCard(e) ? `k:${e.karte.p_kennung}` : `m:${(e as MarkEntry).meldung.p_markierung_id}`;

/** Keeps the newest MAX_COUNTS counts; markings and the order of the outbox stay as they are. */
function limitCounts(entries: OutboxEntry[]): OutboxEntry[] {
  let drop = entries.filter(isCount).length - MAX_COUNTS;
  return drop > 0 ? entries.filter((e) => !(isCount(e) && drop-- > 0)) : entries;
}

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
  private readonly uuid: () => string;
  /** The Hub said "counting is off" (55000): no further count until the next refresh. Markings are not affected. */
  private countOff = false;
  /** Entries the last flush handed in (marking id or run id). */
  private readonly delivered = new Set<string>();

  constructor(
    private readonly o: {
      enabled: () => boolean | Promise<boolean>;
      transport: HubTransport;
      store: KeyValue;
      /** Whether the profile is linked to a person. Counts are only made for a linked profile. */
      linked?: () => boolean | Promise<boolean>;
      now?: () => number;
      random?: () => string;
      uuid?: () => string;
    },
  ) {
    this.now = o.now ?? (() => Date.now());
    this.random = o.random ?? (() => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
    this.uuid = o.uuid ?? (() => crypto.randomUUID());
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
    const entry: OutboxEntry = { art: 'markierung', meldung: m, createdAt: this.now() };
    await this.o.store.set(OUTBOX, [...(await this.outbox()), entry]);
    const r = await this.flush();
    return { queued: true, sent: this.delivered.has(entryId(entry)), why: r.lastError };
  }

  /**
   * After a full QA run: per rule the number of elements in the findings goes to the Hub, with the container id and a
   * new run id. Nothing else: no names, no values, no reasons. Only with the switch on, a linked profile and a full run
   * (a result limited to changed elements is not counted). Never throws; without a connection the count waits in the
   * outbox (at most MAX_COUNTS of them).
   */
  async zaehlen(input: {
    container: string | undefined;
    result: Pick<LintResult, 'allFindings' | 'limitedTo'>;
    regelstand: string;
    extensionVersion: string;
  }): Promise<{ queued: boolean; sent: boolean; why?: string }> {
    if (!(await this.o.enabled())) return { queued: false, sent: false, why: 'off' };
    if (!(await (this.o.linked ?? (() => true))())) return { queued: false, sent: false, why: 'not linked' };
    if (input.result.limitedTo !== undefined) return { queued: false, sent: false, why: 'not a full run' };
    if (this.countOff) return { queued: false, sent: false, why: 'counting is off in the Hub' };
    const container = input.container ?? '';
    if (!/^GTM-[A-Z0-9]+$/.test(container)) return { queued: false, sent: false, why: 'no container id' };
    const zaehlung = befundZaehlung(input.result.allFindings);
    // Nothing found: the Hub keeps one row per rule, so an empty count would store nothing.
    if (!zaehlung.length) return { queued: false, sent: false, why: 'no findings' };
    const entry: OutboxEntry = {
      art: 'zaehlung',
      zaehlung: {
        p_container: container,
        p_lauf_id: this.uuid(),
        p_zaehlung: zaehlung,
        p_details: { regelstand: input.regelstand, extension_version: input.extensionVersion, modus: 'voll' },
      },
      createdAt: this.now(),
    };
    await this.o.store.set(OUTBOX, limitCounts([...(await this.outbox()), entry]));
    const r = await this.flush();
    return { queued: true, sent: this.delivered.has(entryId(entry)), why: r.lastError };
  }

  /**
   * Yes or No on one suggestion of the Hub, through the outbox like a marking: one id per decision (idempotent in the
   * Hub), so a decision made without a connection is handed in later and never twice. Never throws.
   */
  async entscheiden(input: { vorschlag: number; entscheidung: 'ja' | 'nein'; grund: string }): Promise<{ queued: boolean; sent: boolean; why?: string }> {
    if (!(await this.o.enabled())) return { queued: false, sent: false, why: 'off' };
    if (!Number.isInteger(input.vorschlag) || input.vorschlag <= 0) return { queued: false, sent: false, why: 'no suggestion id' };
    if (input.entscheidung === 'nein' && !input.grund.trim()) return { queued: false, sent: false, why: 'no reason' };
    const entry: OutboxEntry = {
      art: 'entscheidung',
      entscheidung: { p_vorschlag: input.vorschlag, p_entscheidung: input.entscheidung, p_grund: input.grund, p_kennung: this.uuid() },
      createdAt: this.now(),
    };
    await this.o.store.set(OUTBOX, [...(await this.outbox()), entry]);
    const r = await this.flush();
    return { queued: true, sent: this.delivered.has(entryId(entry)), why: r.lastError };
  }

  /**
   * Decline (with one of the four reasons, optional text) or Ignore (no reason, no text) of a card of Claude, through
   * the outbox like a decision: one id each, handed in later without a connection, never twice. Never throws.
   */
  async karteEntscheiden(input: Omit<HubKarteEntscheidung, 'p_kennung'>): Promise<{ queued: boolean; sent: boolean; why?: string }> {
    if (!(await this.o.enabled())) return { queued: false, sent: false, why: 'off' };
    if (!/^GTM-[A-Z0-9]+$/.test(input.p_container) || !/^[0-9a-f]{64}$/.test(input.p_abdruck)) return { queued: false, sent: false, why: 'no container state' };
    if (input.p_entscheidung === 'abgelehnt' && !(ABLEHN_GRUENDE as readonly string[]).includes(input.p_grund ?? '')) return { queued: false, sent: false, why: 'no reason' };
    const karte: HubKarteEntscheidung =
      input.p_entscheidung === 'ignoriert'
        ? { ...input, p_grund: null, p_text: null, p_kennung: this.uuid() }
        : { ...input, p_text: (input.p_text ?? '').replace(/\s+/g, ' ').trim().slice(0, 500) || null, p_kennung: this.uuid() };
    const entry: OutboxEntry = { art: 'karte', karte, createdAt: this.now() };
    await this.o.store.set(OUTBOX, [...(await this.outbox()), entry]);
    const r = await this.flush();
    return { queued: true, sent: this.delivered.has(entryId(entry)), why: r.lastError };
  }

  /**
   * The Hub's suggestions for a container (with the markings, read first then show). With a connection fresh from the
   * Hub and remembered; without, the last known answer with fresh = false (then there is no Yes button anywhere).
   * Decisions still in the outbox count already: such a suggestion is no longer "offen" here.
   */
  async vorschlaege(container: string | undefined): Promise<{ antwort: VorschlaegeAntwort; fresh: boolean }> {
    if (!container || !(await this.o.enabled())) return { antwort: LEERE_ANTWORT, fresh: false };
    let antwort: VorschlaegeAntwort;
    let fresh = true;
    try {
      antwort = leseAntwort(await this.o.transport.rpc('agenten_vorschlaege_lesen', { p_container: container }));
      await this.o.store.set(vorschlaegeKey(container), antwort);
    } catch {
      antwort = leseAntwort(await this.o.store.get(vorschlaegeKey(container)));
      fresh = false;
    }
    const waiting = new Map((await this.outbox()).filter(isDecision).map((e) => [e.entscheidung.p_vorschlag, e.entscheidung.p_entscheidung]));
    if (waiting.size) {
      antwort = {
        ...antwort,
        faelle: antwort.faelle.map((f) => ({ ...f, vorschlaege: f.vorschlaege.map((v) => (waiting.has(v.vorschlag_id) ? { ...v, zustand: waiting.get(v.vorschlag_id)! } : v)) })),
      };
    }
    return { antwort, fresh };
  }

  /** On every refresh: counting may be on again in the Hub, and whatever waits is handed in. */
  async refresh(): Promise<{ sent: number; left: number; refused: number; lastError?: string }> {
    this.countOff = false;
    return this.flush();
  }

  /**
   * Hands in everything waiting in the outbox, oldest first: markings and counts. Stops at the first connection
   * problem. A count the Hub refuses because counting is off (55000) is dropped, not repeated, and no further count
   * is sent until the next refresh; markings go on as before.
   */
  async flush(): Promise<{ sent: number; left: number; refused: number; lastError?: string }> {
    if (!(await this.o.enabled())) return { sent: 0, left: (await this.outbox()).length, refused: 0 };
    const waiting = await this.outbox();
    const left: OutboxEntry[] = [];
    const refused: OutboxEntry[] = [];
    let sent = 0;
    let lastError: string | undefined;
    let stopped = false;
    this.delivered.clear();
    for (const entry of waiting) {
      if (stopped || (isCount(entry) && this.countOff)) {
        left.push(entry);
        continue;
      }
      if (!isCount(entry) && !isMark(entry) && !isDecision(entry) && !isCard(entry)) continue; // unreadable entry: nothing to send
      try {
        if (isCount(entry)) await this.o.transport.rpc('agenten_befunde_zaehlen', entry.zaehlung as unknown as Record<string, unknown>);
        else if (isDecision(entry)) await this.o.transport.rpc('agenten_vorschlag_entscheiden', entry.entscheidung as unknown as Record<string, unknown>);
        else if (isCard(entry)) await this.o.transport.rpc('agenten_ki_karte_entscheiden', entry.karte as unknown as Record<string, unknown>);
        else await this.o.transport.rpc('agenten_markierung_melden', entry.meldung as unknown as Record<string, unknown>);
        sent++;
        this.delivered.add(entryId(entry));
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
        if (isCount(entry) && isCountOff(e)) this.countOff = true; // dropped
        else if (isCount(entry) && isRefusal(e)) continue; // the Hub will never take it: dropped, not kept for display
        else if (isRefusal(e) || isRightsRefusal(e)) refused.push({ ...entry, lastError });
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
    for (const entry of (await this.outbox()).filter(isMark).filter((e) => e.meldung.p_container === container)) {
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
          headers: { 'Content-Type': 'application/json', apikey: c.apikey, Authorization: `Bearer ${c.apikey}`, ...versionKopf() },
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
  // After a full QA run: per rule only the number of findings (HubSync.zaehlen).
  agenten_befunde_zaehlen: 'agenten_geraet_befunde_zaehlen',
  // Suggestions from the Hub (contract vertrag-vorschlaege.md, 2026-12-11).
  agenten_vorschlaege_lesen: 'agenten_geraet_vorschlaege_lesen',
  agenten_vorschlag_entscheiden: 'agenten_geraet_vorschlag_entscheiden',
  agenten_aenderung_protokollieren: 'agenten_geraet_aenderung_protokollieren',
  // Suggestions of Claude written into the workspace (Hub contract 14.12.2026, src/background/kiSchreiben.ts).
  agenten_ki_aenderung_protokollieren: 'agenten_geraet_ki_aenderung_protokollieren',
  agenten_ki_vorschlag_entscheiden: 'agenten_geraet_ki_vorschlag_entscheiden',
  // Zielzustand (Hub contract 15.12.2026): a created variable, and Decline with reason / Ignore of a card.
  agenten_ki_anlage_protokollieren: 'agenten_geraet_ki_anlage_protokollieren',
  agenten_ki_element_anlage_protokollieren: 'agenten_geraet_ki_element_anlage_protokollieren',
  agenten_ki_karte_entscheiden: 'agenten_geraet_ki_karte_entscheiden',
  agenten_website_melden: 'agenten_geraet_website_melden',
  agenten_einzeltest_anfordern: 'agenten_geraet_einzeltest_anfordern',
  agenten_einzeltest_lesen: 'agenten_geraet_einzeltest_lesen',
};

/** Fresh read of the suggestions, no cache (the write module decides only on a fresh answer). */
export async function vorschlaegeFrisch(device: HubTransport, container: string): Promise<VorschlaegeAntwort> {
  return leseAntwort(await device.rpc('agenten_vorschlaege_lesen', { p_container: container }));
}

/** Normalised host as the Hub stores it: lower case, no scheme, no path, no port. null for anything else. */
export function normHost(input: string): string | null {
  const s = input.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/\.$/, '');
  return /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s) ? s : null;
}

/** Stage 3 (proposal from the container, confirmed with one click) or 4 (typed). Stage 2 is not built. */
export async function websiteMelden(device: HubTransport, container: string, host: string, stufe: 3 | 4, quelle: string): Promise<unknown> {
  const h = normHost(host);
  if (!h) throw new HubError('not a host name', 0);
  if (!/^GTM-[A-Z0-9]+$/.test(container)) throw new HubError('no container id', 0);
  return device.rpc('agenten_website_melden', { p_container: container, p_host: h, p_stufe: stufe, p_quelle: quelle });
}

export interface EinzeltestStand {
  status: 'offen' | 'laeuft' | 'fertig' | 'abgelehnt' | 'keiner';
  ergebnis: Record<string, unknown> | null;
  grund: string | null;
}

export function leseEinzeltest(raw: unknown): EinzeltestStand {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const status = ['offen', 'laeuft', 'fertig', 'abgelehnt'].includes(o.status as string) ? (o.status as EinzeltestStand['status']) : 'keiner';
  const ergebnis = o.ergebnis && typeof o.ergebnis === 'object' && !Array.isArray(o.ergebnis) ? (o.ergebnis as Record<string, unknown>) : null;
  return { status, ergebnis, grund: typeof o.grund === 'string' && o.grund ? o.grund : null };
}

export async function einzeltestAnfordern(device: HubTransport, container: string): Promise<EinzeltestStand> {
  return leseEinzeltest(await device.rpc('agenten_einzeltest_anfordern', { p_container: container }));
}

export async function einzeltestLesen(device: HubTransport, container: string): Promise<EinzeltestStand> {
  return leseEinzeltest(await device.rpc('agenten_einzeltest_lesen', { p_container: container }));
}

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
  get: async (key) => (await storageArea.get(key))[key],
  set: async (key, value) => storageArea.set({ [key]: value }),
};

/** Everything the extension's pages need to talk to the Hub: the link, the transport as the linked person, the sync. */
export function extensionHub(enabled: () => boolean | Promise<boolean>, config: () => Promise<HubConfig | null>) {
  const raw = rawTransport(config);
  const link = new HubLink({ raw, store: localStore });
  const device = deviceTransport(raw, () => link.password());
  const linked = async () => (await link.linkedAs()) !== null;
  return { link, device, store: localStore, sync: new HubSync({ enabled, transport: device, store: localStore, linked }) };
}
