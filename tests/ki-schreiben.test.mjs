// Writing suggestions of Claude (Go Daniel 14.12.2026, Hub contract of the same day): one field at one existing tag or
// variable in the workspace through the official Tag Manager API, after a tick and the confirmation in the panel,
// behind the Hub switch ki_schreiben. Every bolt has a test here and a counter-check (ki-schreiben-* in
// tests/mutationen.mjs). No real API call: the Hub and Google are fakes. Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { eingabe, MARKER } from './ki-fixture.mjs';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);

const PFAD_TAG = 'https://tagmanager.googleapis.com/tagmanager/v2/accounts/1000/containers/2000/workspaces/7/tags/10';
const PFAD_VAR = 'https://tagmanager.googleapis.com/tagmanager/v2/accounts/1000/containers/2000/workspaces/7/variables/21';
const p = (key, value, type = 'template') => ({ type, key, value });
const row = (name, value) => ({ type: 'map', map: [p('parameter', name), p('parameterValue', value)] });

/** The GA4 tag of the fixture in the shape of the API. */
const apiTag = (o = {}) => ({
  tagId: '10',
  name: 'GA4 - purchase',
  type: 'gaawe',
  fingerprint: 'fp10',
  parameter: [p('measurementIdOverride', MARKER.property), p('eventName', o.eventName ?? 'purchase'), { type: 'list', key: 'eventSettingsTable', list: [row('transaction_id', 'x'), row('currency', '{{DLV - currency}}')] }],
  ...o.mehr,
});
const apiVar = () => ({ variableId: '21', name: 'DLV - currency', type: 'v', fingerprint: 'fp21', parameter: [p('name', 'ecommerce.currency'), p('dataLayerVersion', '2', 'integer')] });

const AUFTRAG = (o = {}) => ({
  container: 'GTM-TEST000',
  accountId: '1000',
  containerId: '2000',
  workspaceId: '7',
  vorschlag: { kennung: 'v1', element_art: 'tag', element_id: '10', feld: 'eventName', alt: { art: 'auswahl', wert: 'purchase' }, neu: { art: 'auswahl', wert: 'begin_checkout' }, ...o.vorschlag },
  element: { typ: 'gaawe', name: 'GA4 - purchase Property A', ...o.element },
  altRoh: 'purchase',
  neuRoh: 'begin_checkout',
  ...o.rest,
});

/** A fake world: the Hub, the login and Google's API, with a log of every call in order. */
function welt({ el = apiTag(), ki_schreiben = true, clientId = 'abc.apps.googleusercontent.com', protokollFehler = null, putBehaelt = false, putStatus = 200 } = {}) {
  const log = [];
  const protokoll = [];
  const entscheidungen = [];
  let gespeichert = structuredClone(el);
  let n = 0;
  const d = {
    clientId: () => (log.push('clientId'), clientId),
    hubLesen: async (c) => (log.push(`hub ${c}`), qa.leseAntwort({ schreiben_an: true, ...(ki_schreiben === 'fehlt' ? {} : { ki_schreiben }), faelle: [] })),
    protokoll: async (args) => {
      log.push(`protokoll ${args.p_schritt}`);
      protokoll.push(structuredClone(args));
      if (protokollFehler) {
        const e = protokollFehler(args.p_schritt);
        if (e) throw e;
      }
      return { ok: true, protokoll_id: protokoll.length };
    },
    entscheiden: async (args) => (log.push('entscheiden'), entscheidungen.push(structuredClone(args)), { ok: true, schon_da: false, entscheidung_id: 'e1' }),
    token: async () => (log.push('token'), 'tok'),
    http: async (method, url, token, body) => {
      log.push(`${method} ${url}`);
      assert.equal(token, 'tok');
      if (method === 'GET') return { status: 200, body: structuredClone(gespeichert) };
      if (!putBehaelt) gespeichert = { ...structuredClone(body), fingerprint: 'neu' };
      return { status: putStatus, body: gespeichert };
    },
    uuid: () => `00000000-0000-4000-8000-00000000000${++n}`,
    sha256: (s) => qa.sha256Hex(s),
  };
  return { d, log, protokoll, entscheidungen, gesendet: () => log.filter((x) => x.startsWith('PUT')), body: () => gespeichert };
}

