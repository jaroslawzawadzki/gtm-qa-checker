// Which field of a suggestion of Claude the extension can write, in the shape of the Tag Manager API v2 (decision
// Daniel 14.12.2026). Pure: no chrome.*, no DOM. The check program in the content script (which row gets a tick) and
// the write module in the service worker (src/background/kiSchreiben.ts) decide with this same code.
//
// Writable, and nothing else ("lieber weniger Felder sicher als alles unsicher"):
//  - element kinds tag, trigger and variable (correction Daniel 14.12.2026: triggers too, fields of existing triggers
//    only, nothing created, nothing deleted). Never a Custom HTML tag (type html), never a Custom JavaScript variable
//    (type jsm).
//  - tag and variable: a simple parameter <key> of type template, or of type boolean (then only true or false);
//  - tag and variable: a table row <key>:<row name> of a list parameter: a map whose label entry (the first of name,
//    parameter, key, fieldName, tagName that has a value) is exactly the row name, with exactly one other entry, of
//    type template; exactly one such row in the table;
//  - trigger, a condition part <gruppe>:<n>:<teil> (Hub contract, triggerFeldFehler in src/hub/ki-einschaetzung.mjs):
//    trigger[gruppe][n-1] = { type: <operator>, parameter: [arg0, arg1, optional negate] } in the API v2. links is
//    arg0 (only a variable), rechts is arg1, operator is type plus negate (not_<operator> = negate true). The condition
//    must carry exactly arg0 and arg1 of type template and at most one negate of type boolean, nothing else;
//  - trigger, a setting <key>: exactly once in the real trigger as a parameter of type template or boolean, either an
//    entry of its list parameter or a top-level field of TRIGGER_OBERSTE. Never name, type, a group name alone,
//    uniqueTriggerId, never a new or a deleted condition;
//  - never a field whose key or row name is code (html, javascript, js, code, script, customScript);
//  - tag, moving a trigger (0.9.3, Hub contract 2026-12-15c): field ausloeser:<n> (firingTriggerId) or sperren:<n>
//    (blockingTriggerId), new value of art trigger. <n> is in that list exactly once; exactly that one entry becomes the
//    new trigger number, which must not be in the list yet; every other field of the tag stays (kiAusloeserOrt). To
//    the Hub the element carries betroffene_tags (the tag itself), tags_am_alten and tags_am_neuen (kiElementUmstellen).
// Not writable: integer and reference parameters, rows with more than one value entry, plain lists, maps, nested
// tables, a condition with more parameters (ignore_case) or with an operator not in TRIGGER_OPERATOREN (no part of it).
// The check program gives those the reason feld_nicht_schreibbar.
//
// The new value (as the content script resolved it, placeholders back to ids, only locally):
//  leer: empty text; auswahl: the token itself (true, false or a short word); variable: one {{Name}};
//  text: plain text up to 200 characters, no angle brackets, no variable braces, nothing that looks like code.
import { klassifiziere, MUSTER_AUSLOESER, MUSTER_BEDINGUNG_TEIL, TRIGGER_OPERATOREN, triggerFeldFehler } from '../hub/ki-einschaetzung.mjs';
import type { ApiParam } from './vorschlaege';

/** Element kinds whose fields can be written. */
export const KI_ELEMENT_ARTEN: readonly string[] = ['tag', 'trigger', 'variable'];
/** Top-level fields of an API v2 trigger that a suggestion may change (each a parameter of type template or boolean). */
export const TRIGGER_OBERSTE: readonly string[] = [
  'waitForTags',
  'checkValidation',
  'waitForTagsTimeout',
  'eventName',
  'interval',
  'limit',
  'selector',
  'intervalSeconds',
  'maxTimerLengthSeconds',
  'visibilitySelector',
  'visiblePercentageMin',
  'visiblePercentageMax',
  'continuousTimeMinMilliseconds',
  'totalTimeMinMilliseconds',
];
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

