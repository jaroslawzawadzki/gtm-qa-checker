// What Yes and No on a suggestion card do (content script side).
//  No: the decision with its reason goes to the Hub through the outbox (idempotent id). Nothing is written.
//  Yes: the service worker runs the write module (official Tag Manager API, one field at one tag in the workspace,
//  every bolt in src/background/gtmSchreiben.ts); after it went through, the decision goes to the Hub the same way.
//  After a write the GTM view reloads, so GTM shows the new state.
import { CLIENT_ID_PLATZHALTER, type SchreibAuftrag, type SchreibErgebnis } from '../background/gtmSchreiben';
import type { KiSchreibAuftrag, KiSchreibErgebnis } from '../background/kiSchreiben';
import { SCHREIBTEIL } from '../shared/fassung';
import { hubSync } from '../shared/hubSyncInstance';
import type { RuntimeMsg } from '../shared/messages';
import type { GtmContext } from '../shared/types';
import type { VorschlagKarte } from './vorschlagAnzeige';
import { tk, type KartenAktionen } from './vorschlagKarte';
import { lokalerStand, merkeStand } from './vorschlagStand';
import { defineMessages } from '../i18n';

const g = defineMessages({
  en: {
    oauth_client_fehlt: 'OAuth client missing in the extension',
    hub_nicht_erreichbar: 'Hub not reachable',
    schalter_aus: 'writing is off in the Hub',
    kein_ja: 'the Hub allows no Yes',
    vorschlag_nicht_gefunden: 'suggestion no longer in the Hub',
    schon_abgelehnt: 'already decided No',
    anmeldung_fehlt: 'no Google login for writing',
    protokoll_fehlgeschlagen: 'the Hub did not take the protocol, nothing written',
    alt_passt_nicht: 'the old value is no longer in the workspace',
    lesen_fehlgeschlagen: 'could not read the tag',
    schreiben_fehlgeschlagen: 'Google refused the change',
    kontrolle_fehlgeschlagen: 'check after writing failed',
    mehr_als_ein_feld: 'would change more than one field',
    anderes_element: 'the tag in the workspace is a different one',
    ids_aus_adresse: 'no workspace in the address',
    keine_antwort: 'no answer from the extension',
    entscheidung: 'decision not saved',
    feld_nicht_schreibbar: 'the extension does not write this field yet',
    wert_nicht_schreibbar: 'the extension does not write this value yet',
    html_tag: 'Custom HTML tags are never changed',
    js_variable: 'Custom JavaScript variables are never changed',
    code_feld: 'code fields are never changed',
    code_wert: 'the value is code',
    schon_so: 'the field already has the new value',
    kennung_im_protokoll: 'an id in clear text would go to the Hub',
    betroffene_tags_fehlen: 'it is not known which tags use this trigger',
    betroffene_tags_geaendert: 'other tags use this trigger now than were shown; nothing written',
    tags_lesen_fehlgeschlagen: 'the tags of the workspace could not be read; nothing written',
    protokoll_fehlt: 'Created; the Hub protocol or the decision is missing.',
    name_vergeben: 'a variable with this name exists in the workspace now; nothing created',
    variablen_lesen_fehlgeschlagen: 'the variables of the workspace could not be read; nothing created',
    anlage_typ: 'this kind of variable is never created',
    name_praefix: 'the name does not follow the naming rule',
    anlage_feld: 'a field of the new variable is not allowed',
  },
  de: {
    oauth_client_fehlt: 'OAuth-Client fehlt in der Extension',
    hub_nicht_erreichbar: 'Hub nicht erreichbar',
    schalter_aus: 'Schreiben ist im Hub aus',
    kein_ja: 'der Hub erlaubt kein Ja',
    vorschlag_nicht_gefunden: 'Vorschlag nicht mehr im Hub',
    schon_abgelehnt: 'schon mit Nein entschieden',
    anmeldung_fehlt: 'keine Google-Anmeldung zum Schreiben',
    protokoll_fehlgeschlagen: 'der Hub hat das Protokoll nicht angenommen, nichts geschrieben',
    alt_passt_nicht: 'der alte Wert steht nicht mehr im Workspace',
    lesen_fehlgeschlagen: 'Tag konnte nicht gelesen werden',
    schreiben_fehlgeschlagen: 'Google hat die Änderung abgelehnt',
    kontrolle_fehlgeschlagen: 'Kontrolle nach dem Schreiben fehlgeschlagen',
    mehr_als_ein_feld: 'würde mehr als ein Feld ändern',
    anderes_element: 'das Tag im Workspace ist ein anderes',
    ids_aus_adresse: 'kein Workspace in der Adresse',
    keine_antwort: 'keine Antwort der Extension',
    entscheidung: 'Entscheidung nicht gespeichert',
    feld_nicht_schreibbar: 'dieses Feld schreibt die Erweiterung noch nicht',
    wert_nicht_schreibbar: 'diesen Wert schreibt die Erweiterung noch nicht',
    html_tag: 'Custom-HTML-Tags werden nie geändert',
    js_variable: 'Custom-JavaScript-Variablen werden nie geändert',
    code_feld: 'Code-Felder werden nie geändert',
    code_wert: 'der Wert ist Code',
    schon_so: 'das Feld hat den neuen Wert schon',
    kennung_im_protokoll: 'eine Kennung im Klartext ginge an den Hub',
    betroffene_tags_fehlen: 'welche Tags diesen Trigger nutzen, ist nicht bekannt',
    betroffene_tags_geaendert: 'den Trigger nutzen jetzt andere Tags als angezeigt; nichts geschrieben',
    tags_lesen_fehlgeschlagen: 'die Tags des Workspace konnten nicht gelesen werden; nichts geschrieben',
    protokoll_fehlt: 'Angelegt; im Hub fehlt das Protokoll oder die Entscheidung.',
    name_vergeben: 'eine Variable mit diesem Namen gibt es jetzt im Workspace; nichts angelegt',
    variablen_lesen_fehlgeschlagen: 'die Variablen des Workspace konnten nicht gelesen werden; nichts angelegt',
    anlage_typ: 'diese Art Variable wird nie angelegt',
    name_praefix: 'der Name folgt nicht der Namensregel',
    anlage_feld: 'ein Feld der neuen Variable ist nicht erlaubt',
  },
  pl: {
    oauth_client_fehlt: 'brak klienta OAuth w rozszerzeniu',
    hub_nicht_erreichbar: 'Hub niedostępny',
    schalter_aus: 'zapis jest wyłączony w Hubie',
    kein_ja: 'Hub nie pozwala na Tak',
    vorschlag_nicht_gefunden: 'propozycji nie ma już w Hubie',
    schon_abgelehnt: 'już zdecydowano Nie',
    anmeldung_fehlt: 'brak logowania Google do zapisu',
    protokoll_fehlgeschlagen: 'Hub nie przyjął protokołu, nic nie zapisano',
    alt_passt_nicht: 'starej wartości nie ma już w workspace',
    lesen_fehlgeschlagen: 'nie udało się odczytać tagu',
    schreiben_fehlgeschlagen: 'Google odrzucił zmianę',
    kontrolle_fehlgeschlagen: 'kontrola po zapisie nie powiodła się',
    mehr_als_ein_feld: 'zmieniłoby więcej niż jedno pole',
    anderes_element: 'tag w workspace jest inny',
    ids_aus_adresse: 'brak workspace w adresie',
    keine_antwort: 'brak odpowiedzi rozszerzenia',
    entscheidung: 'decyzja nie została zapisana',
    feld_nicht_schreibbar: 'rozszerzenie jeszcze nie zapisuje tego pola',
    wert_nicht_schreibbar: 'rozszerzenie jeszcze nie zapisuje tej wartości',
    html_tag: 'tagi Custom HTML nigdy nie są zmieniane',
    js_variable: 'zmienne Custom JavaScript nigdy nie są zmieniane',
    code_feld: 'pola z kodem nigdy nie są zmieniane',
    code_wert: 'wartość jest kodem',
    schon_so: 'pole ma już nową wartość',
    kennung_im_protokoll: 'identyfikator jawnym tekstem trafiłby do Hubu',
    betroffene_tags_fehlen: 'nie wiadomo, które tagi używają tego wyzwalacza',
    betroffene_tags_geaendert: 'tego wyzwalacza używają teraz inne tagi niż pokazane; nic nie zapisano',
    tags_lesen_fehlgeschlagen: 'nie udało się odczytać tagów workspace; nic nie zapisano',
    protokoll_fehlt: 'Utworzono; w Hubie brakuje protokołu lub decyzji.',
    name_vergeben: 'zmienna o tej nazwie istnieje teraz w obszarze roboczym; nic nie utworzono',
    variablen_lesen_fehlgeschlagen: 'nie udało się odczytać zmiennych obszaru roboczego; nic nie utworzono',
    anlage_typ: 'ten rodzaj zmiennej nigdy nie jest tworzony',
    name_praefix: 'nazwa nie jest zgodna z zasadą nazewnictwa',
    anlage_feld: 'pole nowej zmiennej jest niedozwolone',
  },
});

