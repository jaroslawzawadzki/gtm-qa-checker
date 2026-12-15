// Write module for suggestions of Claude (Go Daniel 14.12.2026 for extension_ki_schreiben, Hub contract of the same
// day; triggers by the correction of Daniel of the same day). After the person ticked the row in the panel and
// confirmed: ONE field at ONE existing tag, trigger or variable in the WORKSPACE through the official Tag Manager API
// v2. Pure flow with injected dependencies (the chrome wiring is schreibenChrome.ts), so the tests run every bolt
// without a browser.
//
// The same bolts as the rule suggestions (gtmSchreiben.ts), each with a test (tests/ki-schreiben.test.mjs) and a
// counter-check (ki-schreiben-* in tests/mutationen.mjs):
//  - OAuth client id still the placeholder: refused before anything else.
//  - Only a tag, a trigger or a variable, never Custom HTML (html), never Custom JavaScript (jsm), never a field html or
//    javascript or any other code field, never a value of the form code, only the fields src/shared/kiFeld.ts can
//    write. Nothing is created, nothing deleted (a trigger: no new and no deleted condition, never name or type).
//  - The Hub decides, freshly read: ki_schreiben must be exactly true (extension_schreiben AND extension_ki_schreiben).
//  - Hub protocol "beabsichtigt" first. If it fails: no API call (the Hub answers 55000 when its switch is off).
//  - A trigger acts on every tag that uses it: the order carries the tags shown at the tick (betroffen). Before the
//    write the tags of the workspace are listed again and the tags that name the trigger (firing or blocking) are
//    counted anew; another set: no write, protocol fehler with betroffene_tags_geaendert.
//  - Old value against the workspace: the value the panel resolved locally must be the one in the workspace now.
//    Otherwise no write, protocol abgelehnt_alt_passt_nicht.
//  - Exactly one thing changed (kiOrt().nurEins: one parameter; for a trigger one top-level setting or, in one
//    condition of one group, only arg0, arg1 or type plus negate). Write with the element fingerprint. Read again.
//  - Protocol geschrieben, then the decision "ja" with p_aenderung = the kennung of these protocol rows.
//  - To the Hub only the values of the suggestion (placeholders) and the sha256 of the real values, never an id; for a
//    trigger p_element carries betroffene_tags [{id, name}] with the names as in the structure (placeholders).
//  - The only API paths built here are the one of a single tag, trigger or variable in a workspace (kiElementPfad)
//    and the tag list of that workspace (kiTagListePfad).
import { klassifiziere, MUSTER_AUSLOESER } from '../hub/ki-einschaetzung.mjs';
import { enthaeltKennung, istCodeFeld, istCodeTyp, KI_ELEMENT_ARTEN, KI_NEU_ARTEN, kiElementFuerHub, kiElementUmstellen, kiFeldTeile, kiOrt, kiTriggerFeldFehler, kiWertPasst } from '../shared/kiFeld';
import type { VorschlaegeAntwort } from '../shared/vorschlaege';
import { CLIENT_ID_PLATZHALTER, type ApiAntwort, type Schritt } from './gtmSchreiben';

const API = 'https://tagmanager.googleapis.com/tagmanager/v2/';

export interface KiWertForm {
  art: string;
  wert: string | null;
}

/** What the content script hands over after the confirmation in the panel. */
export interface KiSchreibAuftrag {
  /** Public container id (GTM-XXXX), for the Hub. */
  container: string;
  accountId: string;
  containerId: string;
  workspaceId: string;
  /** The suggestion of Claude as the check program saw it: values with placeholders (these go to the Hub). */
  vorschlag: { kennung: string; element_art: string; element_id: string; feld: string; alt: KiWertForm; neu: KiWertForm };
  /** The element as the extension holds it: GTM type and its cleaned name (placeholders, never an id). */
  element: { typ: string; name: string };
  /** Real old and new value, resolved in the content script with the placeholder map of the run. Never to the Hub. */
  altRoh: string;
  neuRoh: string;
  /**
   * Trigger only: the tags shown at the tick that use the trigger (firing or blocking), id and name as in the structure
   * (placeholders). Missing on a trigger: refused.
   */
  betroffen?: BetroffenerTagHub[];
  /**
   * Moving a trigger of a tag only (field ausloeser:<n> / sperren:<n>): the tags at the old and at the new trigger as
   * shown at the tick (firing or blocking), names as in the structure. betroffen is then exactly the tag itself.
   */
  umstellen?: { amAlten: BetroffenerTagHub[]; amNeuen: BetroffenerTagHub[] };
}

