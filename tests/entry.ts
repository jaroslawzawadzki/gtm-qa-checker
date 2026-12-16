// Everything the tests need, bundled into one ESM file by tests/run.mjs (the sources use extension-less imports,
// which Node cannot resolve on its own). No chrome.* API is touched by these modules.
export { ticketText } from '../src/content/panel/ticket';
export { ticketKnopf } from '../src/content/panel/kartenBlock';
export { runLint } from '../src/qa/linter';
export { applySuppressions, verfallenDurchFeldteilung } from '../src/qa/suppress';
export { zeigeWert, abschnittVon } from '../src/qa/stellen';
export { HUB_REGELSTAND, hubFindings, runHubRules, snapshotToApi, isHubRule } from '../src/qa/hubRules';
export { isPiiParameterName } from '../src/qa/rules';
export { DEFAULT_SETTINGS } from '../src/shared/storage';
export { extractEntities } from '../src/adapters/gtmApiAdapter';
export { GtmStore } from '../src/content/store';
export { applyHubMarkings, findingMarks } from '../src/qa/hubMarks';
export { HubSync, HubError, HubLink, rawTransport, deviceTransport, approvedRules, proposeContainer, parseSetupText, PENDING, befundZaehlung, MAX_COUNTS } from '../src/shared/hubSync';
export { HubTeamStore, mergeSettings, mergeAiRules } from '../src/shared/hubTeam';
export { topFindings, fixLine, elementLine, settingsFieldPlan, withAiSummary, prepareReport, addAiSummary, reportKey, changeSet, ReportPreparer, copyOnClick, reportButtonAfter, copyNow, TEAM_FIELDS, TOP_N } from '../src/content/panel/compact';
export { detailRoute, offenesElement, markSeverity, GEMESSENE_TYPEN, vorlagenTyp, feldKlasse, istSichtbar, feldZiel, detailBefunde, eigenerFix, schlimmste, eintragText } from '../src/content/detailView';
export { regelSchluessel, abdrueckeAus, meldung } from '../src/hub/markierungen.mjs';
export { setLang } from '../src/i18n';
export { complete as hubAiComplete } from '../src/llm/providers';
export { sanitizeText, buildLlmPayload } from '../src/llm/payload';
export { bestellKennung, dublettenKennzeichen } from '../src/preview/dubletten';
export { bereinigeStreng, datenLayerForm } from '../src/hub/ki-bereinigung.mjs';
export { CONTAINER_REGELN, wendeAn, regelNachSchluessel, regelstand, vorlagenName } from '../src/hub/container-regeln.mjs';
// Suggestions from the Hub and the write module (2026-12-11)
export { leseAntwort, feldOrt, feldWert, riegel, altPasst, neuSetzen, nurEinFeld, neuIstDa, protokollWerte, sha256Hex, apiTagAusSnapshot, ARTEN_MIT_JA } from '../src/shared/vorschlaege';
export { schreibeVorschlag, tagPfad, CLIENT_ID_PLATZHALTER } from '../src/background/gtmSchreiben';
export { ordneVorschlaege, fallImWorkspace, kartenOrt, etikett, kartenReihenfolge, belegTeile } from '../src/content/vorschlagAnzeige';
export { belegText, keinJaText, neuText, altText as vorschlagAltText } from '../src/content/vorschlagKarte';
export { websiteVorschlaege } from '../src/content/website';
export { grundText, NEIN_GRUENDE, normHost, leseEinzeltest, vorschlaegeFrisch } from '../src/shared/hubSync';
export { schreibenEingerichtet, kartenAktionen } from '../src/content/vorschlagAktionen';
export { lokalerStand } from '../src/content/vorschlagStand';
export { waehlbar, gruppen, gewaehlte, setzeUm } from '../src/content/vorschlagListe';
// AI assessment of a container (2026-12-14)
export { baueAufbau, rohAufbau, merkmaleAusCode, abdruck as kiAbdruck, koerper as kiKoerper, MAX_BYTES as KI_MAX_BYTES } from '../src/llm/aufbau';
export { bereinigeAufbau, platzhalterKarte, pruefeEinschaetzung, klassifiziere } from '../src/hub/ki-einschaetzung.mjs';
export { einschaetzung as hubAiEinschaetzung } from '../src/llm/providers';
export { erweiterungVersion, versionKopf, VERSION_KOPF } from '../src/shared/erweiterungVersion';
export { holeEinschaetzung, leseAntwort as leseKiAntwort, grundAus, speicherSchluessel, stationen as kiStationen, ueblicheDauer, dauerDazu, erneutSinnvoll, DAUER_SCHLUESSEL, DAUER_MAX, DAUER_MIN } from '../src/content/kiEinschaetzung';
export { KI_ZEITLIMIT_MS } from '../src/llm/aufbau';
export { pruefeVorschlag, gruendeVon, kiSchreibenAn, kiGewaehlte, regelWiderspruch, feldJetzt, feldTeile, bedingungJetzt, GRUENDE as KI_GRUENDE } from '../src/content/kiPruefung';
// Writing suggestions of Claude (2026-12-14), triggers by the correction of the same day
export { schreibeKiVorschlag, kiRiegel, kiElementPfad, kiTagListePfad, betroffeneImArbeitsbereich } from '../src/background/kiSchreiben';
export { kiStelle, kiWert, kiSetzen, kiWertPasst, nurEinParameter, istCodeFeld as kiIstCodeFeld, enthaeltKennung, kiOrt, kiTriggerStelle, nurEineTriggerStelle, KI_ELEMENT_ARTEN, TRIGGER_OBERSTE, kiElementFuerHub, KI_BETROFFEN_MAX, KI_ELEMENT_MAX_BYTES, kiAusloeserOrt, kiElementUmstellen } from '../src/shared/kiFeld';
export { kiAufloesen, kiAuftrag, betroffeneTags, betroffenKurz, MAX_NAMEN, umstellenTags } from '../src/content/kiUmsetzen';
export { betroffenText, keinTexte, grundText as kiGrundText } from '../src/content/panel/kiBlock';
export { triggerFeldFehler, TRIGGER_OPERATOREN } from '../src/hub/ki-einschaetzung.mjs';
export { kiSchreibenSenden } from '../src/content/vorschlagAktionen';
// Zielzustand (Daniel 15.12.2026): cards, the check of a whole suggestion, creating a variable, Decline and Ignore.
export { kartenAus, ordne, zielzustandZahl, offenePunkte, KartenWahl, karteIdClaude, karteIdRegel } from '../src/content/karten';
export { pruefeKiVorschlag, gruendeAnlage, kiEinzelne, kiAnlage } from '../src/content/kiPruefung';
export { legeKiVariableAn, kiAnlageRiegel, kiVariablenPfad, variablenNamen, ANLAGE_PARAMETER_TYP } from '../src/background/kiAnlegen';
export { kiVorpruefen } from '../src/background/kiSchreiben';
export { legeElementeAn } from '../src/background/kiElemente';
export { previewShape, previewShapes } from '../src/preview/beleg';
export { kiAnlageAuftrag } from '../src/content/kiUmsetzen';
export { kiSchrittSenden } from '../src/content/vorschlagAktionen';
export { tabNachTaste, tabStop } from '../src/content/panel/tabTasten';
export { breiteBegrenzt, breiteMax, breiteNachTaste, breiteAusZeiger, BREITE_STANDARD } from '../src/content/panel/breite';
export { nachErweiterungsNeuladen } from '../src/content/testReload';
export { quelleLabel, einzeltestText } from '../src/content/panel/websiteZeile';
export { feldAnzeige } from '../src/content/feldAnzeige';
export { interneNamen, bestaetigenZeilen, umstellenZeilen } from '../src/content/panel/kartenBlock';
export { loadSettings } from '../src/shared/storage';
export { ereignisKennungen, kiPruefungErlaubt, liveAuditStufe, offeneKennungen, startOffen, zuPruefen, LIVE_AUDIT_STANDARD } from '../src/preview/auditPlan';
