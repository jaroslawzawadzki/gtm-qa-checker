// The exact place of a finding (2026-12-03, "genaue Stelle"): element, section, field, value as configured, cause.
// Input goes through the real adapter and store (export format). Hub rule hits take their place from treffer.felder.
//
// Counter-checks: tests/mutationen.mjs entries with test 'tests/stellen.test.mjs'; `npm run test:gegenproben` runs all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);
qa.setLang('en');

const p = (key, value) => ({ type: 'template', key, value });
const row = (name, value) => ({ type: 'map', map: [p('parameter', name), p('parameterValue', value)] });
const nv = (name, value) => ({ type: 'map', map: [p('name', name), p('value', value)] });
const v = (variableId, name, type, parameter) => ({ variableId, name, type, parameter });

function load(version) {
  const store = new qa.GtmStore();
  const variable = (version.variable ?? []).map((x, i) => ({ variableId: String(100 + i), ...x }));
  store.ingest(qa.extractEntities({ exportFormatVersion: 2, containerVersion: { containerVersionId: '7', builtInVariable: [], trigger: [], ...version, variable } }), null, 'test');
  return qa.runLint(store.snapshots.get('import:test'), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: store.templates });
}
const BEISPIELE = JSON.parse(readFileSync('src/hub/container-beispiele.json', 'utf8')).beispiele;
const beispiel = (id) => {
  const b = BEISPIELE.find((x) => x.id === id);
  return load(structuredClone(b.eingabe.web ?? b.eingabe.server));
};
const of = (r, rule) => r.allFindings.filter((f) => f.rule === rule);
/** One place as one line: kind:element › section › field = value <= causes. */
const line = (s) =>
  `${s.entity.kind}:${s.entity.name} › ${s.abschnitt} › ${s.feld} = ${s.laenge !== undefined ? `len ${s.laenge}` : s.wert === null ? 'MISSING' : s.wert ?? '-'} <= ${s.ursache.map((u) => `${u.kind}:${u.name}`).join(',')}`;
const lines = (f) => (f.stellen ?? []).map(line);

test('Hub rule test code: field and length only, the variable it comes from is the cause, never the value', () => {
  const [f] = of(beispiel('testcode-falsch-server-testid'), 'hub:container.testcode_live');
  assert.deepEqual(lines(f), ['tag:Plattform - Kauf ›  › testId = len 9 <= variable:const - test code']);
  assert.ok(!JSON.stringify(f.stellen).includes('TEST00000'), 'the test code itself never appears');
});

test('Hub rule conversion id: its form as the Hub records it, never the text; the constant is the cause', () => {
  const [f] = of(beispiel('conversion-id-falsch-text'), 'hub:container.conversion_id_text');
  assert.equal(f.stellen.length, 2);
  for (const s of f.stellen) {
    assert.equal(s.feld, 'conversionId');
    assert.equal(s.abschnitt, 'conversion');
    assert.match(s.wert, /^Text mit \d+ Zeichen/);
    assert.deepEqual(s.ursache.map((u) => u.name), ['Conversion-ID']);
  }
  assert.ok(!JSON.stringify(f.stellen).includes('Beispielshop'));
});

test('Hub rules on consent: the missing setting in the consent section, the firing triggers as cause', () => {
  const [dritt] = of(beispiel('dritt-tag-falsch-ohne-einstellung'), 'hub:container.dritt_tag_ohne_einwilligung');
  assert.deepEqual(lines(dritt), [
    'tag:Pixel - Seitenaufruf › consent › consentSettings = MISSING <= trigger:All Pages',
    'tag:Skript eines Anbieters › consent › consentSettings = MISSING <= trigger:All Pages',
  ]);
  const [kd] = of(beispiel('kundendaten-falsch-ohne-consent'), 'hub:container.kundendaten_ohne_consent');
  const pixel = kd.stellen.filter((s) => s.entity.name === 'Pixel - Kauf');
  assert.deepEqual(pixel.map((s) => s.feld), ['em', 'ph', 'enableEdvancedMatching', 'consentSettings']);
  assert.equal(pixel.at(-1).wert, null);
  assert.ok(pixel.at(-1).ursache.length >= 1 && pixel.at(-1).ursache.every((u) => u.kind === 'trigger'));
});

