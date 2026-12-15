// AI assessment of a container on every Check container (decision Daniel 2026-12-14): the read part.
// Pure logic with its outside world handed in (storage, the message to the service worker, the link state), so the
// decisions can be tested: when a request is made, what is stored, when an answer is discarded.
//
//   same container state as the stored answer (fingerprint)  -> the stored answer, NO request
//   changed                                                  -> one request; a valid answer is stored
//   failed or discarded answer                               -> not stored
//
// Stored per container in chrome.storage.local under kiEinschaetzung:<GTM-...>: fingerprint, time, answer. The
// placeholder map is never stored: it lives in the memory of the content script for one run.
import { pruefeEinschaetzung, zeit, type Einschaetzung, type KiGesperrt } from '../hub/ki-einschaetzung.mjs';
import { abdruck, type AufbauErgebnis } from '../llm/aufbau';
import { previewShapes } from '../preview/beleg';
import type { EinschaetzungAntwort } from '../llm/providers';

/** Where the two sources of the answer stand (from the Hub). */
export interface Quellen {
  container: { version: string | null; arbeitsbereich: string | null; geaendert: string | null; gelesen: string | null };
  website: null | { host: string; lauf: string; aelter_als_container: boolean | null };
  ohne_website: boolean;
  ereignisse_in_datenschicht?: string[];
  nutzerdaten_in_datenschicht?: boolean;
}

export interface KiAntwort {
  einschaetzung: Einschaetzung;
  quellen: Quellen;
  /**
   * Suggestions with a step this version does not know (0.9.3, Daniel 15.12.2026): shown, locked with one sentence,
   * every other card stays usable. Never a reason to discard the whole answer.
   */
  gesperrt: KiGesperrt[];
}

/** Why there is no assessment to show. Each one is a calm line in the panel, never an empty block. */
export type KeinGrund = 'ki_aus' | 'nicht_gekoppelt' | 'limit' | 'zu_gross' | 'verworfen' | 'anbieter' | 'keine_verbindung' | 'zeit' | 'kein_container' | 'anfrage' | 'sonst';

/**
 * Loading state (Daniel 15.12.2026): only what the extension really knows.
 *   still    the store is being looked at (milliseconds): nothing is shown, so a stored answer appears without a
 *            loading state
 *   anfrage  the request to the Hub is out (the structure is built and cleaned, locally); seit = when it went out
 *   pruefen  the answer is there, the fixed check program runs over the suggestions; website = the answer carried
 *            a website result
 * ueblich: the usual duration from the last real runs (ueblicheDauer), or null when there are too few.
 */
export type KiZustand =
  | { art: 'still' }
  | { art: 'laedt'; schritt: 'anfrage'; seit: number; ueblich: number | null }
  | { art: 'laedt'; schritt: 'pruefen'; seit: number; ueblich: number | null; website: boolean }
  | { art: 'ergebnis'; antwort: KiAntwort; zeit: number; gespeichert: boolean; gekuerzt: number; dauer: number | null }
  | { art: 'kein'; grund: KeinGrund; detail?: string };

export const speicherSchluessel = (container: string): string => `kiEinschaetzung:${container}`;

/** Durations of the last real runs (fresh request with a valid answer), in ms, newest last. One list per profile. */
export const DAUER_SCHLUESSEL = 'kiEinschaetzungDauern';
/** How many runs the list keeps, and how many it needs before it names a usual duration. */
export const DAUER_MAX = 10;
export const DAUER_MIN = 3;

const dauern = (x: unknown): number[] => (Array.isArray(x) ? x.filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0) : []).slice(-DAUER_MAX);

/** The usual duration: the median of the last real runs, or null with fewer than DAUER_MIN of them (no guess). */
export function ueblicheDauer(x: unknown): number | null {
  const l = dauern(x).sort((a, b) => a - b);
  if (l.length < DAUER_MIN) return null;
  const m = l.length >> 1;
  return l.length % 2 ? l[m] : Math.round((l[m - 1] + l[m]) / 2);
}

/** The list with one more real run, at most DAUER_MAX entries. */
export const dauerDazu = (x: unknown, ms: number): number[] => [...dauern(x), ms].slice(-DAUER_MAX);

/** One station of the loading state. Every state has its own word in the panel, colour never alone. */
export type Station = 'wartet' | 'laeuft' | 'prueft' | 'fertig' | 'ohne';
export interface Stationen {
  container: Station;
  website: Station;
  claude: Station;
}

/**
 * The three stations for a state, or null when there are none to show (nothing yet, a stored answer, no answer).
 * A station moves on only when its step really happened:
 *   Container  the structure is built and cleaned locally before the request goes out: done from the first frame
 *   Website    known only from the Hub's answer (quellen.ohne_website): waits until then, then done or "without"
 *   Claude     runs while the request is out, then "checks suggestions" while the check program runs, then done
 */
