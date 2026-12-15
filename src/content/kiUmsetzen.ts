// From a suggestion of Claude to a write order (decision Daniel 14.12.2026). Pure: no chrome.*, no DOM.
// The suggestion speaks in the cleaned structure (placeholders like Property A, cleaned names). Here, and only here,
// in the memory of the content script, it is resolved against the data the extension holds now: the real old value of
// the field, the real new value (a whole placeholder back to its id, a {{Name}} back to the real variable name). The
// real values go to the service worker for the comparison with the workspace; the Hub gets only the suggestion's own
// values and the sha256 of the real ones (src/background/kiSchreiben.ts).
//
// Triggers (correction Daniel 14.12.2026): a trigger acts on every tag that uses it. betroffeneTags() says which tags
// name it as firing or blocking trigger, or null when that cannot be told from the data (then no tick). Unknown and
// empty are different: an empty list is known ("affects no tag"), null is not.
//
// Several steps (Daniel 15.12.2026): a step that creates a variable becomes its own order (kiAnlageAuftrag) with the
// real values for the API; a later step may name that variable as {{Name}} (it is passed in as neue).
import { aufbauName, MUSTER_AUSLOESER, MUSTER_BEDINGUNG_TEIL, TRIGGER_OPERATOREN, type KiSchrittAnlegen, type PlatzhalterKarte } from '../hub/ki-einschaetzung.mjs';
import type { KiAnlageAuftrag } from '../background/kiAnlegen';
import type { KiSchreibAuftrag } from '../background/kiSchreiben';
import type { KiEinzel } from './kiPruefung';
import { istCodeTyp, kiStelle, kiTriggerFeldFehler, kiTyp, kiWert, kiWertPasst, PLATZHALTER_GANZ } from '../shared/kiFeld';
import type { GtmContext, GtmTrigger, Snapshot } from '../shared/types';

export type Aufloesung =
  | { ok: true; element: { typ: string; name: string }; altRoh: string; neuRoh: string }
  | { ok: false; grund: 'feld_nicht_schreibbar' | 'wert_nicht_schreibbar' };

/** A tag that uses a trigger: real id and name (only locally), sperrt = the trigger is one of its exceptions. */
export interface BetroffenerTag {
  id: string;
  name: string;
  sperrt: boolean;
}

/**
 * The tags that use this trigger (its id in firingTriggerIds or blockingTriggerIds), in the order of the data, or null
 * when that is not known: the tag list of the data is not read whole (snapshot not complete), or it does not carry the
 * trigger references (no tag names any trigger, so "none" and "not read" cannot be told apart).
 */
export function betroffeneTags(snap: Snapshot, triggerId: string): BetroffenerTag[] | null {
  if (snap.complete !== true) return null;
  const tags = Object.values(snap.tags);
  if (!tags.every((t) => Array.isArray(t.firingTriggerIds) && Array.isArray(t.blockingTriggerIds))) return null;
  if (!tags.some((t) => t.firingTriggerIds.length > 0 || t.blockingTriggerIds.length > 0)) return null;
  return tags
    .filter((t) => t.firingTriggerIds.includes(triggerId) || t.blockingTriggerIds.includes(triggerId))
    .map((t) => ({ id: t.id, name: t.name, sperrt: t.blockingTriggerIds.includes(triggerId) }));
}

/**
 * Moving a trigger of a tag (field ausloeser:<n> / sperren:<n>, Daniel 15.12.2026 "betroffene Tags sichtbar"): the tags
 * at the old trigger <n> and at the new trigger, each firing or blocking, from the same data. null when either list is
 * not known, or the step is no such move.
 */
export function umstellenTags(snap: Snapshot, s: { feld: string; neu: { art: string; wert: string | null } }): { alt: string; neu: string; amAlten: BetroffenerTag[]; amNeuen: BetroffenerTag[] } | null {
  const m = MUSTER_AUSLOESER.exec(s.feld);
  const neu = s.neu.art === 'trigger' && typeof s.neu.wert === 'string' ? s.neu.wert : null;
  if (!m || !neu) return null;
  const amAlten = betroffeneTags(snap, m[2]);
  const amNeuen = betroffeneTags(snap, neu);
  return amAlten && amNeuen ? { alt: m[2], neu, amAlten, amNeuen } : null;
}

/** At most this many names in the line "affects n tags"; from MAX_NAMEN + 1 names on the rest is "and k more". */
export const MAX_NAMEN = 4;

/** The names to show and how many more there are. */
export function betroffenKurz(liste: readonly BetroffenerTag[]): { zeigen: BetroffenerTag[]; weitere: number } {
  return liste.length > MAX_NAMEN ? { zeigen: liste.slice(0, MAX_NAMEN), weitere: liste.length - MAX_NAMEN } : { zeigen: [...liste], weitere: 0 };
}

