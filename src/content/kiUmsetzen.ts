// From a suggestion of Claude to a write order (decision Daniel 14.12.2026). Pure: no chrome.*, no DOM.
// The suggestion speaks in the cleaned structure (placeholders like Property A, cleaned names). Here, and only here,
// in the memory of the content script, it is resolved against the data the extension holds now: the real old value of
// the field, the real new value (a whole placeholder back to its id, a {{Name}} back to the real variable name). The
// real values go to the service worker for the comparison with the workspace; the Hub gets only the suggestion's own
// values and the sha256 of the real ones (src/background/kiSchreiben.ts).
import { aufbauName, type KiVorschlag, type PlatzhalterKarte } from '../hub/ki-einschaetzung.mjs';
import type { KiSchreibAuftrag } from '../background/kiSchreiben';
import { istCodeTyp, kiStelle, kiTyp, kiWert, kiWertPasst, PLATZHALTER_GANZ } from '../shared/kiFeld';
import type { GtmContext, Snapshot } from '../shared/types';

export type Aufloesung =
  | { ok: true; element: { typ: string; name: string }; altRoh: string; neuRoh: string }
  | { ok: false; grund: 'feld_nicht_schreibbar' | 'wert_nicht_schreibbar' };

/** The real {{Name}} for a cleaned {{Name}}: exactly one variable (user-defined or built-in) has this cleaned name. */
function echteVariable(bezug: string, snap: Snapshot, karte: PlatzhalterKarte): string | null {
  const m = /^\{\{([^{}]+)\}\}$/.exec(bezug);
  if (!m) return null;
  const namen = [...Object.values(snap.variables).map((v) => v.name), ...Object.keys(snap.builtIns ?? {})];
  const treffer = namen.filter((n) => aufbauName(karte.setze(n)) === m[1]);
  return treffer.length === 1 ? `{{${treffer[0]}}}` : null;
}

/** The real new value, or null when it cannot be resolved without guessing. */
function neuRohVon(v: KiVorschlag, snap: Snapshot, karte: PlatzhalterKarte): string | null {
  const w = v.neu.wert;
  if (v.neu.art === 'leer') return '';
  if (v.neu.art === 'auswahl') return typeof w === 'string' ? w : null;
  if (v.neu.art === 'variable') return typeof w === 'string' ? echteVariable(w, snap, karte) : null;
  if (v.neu.art === 'text') {
    if (typeof w !== 'string') return null;
    const t = w.trim();
    // A placeholder inside a longer text cannot be put back safely: kiWertPasst refuses such a text.
    if (PLATZHALTER_GANZ.test(t)) return karte.kennt(t) ? String(karte.zurueck(t)) : null;
    return w;
  }
  return null;
}

/** Can this suggestion be written, and with which real values? Checked against the data the extension holds NOW. */
export function kiAufloesen(v: KiVorschlag, snap: Snapshot, karte: PlatzhalterKarte): Aufloesung {
  const el = v.element_art === 'tag' ? snap.tags[v.element_id] : v.element_art === 'variable' ? snap.variables[v.element_id] : undefined;
  if (!el || istCodeTyp(el.type)) return { ok: false, grund: 'feld_nicht_schreibbar' };
  const stelle = kiStelle(el.parameters, v.feld);
  if (!stelle) return { ok: false, grund: 'feld_nicht_schreibbar' };
  const neuRoh = neuRohVon(v, snap, karte);
  if (neuRoh === null || !kiWertPasst(kiTyp(el.parameters, stelle), v.neu, neuRoh)) return { ok: false, grund: 'wert_nicht_schreibbar' };
  return { ok: true, element: { typ: el.type, name: aufbauName(karte.setze(el.name)) }, altRoh: kiWert(el.parameters, stelle), neuRoh };
}

/** The order for the service worker, or null (ids of the address missing, or the suggestion cannot be written). */
export function kiAuftrag(v: KiVorschlag, ctx: GtmContext, workspaceId: string | null, snap: Snapshot, karte: PlatzhalterKarte): KiSchreibAuftrag | null {
  if (!ctx.publicId || !ctx.accountId || !ctx.containerId || !workspaceId) return null;
  const r = kiAufloesen(v, snap, karte);
  if (!r.ok) return null;
  return {
    container: ctx.publicId,
    accountId: ctx.accountId,
    containerId: ctx.containerId,
    workspaceId,
    vorschlag: { kennung: v.kennung, element_art: v.element_art, element_id: v.element_id, feld: v.feld, alt: { ...v.alt }, neu: { ...v.neu } },
    element: r.element,
    altRoh: r.altRoh,
    neuRoh: r.neuRoh,
  };
}
