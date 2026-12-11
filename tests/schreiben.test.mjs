// Write module (contract vertrag-vorschlaege.md, Daniel 2026-12-11): one field at one tag in the workspace through the
// official Tag Manager API, after a human Yes, behind the Hub switch. Every hard bolt has a test here and a
// counter-check (schreiben-* in tests/mutationen.mjs). No real API call: the Hub and Google are fakes.
// Pure logic from src/background/gtmSchreiben.ts and src/shared/vorschlaege.ts. Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);

const WERT = 'TEST0000-fake-code';
const ABDRUCK = await qa.sha256Hex(WERT);
const AUFTRAG = { container: 'GTM-TEST000', accountId: '1000', containerId: '2000', workspaceId: '5', vorschlagId: 7 };
const PFAD = 'https://tagmanager.googleapis.com/tagmanager/v2/accounts/1000/containers/2000/workspaces/5/tags/11';

const p = (key, value, type = 'template') => ({ type, key, value });
const row = (name, value) => ({ type: 'map', map: [p('parameter', name), p('parameterValue', value)] });

function tagT1() {
  return { tagId: '11', name: 'Meta - Purchase', type: 'cvt_fake', fingerprint: '1700000000001', parameter: [p('pixelId', '1234'), p('testEventCode', WERT)], consentSettings: { consentStatus: 'notSet' } };
}
function tagT2() {
  return {
    tagId: '11',
    name: 'FAST',
    type: 'cvt_fast',
    fingerprint: 'f2',
    parameter: [p('id', 'x')],
    consentSettings: { consentStatus: 'needed', consentType: { type: 'list', list: [{ type: 'template', value: 'ad_storage' }] } },
  };
}
function tagT1Zeile() {
  return { tagId: '11', name: 'GA4 - purchase', type: 'gaawe', fingerprint: 'f3', parameter: [p('eventName', 'purchase'), { type: 'list', key: 'eventSettingsTable', list: [row('debug_mode', 'true'), row('currency', 'EUR')] }] };
}
function tagT3() {
  return { tagId: '11', name: 'Ads - Purchase', type: 'awct', fingerprint: 'f4', parameter: [p('conversionId', '123'), p('orderId', '')] };
}

const V_T1 = { vorschlag_id: 7, art: 'T1', element: { art: 'tag', id: '11', name: 'Meta - Purchase', typ: 'cvt_fake' }, feld: 'testEventCode', alt: { laenge: WERT.length, abdruck: ABDRUCK }, neu: { entfernen: true }, titel: 't', text: '', beleg: { skeptiker: false, onsite: false, datum: null }, ja_erlaubt: true, grund_kein_ja: null, zustand: 'offen' };
const V_T2 = { ...V_T1, art: 'T2', element: { art: 'tag', id: '11', name: 'FAST', typ: 'cvt_fast' }, feld: 'consentSettings.consentStatus', alt: { consentStatus: 'needed', consentType: ['ad_storage'] }, neu: { consentStatus: 'notNeeded' } };
const V_T1Z = { ...V_T1, element: { art: 'tag', id: '11', name: 'GA4 - purchase', typ: 'gaawe' }, feld: 'eventSettingsTable:debug_mode', alt: { laenge: 4, abdruck: await qa.sha256Hex('true') } };
const V_T3 = { ...V_T1, art: 'T3', element: { art: 'tag', id: '11', name: 'Ads - Purchase', typ: 'awct' }, feld: 'orderId', alt: { wert: '' }, neu: { wert: '{{DLV - transaction_id}}' } };

const antwort = (v, o = {}) => ({ schreiben_an: true, regelstand: '', faelle: [{ fall_id: 1, regel_schluessel: 'container.testcode_live', abdruck: 'a', version_id: null, vorschlaege: [v] }], website: {}, einzeltest: {}, ...o });