const OHNE_SCHREIBEN = (w) => {
  assert.deepEqual(w.gesendet(), [], 'a PUT was sent');
};

test('simple parameter: protocol first, GET, PUT with fingerprint, GET to check, protocol written, decision ja', async () => {
  const w = welt();
  const r = await qa.schreibeKiVorschlag(AUFTRAG(), w.d);
  assert.deepEqual(r, { ok: true, schritt: 'geschrieben', protokollNachtrag: false, entscheidungNachtrag: false });
  assert.deepEqual(w.log, ['clientId', 'hub GTM-TEST000', 'token', 'protokoll beabsichtigt', `GET ${PFAD_TAG}`, `PUT ${PFAD_TAG}?fingerprint=fp10`, `GET ${PFAD_TAG}`, 'protokoll geschrieben', 'entscheiden']);
  assert.equal(w.body().parameter.find((x) => x.key === 'eventName').value, 'begin_checkout');
  // Exactly one field changed: everything else as before.
  const vorher = apiTag();
  assert.deepEqual(w.body().parameter.filter((x) => x.key !== 'eventName'), vorher.parameter.filter((x) => x.key !== 'eventName'));
  // Protocol: the contract's fields, the suggestion's values with placeholders, the sha256 of the real values.
  const b = w.protokoll[0];
  assert.deepEqual(Object.keys(b).sort(), ['p_alt', 'p_container', 'p_detail', 'p_element', 'p_feld', 'p_kennung', 'p_ki_kennung', 'p_neu', 'p_schritt', 'p_workspace']);
  assert.deepEqual(b.p_element, { art: 'tag', id: '10', typ: 'gaawe', name: 'GA4 - purchase Property A' });
  assert.deepEqual(b.p_alt, { art: 'auswahl', wert: 'purchase', abdruck: await qa.sha256Hex('purchase') });
  assert.equal(b.p_ki_kennung, 'v1');
  assert.equal(w.protokoll[1].p_kennung, b.p_kennung, 'both rows of one change carry the same kennung');
  // Decision ja only after geschrieben, with p_aenderung = the kennung of the change.
  const e = w.entscheidungen[0];
  assert.equal(e.p_entscheidung, 'ja');
  assert.equal(e.p_aenderung, b.p_kennung);
  assert.notEqual(e.p_kennung, b.p_kennung);
  assert.deepEqual([e.p_container, e.p_feld, e.p_ki_kennung], ['GTM-TEST000', 'eventName', 'v1']);
});

test('table row <field>:<row name> and a variable: one value written, one parameter changed', async () => {
  const w = welt();
  const r = await qa.schreibeKiVorschlag(
    AUFTRAG({ vorschlag: { feld: 'eventSettingsTable:currency', alt: { art: 'variable', wert: '{{DLV - currency}}' }, neu: { art: 'variable', wert: '{{CONST - GA4 id}}' } }, rest: { altRoh: '{{DLV - currency}}', neuRoh: '{{CONST - GA4 id}}' } }),
    w.d,
  );
  assert.equal(r.ok, true);
  const tab = w.body().parameter.find((x) => x.key === 'eventSettingsTable');
  assert.deepEqual(tab.list, [row('transaction_id', 'x'), row('currency', '{{CONST - GA4 id}}')]);
  const wv = welt({ el: apiVar() });
  const rv = await qa.schreibeKiVorschlag(
    AUFTRAG({ vorschlag: { element_art: 'variable', element_id: '21', feld: 'name', alt: { art: 'text', wert: '[Text, 18 Zeichen]' }, neu: { art: 'text', wert: 'ecommerce.value' } }, element: { typ: 'v', name: 'DLV - currency' }, rest: { altRoh: 'ecommerce.currency', neuRoh: 'ecommerce.value' } }),
    wv.d,
  );
  assert.equal(rv.ok, true);
  assert.ok(wv.log.includes(`PUT ${PFAD_VAR}?fingerprint=fp21`));
});