export function stationen(z: KiZustand): Stationen | null {
  if (z.art === 'laedt' && z.schritt === 'anfrage') return { container: 'fertig', website: 'wartet', claude: 'laeuft' };
  if (z.art === 'laedt') return { container: 'fertig', website: z.website ? 'fertig' : 'ohne', claude: 'prueft' };
  if (z.art === 'ergebnis' && !z.gespeichert) return { container: 'fertig', website: z.antwort.quellen.ohne_website ? 'ohne' : 'fertig', claude: 'fertig' };
  return null;
}

/** "Try again" helps unless the structure itself is the reason (too large: the same structure is too large again). */
export const erneutSinnvoll = (grund: KeinGrund): boolean => grund !== 'zu_gross';

const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const textOderNull = (x: unknown, max: number): x is string | null => x === null || (typeof x === 'string' && x.length <= max);
const zeitOderNull = (x: unknown): boolean => x === null || zeit(x) !== null;

function leseQuellen(q: unknown): Quellen | null {
  if (!obj(q) || !obj(q.container) || typeof q.ohne_website !== 'boolean') return null;
  const c = q.container;
  if (!textOderNull(c.version, 40) || !textOderNull(c.arbeitsbereich, 40) || !zeitOderNull(c.geaendert) || !zeitOderNull(c.gelesen)) return null;
  const container = { version: c.version, arbeitsbereich: c.arbeitsbereich, geaendert: c.geaendert as string | null, gelesen: c.gelesen as string | null };
  const w = q.website;
  const belege = {
    ...(Array.isArray(q.ereignisse_in_datenschicht) ? { ereignisse_in_datenschicht: q.ereignisse_in_datenschicht.filter((x): x is string => typeof x === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x)) } : {}),
    ...(typeof q.nutzerdaten_in_datenschicht === 'boolean' ? { nutzerdaten_in_datenschicht: q.nutzerdaten_in_datenschicht } : {}),
  };
  if (w === null) return q.ohne_website ? { container, website: null, ohne_website: true, ...belege } : null;
  if (!obj(w) || q.ohne_website) return null;
  if (typeof w.host !== 'string' || !w.host.trim() || w.host.length > 253 || zeit(w.lauf) === null) return null;
  if (w.aelter_als_container !== null && typeof w.aelter_als_container !== 'boolean') return null;
  return { container, website: { host: w.host, lauf: w.lauf as string, aelter_als_container: w.aelter_als_container as boolean | null }, ohne_website: false, ...belege };
}

/**
 * Reads the answer of the Hub ({ einschaetzung, quellen } as object or JSON text) and checks it again with the shared
 * form, forward compatible (0.9.3): a step this version does not know locks only its suggestion (antwort.gesperrt), an
 * unknown area of a finding becomes sonstiges. Anything else that deviates, and every hard limit, discards the whole
 * answer. roh is the answer as it came, the form that is stored (a stored answer is read again with this function, so
 * a locked suggestion stays locked).
 */
export function leseAntwort(x: unknown, aufbau?: import('../hub/ki-einschaetzung.mjs').Aufbau): { ok: true; antwort: KiAntwort; roh: unknown } | { ok: false; grund: string } {
  let j = x;
  if (typeof x === 'string') {
    try {
      j = JSON.parse(x);
    } catch {
      return { ok: false, grund: 'kein JSON' };
    }
  }
  if (!obj(j)) return { ok: false, grund: 'kein Objekt' };
  const quellen = leseQuellen(j.quellen);
  if (!quellen) return { ok: false, grund: 'quellen' };
  const p = pruefeEinschaetzung(j.einschaetzung, { mitWebsite: !quellen.ohne_website, unbekanntSperren: true, aufbau, ereignisseInDatenschicht: quellen.ereignisse_in_datenschicht, nutzerdatenInDatenschicht: quellen.nutzerdaten_in_datenschicht });
  if (!p.ok) return { ok: false, grund: p.grund };
  return { ok: true, antwort: { einschaetzung: p.wert, quellen, gesperrt: p.gesperrt ?? [] }, roh: { einschaetzung: j.einschaetzung, quellen: j.quellen } };
}

