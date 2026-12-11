// Write module (contract vertrag-vorschlaege.md, decision Daniel 2026-12-11): after a human Yes, ONE field at ONE tag
// in the WORKSPACE through the official Tag Manager API v2. Pure flow with injected dependencies (the chrome wiring is
// schreibenChrome.ts), so the tests run every bolt without a browser.
//
// Hard bolts, each with a test and a counter-check (tests/schreiben.test.mjs, tests/mutationen.mjs):
//  - Hub switch extension_schreiben off: no token, no protocol, no API call at all.
//  - OAuth client id still the placeholder: refused before anything else.
//  - Only T1, T2, T3; only a tag; never Custom HTML, never a parameter html or javascript (riegel in vorschlaege.ts).
//  - The Hub protocol "beabsichtigt" first. If it fails: no API call.
//  - Old value checked against the workspace (T1 by sha256). If it differs: no write, protocol abgelehnt_alt_passt_nicht.
//  - Exactly one field changed (nurEinFeld). Write with the tag fingerprint. Read again to check.
//  - The only API path this module builds is the one of a single tag in a workspace (tagPfad). This bundle contains
//    no path for container snapshots, their release or a quick test (probe in tests/schreiben-bundle.test.mjs).
import {
  altPasst,
  neuIstDa,
  neuSetzen,
  nurEinFeld,
  protokollWerte,
  riegel,
  type ApiTag,
  type Vorschlag,
  type VorschlaegeAntwort,
} from '../shared/vorschlaege';

/** Placeholder in public/manifest.json until Daniel has created the OAuth client (Google Cloud, type Chrome extension). */
export const CLIENT_ID_PLATZHALTER = 'OAUTH_CLIENT_ID_FEHLT_BITTE_EINTRAGEN';

const API = 'https://tagmanager.googleapis.com/tagmanager/v2/';

/** What the content script hands over: the open container (ids from the GTM address) and the suggestion. */
export interface SchreibAuftrag {
  /** Public container id (GTM-XXXX), for the Hub. */
  container: string;
  accountId: string;
  containerId: string;
  workspaceId: string;
  vorschlagId: number;
}

export type Schritt = 'beabsichtigt' | 'geschrieben' | 'abgelehnt_alt_passt_nicht' | 'fehler';

/** Arguments of agenten_geraet_aenderung_protokollieren (the device transport adds p_kennwort). */
export interface ProtokollArgs {
  p_vorschlag: number;
  p_kennung: string;
  p_schritt: Schritt;
  p_container: string;
  p_workspace: string;
  p_element: unknown;
  p_feld: string;
  p_alt: unknown;
  p_neu: unknown;
  p_detail: string;
}

export interface ApiAntwort {
  status: number;
  body: unknown;
}

export interface SchreibDeps {
  /** client_id from the manifest. */
  clientId(): string;
  /** Fresh read of the Hub (never a cached answer). Throws without a connection. */
  hubLesen(container: string): Promise<VorschlaegeAntwort>;
  /** One protocol row in the Hub. Throws when the Hub refuses or is unreachable. */
  protokoll(args: ProtokollArgs): Promise<unknown>;
  /** OAuth token of the Chrome profile (chrome.identity.getAuthToken). Throws without one. */
  token(): Promise<string>;
  /** HTTP call to the Tag Manager API. Only GET and PUT exist here. */
  http(method: 'GET' | 'PUT', url: string, token: string, body?: unknown): Promise<ApiAntwort>;
  uuid(): string;
}

export type SchreibErgebnis =
  | { ok: true; schritt: 'geschrieben'; protokollNachtrag: boolean }
  | { ok: false; grund: string; detail?: string; geschrieben: false };

const nein = (grund: string, detail?: string): SchreibErgebnis => ({ ok: false, grund, detail, geschrieben: false });

/** The path of one tag in one workspace. Only digits go in. */
export function tagPfad(a: Pick<SchreibAuftrag, 'accountId' | 'containerId' | 'workspaceId'>, tagId: string): string | null {
  if (![a.accountId, a.containerId, a.workspaceId, tagId].every((x) => /^\d+$/.test(x))) return null;
  return `accounts/${a.accountId}/containers/${a.containerId}/workspaces/${a.workspaceId}/tags/${tagId}`;
}

const istTag = (b: unknown): b is ApiTag => typeof b === 'object' && b !== null && !Array.isArray(b);