/** A fake world: the Hub, the login and Google's API, with a log of every call in order. */
function welt({ v = V_T1, tag = tagT1(), hub = antwort(v), clientId = 'abc.apps.googleusercontent.com', protokollFehler = null, putStatus = 200, putBehaelt = false } = {}) {
  const log = [];
  const protokoll = [];
  let gespeichert = structuredClone(tag);
  const d = {
    clientId: () => (log.push('clientId'), clientId),
    hubLesen: async (c) => (log.push(`hub ${c}`), qa.leseAntwort(hub)),
    protokoll: async (args) => {
      log.push(`protokoll ${args.p_schritt}`);
      protokoll.push(structuredClone(args));
      if (protokollFehler && protokollFehler(args.p_schritt)) throw new Error('hub refused');
      return { ok: true, protokoll_id: protokoll.length };
    },
    token: async () => (log.push('token'), 'tok'),
    http: async (method, url, token, body) => {
      log.push(`${method} ${url}`);
      assert.equal(token, 'tok');
      if (method === 'GET') return { status: 200, body: structuredClone(gespeichert) };
      if (!putBehaelt) gespeichert = { ...structuredClone(body), fingerprint: 'neu' };
      return { status: putStatus, body: gespeichert };
    },
    uuid: () => '00000000-0000-4000-8000-000000000001',
  };
  return { d, log, protokoll, gesendet: () => log.filter((x) => x.startsWith('PUT')), body: () => gespeichert };
}

test('T1 Yes: protocol first, GET, PUT with fingerprint, GET to check, protocol written; one field', async () => {
  const w = welt();
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.deepEqual(r, { ok: true, schritt: 'geschrieben', protokollNachtrag: false });
  assert.deepEqual(w.log, ['clientId', 'hub GTM-TEST000', 'token', 'protokoll beabsichtigt', `GET ${PFAD}`, `PUT ${PFAD}?fingerprint=1700000000001`, `GET ${PFAD}`, 'protokoll geschrieben']);
  const neu = w.body();
  assert.equal(neu.parameter.find((x) => x.key === 'testEventCode').value, '');
  assert.equal(neu.parameter.find((x) => x.key === 'pixelId').value, '1234');
  assert.deepEqual(neu.consentSettings, { consentStatus: 'notSet' });
});

test('T1: the Hub protocol carries only length and fingerprint, never the value', async () => {
  const w = welt();
  await qa.schreibeVorschlag(AUFTRAG, w.d);
  for (const z of w.protokoll) {
    assert.deepEqual(z.p_alt, { laenge: WERT.length, abdruck: ABDRUCK });
    assert.deepEqual(z.p_neu, { entfernen: true });
    assert.ok(!JSON.stringify(z).includes(WERT), 'value in the protocol');
    assert.equal(z.p_kennung, '00000000-0000-4000-8000-000000000001');
    assert.equal(z.p_workspace, '5');
    assert.equal(z.p_feld, 'testEventCode');
  }
});

test('T1 table row debug_mode: only that row goes, the other row stays', async () => {
  const w = welt({ v: V_T1Z, tag: tagT1Zeile() });
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.equal(r.ok, true);
  const tab = w.body().parameter.find((x) => x.key === 'eventSettingsTable');
  assert.deepEqual(tab.list.map((z) => z.map[0].value), ['currency']);
});

test('T2: consent set to notNeeded, nothing else changes', async () => {
  const w = welt({ v: V_T2, tag: tagT2() });
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.equal(r.ok, true);
  assert.deepEqual(w.body().consentSettings, { consentStatus: 'notNeeded' });
  assert.deepEqual(w.body().parameter, tagT2().parameter);
});

test('T3: order id set to the one variable', async () => {
  const w = welt({ v: V_T3, tag: tagT3() });
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.equal(r.ok, true);
  assert.equal(w.body().parameter.find((x) => x.key === 'orderId').value, '{{DLV - transaction_id}}');
});

test('switch off in the Hub: no token, no protocol, no API call', async () => {
  const w = welt({ hub: antwort(V_T1, { schreiben_an: false }) });
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.equal(r.ok, false);
  assert.equal(r.grund, 'schalter_aus');
  assert.deepEqual(w.log, ['clientId', 'hub GTM-TEST000']);
});