type GrundKey = Parameters<typeof g>[0];
const KEYS = new Set<string>(['oauth_client_fehlt', 'hub_nicht_erreichbar', 'schalter_aus', 'kein_ja', 'vorschlag_nicht_gefunden', 'schon_abgelehnt', 'anmeldung_fehlt', 'protokoll_fehlgeschlagen', 'alt_passt_nicht', 'lesen_fehlgeschlagen', 'schreiben_fehlgeschlagen', 'kontrolle_fehlgeschlagen', 'mehr_als_ein_feld', 'anderes_element', 'ids_aus_adresse', 'keine_antwort', 'entscheidung', 'feld_nicht_schreibbar', 'wert_nicht_schreibbar', 'html_tag', 'js_variable', 'code_feld', 'code_wert', 'schon_so', 'kennung_im_protokoll', 'betroffene_tags_fehlen', 'betroffene_tags_geaendert', 'tags_lesen_fehlgeschlagen']);
/** Text of a refusal reason of the write module (unknown codes stay as they are). */
export const grundLabel = (code: string): string => (KEYS.has(code) ? g(code as GrundKey) : code);

/** Is the write path set up (OAuth client id present and not the placeholder)? */
export function schreibenEingerichtet(clientId: string | undefined): boolean {
  return !!clientId && !clientId.includes(CLIENT_ID_PLATZHALTER);
}

