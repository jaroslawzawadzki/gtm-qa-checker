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
import { pruefeEinschaetzung, zeit, type Einschaetzung } from '../hub/ki-einschaetzung.mjs';
import { abdruck, type AufbauErgebnis } from '../llm/aufbau';
import type { EinschaetzungAntwort } from '../llm/providers';

/** Where the two sources of the answer stand (from the Hub). */
export interface Quellen {
  container: { version: string | null; arbeitsbereich: string | null; geaendert: string | null; gelesen: string | null };
  website: null | { host: string; lauf: string; aelter_als_container: boolean | null };
  ohne_website: boolean;
}

export interface KiAntwort {
  einschaetzung: Einschaetzung;
  quellen: Quellen;
}

/** Why there is no assessment to show. Each one is a calm line in the panel, never an empty block. */
export type KeinGrund = 'ki_aus' | 'nicht_gekoppelt' | 'limit' | 'zu_gross' | 'verworfen' | 'anbieter' | 'keine_verbindung' | 'kein_container' | 'anfrage' | 'sonst';

export type KiZustand =
  | { art: 'laedt' }
  | { art: 'ergebnis'; antwort: KiAntwort; zeit: number; gespeichert: boolean; gekuerzt: number }
  | { art: 'kein'; grund: KeinGrund; detail?: string };

export const speicherSchluessel = (container: string): string => `kiEinschaetzung:${container}`;

const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const textOderNull = (x: unknown, max: number): x is string | null => x === null || (typeof x === 'string' && x.length <= max);
const zeitOderNull = (x: unknown): boolean => x === null || zeit(x) !== null;

function leseQuellen(q: unknown): Quellen | null {
  if (!obj(q) || !obj(q.container) || typeof q.ohne_website !== 'boolean') return null;
  const c = q.container;
  if (!textOderNull(c.version, 40) || !textOderNull(c.arbeitsbereich, 40) || !zeitOderNull(c.geaendert) || !zeitOderNull(c.gelesen)) return null;
  const container = { version: c.version, arbeitsbereich: c.arbeitsbereich, geaendert: c.geaendert as string | null, gelesen: c.gelesen as string | null };
  const w = q.website;
  if (w === null) return q.ohne_website ? { container, website: null, ohne_website: true } : null;
  if (!obj(w) || q.ohne_website) return null;
  if (typeof w.host !== 'string' || !w.host.trim() || w.host.length > 253 || zeit(w.lauf) === null) return null;
  if (w.aelter_als_container !== null && typeof w.aelter_als_container !== 'boolean') return null;
  return { container, website: { host: w.host, lauf: w.lauf as string, aelter_als_container: w.aelter_als_container as boolean | null }, ohne_website: false };
}

/**
 * Reads the answer of the Hub ({ einschaetzung, quellen } as object or JSON text) and checks it again with the shared
 * form. Anything that deviates discards the whole answer.
 */
export function leseAntwort(x: unknown): { ok: true; antwort: KiAntwort } | { ok: false; grund: string } {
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
  const p = pruefeEinschaetzung(j.einschaetzung, { mitWebsite: !quellen.ohne_website });
  return p.ok ? { ok: true, antwort: { einschaetzung: p.wert, quellen } } : { ok: false, grund: p.grund };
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
  if (g === 'keine verbindung') return { grund: 'keine_verbindung' };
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
  antwort: KiAntwort;
}

/** The assessment for one built payload: from the store when the container did not change, else one request. */
export async function holeEinschaetzung(bau: AufbauErgebnis, u: KiUmwelt): Promise<KiZustand> {
  if (bau.status === 'zu_gross') return { art: 'kein', grund: 'zu_gross' };
  if (bau.status !== 'ok') return { art: 'kein', grund: 'kein_container' };
  if (!(await u.gekoppelt())) return { art: 'kein', grund: 'nicht_gekoppelt' };
  const schluessel = speicherSchluessel(bau.aufbau.container);
  const fingerabdruck = await abdruck(bau.aufbau);
  const alt = await u.lies(schluessel).catch(() => null);
  if (obj(alt) && alt.abdruck === fingerabdruck && typeof alt.zeit === 'number') {
    // A stored answer is read like a fresh one: an older form is not shown, it is asked again.
    const g = leseAntwort(alt.antwort);
    if (g.ok) return { art: 'ergebnis', antwort: g.antwort, zeit: alt.zeit, gespeichert: true, gekuerzt: typeof alt.gekuerzt === 'number' ? alt.gekuerzt : 0 };
  }
  let r: EinschaetzungAntwort;
  try {
    r = await u.sende(bau.json);
  } catch {
    return { art: 'kein', grund: 'keine_verbindung' };
  }
  if (!r || r.ok !== true) return { art: 'kein', ...grundAus(typeof r?.grund === 'string' ? r.grund : '') };
  const g = leseAntwort(r.text);
  if (!g.ok) return { art: 'kein', grund: 'verworfen', detail: g.grund };
  const neu: Gespeichert = { abdruck: fingerabdruck, zeit: u.jetzt(), gekuerzt: bau.gekuerzt, antwort: g.antwort };
  // Not being able to store costs a request next time, nothing else.
  await u.schreibe(schluessel, neu).catch(() => undefined);
  return { art: 'ergebnis', antwort: g.antwort, zeit: neu.zeit, gespeichert: false, gekuerzt: bau.gekuerzt };
}
