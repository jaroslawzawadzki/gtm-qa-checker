// Which field of a suggestion of Claude the extension can write, in the shape of the Tag Manager API v2 (decision
// Daniel 14.12.2026). Pure: no chrome.*, no DOM. The check program in the content script (which row gets a tick) and
// the write module in the service worker (src/background/kiSchreiben.ts) decide with this same code.
//
// Writable, and nothing else ("lieber weniger Felder sicher als alles unsicher"):
//  - element kinds tag and variable. Never a trigger: its conditions and most of its settings are not in the
//    parameter list of the API. Never a Custom HTML tag (type html), never a Custom JavaScript variable (type jsm).
//  - a simple parameter <key> of type template, or of type boolean (then only true or false);
//  - a table row <key>:<row name> of a list parameter: a map whose label entry (the first of name, parameter, key,
//    fieldName, tagName that has a value) is exactly the row name, with exactly one other entry, of type template;
//    exactly one such row in the table;
//  - never a field whose key or row name is code (html, javascript, js, code, script, customScript).
// Not writable: integer and reference parameters, rows with more than one value entry, plain lists, maps, nested
// tables, trigger conditions. The check program gives those the reason feld_nicht_schreibbar.
//
// The new value (as the content script resolved it, placeholders back to ids, only locally):
//  leer: empty text; auswahl: the token itself (true, false or a short word); variable: one {{Name}};
//  text: plain text up to 200 characters, no angle brackets, no variable braces, nothing that looks like code.
import { klassifiziere } from '../hub/ki-einschaetzung.mjs';
import type { ApiParam } from './vorschlaege';

/** Element kinds whose fields can be written. */
export const KI_ELEMENT_ARTEN: readonly string[] = ['tag', 'variable'];
/** Forms of the new value that can be written. Never code. */
export const KI_NEU_ARTEN: readonly string[] = ['auswahl', 'variable', 'text', 'leer'];

const CODE_TYP = /^(html|jsm)$/i;
const CODE_NAME = /^(html|javascript)$/i;
const ZEILEN_NAMEN = ['name', 'parameter', 'key', 'fieldName', 'tagName'];
const KEY = /^[A-Za-z0-9_]{1,80}$/;
const TOKEN = /^[A-Za-z][A-Za-z_]{0,39}$/;
const BEZUG = /^\{\{[^{}]{1,120}\}\}$/;
/** A placeholder of the run as a whole value (Property A, Ads-Konto B/1, Kennung C). */
export const PLATZHALTER_GANZ = /^(Property|Ads-Konto|Kennung) [A-Z]{1,2}(\/[0-9]{1,3})?$/;
/** A placeholder anywhere in a text. */
const PLATZHALTER_IRGENDWO = /\b(Property|Ads-Konto|Kennung) [A-Z]{1,2}\b/;
/** Measurement and ads ids in clear text (never in a Hub protocol). */
const KENNUNG = /\b(?:G|AW|GT|DC|UA|MC)-[A-Z0-9][A-Z0-9-]{3,}/;
const MAX_TEXT = 200;

/** A Custom HTML tag or a Custom JavaScript variable. */
export const istCodeTyp = (typ: string): boolean => CODE_TYP.test(typ);

/** Key and row name of a field form (split at the first colon). */
export function kiFeldTeile(feld: string): { key: string; zeile: string | null } {
  const i = feld.indexOf(':');
  return i < 0 ? { key: feld, zeile: null } : { key: feld.slice(0, i), zeile: feld.slice(i + 1) };
}

/** Does the field touch code (by the name of its key or its row)? */
export function istCodeFeld(feld: string): boolean {
  const t = kiFeldTeile(feld);
  return [t.key, ...(t.zeile === null ? [] : [t.zeile])].some((n) => CODE_NAME.test(n) || klassifiziere(n, 'x').art === 'code');
}

/** Is there a measurement or ads id in clear text in this text? */
export const enthaeltKennung = (text: string): boolean => KENNUNG.test(text);

/** Where the value of a writable field sits: index of the parameter, and for a row the row and its value entry. */
export interface KiStelle {
  param: number;
  zeile: number | null;
  eintrag: number | null;
}

function zeilenLabel(map: readonly ApiParam[]): { key: string; label: string } | null {
  for (const key of ZEILEN_NAMEN) {
    const label = map.find((x) => x.key === key)?.value;
    if (label) return { key, label };
  }
  return null;
}

const blatt = (p: ApiParam): boolean => !p.list && !p.map;