/** A tag that uses the trigger, for the Hub: its id and its name as in the structure (placeholders, never an id). */
export interface BetroffenerTagHub {
  id: string;
  name: string;
}

/** Arguments of agenten_ki_aenderung_protokollieren (the device transport adds p_kennwort). */
export interface KiProtokollArgs {
  p_kennung: string;
  p_schritt: Schritt;
  p_container: string;
  p_workspace: string;
  p_element: {
    art: string;
    id: string;
    typ: string;
    name: string;
    betroffene_tags?: { id: string; name?: string }[];
    tags_am_alten?: { id: string; name?: string }[];
    tags_am_neuen?: { id: string; name?: string }[];
  };
  p_feld: string;
  p_alt: { art: string; wert: string | null; abdruck: string };
  p_neu: { art: string; wert: string | null; abdruck: string };
  p_ki_kennung: string;
  p_detail: string;
}

/** Arguments of agenten_ki_vorschlag_entscheiden (the device transport adds p_kennwort). */
export interface KiEntscheidungArgs {
  p_kennung: string;
  p_aenderung: string;
  p_entscheidung: 'ja';
  p_grund: string;
  p_container: string;
  p_element: KiProtokollArgs['p_element'];
  p_feld: string;
  p_ki_kennung: string;
  p_alt: KiProtokollArgs['p_alt'];
  p_neu: KiProtokollArgs['p_neu'];
}

export interface KiSchreibDeps {
  clientId(): string;
  /** Fresh read of the Hub (never a cached answer). Throws without a connection. */
  hubLesen(container: string): Promise<VorschlaegeAntwort>;
  /** One protocol row. Throws when the Hub refuses (code 55000: switch off) or is unreachable. */
  protokoll(args: KiProtokollArgs): Promise<unknown>;
  /** The decision "ja" after a written change. Throws when the Hub refuses or is unreachable. */
  entscheiden(args: KiEntscheidungArgs): Promise<unknown>;
  token(): Promise<string>;
  http(method: 'GET' | 'PUT', url: string, token: string, body?: unknown): Promise<ApiAntwort>;
  uuid(): string;
  sha256(text: string): Promise<string>;
}

export type KiSchreibErgebnis =
  | { ok: true; schritt: 'geschrieben'; protokollNachtrag: boolean; entscheidungNachtrag: boolean }
  | { ok: false; grund: string; detail?: string; geschrieben: false };

const nein = (grund: string, detail?: string): KiSchreibErgebnis => ({ ok: false, grund, detail, geschrieben: false });
const istObj = (b: unknown): b is Record<string, unknown> => typeof b === 'object' && b !== null && !Array.isArray(b);
const istForm = (w: unknown): w is KiWertForm => istObj(w) && typeof w.art === 'string' && (w.wert === null || typeof w.wert === 'string');

const nurZiffern = (...x: unknown[]): boolean => x.every((s) => typeof s === 'string' && /^\d+$/.test(s));

/** The path of one tag, trigger or variable in one workspace. Only digits go in; any other kind has no path. */
export function kiElementPfad(a: Pick<KiSchreibAuftrag, 'accountId' | 'containerId' | 'workspaceId'>, art: string, id: string): string | null {
  if (!nurZiffern(a.accountId, a.containerId, a.workspaceId, id)) return null;
  const teil = art === 'tag' ? 'tags' : art === 'trigger' ? 'triggers' : art === 'variable' ? 'variables' : null;
  return teil ? `accounts/${a.accountId}/containers/${a.containerId}/workspaces/${a.workspaceId}/${teil}/${id}` : null;
}

/** The path of the tag list of one workspace (read only, to count the tags that use a trigger). */
export function kiTagListePfad(a: Pick<KiSchreibAuftrag, 'accountId' | 'containerId' | 'workspaceId'>): string | null {
  return nurZiffern(a.accountId, a.containerId, a.workspaceId) ? `accounts/${a.accountId}/containers/${a.containerId}/workspaces/${a.workspaceId}/tags` : null;
}

const MAX_SEITEN = 50;

/**
 * The ids of the tags in the workspace that name this trigger as firing or blocking trigger, sorted, read freshly
 * through the API (every page). null: the list could not be read whole, so nobody can say which tags use it.
 */
