// Write module for suggestions of Claude (Go Daniel 14.12.2026 for extension_ki_schreiben, Hub contract of the same
// day). After the person ticked the row in the panel and confirmed: ONE field at ONE existing tag or variable in the
// WORKSPACE through the official Tag Manager API v2. Pure flow with injected dependencies (the chrome wiring is
// schreibenChrome.ts), so the tests run every bolt without a browser.
//
// The same bolts as the rule suggestions (gtmSchreiben.ts), each with a test (tests/ki-schreiben.test.mjs) and a
// counter-check (ki-schreiben-* in tests/mutationen.mjs):
//  - OAuth client id still the placeholder: refused before anything else.
//  - Only a tag or a variable (never a trigger), never Custom HTML (html), never Custom JavaScript (jsm), never a field
//    html or javascript or any other code field, never a value of the form code, only the fields src/shared/kiFeld.ts
//    can write. Nothing is created, nothing deleted.
//  - The Hub decides, freshly read: ki_schreiben must be exactly true (extension_schreiben AND extension_ki_schreiben).
//  - Hub protocol "beabsichtigt" first. If it fails: no API call (the Hub answers 55000 when its switch is off).
//  - Old value against the workspace: the value the panel resolved locally must be the one in the workspace now.
//    Otherwise no write, protocol abgelehnt_alt_passt_nicht.
//  - Exactly one parameter changed (nurEinParameter). Write with the element fingerprint. Read again to check.
//  - Protocol geschrieben, then the decision "ja" with p_aenderung = the kennung of these protocol rows.
//  - To the Hub only the values of the suggestion (placeholders) and the sha256 of the real values, never an id.
//  - The only API path built here is the one of a single tag or variable in a workspace (kiElementPfad).
import { klassifiziere } from '../hub/ki-einschaetzung.mjs';
import { enthaeltKennung, istCodeFeld, istCodeTyp, KI_ELEMENT_ARTEN, KI_NEU_ARTEN, kiFeldTeile, kiSetzen, kiStelle, kiTyp, kiWert, kiWertPasst, nurEinParameter } from '../shared/kiFeld';
import type { ApiParam, VorschlaegeAntwort } from '../shared/vorschlaege';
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
}

/** Arguments of agenten_ki_aenderung_protokollieren (the device transport adds p_kennwort). */
export interface KiProtokollArgs {
  p_kennung: string;
  p_schritt: Schritt;
  p_container: string;
  p_workspace: string;
  p_element: { art: string; id: string; typ: string; name: string };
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

/** The path of one tag or variable in one workspace. Only digits go in; any other kind has no path. */
export function kiElementPfad(a: Pick<KiSchreibAuftrag, 'accountId' | 'containerId' | 'workspaceId'>, art: string, id: string): string | null {
  if (![a.accountId, a.containerId, a.workspaceId, id].every((x) => typeof x === 'string' && /^\d+$/.test(x))) return null;
  const teil = art === 'tag' ? 'tags' : art === 'variable' ? 'variables' : null;
  return teil ? `accounts/${a.accountId}/containers/${a.containerId}/workspaces/${a.workspaceId}/${teil}/${id}` : null;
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
  if (!KI_NEU_ARTEN.includes(v.neu.art)) return 'neu_art';
  if (typeof a.altRoh !== 'string' || typeof a.neuRoh !== 'string') return 'wert_fehlt';
  // The real new value: its form, and never code (the parameter type is checked again on the element itself).
  if (!kiWertPasst('', v.neu, a.neuRoh) || klassifiziere(kiFeldTeile(v.feld).zeile ?? v.feld, a.neuRoh).art === 'code') return 'wert_nicht_schreibbar';
  if (typeof v.kennung !== 'string' || !/^[a-z][0-9]{1,3}$/.test(v.kennung)) return 'ki_kennung';
  // What goes to the Hub carries placeholders, never a measurement or ads id in clear text.
  if (enthaeltKennung(JSON.stringify([v.alt, v.neu, a.element.name ?? '']))) return 'kennung_im_protokoll';
  return null;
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
  const element = { art: v.element_art, id: v.element_id, typ: a.element.typ, name: a.element.name ?? '' };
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

  // 6. The element as it is in the workspace now.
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
  const idFeld = v.element_art === 'tag' ? el.tagId : el.variableId;
  if (idFeld !== undefined && String(idFeld) !== v.element_id) return ende('fehler', 'anderes_element', 'id');
  const params = (Array.isArray(el.parameter) ? el.parameter : []) as ApiParam[];
  const stelle = kiStelle(params, v.feld);
  if (!stelle) return ende('fehler', 'feld_nicht_schreibbar', 'feld');
  if (!kiWertPasst(kiTyp(params, stelle), v.neu, a.neuRoh)) return ende('fehler', 'wert_nicht_schreibbar', 'typ');

  // 7. Old value against the workspace.
  if (kiWert(params, stelle) !== a.altRoh) return ende('abgelehnt_alt_passt_nicht', 'alt_passt_nicht', '');
  if (a.altRoh === a.neuRoh) return ende('fehler', 'schon_so', 'schon_so');

  // 8. Exactly one parameter, then write with the fingerprint.
  const neu = { ...(JSON.parse(JSON.stringify(el)) as Record<string, unknown>), parameter: kiSetzen(params, stelle, a.neuRoh) };
  if (!nurEinParameter(el, neu, kiFeldTeile(v.feld).key)) return ende('fehler', 'mehr_als_ein_feld', 'mehr_als_ein_feld');
  if (typeof el.fingerprint !== 'string' || !el.fingerprint) return ende('fehler', 'kein_fingerprint', 'kein_fingerprint');
  let put: ApiAntwort;
  try {
    put = await d.http('PUT', `${url}?fingerprint=${encodeURIComponent(el.fingerprint)}`, token, neu);
  } catch (e) {
    return ende('fehler', 'schreiben_fehlgeschlagen', e instanceof Error ? e.message : String(e));
  }
  if (put.status !== 200) return ende('fehler', 'schreiben_fehlgeschlagen', `HTTP ${put.status}`);

  // 9. Read again to check.
  let nachher: ApiAntwort;
  try {
    nachher = await d.http('GET', url, token);
  } catch (e) {
    return ende('fehler', 'kontrolle_fehlgeschlagen', e instanceof Error ? e.message : String(e));
  }
  const nParams = istObj(nachher.body) && Array.isArray(nachher.body.parameter) ? (nachher.body.parameter as ApiParam[]) : [];
  const nStelle = kiStelle(nParams, v.feld);
  if (nachher.status !== 200 || !nStelle || kiWert(nParams, nStelle) !== a.neuRoh) return ende('fehler', 'kontrolle_fehlgeschlagen', `HTTP ${nachher.status}`);

  // 10. Result into the Hub, then the decision "ja" for exactly this change. The change is made; a missing row is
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
