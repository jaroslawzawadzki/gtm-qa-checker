// Payload "Aufbau ohne Code" for the AI assessment of a container (decision Daniel 2026-12-14).
// Pure: no chrome.*, no DOM, no network. Builds the raw object from the data Run QA already holds, replaces
// measurement and ads ids by placeholders (ONE map per run, it stays in the content script), and cleans it with the
// Hub's own allowlist (src/hub/ki-einschaetzung.mjs, bereinigeAufbau). Only the cleaned JSON leaves the browser.
//
// Form of a field (the check program src/content/kiPruefung.ts relies on it):
//   a simple parameter             { feld: <parameter key>, wert }
//   a table, list or map parameter { feld: <parameter key>, zeilen: [{ name, wert }] }
//     table row with a label (name / parameter / key / fieldName / tagName) and one other entry: name = the label
//     table row with more entries: one line per entry, name = <label or index>.<entry key>
//     plain list: name = the index; map: name = the entry key; deeper levels are joined with a dot
//   A suggestion addresses a row as <feld>:<name> (the same form the rule suggestions T1 to T3 use for table rows).
//   A trigger condition { feld: <gruppe>:<n>, links, operator, rechts }, gruppe filter | customEventFilter |
//   autoEventFilter as in the Tag Manager API v2, n from 1 within the group; a suggestion names <gruppe>:<n>:<teil>.
import type { Finding, Severity } from '../qa/rules';
import type { GtmParameter, Snapshot } from '../shared/types';
import { vorlagenSignal } from '../hub/ki-einschaetzung.mjs';
import { bereinigeAufbau, platzhalterKarte, TRIGGER_GRUPPEN, type Aufbau, type PlatzhalterKarte } from '../hub/ki-einschaetzung.mjs';

/** Size limit of the Hub for the request body (200 KB, counted as 200 000 bytes so it holds for either reading). */
export const MAX_BYTES = 200_000;

/**
 * Time limit of one assessment request, here so the service worker (the limit) and the panel (its text) share it.
 * Derived from the Hub, not guessed: the Hub stops the model call after 120 s (ANTHROPIC_ZEITLIMIT_MS in
 * backend-n8n/agenten/ki.mjs), nginx and the service itself after 150 s (proxy_read_timeout, server.requestTimeout).
 * 145 s leaves the Hub's own answer 25 s after the model limit and ends the wait before nginx would, so the panel
 * can say "time exceeded" instead of a generic error.
 */
export const KI_ZEITLIMIT_MS = 145_000;

export type Merkmal = 'dom_text' | 'cookie' | 'datalayer' | 'url' | 'speicher' | 'netz';

/**
 * What a Custom JavaScript variable reads, from simple patterns over its code. Only these labels leave the browser,
 * never the code.
 */