const GA4 = {
  tag: [{ tagId: '1', name: 'GA4 lead', type: 'gaawe', firingTriggerId: ['2147479553'], parameter: [p('eventName', 'generate_lead'),
    { type: 'list', key: 'eventSettingsTable', list: [row('email', '{{DLV - email}}'), row('phone', '+49 170 1234567'), row('value', '{{DLV - value}}')] }] }],
  variable: [v('5', 'DLV - email', 'v', [p('name', 'user.email')]), v('6', 'DLV - value', 'v', [p('name', 'ecommerce.value')])],
};

test('ga4-pii: one finding per field, each with its place; the fixed phone number is masked', () => {
  const pii = of(load(GA4), 'ga4-pii');
  assert.deepEqual(pii.map((f) => f.key), ['1|eventSettingsTable[email]', '1|eventSettingsTable[phone]']);
  assert.deepEqual(pii.flatMap(lines), [
    'tag:GA4 lead › eventParameters › eventSettingsTable[email] = {{DLV - email}} <= variable:DLV - email',
    'tag:GA4 lead › eventParameters › eventSettingsTable[phone] = [number] <= ',
  ]);
  assert.ok(!JSON.stringify(pii.map((f) => f.stellen)).includes('1234567'));
});

test('ga4-pii: "e-mail yes, phone no": an exception for the e-mail field hides only that field', () => {
  const r = load(GA4);
  const email = { id: 'a', rule: 'ga4-pii', findingKey: '1|eventSettingsTable[email]', entities: ['tag:GA4 lead'], title: 'x', createdAt: 0 };
  const out = qa.applySuppressions(r, [email]);
  assert.deepEqual(of({ allFindings: out.findings }, 'ga4-pii').map((f) => f.key), ['1|eventSettingsTable[phone]']);
  assert.deepEqual(out.verfallen, []);
});

test('an exception stored for the whole tag no longer hides anything and is named, not dropped silently', () => {
  const r = load(GA4);
  const alt = { id: 'old', rule: 'ga4-pii', findingKey: '1', entities: ['tag:GA4 lead'], title: 'old', createdAt: 0 };
  const andere = { id: 'other', rule: 'conversion-all-pages', findingKey: '1', entities: ['tag:GA4 lead'], title: 'other', createdAt: 0 };
  const out = qa.applySuppressions(r, [alt, andere]);
  assert.equal(of({ allFindings: out.findings }, 'ga4-pii').length, 2, 'both fields visible again');
  assert.deepEqual(out.verfallen.map((s) => s.id), ['old'], 'named once; a rule that was not split is not affected');
  assert.equal(qa.verfallenDurchFeldteilung(andere), false);
});

const DATA_TAG = (id, name, event, rows) => ({ tagId: id, name, type: 'cvt_DT', firingTriggerId: ['2147479553'], parameter: [p('gtm_server_domain', 'https://sst.example.com'),
  p('request_path', '/data'), p('event_type', 'standard'), p('event_name_standard', event), { type: 'list', key: 'custom_data', list: rows }] });