export async function betroffeneImArbeitsbereich(listePfad: string, triggerId: string, token: string, http: KiSchreibDeps['http']): Promise<string[] | null> {
  const ids = new Set<string>();
  let seite = '';
  for (let i = 0; i < MAX_SEITEN; i++) {
    const r = await http('GET', API + listePfad + (seite ? `?pageToken=${encodeURIComponent(seite)}` : ''), token);
    if (r.status !== 200 || !istObj(r.body)) return null;
    const tags = r.body.tag === undefined ? [] : r.body.tag;
    if (!Array.isArray(tags)) return null;
    for (const t of tags) {
      if (!istObj(t) || (typeof t.tagId !== 'string' && typeof t.tagId !== 'number')) return null;
      const bezug = (x: unknown): string[] => (Array.isArray(x) ? x.map(String) : []);
      if ([...bezug(t.firingTriggerId), ...bezug(t.blockingTriggerId)].includes(triggerId)) ids.add(String(t.tagId));
    }
    const weiter = r.body.nextPageToken;
    if (typeof weiter !== 'string' || !weiter) return [...ids].sort();
    seite = weiter;
  }
  return null;
}

/** The tags of a trigger order in the form the Hub takes, or null (missing or not that form). */
function betroffenForm(x: unknown): BetroffenerTagHub[] | null {
  if (!Array.isArray(x)) return null;
  const aus: BetroffenerTagHub[] = [];
  for (const t of x) {
    if (!istObj(t) || typeof t.id !== 'string' || !/^\d+$/.test(t.id) || typeof t.name !== 'string') return null;
    aus.push({ id: t.id, name: t.name });
  }
  return new Set(aus.map((t) => t.id)).size === aus.length ? aus : null;
}

/**
 * The bolts of an order that moves a trigger of a tag (field ausloeser:<n> / sperren:<n>, Hub contract 2026-12-15c), or
 * null. Only at a tag; old is the number of the field, new another trigger number, both art trigger and the real values
 * the same numbers (trigger numbers are no placeholders); betroffen exactly the tag, both lists of tags in the Hub form;
 * the element fits the Hub contract; no id in clear text in any name.
 */
function umstellenRiegel(a: KiSchreibAuftrag, alt: string, typ: string): string | null {
  const v = a.vorschlag;
  if (v.element_art !== 'tag') return 'feld_nicht_schreibbar';
  const nummer = (x: unknown): x is string => typeof x === 'string' && /^[0-9]{1,12}$/.test(x);
  if (v.alt.art !== 'trigger' || v.neu.art !== 'trigger' || v.alt.wert !== alt || !nummer(v.neu.wert) || v.neu.wert === alt) return 'wert_nicht_schreibbar';
  if (a.altRoh !== v.alt.wert || a.neuRoh !== v.neu.wert) return 'wert_nicht_schreibbar';
  const tag = betroffenForm(a.betroffen);
  const u = istObj(a.umstellen) ? a.umstellen : null;
  const amAlten = u ? betroffenForm(u.amAlten) : null;
  const amNeuen = u ? betroffenForm(u.amNeuen) : null;
  if (!tag || tag.length !== 1 || tag[0].id !== v.element_id || !amAlten || !amNeuen) return 'betroffene_tags_fehlen';
  if (!kiElementUmstellen({ art: 'tag', id: v.element_id, typ, name: a.element.name ?? '' }, tag[0], amAlten, amNeuen)) return 'zu_viele_betroffene_tags';
  if (typeof v.kennung !== 'string' || !/^[a-z][0-9]{1,3}(\/[0-9]{1,2})?$/.test(v.kennung)) return 'ki_kennung';
  if (enthaeltKennung(JSON.stringify([a.element.name ?? '', tag, amAlten, amNeuen]))) return 'kennung_im_protokoll';
  return null;
}

