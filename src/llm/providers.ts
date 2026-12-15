// AI through the Tracking Hub (plan "KI ein Weg", Hub docs/auftraege/2026-12-03-ki-ein-weg-plan.md). Runs only in the
// service worker. There is no API key in the extension any more: the Hub holds the provider key, the model and the
// daily limit per person. The extension authenticates with the device password it got when it was linked.
//
//   POST <hubUrl>/ki/v1/<art>   Authorization: Bearer <device password>
//   body {"container": "GTM-…" (optional), "inhalt": <cleaned text>, "anweisung": <system prompt>}
//   answer {"leer": false, "text": …} or {"leer": true, "grund": …}; 403 AI off, 401 not linked, 429 limit reached.
//
// The text is cleaned before it leaves the browser with the strict allowlist (src/hub/ki-bereinigung.mjs, the Hub's own
// file via hub:sync, decision Daniel 2026-12-12): field names and structure go, values only where field and format are
// on the list, every other value as its shape. The Hub cleans it again, the same way, before it forwards it.
import { defineMessages } from '../i18n';
import { bereinigeStreng } from '../hub/ki-bereinigung.mjs';
import { bereinigeAufbau } from '../hub/ki-einschaetzung.mjs';
import { KI_ZEITLIMIT_MS, koerper, MAX_BYTES } from './aufbau';
import { previewShapes } from '../preview/beleg';
import { versionKopf } from '../shared/erweiterungVersion';

const t = defineMessages({
  en: {
    aiOff: 'AI is switched off in the Tracking Hub.',
    notLinked: 'Not linked with the Tracking Hub – link the extension in the Settings tab (Hub sync on).',
    limit: 'Your daily AI limit in the Tracking Hub is reached – try again tomorrow.',
    nothing: 'The AI returns nothing right now ({reason}).',
    noConnection: 'No connection to the Tracking Hub ({reason}).',
  },
  de: {
    aiOff: 'Die KI ist im Tracking Hub ausgeschaltet.',
    notLinked: 'Nicht mit dem Tracking Hub gekoppelt – bitte im Tab „Einstellungen“ koppeln (Hub-Abgleich an).',
    limit: 'Dein KI-Tageslimit im Tracking Hub ist erreicht – morgen geht es wieder.',
    nothing: 'Die KI liefert gerade nichts ({reason}).',
    noConnection: 'Keine Verbindung zum Tracking Hub ({reason}).',
  },
  pl: {
    aiOff: 'AI jest wyłączone w Tracking Hub.',
    notLinked: 'Brak połączenia z Tracking Hub – połącz wtyczkę w zakładce Ustawienia (synchronizacja z Hubem włączona).',
    limit: 'Twój dzienny limit AI w Tracking Hub został wyczerpany – spróbuj jutro.',
    nothing: 'AI nic teraz nie zwraca ({reason}).',
    noConnection: 'Brak połączenia z Tracking Hub ({reason}).',
  },
});

export interface LlmResult {
  text: string;
  model: string;
}

/** What the Hub call needs: the Hub address and the device password. null = not linked (or Hub sync off). */
export interface HubAi {
  url: string;
  password: string;
}

export type AiArt = 'zusammenfassung' | 'vorschau';

const CONTAINER = /^GTM-[A-Z0-9]{4,12}$/;

/** The container id of a payload (both payloads carry "container"), only if it is a public GTM id. */
function containerOf(input: string): string | null {
  try {
    const c = (JSON.parse(input) as { container?: unknown }).container;
    return typeof c === 'string' && CONTAINER.test(c) ? c : null;
  } catch {
    return null;
  }
}

/** Answer of the kind "einschaetzung": the JSON text of the Hub, or the reason there is none (the Hub's own words). */
export type EinschaetzungAntwort = { ok: true; text: string } | { ok: false; grund: string };

/**
 * AI assessment of a container (2026-12-14): POST <hubUrl>/ki/v1/einschaetzung, same password as the other kinds.
 * Body {"container", "inhalt"}; there is no "anweisung", the instruction is fixed on the server. The content is the
 * cleaned structure (src/llm/aufbau.ts); it is cleaned here once more with the Hub's allowlist, so nothing leaves the
 * service worker that did not pass it. Not linked, not a valid structure or too large: no request.
 */