test('ja_erlaubt false: nothing is written', async () => {
  const w = welt({ hub: antwort({ ...V_T1, ja_erlaubt: false, grund_kein_ja: 'regel_nicht_freigegeben' }) });
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.equal(r.grund, 'kein_ja');
  assert.equal(w.gesendet().length, 0);
  assert.ok(!w.log.some((x) => x.startsWith('protokoll') || x === 'token'));
});

test('OAuth client id is the placeholder: refused before anything else', async () => {
  const w = welt({ clientId: `${qa.CLIENT_ID_PLATZHALTER}.apps.googleusercontent.com` });
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.equal(r.grund, 'oauth_client_fehlt');
  assert.deepEqual(w.log, ['clientId']);
});

test('Hub protocol "beabsichtigt" fails: no API call at all', async () => {
  const w = welt({ protokollFehler: (s) => s === 'beabsichtigt' });
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.equal(r.grund, 'protokoll_fehlgeschlagen');
  assert.ok(!w.log.some((x) => x.startsWith('GET') || x.startsWith('PUT')));
});

test('old value no longer in the workspace: no write, protocol abgelehnt_alt_passt_nicht', async () => {
  const tag = tagT1();
  tag.parameter[1].value = 'TEST0000-fake-codf'; // same length, other value
  const w = welt({ tag });
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.equal(r.grund, 'alt_passt_nicht');
  assert.equal(w.gesendet().length, 0);
  assert.deepEqual(w.protokoll.map((z) => z.p_schritt), ['beabsichtigt', 'abgelehnt_alt_passt_nicht']);
});

test('T2 old consent types differ: no write', async () => {
  const tag = tagT2();
  tag.consentSettings.consentType.list.push({ type: 'template', value: 'analytics_storage' });
  const w = welt({ v: V_T2, tag });
  assert.equal((await qa.schreibeVorschlag(AUFTRAG, w.d)).grund, 'alt_passt_nicht');
  assert.equal(w.gesendet().length, 0);
});

test('Custom HTML tag: never written, not even fetched', async () => {
  const v = { ...V_T1, element: { ...V_T1.element, typ: 'html' } };
  const w = welt({ v, tag: { ...tagT1(), type: 'html' } });
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.equal(r.grund, 'code_tag');
  assert.equal(w.gesendet().length, 0);
  assert.ok(!w.log.some((x) => x.startsWith('GET')));
});

test('the workspace tag turned out to be Custom HTML: no write', async () => {
  const w = welt({ tag: { ...tagT1(), type: 'html' } });
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.equal(r.ok, false);
  assert.equal(w.gesendet().length, 0);
});

test('the workspace answers with another tag id than the suggestion names: no write', async () => {
  const w = welt({ tag: { ...tagT1(), tagId: '99' } });
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.equal(r.ok, false);
  assert.equal(r.grund, 'anderes_element');
  assert.equal(w.gesendet().length, 0);
});

test('parameter html or javascript: never written', async () => {
  for (const feld of ['html', 'javascript', 'HTML']) {
    assert.equal(qa.riegel({ ...V_T1, feld }), 'code_feld', feld);
    const w = welt({ v: { ...V_T1, feld } });
    assert.equal((await qa.schreibeVorschlag(AUFTRAG, w.d)).ok, false);
    assert.equal(w.gesendet().length, 0);
  }
});

test('a variable (so never a Custom JavaScript variable): never written', async () => {
  const v = { ...V_T1, element: { art: 'variable', id: '11', name: 'CJS - x', typ: 'jsm' } };
  assert.equal(qa.riegel(v), 'nur_tags');
  const w = welt({ v });
  assert.equal((await qa.schreibeVorschlag(AUFTRAG, w.d)).grund, 'nur_tags');
  assert.equal(w.gesendet().length, 0);
});

test('only T1, T2, T3: T4 and anything else are text only', async () => {
  assert.deepEqual([...qa.ARTEN_MIT_JA].sort(), ['T1', 'T2', 'T3']);
  for (const art of ['T4', 'T0', 't1', '']) {
    const w = welt({ v: { ...V_T1, art } });
    const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
    // A suggestion without a kind is not even read from the Hub answer.
    assert.equal(r.grund, art ? 'art_nicht_in_liste' : 'vorschlag_nicht_gefunden', art);
    assert.equal(w.gesendet().length, 0);
  }
});

