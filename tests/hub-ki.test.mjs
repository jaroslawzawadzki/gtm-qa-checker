// AI through the Tracking Hub (src/llm/providers.ts, plan "KI ein Weg" in the Hub repository). The Hub side (service,
// limit, switch, provider) is tested there (scripts/agenten/ki-probe.mjs). Here: the form of the call, the cleaning
// before sending, and the three messages for "AI off", "not linked" and "limit reached".
//
// Counter-checks: `node tests/run.mjs --mutation-<name>` with the ki-* mutations in tests/mutationen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);
qa.setLang('en');

const HUB = { url: 'https://hub.example.invalid/', password: 'device-password-attrappe' };
const answer = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const calls = [];
const recording = (status, body) => async (url, opt) => {
  calls.push({ url, opt, body: JSON.parse(opt.body) });
  return answer(status, body)();
};

test('the call: POST to /ki/v1/<art> with the device password, the system prompt and the container', async () => {
  calls.length = 0;
  const input = JSON.stringify({ container: 'GTM-ABC123', changes: [{ name: 'GA4 purchase' }], contact: 'person@kunde.example', url: 'https://shop.example/p?gclid=SECRET1' });
  const r = await qa.hubAiComplete(HUB, 'zusammenfassung', 'SYSTEM PROMPT', input, recording(200, { leer: false, text: ' Summary ' }));
  assert.deepEqual(r, { text: 'Summary', model: 'Tracking Hub' });
  const c = calls[0];
  assert.equal(c.url, 'https://hub.example.invalid/ki/v1/zusammenfassung');
  assert.equal(c.opt.method, 'POST');
  assert.equal(c.opt.headers.Authorization, 'Bearer device-password-attrappe');
  assert.deepEqual([c.body.container, c.body.anweisung], ['GTM-ABC123', 'SYSTEM PROMPT']);
  assert.ok(!c.opt.body.includes('person@kunde.example'), 'no e-mail leaves the browser');
  assert.ok(!c.opt.body.includes('SECRET1'), 'no URL query leaves the browser');
  assert.ok(c.opt.body.includes('GA4 purchase'), 'element names stay');
});

test('strict allowlist before sending: values outside the list go only as their shape (decision 2026-12-12)', async () => {
  calls.length = 0;
  const input = JSON.stringify({ container: 'GTM-ABC123', changes: [{ name: 'GA4 purchase', fields: [{ field: 'transaction_id', before: 'ORD-4711', after: '{{DLV - id}}' }] }], url: 'https://shop.example/danke/max-muster' });
  await qa.hubAiComplete(HUB, 'zusammenfassung', 's', input, recording(200, { leer: false, text: 'ok' }));
  const inhalt = JSON.parse(calls[0].body.inhalt);
  assert.deepEqual(inhalt.changes[0].fields[0], { field: 'transaction_id', before: '[Text, 8 Zeichen]', after: '{{DLV - id}}' });
  assert.equal(inhalt.url, `[Text, ${'https://shop.example/danke/max-muster'.length} Zeichen]`);
  assert.ok(!calls[0].opt.body.includes('max-muster') && !calls[0].opt.body.includes('ORD-4711'), 'no path and no order id leave the browser');
});

test('summary payload: no version or workspace names, values of changed fields as shapes, ISO currency stays', () => {
  const diff = {
    plan: { description: 'Workspace 7 "Kunde Max" vs version 12', base: { scope: 'version:12', label: 'Version 12 Sommer-Release' }, target: { scope: 'workspace:7', label: 'Workspace 7 Kunde Max' } },
    timeline: [{ versionId: '12', name: 'Sommer-Release Kunde Max', changes: [1, 2] }],
    entities: [{ kind: 'tag', name: 'GA4 purchase', type: 'gaawe', status: 'modified', fields: [{ field: 'eventSettingsTable[currency]', before: 'EUR', after: 'USD' }, { field: 'eventSettingsTable[coupon]', before: 'SOMMER-MAX', after: '' }] }],
    touchedButUnchanged: [],
  };
  const p = qa.buildLlmPayload({ publicId: 'GTM-ABC123' }, diff, null, new Map());
  const text = JSON.stringify(p);
  assert.ok(!/Sommer|Kunde Max/.test(text), 'no version or workspace names');
  assert.deepEqual([p.diff.from, p.diff.to, p.diff.publications], ['version:12', 'workspace:7', [{ version: '12', changes: 2 }]]);
  assert.deepEqual(p.diff.changes[0].fields, [{ field: 'eventSettingsTable[currency]', before: 'EUR', after: 'USD' }, { field: 'eventSettingsTable[coupon]', before: '[Text, 10 Zeichen]', after: '[leer]' }]);
});

