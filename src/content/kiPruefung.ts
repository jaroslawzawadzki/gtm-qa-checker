// Check program before any tick on a suggestion of Claude (decision Daniel 2026-12-14).
// Pure: no chrome.*, no DOM. A tick is possible only if every rule below holds, checked against the CURRENT workspace
// data of the extension (its cleaned structure, built with the placeholder map of the run), never against the model's
// word. A suggestion that fails is shown as "braucht Entscheidung" with the first reason of the list.
//
// Form of a field: <parameter key> for a simple parameter, <parameter key>:<row name> for a row of a table, list or
// map parameter (src/llm/aufbau.ts describes the row names). The split is at the first colon.
//
// Writing suggestions of Claude (Go Daniel 14.12.2026): only a row this program allows can be ticked, never pre-ticked.
// The last structural check asks the write path whether it can write this field and value at all (src/shared/kiFeld.ts
// through PruefKontext.schreibweg); a field it cannot write gets feld_nicht_schreibbar and no tick.
//
// Triggers (correction Daniel 14.12.2026): the same rules, and two more. The field is a condition part
// <gruppe>:<n>:<teil> (old value against links, operator with not_, or rechts of the condition with that feld in the
// structure) or a setting under felder; the Hub's triggerFeldFehler (through kiTriggerFeldFehler, which also refuses
// uniqueTriggerId) decides which forms are allowed at all. And a
// trigger acts on every tag that uses it: a tick only when the list of those tags is known (PruefKontext.betroffen,
// reason betroffene_tags_fehlen). An empty list is known; a list nobody can tell is not.
//
// Several steps (Daniel 15.12.2026, Zielzustand): a suggestion is a list of steps, at most one variable_anlegen and then
// only as step 1, then changes of fields. Every change step runs through the check above on its own (KiEinzel, kennung
// <v>/<n>); a {{Name}} of the variable the suggestion creates counts as existing for the later steps. The variable to
// create runs through the Hub's anlageFehler (type, prefix, fields, never code) and must not exist yet. The suggestion
// can be accepted only when every step holds; the reason is the one of the first step that fails.
//
// 0.9.3 (Daniel 15.12.2026, Hub contract 2026-12-15c): moving a trigger of a tag (field ausloeser:<n> or sperren:<n>,
// values of art trigger) has its own check, gruendeAusloeser: only at a tag that is no Custom HTML, the old number is
// the number of the field and still in that list of the tag, the new number another trigger of this container not yet
// in that list (else trigger_fehlt), and the tags at BOTH triggers known (betroffene_tags_fehlen, at most 100 each).
// A suggestion with a step this version does not know (answer read with unbekanntSperren) is shown and never accepted:
// reason schritt_unbekannt, every other card stays usable.
import {
  anlageFehler,
  tagAnlageFehler,
  triggerAnlageFehler,
  klassifiziere,
  MUSTER_BEDINGUNG_TEIL,
  NEU_ARTEN,
  type Aufbau,
  type AufbauFeld,
  type AufbauTrigger,
  type KiAenderung,
  type KiSchrittAnlegen,
  type KiVorschlag,
  type Klasse,
} from '../hub/ki-einschaetzung.mjs';
import { MUSTER_AUSLOESER } from '../hub/ki-einschaetzung.mjs';
import { KI_BETROFFEN_MAX, kiTriggerFeldFehler } from '../shared/kiFeld';
import type { VorschlaegeAntwort } from '../shared/vorschlaege';
import type { VorschlagKarte } from './vorschlagAnzeige';

/**
 * The AI write switch: on only when the Hub answer that loaded the rule suggestions is fresh (not a remembered one) and
 * carries ki_schreiben exactly true (extension_schreiben AND extension_ki_schreiben), and writing is set up in this
 * build (OAuth client id present). A Hub without the field means off.
 */
export function kiSchreibenAn(lese: { antwort: VorschlaegeAntwort; fresh: boolean } | null | undefined, eingerichtet: boolean): boolean {
  return eingerichtet === true && lese?.fresh === true && lese.antwort.ki_schreiben === true;
}