/** The place of a writable field in a parameter list, or null (not there, not exactly once, or not writable). */
export function kiStelle(params: readonly ApiParam[] | undefined, feld: string): KiStelle | null {
  const t = kiFeldTeile(feld);
  if (!KEY.test(t.key) || istCodeFeld(feld)) return null;
  const treffer = (params ?? []).map((p, i) => ({ p, i })).filter((x) => x.p.key === t.key);
  if (treffer.length !== 1) return null;
  const { p, i } = treffer[0];
  if (t.zeile === null) return blatt(p) && (p.type === 'template' || p.type === 'boolean') ? { param: i, zeile: null, eintrag: null } : null;
  if (p.type !== 'list' || !p.list || !t.zeile) return null;
  const zeilen: (KiStelle | null)[] = [];
  p.list.forEach((item, z) => {
    if (!item.map) return;
    const l = zeilenLabel(item.map);
    if (!l || l.label !== t.zeile) return;
    const rest = item.map.map((e, j) => ({ e, j })).filter((x) => x.e.key !== l.key);
    // A row with that name that cannot be written still counts: then the name is not unique enough to write.
    zeilen.push(rest.length === 1 && blatt(rest[0].e) && rest[0].e.type === 'template' ? { param: i, zeile: z, eintrag: rest[0].j } : null);
  });
  return zeilen.length === 1 ? zeilen[0] : null;
}

function blattVon(params: readonly ApiParam[], s: KiStelle): ApiParam {
  const p = params[s.param];
  return s.zeile === null ? p : p.list![s.zeile].map![s.eintrag!];
}

/** The current value at a place (a missing value is empty). */
export const kiWert = (params: readonly ApiParam[], s: KiStelle): string => blattVon(params, s).value ?? '';
/** The parameter type at a place (template or boolean). */
export const kiTyp = (params: readonly ApiParam[], s: KiStelle): string => blattVon(params, s).type ?? '';

/** A deep copy of the parameter list with exactly the one value changed. */
export function kiSetzen(params: readonly ApiParam[], s: KiStelle, wert: string): ApiParam[] {
  const out = JSON.parse(JSON.stringify(params)) as ApiParam[];
  blattVon(out, s).value = wert;
  return out;
}

/**
 * Does the real new value fit its form and the parameter type? It never contains angle brackets or code; a boolean
 * takes only true or false. For text the content script has resolved a whole placeholder to its id.
 */
export function kiWertPasst(typ: string, neu: { art: string; wert: string | null }, roh: string): boolean {
  if (typeof roh !== 'string' || /[<>]/.test(roh) || klassifiziere('', roh).art === 'code') return false;
  if (typ === 'boolean' && !(neu.art === 'auswahl' && (roh === 'true' || roh === 'false'))) return false;
  if (neu.art === 'leer') return roh === '';
  if (neu.art === 'auswahl') return roh === neu.wert && (roh === 'true' || roh === 'false' || TOKEN.test(roh));
  if (neu.art === 'variable') return BEZUG.test(roh);
  if (neu.art === 'text') {
    const w = typeof neu.wert === 'string' ? neu.wert : '';
    if (!roh.trim() || roh.includes('{{') || roh.length > MAX_TEXT) return false;
    // Only a whole placeholder becomes something else (its id); any other text is written as it was suggested.
    return PLATZHALTER_GANZ.test(w.trim()) ? enthaeltKennung(roh) : roh === w && !PLATZHALTER_IRGENDWO.test(w);
  }
  return false;
}

/**
 * Exactly one parameter changed between two elements, nothing else: every other top-level property and every other
 * parameter is equal, and the parameter with this key differs.
 */
export function nurEinParameter(vorher: Record<string, unknown>, nachher: Record<string, unknown>, key: string): boolean {
  for (const k of new Set([...Object.keys(vorher), ...Object.keys(nachher)])) {
    if (k === 'parameter') continue;
    if (JSON.stringify(vorher[k]) !== JSON.stringify(nachher[k])) return false;
  }
  const liste = (x: unknown): ApiParam[] => (Array.isArray(x) ? (x as ApiParam[]) : []);
  const a = new Map(liste(vorher.parameter).map((p) => [p.key ?? '', JSON.stringify(p)]));
  const b = new Map(liste(nachher.parameter).map((p) => [p.key ?? '', JSON.stringify(p)]));
  if (a.size !== liste(vorher.parameter).length || b.size !== liste(nachher.parameter).length) return false;
  const anders = [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));
  return anders.length === 1 && anders[0] === key;
}
