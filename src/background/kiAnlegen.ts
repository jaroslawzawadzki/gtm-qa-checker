// Create module for the step variable_anlegen of a suggestion of Claude (Daniel 15.12.2026, Zielzustand C). After the
// person accepted the card and confirmed: ONE new variable in the WORKSPACE through the official Tag Manager API v2.
// Pure flow with injected dependencies (the chrome wiring is schreibenChrome.ts), so the tests run every bolt without
// a browser.
//
// Bolts, each with a test (tests/ki-anlegen.test.mjs) and a counter-check (ki-anlegen-* in tests/mutationen.mjs):
//  - OAuth client id still the placeholder: refused before anything else.
//  - Only the code-free types of the Hub contract (v data layer, c constant, awec user-provided data), checked with the
//    Hub's own anlageFehler (type, fixed name prefix, fields per type, value forms, never code). Never Custom JavaScript.
//  - The body for the API carries exactly the fields of the step, in its order, with the parameter type of the field;
//    name and type equal the step; a text value is never code and never has braces or angle brackets.
//  - The Hub decides, freshly read: ki_schreiben must be exactly true.
//  - Hub protocol "beabsichtigt" first (agenten_geraet_ki_anlage_protokollieren). If it fails: no API call.
//  - The name must be free in the workspace now (every page of the variable list read): else no create, protocol
//    abgelehnt_name_vergeben.
//  - POST into the variable list of the workspace, then GET the new variable: type, name and every field as sent.
//  - Protocol geschrieben with the new id. Never a version, never publish.
//  - To the Hub only the step as Claude wrote it (placeholders), never an id in clear text.
import { anlageFehler, ANLAGE_TYPEN, klassifiziere } from '../hub/ki-einschaetzung.mjs';
import { enthaeltKennung } from '../shared/kiFeld';
import type { VorschlaegeAntwort } from '../shared/vorschlaege';
import { CLIENT_ID_PLATZHALTER, type ApiAntwort } from './gtmSchreiben';

const API = 'https://tagmanager.googleapis.com/tagmanager/v2/';

export interface KiAnlageFeld {
  feld: string;
  art: 'auswahl' | 'text' | 'variable';
  wert: string;
}

/** What the content script hands over after the confirmation in the panel. */
export interface KiAnlageAuftrag {
  container: string;
  accountId: string;
  containerId: string;
  workspaceId: string;
  /** <suggestion>/<step>, for example v2/1. */
  kiKennung: string;
  /** The step as Claude wrote it (placeholders): this goes to the Hub. */
  variable: { typ: string; name: string; felder: KiAnlageFeld[] };
  /** The body for the API, resolved locally (real ids and variable names). Never to the Hub. */
  api: { name: string; type: string; parameter: { type: string; key: string; value: string }[] };
}

export type AnlageSchritt = 'beabsichtigt' | 'geschrieben' | 'abgelehnt_name_vergeben' | 'fehler';

/** Arguments of agenten_ki_anlage_protokollieren (the device transport adds p_kennwort). */
export interface KiAnlageProtokollArgs {
  p_kennung: string;
  p_schritt: AnlageSchritt;
  p_container: string;
  p_workspace: string;
  p_variable: KiAnlageAuftrag['variable'];
  p_neue_id: string | null;
  p_ki_kennung: string;
  p_detail: string;
}

export interface KiAnlegenDeps {
  clientId(): string;
  hubLesen(container: string): Promise<VorschlaegeAntwort>;
  protokoll(args: KiAnlageProtokollArgs): Promise<unknown>;
  token(): Promise<string>;
  http(method: 'GET' | 'POST', url: string, token: string, body?: unknown): Promise<ApiAntwort>;
  uuid(): string;
}

export type KiAnlegenErgebnis =
  | { ok: true; neueId: string; protokollNachtrag: boolean }
  | { ok: false; grund: string; detail?: string; geschrieben: false };