/** One change step of a suggestion of Claude, with its own kennung <suggestion>/<step from 1> (Hub protocol). */
export type KiEinzel = KiAenderung & { kennung: string };

/** The change steps of a suggestion, each with its kennung; the step number counts every step (also the creation). */
export function kiEinzelne(v: KiVorschlag): KiEinzel[] {
  const aus: KiEinzel[] = [];
  v.schritte.forEach((s, i) => {
    if (s.art === 'aendern') aus.push({ kennung: `${v.kennung}/${i + 1}`, element_art: s.element_art, element_id: s.element_id, feld: s.feld, alt: s.alt, neu: s.neu });
  });
  return aus;
}

/** The variable a suggestion creates (step 1), or null. */
export function kiAnlage(v: KiVorschlag): KiSchrittAnlegen | null {
  const s = v.schritte.find((x) => x.art === 'variable_anlegen');
  return s && s.art === 'variable_anlegen' ? s : null;
}

/**
 * The suggestions to write after the confirmation, in the order shown: only rows the person ticked AND the check
 * program still allows. Nothing counts that was not ticked by hand (nothing is pre-ticked).
 */
export function kiGewaehlte<T extends { kennung: string }>(vorschlaege: readonly T[], auswahl: ReadonlySet<string>, pruefung: (v: T) => Pruefung): T[] {
  return vorschlaege.filter((v) => auswahl.has(v.kennung) && pruefung(v).haken === true);
}

/** Why a suggestion cannot be ticked, most specific first (the order of this list is the order shown). */
export const GRUENDE = [
  'schritt_unbekannt',
  'kein_arbeitsbereich',
  'anlage_nicht_zuerst',
  'anlage_typ',
  'name_praefix',
  'anlage_feld',
  'name_vergeben',
  'ec_ohne_nutzerdaten',
  'schritt_doppelt',
  'element_fehlt',
  'html_tag',
  'js_variable',
  'code_feld',
  'feld_fehlt',
  'code_wert',
  'alt_passt_nicht',
  'neu_art',
  'variable_fehlt',
  'auswahl_form',
  'text_zeichen',
  'text_code',
  'text_laenge',
  'platzhalter_unbekannt',
  'leer_form',
  'feld_nicht_schreibbar',
  'wert_nicht_schreibbar',
  'trigger_fehlt',
  'betroffene_tags_fehlen',
  'zu_viele_betroffene_tags',
  'schalter_aus',
] as const;
export type Grund = (typeof GRUENDE)[number];

export interface PruefKontext {
  /** Cleaned structure of the data the extension holds NOW (same placeholder map as the request). */
  aufbau: Aufbau;
  /** The data is a workspace (a version cannot be changed). */
  arbeitsbereich: boolean;
  /** The built-in variables of the container were read. false: nobody can say whether a built-in exists. */
  eingebautBekannt: boolean;
  /** Is this placeholder (Property A, ...) known to the map of the run? */
  kennt: (platzhalter: string) => boolean;
  /** The AI write switch (kiSchreibenAn()). */
  schreibenAn: boolean;
  elementAnlegen?: boolean;
  ereignisse?: string[];
  /**
   * Can the write path write this field with this value (src/content/kiUmsetzen.ts, kiAufloesen)? null = yes, else the
   * reason. Missing: nothing can be written.
   */
  schreibweg?: (v: KiEinzel, neue: readonly string[]) => 'feld_nicht_schreibbar' | 'wert_nicht_schreibbar' | null;
  /**
   * The website result shows user data in the data layer (Enhanced Conversions may be a suggestion). The Hub does not
   * measure it today: null, so a user-provided-data variable or a suggestion for Enhanced Conversions gets no Accept.
   */
  nutzerdaten?: boolean | null;
  /** Names of the variables the suggestion creates in an earlier step: a {{Name}} of these counts as existing. */
  neueVariablen?: readonly string[];
  /**
   * The tags that use a trigger (src/content/kiUmsetzen.ts, betroffeneTags), or null when that is not known. Missing:
   * not known for any trigger, so no trigger suggestion gets a tick.
   */
  betroffen?: (triggerId: string) => readonly unknown[] | null;
  /**
   * The suggestions the answer locked because a step is unknown to this version (KiAntwort.gesperrt, 0.9.3): kennung ->
   * number of the unknown step (from 1). Shown, never accepted.
   */
  gesperrt?: ReadonlyMap<string, number>;
}