/**
 * Limits of the Hub contract 14s for a trigger: at most 100 entries in betroffene_tags, and the whole element at most
 * 2000 bytes (CHECK of the column element). Over the count: no tick (reason zu_viele_betroffene_tags).
 */
export const KI_BETROFFEN_MAX = 100;
export const KI_ELEMENT_MAX_BYTES = 2000;

/**
 * The element as it goes to the Hub. A trigger carries the list of its tags with names; when that does not fit into
 * the 2000 bytes, with ids only (the names are only a help for reading, the ids are the list). null: over 100 tags,
 * or not even the ids fit. Then nothing is written.
 */
export function kiElementFuerHub<E extends Record<string, unknown>>(element: E, betroffen: readonly { id: string; name: string }[] | null): (E & { betroffene_tags?: { id: string; name?: string }[] }) | null {
  const passt = (x: unknown): boolean => new TextEncoder().encode(JSON.stringify(x)).length <= KI_ELEMENT_MAX_BYTES;
  if (betroffen === null) return passt(element) ? element : null;
  if (betroffen.length > KI_BETROFFEN_MAX) return null;
  const mitNamen = { ...element, betroffene_tags: betroffen.map((t) => ({ id: t.id, name: t.name })) };
  if (passt(mitNamen)) return mitNamen;
  const nurIds = { ...element, betroffene_tags: betroffen.map((t) => ({ id: t.id })) };
  return passt(nurIds) ? nurIds : null;
}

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
  // A trigger number (moving a trigger of a tag) only at that place, and that place only takes a trigger number.
  if (typ === 'trigger' || neu.art === 'trigger') return typ === 'trigger' && neu.art === 'trigger' && roh === neu.wert && TRIGGER_NUMMER.test(roh);
  if (typ === 'boolean' && !(neu.art === 'auswahl' && (roh === 'true' || roh === 'false'))) return false;
  // Trigger condition: the operator only from the list of the API v2 (not_ = negated), links only a variable.
  if (typ === 'operator' && !(neu.art === 'auswahl' && TRIGGER_OPERATOREN.includes(roh.replace(/^not_/, '')))) return false;
  if (typ === 'bezug' && neu.art !== 'variable') return false;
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

type Obj = Record<string, unknown>;
const istObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
interface ApiBedingung {
  type: string;
  parameter: ApiParam[];
}

/** Where a writable field of a trigger sits in the API v2 trigger. */
export type KiTriggerStelle =
  | { art: 'bedingung'; gruppe: string; index: number; teil: 'links' | 'operator' | 'rechts' }
  | { art: 'parameter'; param: number }
  | { art: 'oberste'; key: string };

/**
 * Is this field form allowed for a trigger at all? The Hub's triggerFeldFehler (never name, type or a group alone; an
 * operator from the list; links only a variable) and, on top, never uniqueTriggerId. The reason, or null.
 */
export function kiTriggerFeldFehler(feld: string, neu: { art: string; wert: string | null }): string | null {
  if (typeof feld !== 'string') return 'Feld eines Triggers';
  return feld === 'uniqueTriggerId' ? 'Feld eines Triggers' : triggerFeldFehler(feld, neu);
}

/** A parameter of type template or boolean without a list or a map. */
const blattParam = (p: unknown): p is ApiParam => istObj(p) && !p.list && !p.map && (p.type === 'template' || p.type === 'boolean');

/** A condition with exactly arg0 and arg1 (template) and at most one negate (boolean), nothing else. */
function bedingungOk(c: unknown): c is ApiBedingung {
  if (!istObj(c) || typeof c.type !== 'string' || !Array.isArray(c.parameter)) return false;
  const ps = c.parameter as unknown[];
  const zahl = (k: string) => ps.filter((p) => istObj(p) && p.key === k).length;
  if (zahl('arg0') !== 1 || zahl('arg1') !== 1 || zahl('negate') > 1) return false;
  return ps.every((p) => istObj(p) && !p.list && !p.map && (p.key === 'negate' ? p.type === 'boolean' : (p.key === 'arg0' || p.key === 'arg1') && p.type === 'template'));
}

