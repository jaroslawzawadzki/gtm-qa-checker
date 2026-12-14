// Check program before any tick on a suggestion of Claude (Daniel 2026-12-14, src/content/kiPruefung.ts).
// One test per rule. Its input fails only that rule: the list of reasons is compared whole, with the write switch
// handed in as on (the switch itself has its own test). Counter-checks: ki-* in tests/mutationen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { eingabe } from './ki-fixture.mjs';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);

const bau = qa.baueAufbau(eingabe());
const kontext = (mehr = {}) => ({ aufbau: bau.aufbau, arbeitsbereich: true, eingebautBekannt: true, kennt: (x) => bau.karte.kennt(x), schreibenAn: true, ...mehr });
/** A suggestion every rule accepts: one choice field of the GA4 tag. */
const v = (mehr = {}) => ({
  kennung: 'v1', befund: null, element_art: 'tag', element_id: '10', feld: 'eventName',
  alt: { art: 'auswahl', wert: 'purchase' }, neu: { art: 'auswahl', wert: 'begin_checkout' }, begruendung: 'x', ...mehr,
});
const gruende = (vorschlag, k = kontext()) => qa.gruendeVon(vorschlag, k);
const nur = (grund, vorschlag, k) => assert.deepEqual(gruende(vorschlag, k), [grund]);

test('control: a suggestion that meets every rule can be ticked (simple field, table row, new value forms)', () => {
  assert.deepEqual(qa.pruefeVorschlag(v(), kontext()), { haken: true });
  // A table row is addressed as <field>:<row name>.
  assert.deepEqual(qa.feldTeile('eventSettingsTable:currency'), { feld: 'eventSettingsTable', zeile: 'currency' });
  assert.deepEqual(gruende(v({ feld: 'eventSettingsTable:currency', alt: { art: 'variable', wert: '{{DLV - currency}}' }, neu: { art: 'variable', wert: '{{CONST - GA4 id}}' } })), []);
  assert.deepEqual(gruende(v({ neu: { art: 'variable', wert: '{{Page URL}}' } })), [], 'a built-in variable that is switched on');
  assert.deepEqual(gruende(v({ neu: { art: 'text', wert: 'Kauf abgeschlossen' } })), []);
  assert.deepEqual(gruende(v({ neu: { art: 'text', wert: 'Property A' } })), [], 'a placeholder the map of the run knows');
  assert.deepEqual(gruende(v({ neu: { art: 'leer', wert: null } })), []);
  assert.deepEqual(gruende(v({ neu: { art: 'auswahl', wert: 'true' } })), []);
});

test('the data must be a workspace', () => nur('kein_arbeitsbereich', v(), kontext({ arbeitsbereich: false })));

test('(a) the element exists: kind and id', () => {
  nur('element_fehlt', v({ element_id: '999' }));
  nur('element_fehlt', v({ element_art: 'variable' }), undefined);
});

test('(b) the field belongs to the element', () => {
  nur('feld_fehlt', v({ feld: 'gibtEsNicht' }));
  nur('feld_fehlt', v({ feld: 'eventSettingsTable:gibt_es_nicht', alt: { art: 'variable', wert: '{{DLV - currency}}' } }));
  nur('feld_fehlt', v({ feld: 'eventSettingsTable', alt: { art: 'tabelle', wert: null } }));
});

test('(c) the old value still matches the workspace: kind and value', () => {
  nur('alt_passt_nicht', v({ alt: { art: 'auswahl', wert: 'page_view' } }));
  nur('alt_passt_nicht', v({ alt: { art: 'text', wert: 'purchase' } }));
  // The value in the workspace changed after the answer: the same suggestion no longer fits.
  const neu = qa.baueAufbau(eingabe({ eventName: 'add_to_cart' }));
  nur('alt_passt_nicht', v(), kontext({ aufbau: neu.aufbau }));
});

test('(d) the new value: its kind is on the list', () => nur('neu_art', v({ neu: { art: 'code', wert: null } })));

test('(d) the new value: a variable exists exactly once in the container', () => {
  nur('variable_fehlt', v({ neu: { art: 'variable', wert: '{{Gibt es nicht}}' } }));
  nur('variable_fehlt', v({ neu: { art: 'variable', wert: '{{Page URL}}' } }), kontext({ eingebautBekannt: false }));
  const doppelt = { ...bau.aufbau, variablen: [...bau.aufbau.variablen, { ...bau.aufbau.variablen[1], id: '99' }] };
  nur('variable_fehlt', v({ neu: { art: 'variable', wert: '{{DLV - currency}}' } }), kontext({ aufbau: doppelt }));
});