export type Pruefung = { haken: true } | { haken: false; grund: Grund; gruende: Grund[] };

// With a number after the slash: an id with a suffix (Ads-Konto A/1 is one conversion label of that account).
const PLATZHALTER = /^(Property|Ads-Konto|Kennung) [A-Z]{1,2}(\/[0-9]{1,3})?$/;
const BEZUG = /^\{\{[^{}]{1,120}\}\}$/;
const TOKEN = /^[A-Za-z][A-Za-z_]{0,39}$/;
const MAX_TEXT = 200;

/** A field name the shared cleaning treats as code (html, javascript, ...), asked from the shared function itself. */
const codeFeld = (name: string): boolean => klassifiziere(name, 'x').art === 'code';
/** A text the shared cleaning treats as code. */
const codeText = (text: string): boolean => klassifiziere('', text).art === 'code';

function element(aufbau: Aufbau, art: string, id: string): { typ: string; felder: AufbauFeld[]; bedingungen?: AufbauTrigger['bedingungen'] } | null {
  const liste = art === 'tag' ? aufbau.tags : art === 'trigger' ? aufbau.trigger : art === 'variable' ? aufbau.variablen : [];
  return liste.find((e) => e.id === id) ?? null;
}

/**
 * The current classified value of a condition part <gruppe>:<n>:<teil> of a trigger, or null (no condition with that
 * feld, or not exactly one). The operator as a choice, negated as not_<operator>, exactly as the structure writes it.
 */
export function bedingungJetzt(bedingungen: AufbauTrigger['bedingungen'] | undefined, form: string): Klasse | null {
  const b = MUSTER_BEDINGUNG_TEIL.exec(form);
  if (!b) return null;
  const treffer = (bedingungen ?? []).filter((x) => x.feld === `${b[1]}:${b[2]}`);
  if (treffer.length !== 1) return null;
  const c = treffer[0];
  return b[3] === 'links' ? c.links : b[3] === 'rechts' ? c.rechts : { art: 'auswahl', wert: c.operator };
}

/** The parts of a field form: parameter key and, for a row, its name. */
export function feldTeile(feld: string): { feld: string; zeile: string | null } {
  const i = feld.indexOf(':');
  return i < 0 ? { feld, zeile: null } : { feld: feld.slice(0, i), zeile: feld.slice(i + 1) };
}

/** The current classified value of a field of an element, or null (the field is not there, or not exactly once). */
export function feldJetzt(felder: readonly AufbauFeld[], form: string): Klasse | null {
  const t = feldTeile(form);
  const treffer = felder.filter((f) => f.feld === t.feld);
  if (treffer.length !== 1) return null;
  const f = treffer[0];
  if (t.zeile === null) return f.zeilen ? null : f;
  const zeilen = (f.zeilen ?? []).filter((z) => z.name === t.zeile);
  return zeilen.length === 1 ? zeilen[0] : null;
}

/** Does this {{Name}} exist exactly once in the container (user-defined, or a built-in that is switched on)? */
function variableDa(k: PruefKontext, bezug: string): boolean {
  const namen = [...k.aufbau.variablen.map((v) => v.name), ...(k.eingebautBekannt ? k.aufbau.eingebaut : []), ...(k.neueVariablen ?? [])];
  return namen.filter((n) => `{{${n}}}` === bezug).length === 1;
}