/** The real {{Name}} for a cleaned {{Name}}: exactly one variable (user-defined or built-in) has this cleaned name. */
function echteVariable(bezug: string, snap: Snapshot, karte: PlatzhalterKarte, neue: readonly string[] = []): string | null {
  const m = /^\{\{([^{}]+)\}\}$/.exec(bezug);
  if (!m) return null;
  const namen = [...Object.values(snap.variables).map((v) => v.name), ...Object.keys(snap.builtIns ?? {})];
  const treffer = namen.filter((n) => aufbauName(karte.setze(n)) === m[1]);
  // A variable the suggestion creates in step 1 is written with exactly the name it carries (no placeholder in it).
  const neu = neue.filter((n) => n === m[1]);
  return treffer.length + neu.length === 1 ? `{{${treffer[0] ?? neu[0]}}}` : null;
}

/** The real new value, or null when it cannot be resolved without guessing. */
function neuRohVon(v: KiEinzel, snap: Snapshot, karte: PlatzhalterKarte, neue: readonly string[]): string | null {
  const w = v.neu.wert;
  if (v.neu.art === 'leer') return '';
  if (v.neu.art === 'auswahl') return typeof w === 'string' ? w : null;
  if (v.neu.art === 'variable') return typeof w === 'string' ? echteVariable(w, snap, karte, neue) : null;
  if (v.neu.art === 'text') {
    if (typeof w !== 'string') return null;
    const t = w.trim();
    // A placeholder inside a longer text cannot be put back safely: kiWertPasst refuses such a text.
    if (PLATZHALTER_GANZ.test(t)) return karte.kennt(t) ? String(karte.zurueck(t)) : null;
    return w;
  }
  return null;
}

/** Real old value and the type the new value must fit, for a field of a trigger; null = not writable. */
function triggerStelle(tr: GtmTrigger, v: KiEinzel): { alt: string; typ: string } | null {
  if (kiTriggerFeldFehler(v.feld, v.neu) !== null) return null;
  const b = MUSTER_BEDINGUNG_TEIL.exec(v.feld);
  if (!b) {
    const s = kiStelle(tr.parameters, v.feld);
    return s ? { alt: kiWert(tr.parameters, s), typ: kiTyp(tr.parameters, s) } : null;
  }
  const c = tr.filters[b[1] as keyof GtmTrigger['filters']]?.[Number(b[2]) - 1];
  // A condition with an operator the extension does not know (op:<n>) is not touched at all.
  if (!c || !TRIGGER_OPERATOREN.includes(c.op)) return null;
  if (b[3] === 'links') return { alt: c.left, typ: 'bezug' };
  if (b[3] === 'rechts') return { alt: c.right, typ: 'template' };
  return { alt: (c.negate ? 'not_' : '') + c.op, typ: 'operator' };
}

/**
 * Moving a trigger of a tag (field ausloeser:<n> / sperren:<n>): the old trigger <n> is in that list of the tag exactly
 * once, the new one exists in the data, is another one and is not in that list yet. Trigger numbers are real ids and
 * no placeholders: old and new go as they are. null = not writable (with the reason).
 */
function ausloeserAufloesen(v: KiEinzel, snap: Snapshot, karte: PlatzhalterKarte): Aufloesung {
  const m = MUSTER_AUSLOESER.exec(v.feld)!;
  const tag = v.element_art === 'tag' ? snap.tags[v.element_id] : undefined;
  const liste = tag ? (m[1] === 'sperren' ? tag.blockingTriggerIds : tag.firingTriggerIds) : undefined;
  if (!tag || istCodeTyp(tag.type) || !Array.isArray(liste) || liste.filter((x) => x === m[2]).length !== 1) return { ok: false, grund: 'feld_nicht_schreibbar' };
  const neu = v.neu.art === 'trigger' && typeof v.neu.wert === 'string' ? v.neu.wert : null;
  if (!neu || !/^[0-9]{1,12}$/.test(neu) || neu === m[2] || !snap.triggers[neu] || liste.includes(neu)) return { ok: false, grund: 'wert_nicht_schreibbar' };
  return { ok: true, element: { typ: tag.type, name: aufbauName(karte.setze(tag.name)) }, altRoh: m[2], neuRoh: neu };
}

/** Can this suggestion be written, and with which real values? Checked against the data the extension holds NOW. */
export function kiAufloesen(v: KiEinzel, snap: Snapshot, karte: PlatzhalterKarte, neue: readonly string[] = []): Aufloesung {
  if (MUSTER_AUSLOESER.test(v.feld)) return ausloeserAufloesen(v, snap, karte);
  let el: { type: string; name: string } | undefined;
  let stelle: { alt: string; typ: string } | null = null;
  if (v.element_art === 'trigger') {
    const tr = snap.triggers[v.element_id];
    el = tr;
    stelle = tr ? triggerStelle(tr, v) : null;
  } else {
    const e = v.element_art === 'tag' ? snap.tags[v.element_id] : v.element_art === 'variable' ? snap.variables[v.element_id] : undefined;
    el = e;
    const s = e && !istCodeTyp(e.type) ? kiStelle(e.parameters, v.feld) : null;
    stelle = e && s ? { alt: kiWert(e.parameters, s), typ: kiTyp(e.parameters, s) } : null;
  }
  if (!el || istCodeTyp(el.type) || !stelle) return { ok: false, grund: 'feld_nicht_schreibbar' };
  const neuRoh = neuRohVon(v, snap, karte, neue);
  if (neuRoh === null || !kiWertPasst(stelle.typ, v.neu, neuRoh)) return { ok: false, grund: 'wert_nicht_schreibbar' };
  return { ok: true, element: { typ: el.type, name: aufbauName(karte.setze(el.name)) }, altRoh: stelle.alt, neuRoh };
}

