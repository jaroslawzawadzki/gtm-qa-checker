// Everything the tests need, bundled into one ESM file by tests/run.mjs (the sources use extension-less imports,
// which Node cannot resolve on its own). No chrome.* API is touched by these modules.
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
export { sanitizeText } from '../src/llm/payload';
export { CONTAINER_REGELN, wendeAn, regelNachSchluessel, regelstand, vorlagenName } from '../src/hub/container-regeln.mjs';