/** Runs the whole flow for one suggestion. Never throws; every refusal has a reason. */
export async function schreibeVorschlag(a: SchreibAuftrag, d: SchreibDeps): Promise<SchreibErgebnis> {
  // 1. Nothing without the OAuth client of the extension.
  const clientId = d.clientId();
  if (!clientId || clientId.includes(CLIENT_ID_PLATZHALTER)) return nein('oauth_client_fehlt');
  if (!/^GTM-[A-Z0-9]+$/.test(a.container)) return nein('container_id');

  // 2. The Hub decides, freshly read: switch on, the suggestion allows Yes.
  let antwort: VorschlaegeAntwort;
  try {
    antwort = await d.hubLesen(a.container);
  } catch (e) {
    return nein('hub_nicht_erreichbar', e instanceof Error ? e.message : String(e));
  }
  if (antwort.schreiben_an !== true) return nein('schalter_aus');
  const v: Vorschlag | undefined = antwort.faelle.flatMap((f) => f.vorschlaege).find((x) => x.vorschlag_id === a.vorschlagId);
  if (!v) return nein('vorschlag_nicht_gefunden');
  if (v.ja_erlaubt !== true) return nein('kein_ja', v.grund_kein_ja ?? undefined);
  if (v.zustand === 'nein') return nein('schon_abgelehnt');

  // 3. Bolts on the suggestion itself.
  const r1 = riegel(v);
  if (r1) return nein(r1);
  const pfad = tagPfad(a, v.element.id);
  if (!pfad) return nein('ids_aus_adresse');

  // 4. Login of the Chrome profile.
  let token: string;
  try {
    token = await d.token();
  } catch (e) {
    return nein('anmeldung_fehlt', e instanceof Error ? e.message : String(e));
  }

  // 5. Protocol first. If the Hub does not take it, nothing is written.
  const kennung = d.uuid();
  const werte = protokollWerte(v);
  const zeile = (schritt: Schritt, detail: string): ProtokollArgs => ({
    p_vorschlag: v.vorschlag_id,
    p_kennung: kennung,
    p_schritt: schritt,
    p_container: a.container,
    p_workspace: a.workspaceId,
    p_element: v.element,
    p_feld: v.feld,
    p_alt: werte.alt,
    p_neu: werte.neu,
    p_detail: detail,
  });
  try {
    await d.protokoll(zeile('beabsichtigt', ''));
  } catch (e) {
    return nein('protokoll_fehlgeschlagen', e instanceof Error ? e.message : String(e));
  }
  const ende = async (schritt: Schritt, grund: string, detail: string): Promise<SchreibErgebnis> => {
    await d.protokoll(zeile(schritt, detail)).catch(() => undefined);
    return nein(grund, detail);
  };

  // 6. The tag as it is in the workspace now.
  const url = API + pfad;
  let vorher: ApiAntwort;
  try {
    vorher = await d.http('GET', url, token);
  } catch (e) {
    return ende('fehler', 'lesen_fehlgeschlagen', e instanceof Error ? e.message : String(e));
  }
  if (vorher.status !== 200 || !istTag(vorher.body)) return ende('fehler', 'lesen_fehlgeschlagen', `HTTP ${vorher.status}`);
  const tag = vorher.body;
  const r2 = riegel(v, tag);
  if (r2) return ende('fehler', r2, r2);
  if (tag.type !== v.element.typ) return ende('fehler', 'anderes_element', 'typ');

  // 7. Old value against the workspace.
  if (!(await altPasst(v, tag))) return ende('abgelehnt_alt_passt_nicht', 'alt_passt_nicht', '');

  // 8. Exactly one field, then write with the fingerprint.
  const neu = neuSetzen(v, tag);
  if (!neu || !nurEinFeld(tag, neu, v.feld)) return ende('fehler', 'mehr_als_ein_feld', 'mehr_als_ein_feld');
  if (!tag.fingerprint) return ende('fehler', 'kein_fingerprint', 'kein_fingerprint');
  let put: ApiAntwort;
  try {
    put = await d.http('PUT', `${url}?fingerprint=${encodeURIComponent(tag.fingerprint)}`, token, neu);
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
  if (nachher.status !== 200 || !istTag(nachher.body) || !neuIstDa(v, nachher.body)) return ende('fehler', 'kontrolle_fehlgeschlagen', `HTTP ${nachher.status}`);

  // 10. Result into the Hub. The change is made; a missing row is said, not hidden.
  const protokolliert = await d.protokoll(zeile('geschrieben', '')).then(() => true, () => false);
  return { ok: true, schritt: 'geschrieben', protokollNachtrag: !protokolliert };
}