export function merkmaleAusCode(code: string | undefined): Merkmal[] {
  if (!code) return [];
  const aus: Merkmal[] = [];
  if (/document\s*\.\s*(querySelector(All)?|getElement\w*)\s*\(/.test(code) && /\.\s*(innerText|textContent|value)\b/.test(code)) aus.push('dom_text');
  if (/document\s*\.\s*cookie/.test(code)) aus.push('cookie');
  if (/\bdataLayer\b|google_tag_manager/.test(code)) aus.push('datalayer');
  if (/\blocation\s*\.|document\s*\.\s*referrer/.test(code)) aus.push('url');
  if (/\b(localStorage|sessionStorage)\b/.test(code)) aus.push('speicher');
  if (/\bfetch\s*\(|XMLHttpRequest/.test(code)) aus.push('netz');
  return aus;
}

interface RohZeile {
  name: string;
  wert: string | null;
}
type RohFeld = { feld: string; wert: string | null } | { feld: string; zeilen: RohZeile[] };

const ZEILEN_NAMEN = ['name', 'parameter', 'key', 'fieldName', 'tagName'];

function zeilenLabel(map: GtmParameter[]): { key: string; label: string } | null {
  for (const key of ZEILEN_NAMEN) {
    const label = map.find((x) => x.key === key)?.value;
    if (label) return { key, label };
  }
  return null;
}

const blatt = (p: GtmParameter): boolean => !p.list && !p.map;

/** The lines of a table, list or map parameter (see the head of this file). Only leaves, so every value is a text. */
function zeilen(p: GtmParameter, vor: string, aus: RohZeile[]): void {
  const pfad = (teil: string) => (vor ? `${vor}.${teil}` : teil);
  if (p.list) {
    p.list.forEach((item, i) => {
      if (item.map) {
        const l = zeilenLabel(item.map);
        const rest = l ? item.map.filter((x) => x.key !== l.key) : item.map;
        if (l && rest.length === 1 && blatt(rest[0])) aus.push({ name: pfad(l.label), wert: rest[0].value ?? null });
        else for (const e of rest) zeilen(e, pfad(`${l?.label ?? i}.${e.key ?? ''}`), aus);
      } else if (item.list) zeilen(item, pfad(String(i)), aus);
      else aus.push({ name: pfad(String(i)), wert: item.value ?? null });
    });
    return;
  }
  if (p.map) {
    for (const e of p.map) zeilen(e, pfad(e.key ?? ''), aus);
    return;
  }
  aus.push({ name: vor, wert: p.value ?? null });
}

function felder(params: GtmParameter[], setze: (s: string) => string): RohFeld[] {
  const aus: RohFeld[] = [];
  for (const p of params) {
    if (!p.key) continue;
    if (p.list || p.map) {
      const z: RohZeile[] = [];
      zeilen(p, '', z);
      aus.push({ feld: p.key, zeilen: z.map((x) => ({ name: setze(x.name), wert: x.wert === null ? null : setze(x.wert) })) });
    } else aus.push({ feld: p.key, wert: p.value === undefined ? null : setze(p.value) });
  }
  return aus;
}

const STUFE: Record<Severity, string> = { critical: 'kritisch', warning: 'warnung', info: 'hinweis' };

/** Field path of a finding place (table[row]) in the form of this payload (table:row). */
const feldForm = (feld: string): string | null => (feld ? feld.replace(/\[([^\]]*)\]$/, ':$1') : null);

/** The findings of the fixed rules of this run: rule key, level, element and field. Ids only, no text. */
function regelbefunde(findings: readonly Finding[]) {
  const aus: { regel: string; stufe: string; element_art: string | null; element_id: string | null; feld: string | null }[] = [];
  for (const f of findings) {
    const regel = f.rule.toLowerCase().replace(/[^a-z0-9_.-]/g, '.');
    const stufe = STUFE[f.severity];
    if (f.stellen?.length) for (const s of f.stellen) aus.push({ regel, stufe, element_art: s.entity.kind, element_id: s.entity.id, feld: feldForm(s.feld) });
    else if (f.entities.length) for (const e of f.entities) aus.push({ regel, stufe, element_art: e.kind, element_id: e.id, feld: null });
    else aus.push({ regel, stufe, element_art: null, element_id: null, feld: null });
  }
  return aus;
}

export interface AufbauEingabe {
  /** Public id of the container (GTM-...). Without it nothing is built. */
  container: string | undefined;
  /** UI language: the answer comes in it. */
  sprache: string;
  /** The data Run QA ran on. */
  snap: Snapshot;
  /** Template names by tag type id (cvt_...). */
  templates: ReadonlyMap<string, string>;
  templateSignals?: ReadonlyMap<string, string>;
  /** What is really known about the state of the data; unknown is null, never guessed. */
  stand: { version: string | null; arbeitsbereich: string | null; geaendert: number | null };
  /** Visible findings of the fixed rules of this run. */
  findings: readonly Finding[];
}

const iso = (ms: number | null | undefined): string | null => (typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null);

/** The raw object bereinigeAufbau expects. Ids are already placeholders; code is still in it (the cleaning drops it). */
export function rohAufbau(e: AufbauEingabe, karte: PlatzhalterKarte, ohnePausierte = false): Record<string, unknown> {
  const setze = (s: string): string => karte.setze(s);
  const tags = Object.values(e.snap.tags).filter((t) => !(ohnePausierte && t.paused));
  return {
    container: e.container,
    fast_vorlagen: [...(e.templateSignals ?? [])].filter(([,signal]) => signal.startsWith('fast_')).map(([typ,signal]) => ({typ,signal})),
    // Server containers are recognised by their tag types (sgtm...), not by a name.
    art: Object.values(e.snap.tags).some((t) => t.type.startsWith('sgtm')) ? 'server' : 'web',
    sprache: e.sprache,
    stand: { version: e.stand.version, arbeitsbereich: e.stand.arbeitsbereich, geaendert: iso(e.stand.geaendert), gelesen: iso(e.snap.updatedAt) },
    tags: tags.map((t) => ({
      id: t.id,
      name: setze(t.name),
      typ: t.type,
      vorlage: e.templates.get(t.type) === undefined ? undefined : setze(e.templates.get(t.type)!),
      vorlagen_signal: t.type === 'html' ? vorlagenSignal(JSON.stringify(t.parameters)) : e.templateSignals?.get(t.type),
      pausiert: t.paused,
      // No consent block read for this tag: no status is sent, the cleaning writes "unbekannt".
      einwilligung: t.consent ? { status: t.consent.status, arten: t.consent.types } : {},
      ausloeser: t.firingTriggerIds,
      sperren: t.blockingTriggerIds,
      felder: felder(t.parameters, setze),
    })),
    trigger: Object.values(e.snap.triggers).map((t) => ({
      id: t.id,
      name: setze(t.name),
      typ: t.type,
      // All three condition groups of GTM in one list, each condition named by its group in the Tag Manager API v2 and
      // its place in it, from 1 (feld customEventFilter:1); a negated operator is written not_<operator>. A suggestion
      // addresses one part of it as <feld>:links, <feld>:operator or <feld>:rechts (Hub contract 14.12.2026).
      bedingungen: TRIGGER_GRUPPEN.flatMap((g) =>
        t.filters[g].map((c, i) => ({
          feld: `${g}:${i + 1}`,
          links: setze(c.left),
          operator: c.negate ? `not_${c.op}` : c.op,
          rechts: setze(c.right),
        })),
      ),
      felder: felder(t.parameters, setze),
    })),
    variablen: Object.values(e.snap.variables).map((v) => ({
      id: v.id,
      name: setze(v.name),
      typ: v.type,
      vorlage: e.templates.get(v.type) === undefined ? undefined : setze(e.templates.get(v.type)!),
      felder: felder(v.parameters, setze),
      merkmale: v.type === 'jsm' ? merkmaleAusCode(v.parameters.find((p) => p.key === 'javascript')?.value) : [],
    })),
    eingebaut: Object.keys(e.snap.builtIns ?? {}).map(setze),
    regelbefunde: regelbefunde(e.findings),
  };
}

/** The request body as the service worker sends it. */
export const koerper = (container: string, inhalt: string): string => JSON.stringify({ container, inhalt });
const bytes = (s: string): number => new TextEncoder().encode(s).length;

export type AufbauErgebnis =
  | {
      status: 'ok';
      /** The cleaned structure: what is sent, and what the check program compares against. */
      aufbau: Aufbau;
      /** Its JSON, the "inhalt" of the request. */
      json: string;
      /** Paused tags left out because of the size limit (0 = nothing left out). */
      gekuerzt: number;
      /** Placeholder map of this run. Memory of the content script only: never stored, never sent. */
      karte: PlatzhalterKarte;
    }
  | { status: 'zu_gross' }
  | { status: 'kein_container' };

/**
 * Builds and cleans the payload. Larger than the Hub's limit: the paused tags are left out first; still too large:
 * nothing is sent.
 */
export function baueAufbau(e: AufbauEingabe, maxBytes = MAX_BYTES, karte: PlatzhalterKarte = platzhalterKarte()): AufbauErgebnis {
  const voll = bereinigeAufbau(rohAufbau(e, karte));
  if (!voll) return { status: 'kein_container' };
  const json = JSON.stringify(voll);
  if (bytes(koerper(voll.container, json)) <= maxBytes) return { status: 'ok', aufbau: voll, json, gekuerzt: 0, karte };
  const pausiert = Object.values(e.snap.tags).filter((t) => t.paused).length;
  if (!pausiert) return { status: 'zu_gross' };
  const kurz = bereinigeAufbau(rohAufbau(e, karte, true));
  if (!kurz) return { status: 'kein_container' };
  const kurzJson = JSON.stringify(kurz);
  if (bytes(koerper(kurz.container, kurzJson)) > maxBytes) return { status: 'zu_gross' };
  return { status: 'ok', aufbau: kurz, json: kurzJson, gekuerzt: pausiert, karte };
}

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Fingerprint of the container state: sha256 of the cleaned JSON without the time it was read. */
export function abdruck(aufbau: Aufbau): Promise<string> {
  return sha256(JSON.stringify({ ...aufbau, stand: { ...aufbau.stand, gelesen: null } }));
}
