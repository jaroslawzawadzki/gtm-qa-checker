// Check program before any tick on a suggestion of Claude (Daniel 2026-12-14, src/content/kiPruefung.ts).
// One test per rule. Its input fails only that rule: the list of reasons is compared whole, with the write switch
// handed in as on (the switch itself has its own test). Counter-checks: ki-* in tests/mutationen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { eingabe } from './ki-fixture.mjs';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);

const roh = eingabe();
const bau = qa.baueAufbau(roh);
/** The write path asked as the panel asks it: resolved against the same snapshot with the same map. */
const schreibweg = (snap = roh.snap, karte = bau.karte) => (v) => {
  const r = qa.kiAufloesen(v, snap, karte);
  return r.ok ? null : r.grund;
};
const kontext = (mehr = {}) => ({ aufbau: bau.aufbau, arbeitsbereich: true, eingebautBekannt: true, kennt: (x) => bau.karte.kennt(x), schreibenAn: true, schreibweg: schreibweg(), ...mehr });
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

test('(f) the AI write switch: ki_schreiben exactly true in a fresh Hub answer, and writing set up', () => {
  nur('schalter_aus', v(), kontext({ schreibenAn: false }));
  const lese = (raw, fresh = true) => ({ antwort: qa.leseAntwort({ schreiben_an: true, faelle: [], ...raw }), fresh });
  assert.equal(qa.kiSchreibenAn(lese({ ki_schreiben: true }), true), true, 'control: on');
  assert.equal(qa.kiSchreibenAn(lese({}), true), false, 'older Hub without the field');
  assert.equal(qa.kiSchreibenAn(lese({ ki_schreiben: false }), true), false);
  assert.equal(qa.kiSchreibenAn(lese({ ki_schreiben: 'true' }), true), false, 'only exactly true');
  assert.equal(qa.kiSchreibenAn(lese({ ki_schreiben: true }, false), true), false, 'a remembered answer is not enough');
  assert.equal(qa.kiSchreibenAn(lese({ ki_schreiben: true }), false), false, 'OAuth client not set up');
  assert.equal(qa.kiSchreibenAn(null, true), false, 'no Hub answer');
  assert.deepEqual(qa.pruefeVorschlag(v(), kontext({ schreibenAn: qa.kiSchreibenAn(lese({}), true) })), { haken: false, grund: 'schalter_aus', gruende: ['schalter_aus'] });
});

test('(g) a field the write path cannot write: own reason, no tick (integer, row with more entries)', () => {
  // A trigger setting of type integer: the trigger itself is writable (correction Daniel 14.12.2026), this field not.
  const mitTrigger = eingabe();
  mitTrigger.snap.triggers['30'].parameters = [{ type: 'integer', key: 'eventName', value: '5' }];
  const bauT = qa.baueAufbau(mitTrigger);
  const kT = kontext({ aufbau: bauT.aufbau, schreibweg: schreibweg(mitTrigger.snap, bauT.karte), betroffen: (id) => qa.betroffeneTags(mitTrigger.snap, id) });
  nur('feld_nicht_schreibbar', v({ element_art: 'trigger', element_id: '30', alt: { art: 'zahl', wert: '5' }, neu: { art: 'auswahl', wert: 'purchase' } }), kT);
  // An integer parameter of a variable.
  nur('feld_nicht_schreibbar', v({ element_art: 'variable', element_id: '21', feld: 'dataLayerVersion', alt: { art: 'zahl', wert: '2' }, neu: { art: 'auswahl', wert: 'true' } }));
  // A table row with more than one value entry (row name <label>.<entry key>).
  const mehr = eingabe({ mehr: [{ type: 'list', key: 'userProperties', list: [{ type: 'map', map: [{ type: 'template', key: 'name', value: 'tier' }, { type: 'template', key: 'value', value: 'gold' }, { type: 'template', key: 'extra', value: 'x' }] }] }] });
  const bauM = qa.baueAufbau(mehr);
  nur('feld_nicht_schreibbar', v({ feld: 'userProperties:tier.value', alt: { art: 'auswahl', wert: 'gold' } }), kontext({ aufbau: bauM.aufbau, schreibweg: schreibweg(mehr.snap, bauM.karte) }));
  // Without the write path the program never allows a tick.
  nur('feld_nicht_schreibbar', v(), kontext({ schreibweg: undefined }));
});