/** Why this order may never be written, or null. Checked before anything is fetched. */
export function kiRiegel(a: KiSchreibAuftrag): string | null {
  const v = a.vorschlag;
  if (!istObj(v) || !istObj(a.element) || !istForm(v.alt) || !istForm(v.neu) || typeof v.feld !== 'string') return 'auftrag';
  if (!KI_ELEMENT_ARTEN.includes(v.element_art)) return 'feld_nicht_schreibbar';
  if (typeof v.element_id !== 'string' || !/^\d+$/.test(v.element_id)) return 'element_id';
  const typ = typeof a.element.typ === 'string' ? a.element.typ : '';
  if (!typ) return 'element_typ';
  if (istCodeTyp(typ)) return v.element_art === 'variable' ? 'js_variable' : 'html_tag';
  if (istCodeFeld(v.feld)) return 'code_feld';
  if (v.alt.art === 'code' || v.neu.art === 'code') return 'code_wert';
  // Moving a trigger of a tag: its own bolts (values of art trigger exist only there).
  const umstellen = MUSTER_AUSLOESER.exec(v.feld);
  if (umstellen) return umstellenRiegel(a, umstellen[2], typ);
  if (!KI_NEU_ARTEN.includes(v.neu.art)) return 'neu_art';
  // A trigger: only a condition part or a setting in the form of the Hub contract, and the list of the tags it acts on.
  if (v.element_art === 'trigger' && kiTriggerFeldFehler(v.feld, v.neu) !== null) return 'feld_nicht_schreibbar';
  if (v.element_art === 'trigger' && !betroffenForm(a.betroffen)) return 'betroffene_tags_fehlen';
  // The element must fit the Hub contract (at most 100 tags, 2000 bytes; names dropped first), else the protocol fails.
  if (!kiElementFuerHub({ art: v.element_art, id: v.element_id, typ, name: a.element.name ?? '' }, v.element_art === 'trigger' ? betroffenForm(a.betroffen) : null)) return 'zu_viele_betroffene_tags';
  if (typeof a.altRoh !== 'string' || typeof a.neuRoh !== 'string') return 'wert_fehlt';
  // The real new value: its form, and never code (the parameter type is checked again on the element itself).
  if (!kiWertPasst('', v.neu, a.neuRoh) || klassifiziere(kiFeldTeile(v.feld).zeile ?? v.feld, a.neuRoh).art === 'code') return 'wert_nicht_schreibbar';
  // v1 (one change, 14.12.) or v1/2 (step 2 of suggestion v1, 15.12.).
  if (typeof v.kennung !== 'string' || !/^[a-z][0-9]{1,3}(\/[0-9]{1,2})?$/.test(v.kennung)) return 'ki_kennung';
  // What goes to the Hub carries placeholders, never a measurement or ads id in clear text.
  if (enthaeltKennung(JSON.stringify([v.alt, v.neu, a.element.name ?? '', v.element_art === 'trigger' ? a.betroffen : []]))) return 'kennung_im_protokoll';
  return null;
}

/**
 * Read only, before the first write of a suggestion with several steps (Daniel 15.12.2026): every bolt of the order,
 * then the element in the workspace now and its old value against the one resolved at the tick. Nothing is written,
 * nothing goes to the Hub. null = this step can go; else the reason.
 */
export async function kiVorpruefen(a: KiSchreibAuftrag, d: Pick<KiSchreibDeps, 'clientId' | 'token' | 'http'>): Promise<string | null> {
  const clientId = d.clientId();
  if (!clientId || clientId.includes(CLIENT_ID_PLATZHALTER)) return 'oauth_client_fehlt';
  const r1 = kiRiegel(a);
  if (r1) return r1;
  const v = a.vorschlag;
  const pfad = kiElementPfad(a, v.element_art, v.element_id);
  if (!pfad) return 'ids_aus_adresse';
  try {
    const token = await d.token();
    const r = await d.http('GET', API + pfad, token);
    if (r.status !== 200 || !istObj(r.body)) return 'lesen_fehlgeschlagen';
    const typ = typeof r.body.type === 'string' ? r.body.type : '';
    if (!typ || istCodeTyp(typ) || typ !== a.element.typ) return 'anderes_element';
    const ort = kiOrt(v.element_art, r.body, v.feld, v.neu);
    if (!ort) return 'feld_nicht_schreibbar';
    if (ort.wert !== a.altRoh) return 'alt_passt_nicht';
    return null;
  } catch {
    return 'lesen_fehlgeschlagen';
  }
}

