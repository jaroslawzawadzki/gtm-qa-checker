// GTM terms instead of internal field names on the cards (Daniel 15.12.2026): the card line and the confirmation show
// "Parameter currency" and "Trigger condition: event name"; the internal name stays in the details only.
// Counter-checks: feld-anzeige-* in tests/mutationen.mjs. Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);
const de = (f) => { qa.setLang('de'); try { return f(); } finally { qa.setLang('en'); } };

test('Daniels Beispiele: Parameter currency und Trigger-Bedingung: Ereignisname', () => {
  de(() => {
    assert.equal(qa.feldAnzeige('tag', 'eventSettingsTable:currency'), 'Parameter currency');
    assert.equal(qa.feldAnzeige('trigger', 'customEventFilter:1:rechts'), 'Trigger-Bedingung: Ereignisname');
  });
});

test('Trigger: Teil und Gruppe in GTM-Worten, Nummer ab der zweiten Bedingung', () => {
  de(() => {
    assert.equal(qa.feldAnzeige('trigger', 'customEventFilter:1:operator'), 'Trigger-Bedingung: Vergleich beim Ereignisnamen');
    assert.equal(qa.feldAnzeige('trigger', 'customEventFilter:2:rechts'), 'Trigger-Bedingung 2: Ereignisname');
    assert.equal(qa.feldAnzeige('trigger', 'filter:2:links'), 'Trigger-Bedingung 2: Variable');
    assert.equal(qa.feldAnzeige('trigger', 'filter:1:rechts'), 'Trigger-Bedingung 1: Wert');
    assert.equal(qa.feldAnzeige('trigger', 'autoEventFilter:1:operator'), 'Aktivierungsbedingung 1: Vergleich');
  });
});

test('Tabellen, bekannte Felder, Variable, Einwilligung; Unbekanntes als "Feld <key>", nie geraten', () => {
  de(() => {
    assert.equal(qa.feldAnzeige('tag', 'configSettingsTable:server_container_url'), 'Konfigurationsparameter server_container_url');
    assert.equal(qa.feldAnzeige('tag', 'userProperties:kundentyp'), 'Nutzereigenschaft kundentyp');
    assert.equal(qa.feldAnzeige('tag', 'orderId'), 'Transaktions-ID');
    assert.equal(qa.feldAnzeige('tag', 'consentSettings.consentStatus'), 'Einwilligungseinstellungen');
    assert.equal(qa.feldAnzeige('variable', 'name'), 'Name der Datenschichtvariablen');
    assert.equal(qa.feldAnzeige('tag', 'name'), 'Feld name');
    assert.equal(qa.feldAnzeige('tag', 'sendEcommerceData'), 'Feld sendEcommerceData');
  });
});

test('EN und PL tragen eigene Woerter', () => {
  assert.equal(qa.feldAnzeige('trigger', 'customEventFilter:1:rechts'), 'Trigger condition: event name');
  assert.equal(qa.feldAnzeige('tag', 'eventSettingsTable:currency'), 'Parameter currency');
  qa.setLang('pl');
  try {
    assert.equal(qa.feldAnzeige('trigger', 'customEventFilter:1:rechts'), 'Warunek reguły: nazwa zdarzenia');
    assert.equal(qa.feldAnzeige('tag', 'eventSettingsTable:currency'), 'Parametr currency');
  } finally {
    qa.setLang('en');
  }
});

const schritt = (element_art, element_id, feld, alt, neu) => ({ art: 'aendern', element_art, element_id, feld, alt: { art: 'text', wert: alt }, neu: { art: 'text', wert: neu } });
const karteMit = (schritte) => ({
  quelle: 'claude', id: 'c:b1', rolle: 'kern', wirkung: 'hoch', stufe: 'warnung',
  befund: { kennung: 'b1', punkt: 'haupt_conversion', rolle: 'kern', wirkung: 'hoch', quelle: 'container', bereich: 'ga4', stufe: 'warnung', was: 'x', wo: { element_art: 'tag', element_id: '1', feld: null }, warum: 'w', was_tun: 't' },
  aktion: { art: 'vorschlag', v: { kennung: 'v1', befund: 'b1', kurz: 'k', begruendung: 'b', schritte } },
});
const daten = { name: (art, id) => `${art}-${id}`, zeige: (s) => s, betroffen: () => [] };

test('Bestaetigung vor Umsetzen: GTM-Begriff statt internem Namen', () => {
  const k = karteMit([schritt('tag', '7', 'eventSettingsTable:currency', 'USD', 'EUR'), schritt('trigger', '9', 'customEventFilter:1:rechts', 'kauf', 'purchase')]);
  const zeilen = de(() => qa.bestaetigenZeilen(k, daten));
  assert.equal(zeilen.length, 2);
  assert.match(zeilen[0], /^tag-7 · Parameter currency: /);
  assert.match(zeilen[1], /^trigger-9 · Trigger-Bedingung: Ereignisname: /);
  for (const z of zeilen) assert.doesNotMatch(z, /eventSettingsTable|customEventFilter/);
});

test('Regelkarte: Bestaetigung mit GTM-Begriff, interner Name nur in den Details', () => {
  const regel = { vorschlag: { vorschlag_id: 5, art: 'T3', element: { art: 'tag', id: '10', name: 'Ads Kauf', typ: 'awct' }, feld: 'orderId', alt: {}, neu: { wert: '{{DLV - transaction_id}}' } }, altLokal: '' };
  const k = { quelle: 'regel', id: 'r:5', regel, rolle: 'kern', wirkung: 'hoch', stufe: 'warnung' };
  const zeilen = de(() => qa.bestaetigenZeilen(k, daten));
  assert.equal(zeilen.length, 1);
  assert.match(zeilen[0], /^Ads Kauf · Transaktions-ID: /);
  assert.doesNotMatch(zeilen[0], /orderId/);
  assert.deepEqual(qa.interneNamen(k), ['orderId']);
});

test('Interne Namen: je Schritt einmal, Anlage ohne Feld, Handaufgabe ohne', () => {
  const anlegen = { art: 'variable_anlegen', typ: 'c', name: 'CONST - Waehrung', felder: [{ feld: 'value', art: 'text', wert: 'EUR' }] };
  const k = karteMit([anlegen, schritt('tag', '7', 'eventSettingsTable:currency', '', '{{CONST - Waehrung}}'), schritt('tag', '8', 'eventSettingsTable:currency', '', '{{CONST - Waehrung}}')]);
  assert.deepEqual(qa.interneNamen(k), ['eventSettingsTable:currency']);
  assert.deepEqual(qa.interneNamen({ ...k, aktion: { art: 'von_hand', h: { kennung: 'h1', befund: 'b1', was: 'x', schritte: [], wo: 'website', zustaendig: 'kunde' } } }), []);
});