test('(g) a value the write path cannot put back without guessing: own reason, no tick', () => {
  // A placeholder inside a longer text.
  nur('wert_nicht_schreibbar', v({ neu: { art: 'text', wert: 'Kauf fuer Property A' } }));
});

test('never pre-ticked: only rows the person ticked AND the check program allows count for the write', () => {
  const vs = [v({ kennung: 'v1' }), v({ kennung: 'v2' }), v({ kennung: 'v3', element_id: '999' })];
  const p = (x) => qa.pruefeVorschlag(x, kontext());
  assert.deepEqual(qa.kiGewaehlte(vs, new Set(), p), [], 'nothing ticked: nothing to write');
  assert.deepEqual(qa.kiGewaehlte(vs, new Set(['v2']), p).map((x) => x.kennung), ['v2']);
  // A tick on a row the program refuses (element missing) does not count.
  assert.deepEqual(qa.kiGewaehlte(vs, new Set(['v1', 'v3']), p).map((x) => x.kennung), ['v1']);
  // Switch off: no row counts, whatever is ticked.
  assert.deepEqual(qa.kiGewaehlte(vs, new Set(['v1', 'v2']), (x) => qa.pruefeVorschlag(x, kontext({ schreibenAn: false }))), []);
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
  // A suggestion of Claude is a list of steps (15.12.2026); each change step is compared with the rule suggestions.
  const vorschlag = (e) => ({ kennung: e.kennung, befund: 'b1', kurz: 'k', begruendung: 'b', schritte: [{ art: 'aendern', element_art: e.element_art, element_id: e.element_id, feld: e.feld, alt: e.alt, neu: e.neu }] });
  const ki = [
    vorschlag(v({ kennung: 'v1', feld: 'orderId', element_id: '12', neu: { art: 'variable', wert: '{{DLV - currency}}' } })),
    vorschlag(v({ kennung: 'v2', feld: 'eventSettingsTable:currency', neu: { art: 'leer', wert: null } })),
    vorschlag(v({ kennung: 'v3', feld: 'eventName', neu: { art: 'leer', wert: null } })),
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

// Triggers (correction Daniel 14.12.2026): fields of existing triggers, the same check program, and the list of the
// tags the trigger acts on before any tick. Fixture trigger 30: filter:1 {{Page URL}} not_contains <text>,
// customEventFilter:1 {{_event}} equals purchase; tags 10, 11 and 12 fire on it.
const mitBetroffen = (mehr = {}, snap = roh.snap) => kontext({ betroffen: (id) => qa.betroffeneTags(snap, id), ...mehr });
const tv = (mehr = {}) =>
  v({ element_art: 'trigger', element_id: '30', feld: 'customEventFilter:1:rechts', alt: { art: 'auswahl', wert: 'purchase' }, neu: { art: 'auswahl', wert: 'begin_checkout' }, ...mehr });

test('trigger: a condition part (rechts, links, operator with not_) and a setting can be ticked when every rule holds', () => {
  assert.deepEqual(qa.pruefeVorschlag(tv(), mitBetroffen()), { haken: true });
  assert.deepEqual(gruende(tv({ feld: 'customEventFilter:1:links', alt: { art: 'variable', wert: '{{_event}}' }, neu: { art: 'variable', wert: '{{Page URL}}' } }), mitBetroffen()), []);
  assert.deepEqual(gruende(tv({ feld: 'filter:1:operator', alt: { art: 'auswahl', wert: 'not_contains' }, neu: { art: 'auswahl', wert: 'not_equals' } }), mitBetroffen()), []);
  assert.deepEqual(gruende(tv({ feld: 'filter:1:operator', alt: { art: 'auswahl', wert: 'not_contains' }, neu: { art: 'auswahl', wert: 'contains' } }), mitBetroffen()), []);
  // A setting of the trigger type: a simple parameter under felder.
  const e = eingabe();
  e.snap.triggers['30'].parameters = [{ type: 'template', key: 'eventName', value: 'purchase' }];
  const b = qa.baueAufbau(e);
  const k = kontext({ aufbau: b.aufbau, schreibweg: schreibweg(e.snap, b.karte), betroffen: (id) => qa.betroffeneTags(e.snap, id) });
  assert.deepEqual(gruende(tv({ feld: 'eventName', alt: { art: 'auswahl', wert: 'purchase' } }), k), []);
});

test('trigger: the old value of a condition part against the structure, the operator with its not_', () => {
  nur('alt_passt_nicht', tv({ alt: { art: 'auswahl', wert: 'page_view' } }), mitBetroffen());
  nur('alt_passt_nicht', tv({ feld: 'filter:1:operator', alt: { art: 'auswahl', wert: 'contains' }, neu: { art: 'auswahl', wert: 'equals' } }), mitBetroffen());
  nur('alt_passt_nicht', tv({ feld: 'customEventFilter:1:links', alt: { art: 'variable', wert: '{{Event}}' }, neu: { art: 'variable', wert: '{{Page URL}}' } }), mitBetroffen());
  // No condition with that feld (place 2 of the group does not exist).
  nur('feld_fehlt', tv({ feld: 'customEventFilter:2:rechts' }), mitBetroffen());
  // Two conditions in one group: counted from 1 within the group.
  const e = eingabe();
  e.snap.triggers['30'].filters.customEventFilter.push({ op: 'startsWith', negate: false, left: '{{_event}}', right: 'gtm' });
  const b = qa.baueAufbau(e);
  assert.deepEqual(b.aufbau.trigger[0].bedingungen.map((x) => x.feld), ['filter:1', 'customEventFilter:1', 'customEventFilter:2']);
  const k = kontext({ aufbau: b.aufbau, schreibweg: schreibweg(e.snap, b.karte), betroffen: (id) => qa.betroffeneTags(e.snap, id) });
  assert.deepEqual(gruende(tv({ feld: 'customEventFilter:2:rechts', alt: { art: 'auswahl', wert: 'gtm' }, neu: { art: 'auswahl', wert: 'gtag' } }), k), []);
});

test('trigger: refused field forms (name, type, a group alone, a condition without its part, unknown operator, links as text)', () => {
  const nein = (vorschlag, grund) => {
    const p = qa.pruefeVorschlag(vorschlag, mitBetroffen());
    assert.equal(p.haken, false, vorschlag.feld);
    assert.ok(p.gruende.includes(grund), `${vorschlag.feld}: ${p.gruende}`);
  };
  for (const feld of ['name', 'type', 'customEventFilter', 'filter', 'autoEventFilter', 'customEventFilter:1', 'uniqueTriggerId']) nein(tv({ feld }), 'feld_nicht_schreibbar');
  nein(tv({ feld: 'filter:1:operator', alt: { art: 'auswahl', wert: 'not_contains' }, neu: { art: 'auswahl', wert: 'isNot' } }), 'wert_nicht_schreibbar');
  nein(tv({ feld: 'filter:1:operator', alt: { art: 'auswahl', wert: 'not_contains' }, neu: { art: 'text', wert: 'equals' } }), 'wert_nicht_schreibbar');
  nein(tv({ feld: 'customEventFilter:1:links', alt: { art: 'variable', wert: '{{_event}}' }, neu: { art: 'text', wert: 'event' } }), 'wert_nicht_schreibbar');
  // The same with every other rule holding: exactly that reason.
  const e = eingabe();
  e.snap.triggers['30'].parameters = [{ type: 'template', key: 'name', value: 'neu' }];
  const b = qa.baueAufbau(e);
  const k = kontext({ aufbau: b.aufbau, schreibweg: schreibweg(e.snap, b.karte), betroffen: (id) => qa.betroffeneTags(e.snap, id) });
  nur('feld_nicht_schreibbar', tv({ feld: 'name', alt: { art: 'auswahl', wert: 'neu' }, neu: { art: 'auswahl', wert: 'anders' } }), k);
});

test('PFLICHT: a trigger suggestion without the list of the tags it affects gets no tick', () => {
  // Every other rule holds (control: with the list it can be ticked).
  assert.deepEqual(qa.pruefeVorschlag(tv(), mitBetroffen()), { haken: true });
  // No list at all, or a list nobody can tell (null): no tick, with exactly this reason.
  assert.deepEqual(qa.pruefeVorschlag(tv(), kontext()), { haken: false, grund: 'betroffene_tags_fehlen', gruende: ['betroffene_tags_fehlen'] });
  assert.deepEqual(qa.pruefeVorschlag(tv(), kontext({ betroffen: () => null })), { haken: false, grund: 'betroffene_tags_fehlen', gruende: ['betroffene_tags_fehlen'] });
  // The tag list of the data not read whole: unknown, so no tick.
  const halb = { ...roh.snap, complete: false };
  assert.deepEqual(qa.pruefeVorschlag(tv(), mitBetroffen({}, halb)).gruende, ['betroffene_tags_fehlen']);
  // Unknown and empty are different: a known empty list ("affects no tag") allows the tick.
  assert.deepEqual(qa.pruefeVorschlag(tv(), kontext({ betroffen: () => [] })), { haken: true });
  // Never pre-ticked: even with the list, only a row the person ticked counts.
  assert.deepEqual(qa.kiGewaehlte([tv()], new Set(), (x) => qa.pruefeVorschlag(x, mitBetroffen())), []);
  assert.deepEqual(qa.kiGewaehlte([tv()], new Set(['v1']), (x) => qa.pruefeVorschlag(x, kontext())), [], 'ticked, but without the list: not written');
});

test('a trigger used by more than 100 tags gets no tick (the Hub takes at most 100 in the list)', () => {
  const liste = (n) => Array.from({ length: n }, (_, i) => ({ id: String(i + 1), name: 't', sperrt: false }));
  assert.deepEqual(qa.pruefeVorschlag(tv(), kontext({ betroffen: () => liste(100) })), { haken: true });
  assert.deepEqual(qa.pruefeVorschlag(tv(), kontext({ betroffen: () => liste(101) })), { haken: false, grund: 'zu_viele_betroffene_tags', gruende: ['zu_viele_betroffene_tags'] });
});

test('the tags a trigger affects: firing and blocking, unknown is null, empty is known', () => {
  const e = eingabe();
  e.snap.tags['12'].firingTriggerIds = ['31'];
  e.snap.tags['12'].blockingTriggerIds = ['30'];
  assert.deepEqual(qa.betroffeneTags(e.snap, '30'), [
    { id: '10', name: 'GA4 - purchase G-TEST00001', sperrt: false },
    { id: '11', name: e.snap.tags['11'].name, sperrt: false },
    { id: '12', name: 'Ads - Kauf', sperrt: true },
  ]);
  assert.deepEqual(qa.betroffeneTags(e.snap, '31').map((t) => t.id), ['12']);
  assert.deepEqual(qa.betroffeneTags(e.snap, '99'), [], 'a trigger no tag uses: known and empty');
  assert.equal(qa.betroffeneTags({ ...e.snap, complete: false }, '30'), null, 'tag list not read whole');
  const ohne = structuredClone(e.snap);
  for (const t of Object.values(ohne.tags)) {
    t.firingTriggerIds = [];
    t.blockingTriggerIds = [];
  }
  assert.equal(qa.betroffeneTags(ohne, '30'), null, 'no tag names any trigger: the references were not read');
  delete ohne.tags['10'].firingTriggerIds;
  assert.equal(qa.betroffeneTags(ohne, '30'), null);
});

test('the line before the tick: "betrifft n Tags: ..." with real names, exceptions marked, from 5 names "und k weitere"', () => {
  qa.setLang('de');
  const t = (id, sperrt = false) => ({ id, name: `Tag ${id}`, sperrt });
  assert.equal(qa.betroffenText([]), 'betrifft keinen Tag');
  assert.equal(qa.betroffenText([t('1')]), 'betrifft 1 Tag: Tag 1');
  assert.equal(qa.betroffenText([t('1'), t('2', true)]), 'betrifft 2 Tags: Tag 1, Tag 2 (Ausnahme)');
  assert.equal(qa.betroffenText(['1', '2', '3', '4'].map((x) => t(x))), 'betrifft 4 Tags: Tag 1, Tag 2, Tag 3, Tag 4');
  assert.equal(qa.betroffenText(['1', '2', '3', '4', '5', '6'].map((x) => t(x))), 'betrifft 6 Tags: Tag 1, Tag 2, Tag 3, Tag 4 und 2 weitere');
  assert.equal(qa.betroffenText(['1', '2', '3', '4', '5'].map((x) => t(x))), 'betrifft 5 Tags: Tag 1, Tag 2, Tag 3, Tag 4 und 1 weitere');
  qa.setLang('en');
  assert.equal(qa.betroffenText([t('1'), t('2', true)]), 'affects 2 tags: Tag 1, Tag 2 (exception)');
  qa.setLang('pl');
  assert.equal(qa.betroffenText([t('1')]), 'dotyczy 1 tagu: Tag 1');
  qa.setLang('en');
});