const bedingungVon = (tr: Obj, s: Extract<KiTriggerStelle, { art: 'bedingung' }>): ApiBedingung => (tr[s.gruppe] as ApiBedingung[])[s.index];
const argKey = (teil: string): string => (teil === 'links' ? 'arg0' : 'arg1');

/**
 * The place of a writable field in a real API v2 trigger, or null (not there, not exactly once, or not writable). The
 * field form and the form of the new value are checked with the Hub's own triggerFeldFehler first.
 */
export function kiTriggerStelle(tr: Obj, feld: string, neu: { art: string; wert: string | null }): KiTriggerStelle | null {
  if (!istObj(tr) || kiTriggerFeldFehler(feld, neu) !== null || istCodeFeld(feld)) return null;
  const b = MUSTER_BEDINGUNG_TEIL.exec(feld);
  if (b) {
    const gruppe = tr[b[1]];
    const index = Number(b[2]) - 1;
    if (!Array.isArray(gruppe) || !bedingungOk(gruppe[index])) return null;
    // A condition with an operator the extension does not know is not touched at all.
    if (!TRIGGER_OPERATOREN.includes((gruppe[index] as ApiBedingung).type)) return null;
    return { art: 'bedingung', gruppe: b[1], index, teil: b[3] as 'links' | 'operator' | 'rechts' };
  }
  // A setting: a plain key, never a top-level property outside the allowed list.
  if (!KEY.test(feld)) return null;
  if (Object.prototype.hasOwnProperty.call(tr, feld) && !TRIGGER_OBERSTE.includes(feld)) return null;
  const liste = Array.isArray(tr.parameter) ? (tr.parameter as unknown[]) : [];
  const treffer = liste.map((p, i) => ({ p, i })).filter((x) => istObj(x.p) && x.p.key === feld);
  const oben = TRIGGER_OBERSTE.includes(feld) && tr[feld] !== undefined;
  if (treffer.length + (oben ? 1 : 0) !== 1) return null;
  if (oben) return blattParam(tr[feld]) ? { art: 'oberste', key: feld } : null;
  return blattParam(treffer[0].p) ? { art: 'parameter', param: treffer[0].i } : null;
}

function triggerParam(tr: Obj, s: Exclude<KiTriggerStelle, { art: 'bedingung' }>): ApiParam {
  return s.art === 'oberste' ? (tr[s.key] as ApiParam) : (tr.parameter as ApiParam[])[s.param];
}

/** The current value at a place of a trigger; an operator as not_<type> when negate is true. */
export function kiTriggerWert(tr: Obj, s: KiTriggerStelle): string {
  if (s.art !== 'bedingung') return triggerParam(tr, s).value ?? '';
  const c = bedingungVon(tr, s);
  if (s.teil === 'operator') return (c.parameter.find((p) => p.key === 'negate')?.value === 'true' ? 'not_' : '') + c.type;
  return c.parameter.find((p) => p.key === argKey(s.teil))?.value ?? '';
}

/** The type the new value must fit: operator, bezug (links: only a variable), template or boolean. */
export function kiTriggerTyp(tr: Obj, s: KiTriggerStelle): string {
  if (s.art !== 'bedingung') return triggerParam(tr, s).type ?? '';
  return s.teil === 'operator' ? 'operator' : s.teil === 'links' ? 'bezug' : 'template';
}