/**
 * The actions for the cards of one container and workspace.
 *  Yes: first the write (service worker, every bolt there), and only when it went through the decision "ja" goes to
 *  the Hub (outbox). So nothing is ever shown or counted as accepted after a failed write.
 *  No: the decision with its reason goes to the Hub (outbox). Nothing is written.
 * reload: what happens after a write (the GTM view reloads, so GTM shows the new state).
 */
export function kartenAktionen(
  ctx: GtmContext,
  workspaceId: string | null,
  o: { reload?: () => void; amFeldZeigen?: (k: VorschlagKarte) => void; nachEntscheidung?: () => void } = {},
): KartenAktionen {
  const reload = o.reload ?? (() => location.reload());
  // Store build without the write part (src/shared/fassung.ts): both actions refuse, and the code below is not in the
  // bundle (the condition is a constant at build time). The cards offer neither button there.
  if (!SCHREIBTEIL) {
    const aus = async () => ({ ok: false, text: tk('fehler', { why: g('schalter_aus') }) });
    return { schreibenEingerichtet: false, stand: lokalerStand, amFeldZeigen: o.amFeldZeigen, nein: aus, ja: aus };
  }
  return {
    schreibenEingerichtet: schreibenEingerichtet(chrome.runtime.getManifest().oauth2?.client_id),
    stand: lokalerStand,
    amFeldZeigen: o.amFeldZeigen,
    async nein(k: VorschlagKarte, grund: string) {
      const r = await hubSync.entscheiden({ vorschlag: k.vorschlag.vorschlag_id, entscheidung: 'nein', grund });
      if (!r.queued) return { ok: false, text: tk('fehler', { why: r.why ?? g('entscheidung') }) };
      merkeStand(k.vorschlag.vorschlag_id, 'nein');
      o.nachEntscheidung?.();
      return { ok: true, text: r.sent ? '' : tk('wartet') };
    },
    neuLaden: () => void setTimeout(reload, 2500),
    async ja(k: VorschlagKarte, opt?: { ohneReload?: boolean }) {
      if (!ctx.publicId || !ctx.accountId || !ctx.containerId || !workspaceId) return { ok: false, text: tk('fehler', { why: g('ids_aus_adresse') }) };
      const auftrag: SchreibAuftrag = { container: ctx.publicId, accountId: ctx.accountId, containerId: ctx.containerId, workspaceId, vorschlagId: k.vorschlag.vorschlag_id };
      let r: SchreibErgebnis | undefined;
      try {
        r = (await chrome.runtime.sendMessage({ type: 'vorschlag:schreiben', auftrag } satisfies RuntimeMsg)) as SchreibErgebnis | undefined;
      } catch {
        r = undefined;
      }
      if (!r || typeof r !== 'object') return { ok: false, text: tk('fehler', { why: g('keine_antwort') }) };
      // Only an explicit ok: true counts as written; any other answer is a refusal with a readable reason.
      if (r.ok !== true) return { ok: false, text: tk('fehler', { why: typeof r.grund === 'string' && r.grund ? grundLabel(r.grund) : g('keine_antwort') }) };
      merkeStand(k.vorschlag.vorschlag_id, 'ja');
      // The change is made; the decision waits in the outbox if the Hub is unreachable right now.
      await hubSync.entscheiden({ vorschlag: k.vorschlag.vorschlag_id, entscheidung: 'ja', grund: '' });
      o.nachEntscheidung?.();
      if (!opt?.ohneReload) setTimeout(reload, 2500);
      return { ok: true, text: '' };
    },
  };
}