/**
 * Moving the firing trigger or the exception of a tag (Hub contract 2026-12-15c: field ausloeser:<n> / sperren:<n> of a
 * tag, old and new of art trigger; Daniel 15.12.2026 "mit derselben Pruefung wie bei Trigger-Aenderungen, betroffene
 * Tags sichtbar"). Every reason, in the order of GRUENDE:
 *  - only at a tag that exists, never Custom HTML; the data must be a workspace;
 *  - the old trigger is still on the tag in that list (firing or exception), and old is exactly the number of the field;
 *  - the new trigger exists, is another one and is not in that list of the tag yet;
 *  - the tags at the old and at the new trigger are known (a known empty list counts), each at most KI_BETROFFEN_MAX;
 *  - the write path can write it, and the AI write switch is on.
 */
// Written in its own words on purpose: a line copied from gruendeVon would double the anchor of its counter-checks
// (ki-haken-*), and the counter-check would then hit this function instead of the one it guards.
export function gruendeAusloeser(v: KiEinzel, k: PruefKontext): Grund[] {
  const gruende: Grund[] = [];
  const m = MUSTER_AUSLOESER.exec(v.feld)!;
  if (k.arbeitsbereich !== true) gruende.push('kein_arbeitsbereich');
  const tag = v.element_art === 'tag' ? k.aufbau.tags.find((t) => t.id === v.element_id) ?? null : null;
  if (v.element_art !== 'tag') gruende.push('feld_nicht_schreibbar');
  else if (!tag) gruende.push('element_fehlt');
  else if (tag.typ === 'html') gruende.push('html_tag');
  const liste = tag ? (m[1] === 'sperren' ? tag.sperren : tag.ausloeser) : [];
  // The old trigger: the number of the field, and still in that list of the tag.
  if (v.alt.art !== 'trigger' || v.alt.wert !== m[2]) gruende.push('alt_passt_nicht');
  else if (tag && !liste.includes(m[2])) gruende.push('alt_passt_nicht');
  // The new trigger: a trigger number that exists in the container, another one, not at the tag in that list yet.
  const neu = v.neu.art === 'trigger' && typeof v.neu.wert === 'string' && /^[0-9]{1,12}$/.test(v.neu.wert) ? v.neu.wert : null;
  if (v.neu.art !== 'trigger') gruende.push('neu_art');
  else if (!neu || neu === m[2] || !k.aufbau.trigger.some((t) => t.id === neu) || liste.includes(neu)) gruende.push('trigger_fehlt');
  // The tags at both triggers must be known before the tick; the write path counts them again before it writes.
  const amAlten = k.betroffen ? k.betroffen(m[2]) : null;
  const amNeuen = neu && k.betroffen ? k.betroffen(neu) : null;
  if (!amAlten || (neu && !amNeuen)) gruende.push('betroffene_tags_fehlen');
  else if (amAlten.length > KI_BETROFFEN_MAX || (amNeuen?.length ?? 0) > KI_BETROFFEN_MAX) gruende.push('zu_viele_betroffene_tags');
  // Only when nothing else stands in the way: can the write path write it? No write path known: no tick.
  if (!gruende.length) {
    const weg = typeof k.schreibweg === 'function' ? k.schreibweg(v, k.neueVariablen ?? []) : 'feld_nicht_schreibbar';
    if (weg) gruende.push(weg);
  }
  if (k.schreibenAn !== true) gruende.push('schalter_aus');
  return GRUENDE.filter((g) => gruende.includes(g));
}