/** The Hub's reason for "no answer" as one of the states the panel knows. */
export function grundAus(hub: string): { grund: KeinGrund; detail?: string } {
  const g = hub.trim().toLowerCase();
  if (g === 'ki ist aus') return { grund: 'ki_aus' };
  if (g === 'nicht gekoppelt') return { grund: 'nicht_gekoppelt' };
  if (g === 'limit erreicht') return { grund: 'limit' };
  if (g === 'zu gross') return { grund: 'zu_gross' };
  if (g === 'anfrage ungueltig') return { grund: 'anfrage' };
  if (g === 'antwort ungueltig') return { grund: 'verworfen', detail: 'Hub' };
  if (g === 'kein schluessel' || g === 'kein anbieter' || g === 'anbieter-fehler') return { grund: 'anbieter', detail: hub.trim() };
  // nginx in front of hub-ki answers 502/503/504 with "Dienst nicht erreichbar" (deploy/hub-ki-nginx-ort.conf).
  if (g === 'keine verbindung' || g === 'dienst nicht erreichbar') return { grund: 'keine_verbindung' };
  if (g === 'zeit ueberschritten') return { grund: 'zeit' };
  return { grund: 'sonst', detail: hub.trim().slice(0, 80) };
}

export interface KiUmwelt {
  /** Hub switch on and the profile linked? No: no request. */
  gekoppelt: () => Promise<boolean> | boolean;
  lies: (schluessel: string) => Promise<unknown>;
  schreibe: (schluessel: string, wert: unknown) => Promise<void>;
  /** The request through the service worker. */
  sende: (inhalt: string) => Promise<EinschaetzungAntwort>;
  jetzt: () => number;
}

interface Gespeichert {
  abdruck: string;
  zeit: number;
  gekuerzt: number;
  /** The answer as the Hub sent it (leseAntwort().roh), read again with leseAntwort when it is used. */
  antwort: unknown;
}

export interface HolOptionen {
  /** "neu bewerten": ask again even though the stored answer fits the container. */
  neu?: boolean;
  /** Called once, right before the request goes out (never for a stored answer), with the time it went out. */
  beiAnfrage?: (seit: number) => void;
}

/** The assessment for one built payload: from the store when the container did not change, else one request. */
export async function holeEinschaetzung(bau: AufbauErgebnis, u: KiUmwelt, opt: HolOptionen = {}): Promise<KiZustand> {
  if (bau.status === 'zu_gross') return { art: 'kein', grund: 'zu_gross' };
  if (bau.status !== 'ok') return { art: 'kein', grund: 'kein_container' };
  if (!(await u.gekoppelt())) return { art: 'kein', grund: 'nicht_gekoppelt' };
  const schluessel = speicherSchluessel(bau.aufbau.container);
  const preview = await previewShapes(bau.aufbau.container).catch(() => []);
  // A changed or expired checkout shape invalidates the answer. Re-reading identical fields does not.
  const fingerabdruck = await abdruck(bau.aufbau) + preview.map(p => '|' + p.event + ':' + p.keys.join(',')).join('');
  const alt = opt.neu ? null : await u.lies(schluessel).catch(() => null);
  if (obj(alt) && alt.abdruck === fingerabdruck && typeof alt.zeit === 'number') {
    // A stored answer is read like a fresh one: an older form is not shown, it is asked again.
    const g = leseAntwort(alt.antwort, bau.aufbau);
    if (g.ok) return { art: 'ergebnis', antwort: g.antwort, zeit: alt.zeit, gespeichert: true, gekuerzt: typeof alt.gekuerzt === 'number' ? alt.gekuerzt : 0, dauer: null };
  }
  const seit = u.jetzt();
  opt.beiAnfrage?.(seit);
  let r: EinschaetzungAntwort;
  try {
    r = await u.sende(bau.json);
  } catch {
    return { art: 'kein', grund: 'keine_verbindung' };
  }
  if (!r || r.ok !== true) return { art: 'kein', ...grundAus(typeof r?.grund === 'string' ? r.grund : '') };
  const g = leseAntwort(r.text, bau.aufbau);
  if (!g.ok) return { art: 'kein', grund: 'verworfen', detail: g.grund };
  const zeitpunkt = u.jetzt();
  const dauer = Math.max(0, zeitpunkt - seit);
  const neu: Gespeichert = { abdruck: fingerabdruck, zeit: zeitpunkt, gekuerzt: bau.gekuerzt, antwort: g.roh };
  // Not being able to store costs a request next time, nothing else. The duration counts for the usual one: only a
  // real run with a valid answer is added (a stored answer, a failure, a discarded answer never).
  await u.schreibe(schluessel, neu).catch(() => undefined);
  const bisher = await u.lies(DAUER_SCHLUESSEL).catch(() => null);
  await u.schreibe(DAUER_SCHLUESSEL, dauerDazu(bisher, dauer)).catch(() => undefined);
  return { art: 'ergebnis', antwort: g.antwort, zeit: neu.zeit, gespeichert: false, gekuerzt: bau.gekuerzt, dauer };
}