const nein = (grund: string, detail?: string): KiAnlegenErgebnis => ({ ok: false, grund, detail, geschrieben: false });
const istObj = (b: unknown): b is Record<string, unknown> => typeof b === 'object' && b !== null && !Array.isArray(b);
const nurZiffern = (...x: unknown[]): boolean => x.every((s) => typeof s === 'string' && /^\d+$/.test(s));

/** Parameter type the API expects for a field of a variable to create. */
export const ANLAGE_PARAMETER_TYP: Readonly<Record<string, string>> = { dataLayerVersion: 'integer', setDefaultValue: 'boolean' };

/** The path of the variable list of one workspace. Only digits go in. */
export function kiVariablenPfad(a: Pick<KiAnlageAuftrag, 'accountId' | 'containerId' | 'workspaceId'>): string | null {
  return nurZiffern(a.accountId, a.containerId, a.workspaceId) ? `accounts/${a.accountId}/containers/${a.containerId}/workspaces/${a.workspaceId}/variables` : null;
}

/** Why this order may never be written, or null. Checked before anything is fetched. */
export function kiAnlageRiegel(a: KiAnlageAuftrag): string | null {
  if (!istObj(a) || !istObj(a.variable) || !istObj(a.api) || !Array.isArray(a.api.parameter) || !Array.isArray(a.variable.felder)) return 'auftrag';
  const v = a.variable;
  if (!(ANLAGE_TYPEN as readonly string[]).includes(v.typ)) return 'anlage_typ';
  const f = anlageFehler({ typ: v.typ, name: v.name, felder: v.felder });
  if (f) return f.split(':')[0];
  // The body is the step: same type and name, exactly its fields in its order, each with the type of its field.
  if (a.api.type !== v.typ) return 'anlage_typ';
  if (a.api.name !== v.name) return 'name_praefix';
  if (a.api.parameter.length !== v.felder.length) return 'anlage_feld';
  for (const [i, p] of a.api.parameter.entries()) {
    const s = v.felder[i];
    if (!istObj(p) || p.key !== s.feld || typeof p.value !== 'string' || p.type !== (ANLAGE_PARAMETER_TYP[s.feld] ?? 'template')) return 'anlage_feld';
    if (s.art === 'auswahl' && p.value !== s.wert) return 'anlage_feld';
    if (s.art === 'variable' && !/^\{\{[^{}<>]{1,120}\}\}$/.test(p.value)) return 'anlage_feld';
    if (s.art === 'text' && (/[{}<>]/.test(p.value) || p.value.length > 200 || klassifiziere(s.feld, p.value).art === 'code')) return 'anlage_feld';
  }
  if (typeof a.kiKennung !== 'string' || !/^v[0-9]{1,3}\/[0-9]{1,2}$/.test(a.kiKennung)) return 'ki_kennung';
  // What goes to the Hub carries placeholders, never a measurement or ads id in clear text.
  if (enthaeltKennung(JSON.stringify(v))) return 'kennung_im_protokoll';
  return null;
}

const MAX_SEITEN = 50;

/** The names of every variable in the workspace now (every page), or null when the list cannot be read whole. */
export async function variablenNamen(pfad: string, token: string, http: KiAnlegenDeps['http']): Promise<Set<string> | null> {
  const namen = new Set<string>();
  let seite = '';
  for (let i = 0; i < MAX_SEITEN; i++) {
    const r = await http('GET', API + pfad + (seite ? `?pageToken=${encodeURIComponent(seite)}` : ''), token);
    if (r.status !== 200 || !istObj(r.body)) return null;
    const liste = r.body.variable === undefined ? [] : r.body.variable;
    if (!Array.isArray(liste)) return null;
    for (const x of liste) {
      if (!istObj(x) || typeof x.name !== 'string') return null;
      namen.add(x.name);
    }
    const weiter = r.body.nextPageToken;
    if (typeof weiter !== 'string' || !weiter) return namen;
    seite = weiter;
  }
  return null;
}

/** Does the variable read back carry the type, the name and every field as sent? */
function wieGesendet(x: unknown, api: KiAnlageAuftrag['api']): boolean {
  if (!istObj(x) || x.type !== api.type || x.name !== api.name || !Array.isArray(x.parameter)) return false;
  const da = x.parameter as unknown[];
  return api.parameter.every((p) => da.filter((q) => istObj(q) && q.key === p.key && q.value === p.value).length === 1);
}