/** Parameter type of a field of a variable to create, as the Tag Manager API v2 has it. */
const ANLAGE_PARAM_TYP: Record<string, 'integer' | 'boolean' | 'template'> = { dataLayerVersion: 'integer', setDefaultValue: 'boolean' };

/**
 * The order to create the variable of step 1, or null (ids missing, a value that cannot be resolved without guessing).
 * The Hub gets the step as Claude wrote it (placeholders); the API gets the real values: a whole placeholder back to
 * its id, a {{Name}} back to the real variable name. The check program (gruendeAnlage) has run before.
 */
export function kiAnlageAuftrag(
  s: KiSchrittAnlegen,
  kiKennung: string,
  ctx: GtmContext,
  workspaceId: string | null,
  snap: Snapshot,
  karte: PlatzhalterKarte,
): KiAnlageAuftrag | null {
  if (!ctx.publicId || !ctx.accountId || !ctx.containerId || !workspaceId) return null;
  const parameter: { type: string; key: string; value: string }[] = [];
  for (const f of s.felder) {
    let wert: string | null = f.wert;
    if (f.art === 'variable') wert = echteVariable(f.wert, snap, karte);
    else if (f.art === 'text' && PLATZHALTER_GANZ.test(f.wert.trim())) wert = karte.kennt(f.wert.trim()) ? String(karte.zurueck(f.wert.trim())) : null;
    if (wert === null) return null;
    parameter.push({ type: ANLAGE_PARAM_TYP[f.feld] ?? 'template', key: f.feld, value: wert });
  }
  return {
    container: ctx.publicId,
    accountId: ctx.accountId,
    containerId: ctx.containerId,
    workspaceId,
    kiKennung,
    variable: { typ: s.typ, name: s.name, felder: s.felder.map((f) => ({ ...f })) },
    api: { name: s.name, type: s.typ, parameter },
  };
}

/**
 * The order for the service worker, or null (ids of the address missing, the suggestion cannot be written, or a
 * trigger without the list of the tags shown at the tick). betroffen: the list the row showed (real names); the Hub
 * gets the names as in the structure (placeholders).
 */
export function kiAuftrag(
  v: KiEinzel,
  ctx: GtmContext,
  workspaceId: string | null,
  snap: Snapshot,
  karte: PlatzhalterKarte,
  betroffen: readonly BetroffenerTag[] | null = null,
  neue: readonly string[] = [],
): KiSchreibAuftrag | null {
  if (!ctx.publicId || !ctx.accountId || !ctx.containerId || !workspaceId) return null;
  if (v.element_art === 'trigger' && !betroffen) return null;
  const r = kiAufloesen(v, snap, karte, neue);
  if (!r.ok) return null;
  // Moving a trigger of a tag: the order carries the tag itself and the tags at both triggers, as the card showed them.
  const m = MUSTER_AUSLOESER.exec(v.feld);
  if (m) {
    const am = umstellenTags(snap, v);
    if (!am) return null;
    const hub = (l: readonly BetroffenerTag[]) => l.map((t) => ({ id: t.id, name: aufbauName(karte.setze(t.name)) }));
    return {
      container: ctx.publicId,
      accountId: ctx.accountId,
      containerId: ctx.containerId,
      workspaceId,
      vorschlag: { kennung: v.kennung, element_art: v.element_art, element_id: v.element_id, feld: v.feld, alt: { ...v.alt }, neu: { ...v.neu } },
      element: r.element,
      altRoh: r.altRoh,
      neuRoh: r.neuRoh,
      betroffen: [{ id: v.element_id, name: r.element.name }],
      umstellen: { amAlten: hub(am.amAlten), amNeuen: hub(am.amNeuen) },
    };
  }
  return {
    container: ctx.publicId,
    accountId: ctx.accountId,
    containerId: ctx.containerId,
    workspaceId,
    vorschlag: { kennung: v.kennung, element_art: v.element_art, element_id: v.element_id, feld: v.feld, alt: { ...v.alt }, neu: { ...v.neu } },
    element: r.element,
    altRoh: r.altRoh,
    neuRoh: r.neuRoh,
    ...(v.element_art === 'trigger' && betroffen ? { betroffen: betroffen.map((t) => ({ id: t.id, name: aufbauName(karte.setze(t.name)) })) } : {}),
  };
}