/** Every reason this change step cannot be ticked, in the order of GRUENDE. Empty = it can. */
export function gruendeVon(v: KiEinzel, k: PruefKontext): Grund[] {
  // Moving a trigger of a tag has its own check (field ausloeser:<n> / sperren:<n>, values of art trigger).
  const umstellen = MUSTER_AUSLOESER.exec(v.feld);
  if (umstellen !== null) return gruendeAusloeser(v, k);
  const aus = new Set<Grund>();
  const teile = feldTeile(v.feld);
  // The data must be a workspace: a version cannot be changed.
  if (!k.arbeitsbereich) aus.add('kein_arbeitsbereich');
  // (a) the element exists (kind + id)
  const el = element(k.aufbau, v.element_art, v.element_id);
  if (!el) aus.add('element_fehlt');
  // (e) nothing touches HTML or JS: no Custom HTML tag, no Custom JavaScript variable, no code field, no code value
  if (el && v.element_art === 'tag' && el.typ === 'html') aus.add('html_tag');
  if (el && v.element_art === 'variable' && el.typ === 'jsm') aus.add('js_variable');
  const istCodeFeld = codeFeld(teile.feld) || (teile.zeile !== null && codeFeld(teile.zeile));
  if (istCodeFeld) aus.add('code_feld');
  else if (v.alt.art === 'code') aus.add('code_wert');
  if (el) {
    // (b) the field belongs to this element (a trigger: a condition part, or a setting under felder)
    const bedingung = v.element_art === 'trigger' && MUSTER_BEDINGUNG_TEIL.test(v.feld);
    const jetzt = bedingung ? bedingungJetzt(el.bedingungen, v.feld) : feldJetzt(el.felder, v.feld);
    if (!jetzt) aus.add('feld_fehlt');
    // (c) the old value still matches (kind and value, after the same placeholder replacement)
    else if (jetzt.art !== v.alt.art || (jetzt.wert ?? null) !== v.alt.wert) aus.add('alt_passt_nicht');
  }
  // (d) the new value has an allowed form
  const neu = v.neu;
  if (!(NEU_ARTEN as readonly string[]).includes(neu.art)) aus.add('neu_art');
  else if (neu.art === 'variable') {
    if (typeof neu.wert !== 'string' || !BEZUG.test(neu.wert) || !variableDa(k, neu.wert)) aus.add('variable_fehlt');
  } else if (neu.art === 'auswahl') {
    const w = neu.wert;
    if (typeof w !== 'string' || !(w === 'true' || w === 'false' || TOKEN.test(w)) || klassifiziere(teile.zeile ?? teile.feld, w).art !== 'auswahl') aus.add('auswahl_form');
  } else if (neu.art === 'text') {
    const w = typeof neu.wert === 'string' ? neu.wert : '';
    if (!w.trim() || /[<>]/.test(w) || w.includes('{{')) aus.add('text_zeichen');
    if (codeText(w)) aus.add('text_code');
    if (w.length > MAX_TEXT) aus.add('text_laenge');
    if (PLATZHALTER.test(w.trim()) && !k.kennt(w.trim())) aus.add('platzhalter_unbekannt');
  } else if (neu.wert !== null) aus.add('leer_form');
  // (h) a trigger: only the field forms of the Hub contract (never name, type or a group alone; an operator from the
  // list, links only a variable). A condition part with a wrong value form is a value the extension does not write.
  if (v.element_art === 'trigger' && kiTriggerFeldFehler(v.feld, v.neu) !== null) aus.add(MUSTER_BEDINGUNG_TEIL.test(v.feld) ? 'wert_nicht_schreibbar' : 'feld_nicht_schreibbar');
  // (i) a trigger acts on every tag that uses it: a tick only when the list of those tags is known (empty is known)
  if (v.element_art === 'trigger' && !(k.betroffen && k.betroffen(v.element_id))) aus.add('betroffene_tags_fehlen');
  // The Hub takes at most KI_BETROFFEN_MAX tags in the list of a trigger; a longer list would be refused at the protocol.
  else if (v.element_art === 'trigger' && k.betroffen!(v.element_id)!.length > KI_BETROFFEN_MAX) aus.add('zu_viele_betroffene_tags');
  // (g) only when everything above holds: can the write path write this field and value at all?
  if (aus.size === 0) {
    const s = k.schreibweg ? k.schreibweg(v, k.neueVariablen ?? []) : 'feld_nicht_schreibbar';
    if (s) aus.add(s);
  }
  // (f) the AI write switch of the Hub
  if (!k.schreibenAn) aus.add('schalter_aus');
  return GRUENDE.filter((g) => aus.has(g));
}