test('switch: ki_schreiben false or missing (older Hub): nothing at all after the Hub read', async () => {
  for (const ki_schreiben of [false, 'true', 'fehlt']) {
    const w = welt({ ki_schreiben });
    assert.deepEqual(await qa.schreibeKiVorschlag(AUFTRAG(), w.d), { ok: false, grund: 'schalter_aus', detail: undefined, geschrieben: false });
    assert.deepEqual(w.log, ['clientId', 'hub GTM-TEST000']);
  }
  // The Hub refuses the intended step with 55000 (switch off on the server): nothing is written.
  const w = welt({ protokollFehler: (s) => (s === 'beabsichtigt' ? Object.assign(new Error('aus'), { code: '55000' }) : null) });
  const r = await qa.schreibeKiVorschlag(AUFTRAG(), w.d);
  assert.equal(r.grund, 'schalter_aus');
  assert.deepEqual(w.log.filter((x) => /^(GET|PUT)/.test(x)), []);
});

test('protocol "beabsichtigt" not taken: no API call at all', async () => {
  const w = welt({ protokollFehler: (s) => (s === 'beabsichtigt' ? new Error('hub down') : null) });
  const r = await qa.schreibeKiVorschlag(AUFTRAG(), w.d);
  assert.equal(r.grund, 'protokoll_fehlgeschlagen');
  assert.deepEqual(w.log.filter((x) => /^(GET|PUT)/.test(x)), []);
});

test('OAuth client still the placeholder: refused before anything else', async () => {
  const w = welt({ clientId: 'OAUTH_CLIENT_ID_FEHLT_BITTE_EINTRAGEN' });
  assert.equal((await qa.schreibeKiVorschlag(AUFTRAG(), w.d)).grund, 'oauth_client_fehlt');
  assert.deepEqual(w.log, ['clientId']);
});

test('old value no longer in the workspace: no write, protocol abgelehnt_alt_passt_nicht', async () => {
  const w = welt({ el: apiTag({ eventName: 'add_to_cart' }) });
  const r = await qa.schreibeKiVorschlag(AUFTRAG(), w.d);
  assert.equal(r.grund, 'alt_passt_nicht');
  OHNE_SCHREIBEN(w);
  assert.deepEqual(w.protokoll.map((x) => x.p_schritt), ['beabsichtigt', 'abgelehnt_alt_passt_nicht']);
  assert.deepEqual(w.entscheidungen, [], 'no decision without a written change');
});

test('never a Custom HTML tag: refused from the order, and again on the element the API returns', async () => {
  const w = welt();
  assert.equal((await qa.schreibeKiVorschlag(AUFTRAG({ element: { typ: 'html' } }), w.d)).grund, 'html_tag');
  assert.deepEqual(w.log, ['clientId']);
  // The panel said gaawe, the workspace holds a Custom HTML tag under that id.
  const w2 = welt({ el: { ...apiTag(), type: 'html', parameter: [p('html', '<script>x</script>'), p('eventName', 'purchase')] } });
  assert.equal((await qa.schreibeKiVorschlag(AUFTRAG(), w2.d)).grund, 'html_tag');
  OHNE_SCHREIBEN(w2);
});