/** A deep copy of the trigger with exactly this one place changed. An operator sets type and negate. */
export function kiTriggerSetzen(tr: Obj, s: KiTriggerStelle, wert: string): Obj {
  const out = JSON.parse(JSON.stringify(tr)) as Obj;
  if (s.art !== 'bedingung') {
    triggerParam(out, s).value = wert;
    return out;
  }
  const c = bedingungVon(out, s);
  if (s.teil === 'operator') {
    const verneint = wert.startsWith('not_');
    c.type = verneint ? wert.slice(4) : wert;
    const n = c.parameter.find((p) => p.key === 'negate');
    if (n) n.value = String(verneint);
    else if (verneint) c.parameter.push({ type: 'boolean', key: 'negate', value: 'true' });
  } else c.parameter.find((p) => p.key === argKey(s.teil))!.value = wert;
  return out;
}

const STELLE = '__KI_STELLE__';

/** The trigger as JSON with the one place blanked out (an operator: type and negate), or null without that place. */
function maskiert(tr: unknown, s: KiTriggerStelle): string | null {
  if (!istObj(tr)) return null;
  const x = JSON.parse(JSON.stringify(tr)) as Obj;
  if (s.art === 'bedingung') {
    const g = x[s.gruppe];
    const c = Array.isArray(g) ? g[s.index] : undefined;
    if (!istObj(c) || !Array.isArray(c.parameter)) return null;
    if (s.teil === 'operator') {
      c.type = STELLE;
      c.parameter = (c.parameter as unknown[]).filter((p) => !(istObj(p) && p.key === 'negate'));
    } else {
      const p = (c.parameter as unknown[]).find((q) => istObj(q) && q.key === argKey(s.teil));
      if (!istObj(p)) return null;
      p.value = STELLE;
    }
  } else {
    const p = s.art === 'oberste' ? x[s.key] : Array.isArray(x.parameter) ? x.parameter[s.param] : undefined;
    if (!istObj(p)) return null;
    p.value = STELLE;
  }
  return JSON.stringify(x);
}

/**
 * Exactly this one place of the trigger changed, nothing else: every other top-level property, every other condition
 * of every group and, in this condition, everything but arg0 (links), arg1 (rechts) or type and negate (operator).
 */
export function nurEineTriggerStelle(vorher: Obj, nachher: Obj, s: KiTriggerStelle): boolean {
  const a = maskiert(vorher, s);
  return a !== null && a === maskiert(nachher, s) && kiTriggerWert(vorher, s) !== kiTriggerWert(nachher, s);
}

/** A writable field of an element in the API v2: its value, the type the new value must fit, the change, the check. */
export interface KiOrt {
  wert: string;
  typ: string;
  /** A deep copy of the element with exactly this one value changed. */
  setze(wert: string): Obj;
  /** Is this the only change between the element and nachher? */
  nurEins(nachher: Obj): boolean;
}

/** A trigger number as the API v2 writes it in firingTriggerId / blockingTriggerId. */
const TRIGGER_NUMMER = /^[0-9]{1,12}$/;

/**
 * Moving a trigger of a tag (Hub contract 2026-12-15c, field ausloeser:<n> or sperren:<n>): the place is the one entry
 * <n> in firingTriggerId (ausloeser) or blockingTriggerId (sperren) of the real API v2 tag. null: the list is missing,
 * holds something else than trigger numbers, or holds <n> not exactly once. The value is the trigger number; setze
 * swaps exactly that entry; nurEins accepts only that one entry swapped, nothing else in the tag.
 */