test('field shape must fit the kind (T1 only test ids, T2 only consent, T3 only orderId)', () => {
  assert.equal(qa.riegel({ ...V_T1, feld: 'pixelId' }), 'feld_passt_nicht_zur_art');
  assert.equal(qa.riegel({ ...V_T2, feld: 'testId' }), 'feld_passt_nicht_zur_art');
  assert.equal(qa.riegel({ ...V_T3, feld: 'conversionId' }), 'feld_passt_nicht_zur_art');
  assert.equal(qa.riegel({ ...V_T1, feld: 'otherTable:debug_mode' }), 'feld_form');
  assert.equal(qa.riegel(V_T1), null);
  assert.equal(qa.riegel(V_T1Z), null);
});

test('exactly one field: a change of a second field or of consent is refused', () => {
  const a = tagT1();
  const b = qa.neuSetzen(V_T1, a);
  assert.ok(qa.nurEinFeld(a, b, 'testEventCode'));
  const zwei = structuredClone(b);
  zwei.parameter[0].value = '9999';
  assert.equal(qa.nurEinFeld(a, zwei, 'testEventCode'), false);
  const andere = structuredClone(a);
  andere.parameter[0].value = '9999';
  assert.equal(qa.nurEinFeld(a, andere, 'testEventCode'), false, 'one other field instead of the named one');
  const name = { ...b, name: 'other' };
  assert.equal(qa.nurEinFeld(a, name, 'testEventCode'), false);
  const consent = { ...b, consentSettings: { consentStatus: 'notNeeded' } };
  assert.equal(qa.nurEinFeld(a, consent, 'testEventCode'), false);
  assert.equal(qa.nurEinFeld(a, a, 'testEventCode'), false, 'nothing changed is not one change');
});

test('T3 new value must be one variable reference', () => {
  assert.equal(qa.neuSetzen({ ...V_T3, neu: { wert: 'function(){}' } }, tagT3()), null);
  assert.equal(qa.neuSetzen({ ...V_T3, neu: { wert: '{{a}}{{b}}' } }, tagT3()), null);
  assert.ok(qa.neuSetzen(V_T3, tagT3()));
});

test('check after writing fails: protocol fehler, not reported as written', async () => {
  const w = welt({ putBehaelt: true });
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.equal(r.grund, 'kontrolle_fehlgeschlagen');
  assert.equal(w.protokoll.at(-1).p_schritt, 'fehler');
});

test('Google refuses the PUT (e.g. fingerprint outdated): fehler, nothing reported as written', async () => {
  const w = welt({ putStatus: 400, putBehaelt: true });
  const r = await qa.schreibeVorschlag(AUFTRAG, w.d);
  assert.equal(r.ok, false);
  assert.equal(r.grund, 'schreiben_fehlgeschlagen');
  assert.equal(w.protokoll.at(-1).p_schritt, 'fehler');
});

test('the only API path is one tag in one workspace, digits only', () => {
  assert.equal(qa.tagPfad({ accountId: '1', containerId: '2', workspaceId: '3' }, '4'), 'accounts/1/containers/2/workspaces/3/tags/4');
  assert.equal(qa.tagPfad({ accountId: '1', containerId: '2', workspaceId: '3/x' }, '4'), null);
  assert.equal(qa.tagPfad({ accountId: '1', containerId: '2', workspaceId: '3' }, '../4'), null);
});

test('suggestion already declined in the Hub, or another id: nothing is written', async () => {
  const w1 = welt({ hub: antwort({ ...V_T1, zustand: 'nein' }) });
  assert.equal((await qa.schreibeVorschlag(AUFTRAG, w1.d)).grund, 'schon_abgelehnt');
  const w2 = welt();
  assert.equal((await qa.schreibeVorschlag({ ...AUFTRAG, vorschlagId: 8 }, w2.d)).grund, 'vorschlag_nicht_gefunden');
  assert.equal(w1.gesendet().length + w2.gesendet().length, 0);
});