/** Runs the whole flow for one variable to create. Never throws; every refusal has a reason. */
export async function legeKiVariableAn(a: KiAnlageAuftrag, d: KiAnlegenDeps): Promise<KiAnlegenErgebnis> {
  // 1. Nothing without the OAuth client of the extension.
  const clientId = d.clientId();
  if (!clientId || clientId.includes(CLIENT_ID_PLATZHALTER)) return nein('oauth_client_fehlt');
  if (typeof a.container !== 'string' || !/^GTM-[A-Z0-9]+$/.test(a.container)) return nein('container_id');

  // 2. Bolts on the order itself.
  const r1 = kiAnlageRiegel(a);
  if (r1) return nein(r1);
  const pfad = kiVariablenPfad(a);
  if (!pfad) return nein('ids_aus_adresse');

  // 3. The Hub decides, freshly read.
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

  // 5. Protocol first. If the Hub does not take it, nothing is created.
  const kennung = d.uuid();
  const zeile = (schritt: AnlageSchritt, neueId: string | null, detail: string): KiAnlageProtokollArgs => ({
    p_kennung: kennung,
    p_schritt: schritt,
    p_container: a.container,
    p_workspace: a.workspaceId,
    p_variable: { typ: a.variable.typ, name: a.variable.name, felder: a.variable.felder.map((f) => ({ feld: f.feld, art: f.art, wert: f.wert })) },
    p_neue_id: neueId,
    p_ki_kennung: a.kiKennung,
    p_detail: detail,
  });
  try {
    await d.protokoll(zeile('beabsichtigt', null, ''));
  } catch (e) {
    const code = istObj(e) ? (e as { code?: unknown }).code : undefined;
    return nein(code === '55000' ? 'schalter_aus' : 'protokoll_fehlgeschlagen', e instanceof Error ? e.message : String(e));
  }
  const ende = async (schritt: AnlageSchritt, grund: string, detail: string): Promise<KiAnlegenErgebnis> => {
    await d.protokoll(zeile(schritt, null, detail)).catch(() => undefined);
    return nein(grund, detail);
  };

  // 6. The name must be free in the workspace now.
  let namen: Set<string> | null;
  try {
    namen = await variablenNamen(pfad, token, d.http);
  } catch {
    namen = null;
  }
  if (!namen) return ende('fehler', 'variablen_lesen_fehlgeschlagen', 'variablen_lesen_fehlgeschlagen');
  if (namen.has(a.api.name)) return ende('abgelehnt_name_vergeben', 'name_vergeben', '');

  // 7. Create, then read the new variable again.
  let post: ApiAntwort;
  try {
    post = await d.http('POST', API + pfad, token, { name: a.api.name, type: a.api.type, parameter: a.api.parameter });
  } catch (e) {
    return ende('fehler', 'schreiben_fehlgeschlagen', e instanceof Error ? e.message : String(e));
  }
  const neueId = istObj(post.body) ? String(post.body.variableId ?? '') : '';
  if (post.status !== 200 || !/^\d+$/.test(neueId)) return ende('fehler', 'schreiben_fehlgeschlagen', `HTTP ${post.status}`);
  let nachher: ApiAntwort;
  try {
    nachher = await d.http('GET', `${API}${pfad}/${neueId}`, token);
  } catch (e) {
    return ende('fehler', 'kontrolle_fehlgeschlagen', e instanceof Error ? e.message : String(e));
  }
  if (nachher.status !== 200 || !wieGesendet(nachher.body, a.api)) return ende('fehler', 'kontrolle_fehlgeschlagen', `HTTP ${nachher.status}`);

  // 8. Result into the Hub. The variable exists; a missing row is said, not hidden.
  const protokolliert = await d.protokoll(zeile('geschrieben', neueId, '')).then(() => true, () => false);
  return { ok: true, neueId, protokollNachtrag: !protokolliert };
}
