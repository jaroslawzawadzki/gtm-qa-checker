// What Yes and No on a suggestion card do (content script side).
//  No: the decision with its reason goes to the Hub through the outbox (idempotent id). Nothing is written.
//  Yes: the service worker runs the write module (official Tag Manager API, one field at one tag in the workspace,
//  every bolt in src/background/gtmSchreiben.ts); after it went through, the decision goes to the Hub the same way.
//  After a write the GTM view reloads, so GTM shows the new state.
import { CLIENT_ID_PLATZHALTER, type SchreibAuftrag, type SchreibErgebnis } from '../background/gtmSchreiben';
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
  },
});

type GrundKey = Parameters<typeof g>[0];
const KEYS = new Set<string>(['oauth_client_fehlt', 'hub_nicht_erreichbar', 'schalter_aus', 'kein_ja', 'vorschlag_nicht_gefunden', 'schon_abgelehnt', 'anmeldung_fehlt', 'protokoll_fehlgeschlagen', 'alt_passt_nicht', 'lesen_fehlgeschlagen', 'schreiben_fehlgeschlagen', 'kontrolle_fehlgeschlagen', 'mehr_als_ein_feld', 'anderes_element', 'ids_aus_adresse', 'keine_antwort', 'entscheidung']);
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