test('never a Custom JavaScript variable (jsm)', async () => {
  const w = welt();
  const a = AUFTRAG({ vorschlag: { element_art: 'variable', element_id: '20', feld: 'cacheMode', alt: { art: 'auswahl', wert: 'none' }, neu: { art: 'auswahl', wert: 'always' } }, element: { typ: 'jsm', name: 'CJS - price' }, rest: { altRoh: 'none', neuRoh: 'always' } });
  assert.equal((await qa.schreibeKiVorschlag(a, w.d)).grund, 'js_variable');
  assert.deepEqual(w.log, ['clientId']);
});

test('never a field html or javascript or any other code field, never a value of the form code', async () => {
  for (const feld of ['html', 'javascript', 'customScript', 'eventSettingsTable:html']) {
    const w = welt();
    assert.equal((await qa.schreibeKiVorschlag(AUFTRAG({ vorschlag: { feld } }), w.d)).grund, 'code_feld', feld);
    assert.deepEqual(w.log, ['clientId']);
  }
  const w = welt();
  assert.equal((await qa.schreibeKiVorschlag(AUFTRAG({ vorschlag: { neu: { art: 'code', wert: null } } }), w.d)).grund, 'code_wert');
  assert.equal((await qa.schreibeKiVorschlag(AUFTRAG({ vorschlag: { alt: { art: 'code', wert: null } } }), w.d)).grund, 'code_wert');
  OHNE_SCHREIBEN(w);
  // A real new value that is code, whatever its form claims: refused before the Hub is even asked.
  for (const neuRoh of ['<script>x</script>', 'function () { return 1; }', 'window.foo']) {
    const wc = welt();
    const r = await qa.schreibeKiVorschlag(AUFTRAG({ vorschlag: { neu: { art: 'text', wert: neuRoh } }, rest: { neuRoh } }), wc.d);
    assert.equal(r.grund, 'wert_nicht_schreibbar', neuRoh);
    assert.deepEqual(wc.log, ['clientId'], neuRoh);
  }
});

test('protocol "geschrieben" not taken: the change stands, said as missing, and no decision without it', async () => {
  const w = welt({ protokollFehler: (s) => (s === 'geschrieben' ? new Error('hub down') : null) });
  const r = await qa.schreibeKiVorschlag(AUFTRAG(), w.d);
  assert.deepEqual(r, { ok: true, schritt: 'geschrieben', protokollNachtrag: true, entscheidungNachtrag: true });
  assert.deepEqual(w.entscheidungen, []);
});

test('device transport: the two new Hub functions get their device names and the device password', async () => {
  const calls = [];
  const raw = { rpc: async (fn, args) => (calls.push([fn, Object.keys(args).sort()]), { ok: true }) };
  const t = qa.deviceTransport(raw, async () => 'kennwort');
  await t.rpc('agenten_ki_aenderung_protokollieren', { p_kennung: 'k' });
  await t.rpc('agenten_ki_vorschlag_entscheiden', { p_kennung: 'k' });
  assert.deepEqual(calls, [
    ['agenten_geraet_ki_aenderung_protokollieren', ['p_kennung', 'p_kennwort']],
    ['agenten_geraet_ki_vorschlag_entscheiden', ['p_kennung', 'p_kennwort']],
  ]);
});

test('panel side: a variable name that is not unique after cleaning is not guessed', () => {
  const e = eingabe();
  e.snap.variables['23'] = { kind: 'variable', id: '23', name: 'CONST - GA4 id', type: 'c', parameters: [], paramsComplete: true, raw: null };
  const bau = qa.baueAufbau(e);
  const v = { kennung: 'v1', befund: null, element_art: 'tag', element_id: '10', feld: 'eventName', alt: { art: 'auswahl', wert: 'purchase' }, neu: { art: 'variable', wert: '{{CONST - GA4 id}}' }, begruendung: 'x' };
  assert.deepEqual(qa.kiAufloesen(v, e.snap, bau.karte), { ok: false, grund: 'wert_nicht_schreibbar' });
  assert.equal(qa.kiAufloesen({ ...v, neu: { art: 'variable', wert: '{{DLV - currency}}' } }, e.snap, bau.karte).ok, true, 'control: a unique name');
});