/** Is writing set up in this build (write part in the bundle, OAuth client id present and not the placeholder)? */
export function schreibenEingerichtetJetzt(): boolean {
  return SCHREIBTEIL && schreibenEingerichtet(chrome.runtime.getManifest().oauth2?.client_id);
}

/**
 * One suggestion of Claude into the workspace: the service worker runs every bolt (src/background/kiSchreiben.ts),
 * writes the Hub protocol and, after the write, the decision "ja". No reload here: the panel reloads once at the end.
 * send: the message channel (chrome.runtime.sendMessage), handed in for the tests.
 */
export async function kiSchreibenSenden(
  auftrag: KiSchreibAuftrag | null,
  send: (msg: RuntimeMsg) => Promise<unknown> = (msg) => chrome.runtime.sendMessage(msg),
): Promise<{ ok: boolean; text: string }> {
  if (!SCHREIBTEIL) return { ok: false, text: tk('fehler', { why: g('schalter_aus') }) };
  if (!auftrag) return { ok: false, text: tk('fehler', { why: g('ids_aus_adresse') }) };
  let r: KiSchreibErgebnis | undefined;
  try {
    r = (await send({ type: 'ki:schreiben', auftrag })) as KiSchreibErgebnis | undefined;
  } catch {
    r = undefined;
  }
  if (!r || typeof r !== 'object') return { ok: false, text: tk('fehler', { why: g('keine_antwort') }) };
  // Only an explicit ok: true counts as written.
  if (r.ok !== true) return { ok: false, text: tk('fehler', { why: typeof r.grund === 'string' && r.grund ? grundLabel(r.grund) : g('keine_antwort') }) };
  return { ok: true, text: r.protokollNachtrag || r.entscheidungNachtrag ? g('protokoll_fehlt') : '' };
}

/**
 * Steps of a suggestion of Claude (Daniel 15.12.2026): the read-only check of an old value before the first write,
 * the creation of the variable of step 1, and one change. Each answers ok, or the reason in words (no prefix: the
 * card says "Not changed" or "Partly changed" itself). Only an explicit answer counts.
 */
export async function kiSchrittSenden(
  msg: Extract<RuntimeMsg, { type: 'ki:vorpruefen' | 'ki:anlegen' | 'ki:schreiben' | 'ki:elemente' }>,
  send: (msg: RuntimeMsg) => Promise<unknown> = (m) => chrome.runtime.sendMessage(m),
): Promise<{ ok: boolean; why: string; fertig?: number }> {
  if (!SCHREIBTEIL) return { ok: false, why: g('schalter_aus') };
  let r: unknown;
  try {
    r = await send(msg);
  } catch {
    r = undefined;
  }
  if (!r || typeof r !== 'object') return { ok: false, why: g('keine_antwort') };
  const o = r as { ok?: unknown; grund?: unknown };
  if (msg.type === 'ki:elemente' && o.ok !== true) return {ok:false,why:typeof o.grund === 'string' ? grundLabel(o.grund) : g('keine_antwort'),fertig:Number((r as {fertig?:number}).fertig) || 0};
  if (msg.type === 'ki:vorpruefen') return o.grund === null ? { ok: true, why: '' } : { ok: false, why: typeof o.grund === 'string' && o.grund ? grundLabel(o.grund) : g('keine_antwort') };
  if (o.ok !== true) return { ok: false, why: typeof o.grund === 'string' && o.grund ? grundLabel(o.grund) : g('keine_antwort') };
  return { ok: true, why: '' };
}