/** Ends the wait after KI_ZEITLIMIT_MS (src/llm/aufbau.ts, derived from the Hub's limits): grund "Zeit ueberschritten". */
export async function einschaetzung(hub: HubAi | null, inhalt: string, doFetch: typeof fetch = fetch, zeitlimitMs = KI_ZEITLIMIT_MS): Promise<EinschaetzungAntwort> {
  if (!hub) return { ok: false, grund: 'nicht gekoppelt' };
  const sauber = bereinigeAufbau(inhalt);
  if (!sauber) return { ok: false, grund: 'Anfrage ungueltig' };
  const preview = await previewShapes(sauber.container).catch(() => []);
  let body = koerper(sauber.container, JSON.stringify(sauber));
  if (preview.length) {
    const extra = JSON.stringify({ ...JSON.parse(body), preview });
    if (new TextEncoder().encode(extra).length <= MAX_BYTES) body = extra;
  }
  if (new TextEncoder().encode(body).length > MAX_BYTES) return { ok: false, grund: 'zu gross' };
  // Own name for the password: the header line of complete() below stays unique in this file (its counter-check
  // ki-kennwort replaces that line, and hit this one instead while both read the same).
  const kennwort = hub.password;
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), zeitlimitMs);
  let res: Response;
  let antwort: { leer?: boolean; text?: unknown; grund?: unknown } | null;
  try {
    res = await doFetch(`${hub.url.replace(/\/+$/, '')}/ki/v1/einschaetzung`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${kennwort}`, ...versionKopf() },
      body,
      signal: abbruch.signal,
    });
    antwort = (await res.json().catch(() => null)) as typeof antwort;
  } catch {
    return { ok: false, grund: abbruch.signal.aborted ? 'Zeit ueberschritten' : 'keine Verbindung' };
  } finally {
    clearTimeout(uhr);
  }
  // The body read above swallows its own error: an abort while reading it is still "time exceeded".
  if (abbruch.signal.aborted) return { ok: false, grund: 'Zeit ueberschritten' };
  if (res.status === 403) return { ok: false, grund: 'KI ist aus' };
  if (res.status === 401) return { ok: false, grund: 'nicht gekoppelt' };
  if (res.status === 429) return { ok: false, grund: 'Limit erreicht' };
  if (res.status === 413) return { ok: false, grund: 'zu gross' };
  if (res.ok && antwort?.leer === false && typeof antwort.text === 'string' && antwort.text.trim()) return { ok: true, text: antwort.text };
  return { ok: false, grund: typeof antwort?.grund === 'string' && antwort.grund ? antwort.grund.slice(0, 80) : `HTTP ${res.status}` };
}

export async function complete(hub: HubAi | null, art: AiArt, system: string, user: string, doFetch: typeof fetch = fetch): Promise<LlmResult> {
  if (!hub) throw new Error(t('notLinked'));
  let res: Response;
  try {
    res = await doFetch(`${hub.url.replace(/\/+$/, '')}/ki/v1/${art}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hub.password}`, ...versionKopf() },
      body: JSON.stringify({ container: containerOf(user), inhalt: bereinigeStreng(user), anweisung: system }),
    });
  } catch (e) {
    throw new Error(t('noConnection', { reason: e instanceof Error ? e.message : 'fetch' }));
  }
  const body = (await res.json().catch(() => null)) as { leer?: boolean; text?: unknown; grund?: unknown } | null;
  if (res.status === 403) throw new Error(t('aiOff'));
  if (res.status === 401) throw new Error(t('notLinked'));
  if (res.status === 429) throw new Error(t('limit'));
  if (res.ok && body?.leer === false && typeof body.text === 'string' && body.text.trim()) return { text: body.text.trim(), model: 'Tracking Hub' };
  throw new Error(t('nothing', { reason: typeof body?.grund === 'string' ? body.grund : `HTTP ${res.status}` }));
}