/** May this change step be ticked? No: with the first (most specific) reason and the whole list. */
export function pruefeVorschlag(v: KiEinzel, k: PruefKontext): Pruefung {
  const gruende = gruendeVon(v, k);
  return gruende.length ? { haken: false, grund: gruende[0], gruende } : { haken: true };
}

/** The reason code at the front of the Hub's anlageFehler text (anlage_typ, name_praefix, anlage_feld). */
function anlageGrund(text: string): Grund {
  const code = text.split(':')[0];
  return code === 'anlage_typ' || code === 'name_praefix' ? code : 'anlage_feld';
}

/** Every reason the variable to create cannot be accepted, in the order of GRUENDE. */
export function gruendeAnlage(s: KiSchrittAnlegen, schritt: number, k: PruefKontext): Grund[] {
  const aus = new Set<Grund>();
  if (!k.arbeitsbereich) aus.add('kein_arbeitsbereich');
  if (schritt !== 0) aus.add('anlage_nicht_zuerst');
  const f = anlageFehler({ typ: s.typ, name: s.name, felder: s.felder });
  if (f) aus.add(anlageGrund(f));
  // The name is free: no variable and no built-in of the container has it (same cleaned form as the structure).
  if (k.aufbau.variablen.some((v) => v.name === s.name) || k.aufbau.eingebaut.includes(s.name)) aus.add('name_vergeben');
  // A placeholder in the name cannot be put back safely: the name is written as it stands.
  if (/(Property|Ads-Konto|Kennung) [A-Z]{1,2}/.test(s.name)) aus.add('name_praefix');
  // A text value is either a whole known placeholder or contains none.
  for (const x of s.felder) {
    if (x.art === 'text' && /(Property|Ads-Konto|Kennung) [A-Z]{1,2}/.test(x.wert) && !(PLATZHALTER.test(x.wert.trim()) && k.kennt(x.wert.trim()))) aus.add('anlage_feld');
    if (x.art === 'variable' && !variableDa(k, x.wert)) aus.add('anlage_feld');
  }
  // User-provided data (Enhanced Conversions) only when the website result shows user data in the data layer.
  if (s.typ === 'awec' && k.nutzerdaten !== true) aus.add('ec_ohne_nutzerdaten');
  if (!k.schreibenAn) aus.add('schalter_aus');
  return GRUENDE.filter((g) => aus.has(g));
}

/** The check of a whole suggestion: the first step that fails, with its number (from 1) and its reasons. */
export type VorschlagPruefung = { haken: true } | { haken: false; grund: Grund; gruende: Grund[]; schritt: number };

/**
 * May this suggestion (all its steps) be accepted? Every step must hold; the reason is the one of the first step that
 * fails. ec: the suggestion belongs to the point Enhanced Conversions (needs user data in the data layer).
 */