export function kiAusloeserOrt(el: Obj, feld: string): KiOrt | null {
  const m = MUSTER_AUSLOESER.exec(feld);
  if (!m) return null;
  const key = m[1] === 'sperren' ? 'blockingTriggerId' : 'firingTriggerId';
  const liste = el[key];
  if (!Array.isArray(liste) || !liste.every((x) => typeof x === 'string' && TRIGGER_NUMMER.test(x))) return null;
  const stellen = liste.map((x, i) => (x === m[2] ? i : -1)).filter((i) => i >= 0);
  if (stellen.length !== 1) return null;
  const i = stellen[0];
  return {
    wert: m[2],
    typ: 'trigger',
    setze: (w) => {
      const out = JSON.parse(JSON.stringify(el)) as Obj;
      (out[key] as string[])[i] = w;
      return out;
    },
    nurEins: (n) => {
      if (!istObj(n)) return false;
      for (const k of new Set([...Object.keys(el), ...Object.keys(n)])) if (k !== key && JSON.stringify(el[k]) !== JSON.stringify(n[k])) return false;
      const b = n[key];
      if (!Array.isArray(b) || b.length !== liste.length) return false;
      const anders = b.map((x, j) => (x === liste[j] ? -1 : j)).filter((j) => j >= 0);
      // The new number is a trigger number, and it is in the list only once (no trigger twice at the tag).
      return anders.length === 1 && anders[0] === i && typeof b[i] === 'string' && TRIGGER_NUMMER.test(b[i]) && b.filter((x) => x === b[i]).length === 1;
    },
  };
}

/**
 * The element of a tag whose trigger moves, as it goes to the Hub (contract 2026-12-15c): betroffene_tags is exactly
 * the tag, tags_am_alten and tags_am_neuen the tags at the old and at the new trigger. With names; when that does not
 * fit into the 2000 bytes, with ids only. null: over KI_BETROFFEN_MAX in a list, or not even the ids fit.
 */
export function kiElementUmstellen<E extends Record<string, unknown>>(
  element: E,
  tag: { id: string; name: string },
  amAlten: readonly { id: string; name: string }[],
  amNeuen: readonly { id: string; name: string }[],
): (E & { betroffene_tags: { id: string; name?: string }[]; tags_am_alten: { id: string; name?: string }[]; tags_am_neuen: { id: string; name?: string }[] }) | null {
  const passt = (x: unknown): boolean => new TextEncoder().encode(JSON.stringify(x)).length <= KI_ELEMENT_MAX_BYTES;
  if (amAlten.length > KI_BETROFFEN_MAX || amNeuen.length > KI_BETROFFEN_MAX) return null;
  const form = (l: readonly { id: string; name: string }[], namen: boolean) => l.map((t) => (namen ? { id: t.id, name: t.name } : { id: t.id }));
  for (const namen of [true, false]) {
    const x = { ...element, betroffene_tags: form([tag], namen), tags_am_alten: form(amAlten, namen), tags_am_neuen: form(amNeuen, namen) };
    if (passt(x)) return x;
  }
  return null;
}

/** The writable place of a field in a real API v2 element (tag, trigger or variable), or null. */
export function kiOrt(art: string, el: unknown, feld: string, neu: { art: string; wert: string | null }): KiOrt | null {
  if (!istObj(el)) return null;
  // A trigger of a tag moves: its own place (one entry of firingTriggerId or blockingTriggerId), only at a tag.
  if (MUSTER_AUSLOESER.test(feld)) return art === 'tag' && neu.art === 'trigger' ? kiAusloeserOrt(el, feld) : null;
  if (art === 'trigger') {
    const s = kiTriggerStelle(el, feld, neu);
    if (!s) return null;
    return { wert: kiTriggerWert(el, s), typ: kiTriggerTyp(el, s), setze: (w) => kiTriggerSetzen(el, s, w), nurEins: (n) => nurEineTriggerStelle(el, n, s) };
  }
  if (art !== 'tag' && art !== 'variable') return null;
  const params = (Array.isArray(el.parameter) ? el.parameter : []) as ApiParam[];
  const s = kiStelle(params, feld);
  if (!s) return null;
  return {
    wert: kiWert(params, s),
    typ: kiTyp(params, s),
    setze: (w) => ({ ...(JSON.parse(JSON.stringify(el)) as Obj), parameter: kiSetzen(params, s, w) }),
    nurEins: (n) => nurEinParameter(el, n, kiFeldTeile(feld).key),
  };
}