test('only tags and variables: a trigger is never written, and has no API path', async () => {
  const w = welt();
  assert.equal((await qa.schreibeKiVorschlag(AUFTRAG({ vorschlag: { element_art: 'trigger', element_id: '30' } }), w.d)).grund, 'feld_nicht_schreibbar');
  assert.deepEqual(w.log, ['clientId']);
  assert.equal(qa.kiElementPfad({ accountId: '1', containerId: '2', workspaceId: '3' }, 'trigger', '30'), null);
  assert.equal(qa.kiElementPfad({ accountId: '1', containerId: '2', workspaceId: '3' }, 'tag', '30'), 'accounts/1/containers/2/workspaces/3/tags/30');
  assert.equal(qa.kiElementPfad({ accountId: '1', containerId: '2', workspaceId: 'x/../4' }, 'tag', '30'), null);
});

test('field forms the writer cannot map: integer, row with more entries, missing field: refused after the GET', async () => {
  const wInt = welt({ el: apiVar() });
  const a = AUFTRAG({ vorschlag: { element_art: 'variable', element_id: '21', feld: 'dataLayerVersion', alt: { art: 'zahl', wert: '2' }, neu: { art: 'auswahl', wert: 'true' } }, element: { typ: 'v', name: 'DLV' }, rest: { altRoh: '2', neuRoh: 'true' } });
  assert.equal((await qa.schreibeKiVorschlag(a, wInt.d)).grund, 'feld_nicht_schreibbar');
  OHNE_SCHREIBEN(wInt);
  const mehr = { type: 'list', key: 'userProperties', list: [{ type: 'map', map: [p('name', 'tier'), p('value', 'gold'), p('extra', 'x')] }] };
  const wRow = welt({ el: { ...apiTag(), parameter: [...apiTag().parameter, mehr] } });
  assert.equal((await qa.schreibeKiVorschlag(AUFTRAG({ vorschlag: { feld: 'userProperties:tier' } }), wRow.d)).grund, 'feld_nicht_schreibbar');
  OHNE_SCHREIBEN(wRow);
  // A boolean parameter takes only true or false.
  const wBool = welt({ el: { ...apiTag(), parameter: [...apiTag().parameter, p('sendEcommerceData', 'false', 'boolean')] } });
  const b = AUFTRAG({ vorschlag: { feld: 'sendEcommerceData', alt: { art: 'auswahl', wert: 'false' }, neu: { art: 'auswahl', wert: 'yes' } }, rest: { altRoh: 'false', neuRoh: 'yes' } });
  assert.equal((await qa.schreibeKiVorschlag(b, wBool.d)).grund, 'wert_nicht_schreibbar');
  OHNE_SCHREIBEN(wBool);
});

test('write with the fingerprint; read again to check; a write Google did not keep is an error', async () => {
  const w = welt({ putBehaelt: true });
  const r = await qa.schreibeKiVorschlag(AUFTRAG(), w.d);
  assert.equal(r.grund, 'kontrolle_fehlgeschlagen');
  assert.deepEqual(w.protokoll.map((x) => x.p_schritt), ['beabsichtigt', 'fehler']);
  const w2 = welt({ el: { ...apiTag(), fingerprint: undefined } });
  assert.equal((await qa.schreibeKiVorschlag(AUFTRAG(), w2.d)).grund, 'kein_fingerprint');
  OHNE_SCHREIBEN(w2);
});

test('exactly one parameter: nothing else may differ', () => {
  const a = apiTag();
  const b = { ...structuredClone(a), parameter: qa.kiSetzen(a.parameter, qa.kiStelle(a.parameter, 'eventName'), 'x') };
  assert.equal(qa.nurEinParameter(a, b, 'eventName'), true);
  assert.equal(qa.nurEinParameter(a, { ...b, name: 'anders' }, 'eventName'), false, 'another top-level property');
  const c = structuredClone(b);
  c.parameter[0].value = 'G-ANDERS01';
  assert.equal(qa.nurEinParameter(a, c, 'eventName'), false, 'a second parameter');
  assert.equal(qa.nurEinParameter(a, structuredClone(a), 'eventName'), false, 'nothing changed');
});