export function pruefeKiVorschlag(v: KiVorschlag, k: PruefKontext, ec = false): VorschlagPruefung {
  const nein = (gruende: Grund[], schritt: number): VorschlagPruefung => ({ haken: false, grund: gruende[0], gruende, schritt });
  // A suggestion with a step this version does not know (answer read with unbekanntSperren): shown, never accepted.
  // Checked first: the contract keeps only the known steps, so a suggestion of unknown steps alone has none left.
  const unbekannt = k.gesperrt?.get(v.kennung);
  if (unbekannt !== undefined) return nein(['schritt_unbekannt', ...(k.schreibenAn ? [] : (['schalter_aus'] as Grund[]))], unbekannt);
  if (!v.schritte.length) return nein(['feld_fehlt'], 1);
  if (ec && k.nutzerdaten !== true) return nein(['ec_ohne_nutzerdaten', ...(k.schreibenAn ? [] : (['schalter_aus'] as Grund[]))], 1);
  const neue: string[] = [];
  const trigger = new Map<string,string>();
  const hatAnlage = v.schritte.some(s => s.art === 'tag_anlegen' || s.art === 'trigger_anlegen');
  if (hatAnlage && v.schritte.some(s => s.art === 'aendern' || s.art === 'variable_anlegen')) return nein(['anlage_feld'], 1);
  const gesehen = new Set<string>();
  for (const [i, s] of v.schritte.entries()) {
    if (s.art === 'trigger_anlegen' || s.art === 'tag_anlegen') {
      if (!k.arbeitsbereich || k.aufbau.art !== 'web') return nein(['kein_arbeitsbereich'], i+1);
      if (!k.schreibenAn || k.elementAnlegen !== true) return nein(['schalter_aus'], i+1);
      if (s.art === 'trigger_anlegen') {
        if (triggerAnlageFehler(s) || trigger.has(s.schluessel)) return nein(['anlage_feld'], i+1);
        trigger.set(s.schluessel,s.ereignis);
      } else if (tagAnlageFehler(s,{aufbau:k.aufbau,ereignisseInDatenschicht:k.ereignisse,neueTrigger:trigger})) return nein(['anlage_feld'], i+1);
      const liste = s.art === 'tag_anlegen' ? k.aufbau.tags : k.aufbau.trigger;
      if (liste.some(x => x.name === s.name)) return nein(['name_vergeben'], i+1);
      continue;
    }
    if (s.art === 'variable_anlegen') {
      if (neue.length) return nein(['anlage_nicht_zuerst'], i + 1);
      const g = gruendeAnlage(s, i, k);
      if (g.length) return nein(g, i + 1);
      neue.push(s.name);
      continue;
    }
    // Two steps on the same field of the same element: the second old value would not be the workspace's.
    const ort = `${s.element_art}/${s.element_id}/${s.feld}`;
    if (gesehen.has(ort)) return nein(['schritt_doppelt'], i + 1);
    gesehen.add(ort);
    const g = gruendeVon({ kennung: `${v.kennung}/${i + 1}`, element_art: s.element_art, element_id: s.element_id, feld: s.feld, alt: s.alt, neu: s.neu }, { ...k, neueVariablen: neue });
    if (g.length) return nein(g, i + 1);
  }
  return { haken: true };
}

/** The new value of a rule suggestion (T1, T3) in the form of this module, or null (T2 and others: not comparable). */
function regelNeu(k: VorschlagKarte, setze: (s: string) => string): Klasse | null {
  const v = k.vorschlag;
  const neu = v.neu !== null && typeof v.neu === 'object' ? (v.neu as Record<string, unknown>) : null;
  if (!neu) return null;
  if (v.art === 'T1') return neu.entfernen === true ? { art: 'leer' } : null;
  if (v.art === 'T3') return typeof neu.wert === 'string' ? klassifiziere(feldTeile(v.feld).zeile ?? v.feld, setze(neu.wert)) : null;
  return null;
}

/**
 * Where the fixed rules and Claude disagree, as far as it can be decided without the model's word: a suggestion of
 * Claude and a rule suggestion (T1, T3) for the same element and field with a different new value.
 */
export function regelWiderspruch(ki: readonly KiVorschlag[], karten: readonly VorschlagKarte[], setze: (s: string) => string): { ki: Set<string>; regel: Set<number> } {
  const aus = { ki: new Set<string>(), regel: new Set<number>() };
  for (const k of karten) {
    const neu = regelNeu(k, setze);
    if (!neu) continue;
    for (const v of ki) {
      for (const s of v.schritte) {
        if (s.art !== 'aendern') continue;
        if (s.element_art !== k.vorschlag.element.art || s.element_id !== k.vorschlag.element.id || s.feld !== k.vorschlag.feld) continue;
        if (s.neu.art === neu.art && s.neu.wert === (neu.wert ?? null)) continue;
        aus.ki.add(v.kennung);
        aus.regel.add(k.vorschlag.vorschlag_id);
      }
    }
  }
  return aus;
}