test('data-tag-purchase: one finding per missing field, each a place marked missing; the count stays one per tag', () => {
  const r = load({ tag: [DATA_TAG('1', 'Data purchase', 'purchase', [nv('value', '{{DLV - value}}'), nv('event_id', '{{DLV - event_id}}')]), DATA_TAG('2', 'Data page', 'page_view', [nv('event_id', '{{JS - uuid}}')])],
    variable: [v('6', 'DLV - value', 'v', [p('name', 'ecommerce.value')]), v('7', 'DLV - event_id', 'v', [p('name', 'event_id')]), v('8', 'JS - uuid', 'jsm', [p('javascript', 'function(){return 1}')])],
    customTemplate: [{ templateId: '9', name: 'Data Tag', galleryReference: { galleryTemplateId: 'DT' } }] });
  const purchase = of(r, 'data-tag-purchase');
  assert.deepEqual(purchase.map((f) => f.key), ['1|custom_data[currency]', '1|custom_data[transaction_id]']);
  assert.deepEqual(purchase.flatMap(lines), ['tag:Data purchase › eventData › custom_data[currency] = MISSING <= ', 'tag:Data purchase › eventData › custom_data[transaction_id] = MISSING <= ']);
  assert.deepEqual(qa.befundZaehlung(r.allFindings).find((x) => x.regel === 'extension.data-tag-purchase'), { regel: 'extension.data-tag-purchase', anzahl: 1 });
  // Two event_id sources: each place names the variable its value comes from.
  const [ids] = of(r, 'event-id-sources');
  assert.deepEqual(ids.stellen.map((s) => s.ursache.map((u) => u.name)), [['DLV - event_id'], ['JS - uuid']]);
});

test('own rules: trigger as cause (All Pages), the field that holds a broken reference, the server address in a settings variable', () => {
  const r = load({ tag: [{ tagId: '1', name: 'Ads conversion', type: 'awct', firingTriggerId: ['2147479553'], parameter: [p('conversionId', '123456789'), p('conversionLabel', '{{Nope}}')] },
    { tagId: '2', name: 'Google tag', type: 'googtag', firingTriggerId: ['2147479553'], parameter: [p('tagId', 'G-TEST'), p('configSettingsVariable', '{{GT settings}}')] }],
    variable: [v('5', 'GT settings', 'gtcs', [{ type: 'list', key: 'configSettingsTable', list: [row('server_container_url', 'http://sst.example.com')] }])] });
  assert.deepEqual(lines(of(r, 'conversion-all-pages')[0]), ['tag:Ads conversion › triggering › firingTriggerId = - <= trigger:All Pages']);
  assert.deepEqual(lines(of(r, 'missing-reference')[0]), ['tag:Ads conversion › conversion › conversionLabel = {{Nope}} <= ']);
  assert.deepEqual(lines(of(r, 'sst-http')[0]), ['variable:GT settings ›  › configSettingsTable[server_container_url] = http://sst.example.com <= ']);
});

test('values: variable names and fixed container values only; e-mail, phone and hash masked; test codes as length; code never', () => {
  assert.deepEqual(qa.zeigeWert('eventSettingsTable[email]', '{{DLV - email}}'), { wert: '{{DLV - email}}' });
  assert.deepEqual(qa.zeigeWert('x', 'max@example.com'), { wert: '[e-mail]' });
  assert.deepEqual(qa.zeigeWert('x', '0170 1234567'), { wert: '[number]' });
  assert.deepEqual(qa.zeigeWert('x', 'a'.repeat(64)), { wert: '[hash]' });
  assert.deepEqual(qa.zeigeWert('conversionId', '123456789'), { wert: '123456789' });
  assert.deepEqual(qa.zeigeWert('conversionId', 'AW-123456789'), { wert: 'AW-123456789' });
  assert.deepEqual(qa.zeigeWert('testEventCode', 'TEST12345'), { laenge: 9 });
  assert.deepEqual(qa.zeigeWert('html', '<script>x()</script>'), {});
  assert.deepEqual(qa.zeigeWert('x', ''), { wert: null });
  assert.deepEqual([qa.abschnittVon('gaawe', 'eventSettingsTable[email]'), qa.abschnittVon('cvt_X', 'something'), qa.abschnittVon('html', 'consentSettings')], ['eventParameters', '', 'consent']);
});