test('(d) the new value: a choice is a short token or a boolean', () => {
  nur('auswahl_form', v({ neu: { art: 'auswahl', wert: 'purchase 2' } }));
  nur('auswahl_form', v({ neu: { art: 'auswahl', wert: null } }));
});

test('(d) the new value: a text has no angle brackets and no variable braces', () => {
  nur('text_zeichen', v({ neu: { art: 'text', wert: 'a < b' } }));
  nur('text_zeichen', v({ neu: { art: 'text', wert: 'x {{y}}' } }));
});

test('(d) the new value: a text is not code', () => nur('text_code', v({ neu: { art: 'text', wert: 'function (x) return x' } })));

test('(d) the new value: a text has at most 200 characters', () => {
  nur('text_laenge', v({ neu: { art: 'text', wert: 'a '.repeat(100) + 'b' } }));
  assert.deepEqual(gruende(v({ neu: { art: 'text', wert: 'a '.repeat(100) } })), []);
});

test('(d) the new value: a placeholder must be known to the map of the run', () => nur('platzhalter_unbekannt', v({ neu: { art: 'text', wert: 'Property Z' } })));

test('(d) the new value: empty carries no value', () => nur('leer_form', v({ neu: { art: 'leer', wert: 'x' } })));

test('(e) never a Custom HTML tag', () => nur('html_tag', v({ element_id: '11', feld: 'supportDocumentWrite', alt: { art: 'auswahl', wert: 'false' }, neu: { art: 'auswahl', wert: 'true' } })));

test('(e) never a Custom JavaScript variable', () =>
  nur('js_variable', v({ element_art: 'variable', element_id: '20', feld: 'cacheMode', alt: { art: 'auswahl', wert: 'none' }, neu: { art: 'auswahl', wert: 'always' } })));

test('(e) never a code field (by its name)', () => {
  nur('code_feld', v({ element_id: '12', feld: 'customScript', alt: { art: 'code', wert: null }, neu: { art: 'leer', wert: null } }));
});

test('(e) never a value that is code', () => nur('code_wert', v({ element_id: '12', feld: 'note', alt: { art: 'code', wert: null }, neu: { art: 'leer', wert: null } })));

test('(f) the AI write switch of the Hub: off until the Hub contract delivers it', () => {
  nur('schalter_aus', v(), kontext({ schreibenAn: false }));
  assert.equal(qa.kiSchreibenAn(), false);
  assert.deepEqual(qa.pruefeVorschlag(v(), kontext({ schreibenAn: qa.kiSchreibenAn() })), { haken: false, grund: 'schalter_aus', gruende: ['schalter_aus'] });
});

test('the most specific reason is shown first; the switch comes last', () => {
  const p = qa.pruefeVorschlag(v({ alt: { art: 'auswahl', wert: 'page_view' } }), kontext({ schreibenAn: false }));
  assert.deepEqual([p.haken, p.grund, p.gruende], [false, 'alt_passt_nicht', ['alt_passt_nicht', 'schalter_aus']]);
  assert.deepEqual(gruende(v({ feld: 'gibtEsNicht', alt: { art: 'code', wert: null }, neu: { art: 'leer', wert: null } })), ['feld_fehlt', 'code_wert']);
  assert.equal(qa.KI_GRUENDE.at(-1), 'schalter_aus');
});

test('rule and Claude disagree: same element and field, different new value', () => {
  const karte = (id, art, feld, neu, element = '10') => ({ vorschlag: { vorschlag_id: id, art, element: { art: 'tag', id: element, name: 'x', typ: 'gaawe' }, feld, neu } });
  const setze = (s) => bau.karte.setze(s);
  const ki = [
    v({ kennung: 'v1', feld: 'orderId', element_id: '12', neu: { art: 'variable', wert: '{{DLV - currency}}' } }),
    v({ kennung: 'v2', feld: 'eventSettingsTable:currency', neu: { art: 'leer', wert: null } }),
    v({ kennung: 'v3', feld: 'eventName', neu: { art: 'leer', wert: null } }),
  ];
  const karten = [
    karte(1, 'T3', 'orderId', { wert: '{{CONST - GA4 id}}' }, '12'), // other variable than v1: disagree
    karte(2, 'T1', 'eventSettingsTable:currency', { entfernen: true }), // same as v2 (remove = empty): agree
    karte(3, 'T2', 'consentSettings.consentStatus', { consentStatus: 'notNeeded' }), // not comparable
    karte(4, 'T1', 'eventName', { entfernen: true }, '11'), // other element than v3
  ];
  const w = qa.regelWiderspruch(ki, karten, setze);
  assert.deepEqual([[...w.ki], [...w.regel]], [['v1'], [1]]);
});