test('to the Hub never a measurement or ads id in clear text', async () => {
  const w = welt();
  const r = await qa.schreibeKiVorschlag(AUFTRAG({ vorschlag: { neu: { art: 'text', wert: MARKER.property } }, rest: { neuRoh: MARKER.property } }), w.d);
  assert.equal(r.grund, 'kennung_im_protokoll');
  assert.deepEqual(w.log, ['clientId']);
  // A placeholder in the suggestion, the real id only locally: allowed; the Hub sees the placeholder and a sha256.
  const w2 = welt({ el: apiTag({ mehr: {} }) });
  const a = AUFTRAG({ vorschlag: { feld: 'measurementIdOverride', alt: { art: 'kennung', wert: 'Property A' }, neu: { art: 'text', wert: 'Property B' } }, rest: { altRoh: MARKER.property, neuRoh: 'G-TEST00002' } });
  const r2 = await qa.schreibeKiVorschlag(a, w2.d);
  assert.equal(r2.ok, true);
  assert.equal(JSON.stringify(w2.protokoll).includes('G-TEST'), false, 'an id went to the Hub');
  assert.equal(JSON.stringify(w2.entscheidungen).includes('G-TEST'), false, 'an id went to the Hub');
});

test('panel side: the order carries the resolved real values, the suggestion keeps its placeholders', () => {
  const e = eingabe();
  const bau = qa.baueAufbau(e);
  const ctx = { publicId: 'GTM-TEST000', accountId: '1000', containerId: '2000' };
  const v = { kennung: 'v1', befund: null, element_art: 'tag', element_id: '10', feld: 'measurementIdOverride', alt: { art: 'kennung', wert: 'Property A' }, neu: { art: 'text', wert: 'Property A' }, begruendung: 'x' };
  const a = qa.kiAuftrag(v, ctx, '7', e.snap, bau.karte);
  assert.equal(a.altRoh, MARKER.property);
  assert.equal(a.neuRoh, MARKER.property);
  assert.deepEqual(a.vorschlag.neu, { art: 'text', wert: 'Property A' });
  assert.equal(a.element.name.includes(MARKER.property), false, 'the element name carries the placeholder');
  assert.equal(qa.kiAuftrag(v, ctx, null, e.snap, bau.karte), null, 'no workspace: no order');
  // A variable by its cleaned name back to the real one.
  const vv = { ...v, feld: 'eventSettingsTable:currency', alt: { art: 'variable', wert: '{{DLV - currency}}' }, neu: { art: 'variable', wert: '{{Page URL}}' } };
  assert.deepEqual([qa.kiAuftrag(vv, ctx, '7', e.snap, bau.karte).altRoh, qa.kiAuftrag(vv, ctx, '7', e.snap, bau.karte).neuRoh], ['{{DLV - currency}}', '{{Page URL}}']);
});

test('content: only an explicit ok counts; the message is ki:schreiben; no order, no message', async () => {
  const gesendet = [];
  const send = async (msg) => (gesendet.push(msg.type), { ok: 'yes' });
  assert.equal((await qa.kiSchreibenSenden(AUFTRAG(), send)).ok, false);
  assert.deepEqual(gesendet, ['ki:schreiben']);
  assert.equal((await qa.kiSchreibenSenden(AUFTRAG(), async () => ({ ok: true, protokollNachtrag: false, entscheidungNachtrag: false }))).ok, true);
  assert.equal((await qa.kiSchreibenSenden(null, send)).ok, false);
  assert.equal(gesendet.length, 1);
});