test('finding texts: path = value becomes path = shape, quoted values and Custom JS excerpts go', () => {
  assert.equal(qa.sanitizeText('GA4 purchase [gaawe] params.transaction_id = ORD-4711  (via {{DLV - id}})'), 'GA4 purchase [gaawe] params.transaction_id = [Text, 8 Zeichen]  (via {{DLV - id}})');
  assert.equal(qa.sanitizeText('value = {{v}}  (Custom JS (function(){return 1}…))'), 'value = {{v}}  (Custom JS)');
});

test('preview: duplicate order ids are counted locally, only flag and count are sent', () => {
  const ev = (key, variables, dataLayer) => ({ key, data: { variables, dataLayer } });
  const m = qa.dublettenKennzeichen([
    ev('5 purchase', { 'DLV - transaction_id': '"ORD-4711"' }),
    ev('9 purchase', {}, '{event: "purchase", ecommerce: {transaction_id: "ORD-4711"}}'),
    ev('12 purchase', { 'DLV - transaction_id': 'ORD-9000' }),
    ev('3 page_view', { 'DLV - transaction_id': 'undefined' }),
  ]);
  assert.deepEqual(Object.fromEntries(m), {
    '5 purchase': { transaction_id_doppelt: true, transaction_id_anzahl: 2 },
    '9 purchase': { transaction_id_doppelt: true, transaction_id_anzahl: 2 },
    '12 purchase': { transaction_id_doppelt: false, transaction_id_anzahl: 1 },
  });
  // What leaves the browser for such an event: flags yes, the id and no hash of it.
  const gesendet = qa.bereinigeStreng(JSON.stringify({ events: [{ event: '5 purchase', variables: { 'DLV - transaction_id': 'ORD-4711' }, dataLayer: qa.datenLayerForm('{transaction_id: "ORD-4711"}'), ...m.get('5 purchase') }] }));
  assert.ok(!gesendet.includes('4711'), 'the order id stays in the browser');
  assert.ok(gesendet.includes('"transaction_id_doppelt":true') && gesendet.includes('"transaction_id_anzahl":2'), 'flag and count are sent');
});

test('the preview goes to /ki/v1/vorschau; a container that is not a public GTM id is not sent', async () => {
  calls.length = 0;
  await qa.hubAiComplete(HUB, 'vorschau', 's', JSON.stringify({ container: 'accounts/123', events: [] }), recording(200, { leer: false, text: 'ok' }));
  assert.equal(calls[0].url, 'https://hub.example.invalid/ki/v1/vorschau');
  assert.equal(calls[0].body.container, null);
});

test('the three messages: AI off (403), not linked (401 or no link), limit reached (429)', async () => {
  await assert.rejects(qa.hubAiComplete(HUB, 'vorschau', 's', '{}', answer(403, { leer: true, grund: 'KI ist aus' })), /AI is switched off in the Tracking Hub/);
  await assert.rejects(qa.hubAiComplete(HUB, 'vorschau', 's', '{}', answer(401, { leer: true, grund: 'nicht gekoppelt' })), /Not linked with the Tracking Hub/);
  await assert.rejects(qa.hubAiComplete(HUB, 'vorschau', 's', '{}', answer(429, { leer: true, grund: 'Limit erreicht' })), /daily AI limit/);
  let called = false;
  await assert.rejects(qa.hubAiComplete(null, 'vorschau', 's', '{}', async () => { called = true; return answer(200, {})(); }), /Not linked with the Tracking Hub/);
  assert.equal(called, false, 'without a link nothing is sent');
});

test('any other empty answer names its reason; the messages exist in German and Polish', async () => {
  await assert.rejects(qa.hubAiComplete(HUB, 'vorschau', 's', '{}', answer(200, { leer: true, grund: 'kein Schluessel' })), /returns nothing right now \(kein Schluessel\)/);
  await assert.rejects(qa.hubAiComplete(HUB, 'vorschau', 's', '{}', answer(502, { leer: true, grund: 'Anbieter-Fehler' })), /\(Anbieter-Fehler\)/);
  qa.setLang('de');
  await assert.rejects(qa.hubAiComplete(HUB, 'vorschau', 's', '{}', answer(403, {})), /Die KI ist im Tracking Hub ausgeschaltet/);
  qa.setLang('pl');
  await assert.rejects(qa.hubAiComplete(HUB, 'vorschau', 's', '{}', answer(429, {})), /dzienny limit AI/);
  qa.setLang('en');
});

test('payload texts use the Hub cleaning (e-mail and phone)', () => {
  assert.equal(qa.sanitizeText('Contact max@kunde.example or +49 171 2345678'), 'Contact [E-Mail] or [Telefon]');
});