/** Runs the whole flow for one suggestion of Claude. Never throws; every refusal has a reason. */
export async function schreibeKiVorschlag(a: KiSchreibAuftrag, d: KiSchreibDeps): Promise<KiSchreibErgebnis> {
  // 1. Nothing without the OAuth client of the extension.
  const clientId = d.clientId();
  if (!clientId || clientId.includes(CLIENT_ID_PLATZHALTER)) return nein('oauth_client_fehlt');
  if (typeof a.container !== 'string' || !/^GTM-[A-Z0-9]+$/.test(a.container)) return nein('container_id');

  // 2. Bolts on the order itself.
  const r1 = kiRiegel(a);
  if (r1) return nein(r1);
  const v = a.vorschlag;
  const pfad = kiElementPfad(a, v.element_art, v.element_id);
  if (!pfad) return nein('ids_aus_adresse');

  // 3. The Hub decides, freshly read: writing suggestions of Claude is on.
  let antwort: VorschlaegeAntwort;
  try {
    antwort = await d.hubLesen(a.container);
  } catch (e) {
    return nein('hub_nicht_erreichbar', e instanceof Error ? e.message : String(e));
  }
  if (antwort.ki_schreiben !== true) return nein('schalter_aus');

  // 4. Login of the Chrome profile.
  let token: string;
  try {
    token = await d.token();
  } catch (e) {
    return nein('anmeldung_fehlt', e instanceof Error ? e.message : String(e));
  }

  // 5. Protocol first. If the Hub does not take it, nothing is written.
  const kennung = d.uuid();
  const betroffen = v.element_art === 'trigger' ? betroffenForm(a.betroffen)! : null;
  // kiRiegel has checked that it fits; the list goes with names, or with ids only when the names do not fit.
  // Moving a trigger of a tag: the tag itself, and the tags at the old and the new trigger (umstellenRiegel checked them).
  const umstellen = MUSTER_AUSLOESER.exec(v.feld);
  const tagsAlt = umstellen ? betroffenForm(a.umstellen?.amAlten)! : null;
  const tagsNeu = umstellen ? betroffenForm(a.umstellen?.amNeuen)! : null;
  const element: KiProtokollArgs['p_element'] =
    umstellen && tagsAlt && tagsNeu
      ? kiElementUmstellen({ art: 'tag', id: v.element_id, typ: a.element.typ, name: a.element.name ?? '' }, betroffenForm(a.betroffen)![0], tagsAlt, tagsNeu)!
      : kiElementFuerHub({ art: v.element_art, id: v.element_id, typ: a.element.typ, name: a.element.name ?? '' }, betroffen)!;
  const alt = { art: v.alt.art, wert: v.alt.wert, abdruck: await d.sha256(a.altRoh) };
  const neuWert = { art: v.neu.art, wert: v.neu.wert, abdruck: await d.sha256(a.neuRoh) };
  const zeile = (schritt: Schritt, detail: string): KiProtokollArgs => ({
    p_kennung: kennung,
    p_schritt: schritt,
    p_container: a.container,
    p_workspace: a.workspaceId,
    p_element: element,
    p_feld: v.feld,
    p_alt: alt,
    p_neu: neuWert,
    p_ki_kennung: v.kennung,
    p_detail: detail,
  });
  try {
    await d.protokoll(zeile('beabsichtigt', ''));
  } catch (e) {
    const code = istObj(e) ? (e as { code?: unknown }).code : undefined;
    return nein(code === '55000' ? 'schalter_aus' : 'protokoll_fehlgeschlagen', e instanceof Error ? e.message : String(e));
  }
  const ende = async (schritt: Schritt, grund: string, detail: string): Promise<KiSchreibErgebnis> => {
    await d.protokoll(zeile(schritt, detail)).catch(() => undefined);
    return nein(grund, detail);
  };

  // 6. A trigger acts on every tag that uses it: the tags of the workspace now must be the ones shown at the tick.
  if (betroffen) {
    const liste = kiTagListePfad(a);
    let jetzt: string[] | null;
    try {
      jetzt = liste ? await betroffeneImArbeitsbereich(liste, v.element_id, token, d.http) : null;
    } catch {
      jetzt = null;
    }
    if (!jetzt) return ende('fehler', 'tags_lesen_fehlgeschlagen', 'tags_lesen_fehlgeschlagen');
    const gezeigt = betroffen.map((t) => t.id).sort();
    if (jetzt.length !== gezeigt.length || jetzt.some((id, i) => id !== gezeigt[i])) return ende('fehler', 'betroffene_tags_geaendert', 'betroffene_tags_geaendert');
  }

  // 6b. Moving a trigger of a tag: the tags at the old and at the new trigger are counted anew; another set than shown
  // at the tick means: not written.
  if (umstellen && tagsAlt && tagsNeu) {
    const liste = kiTagListePfad(a);
    for (const [trigger, gezeigtAm] of [[umstellen[2], tagsAlt], [v.neu.wert ?? '', tagsNeu]] as const) {
      let nun: string[] | null;
      try {
        nun = liste ? await betroffeneImArbeitsbereich(liste, trigger, token, d.http) : null;
      } catch {
        nun = null;
      }
      if (!nun) return ende('fehler', 'tags_lesen_fehlgeschlagen', 'tags_lesen_fehlgeschlagen');
      const soll = gezeigtAm.map((t) => t.id).sort();
      if (nun.join(',') !== soll.join(',')) return ende('fehler', 'betroffene_tags_geaendert', 'betroffene_tags_geaendert');
    }
  }

  // 7. The element as it is in the workspace now.
  const url = API + pfad;
  let vorher: ApiAntwort;
  try {
    vorher = await d.http('GET', url, token);
  } catch (e) {
    return ende('fehler', 'lesen_fehlgeschlagen', e instanceof Error ? e.message : String(e));
  }
  if (vorher.status !== 200 || !istObj(vorher.body)) return ende('fehler', 'lesen_fehlgeschlagen', `HTTP ${vorher.status}`);
  const el = vorher.body;
  const typ = typeof el.type === 'string' ? el.type : '';
  if (!typ || istCodeTyp(typ)) return ende('fehler', v.element_art === 'variable' ? 'js_variable' : 'html_tag', 'typ');
  if (typ !== a.element.typ) return ende('fehler', 'anderes_element', 'typ');
  const idFeld = v.element_art === 'tag' ? el.tagId : v.element_art === 'trigger' ? el.triggerId : el.variableId;
  if (idFeld !== undefined && String(idFeld) !== v.element_id) return ende('fehler', 'anderes_element', 'id');
  const ort = kiOrt(v.element_art, el, v.feld, v.neu);
  if (!ort) return ende('fehler', 'feld_nicht_schreibbar', 'feld');
  if (!kiWertPasst(ort.typ, v.neu, a.neuRoh)) return ende('fehler', 'wert_nicht_schreibbar', 'typ');

  // 8. Old value against the workspace.
  if (ort.wert !== a.altRoh) return ende('abgelehnt_alt_passt_nicht', 'alt_passt_nicht', '');
  if (a.altRoh === a.neuRoh) return ende('fehler', 'schon_so', 'schon_so');

  // 9. Exactly one thing changed, then write with the fingerprint.
  const neu = ort.setze(a.neuRoh);
  if (!ort.nurEins(neu)) return ende('fehler', 'mehr_als_ein_feld', 'mehr_als_ein_feld');
  if (typeof el.fingerprint !== 'string' || !el.fingerprint) return ende('fehler', 'kein_fingerprint', 'kein_fingerprint');
  let put: ApiAntwort;
  try {
    put = await d.http('PUT', `${url}?fingerprint=${encodeURIComponent(el.fingerprint)}`, token, neu);
  } catch (e) {
    return ende('fehler', 'schreiben_fehlgeschlagen', e instanceof Error ? e.message : String(e));
  }
  if (put.status !== 200) return ende('fehler', 'schreiben_fehlgeschlagen', `HTTP ${put.status}`);

  // 10. Read again to check.
  let nachher: ApiAntwort;
  try {
    nachher = await d.http('GET', url, token);
  } catch (e) {
    return ende('fehler', 'kontrolle_fehlgeschlagen', e instanceof Error ? e.message : String(e));
  }
  // A moved trigger is checked at its new number, and the old number must be gone from that list.
  const nOrt = kiOrt(v.element_art, nachher.body, umstellen ? `${umstellen[1]}:${a.neuRoh}` : v.feld, v.neu);
  if (umstellen && kiOrt(v.element_art, nachher.body, v.feld, v.neu)) return ende('fehler', 'kontrolle_fehlgeschlagen', 'alter Trigger noch da');
  if (nachher.status !== 200 || !nOrt || nOrt.wert !== a.neuRoh) return ende('fehler', 'kontrolle_fehlgeschlagen', `HTTP ${nachher.status}`);

  // 11. Result into the Hub, then the decision "ja" for exactly this change. The change is made; a missing row is
  // said, not hidden.
  const protokolliert = await d.protokoll(zeile('geschrieben', '')).then(() => true, () => false);
  const entschieden = protokolliert
    ? await d
        .entscheiden({
          p_kennung: d.uuid(),
          p_aenderung: kennung,
          p_entscheidung: 'ja',
          p_grund: '',
          p_container: a.container,
          p_element: element,
          p_feld: v.feld,
          p_ki_kennung: v.kennung,
          p_alt: alt,
          p_neu: neuWert,
        })
        .then(() => true, () => false)
    : false;
  return { ok: true, schritt: 'geschrieben', protokollNachtrag: !protokolliert, entscheidungNachtrag: !entschieden };
}
