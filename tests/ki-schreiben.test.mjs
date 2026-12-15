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

/** Tags of the workspace in the shape of the API list: 10 fires on trigger 30, 12 has it as exception. */
const TAGS = () => [
  { tagId: '10', firingTriggerId: ['30'] },
  { tagId: '11', firingTriggerId: ['31'] },
  { tagId: '12', firingTriggerId: ['31'], blockingTriggerId: ['30'] },
];

/** A fake world: the Hub, the login and Google's API, with a log of every call in order. */
function welt({ el = apiTag(), ki_schreiben = true, clientId = 'abc.apps.googleusercontent.com', protokollFehler = null, putBehaelt = false, putStatus = 200, tagSeiten = [TAGS()], listeStatus = 200 } = {}) {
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
      // The tag list of the workspace, page by page (pageToken s1, s2, ...).
      const liste = /\/tags(?:\?pageToken=s(\d+))?$/.exec(url);
      if (method === 'GET' && liste) {
        const i = Number(liste[1] ?? 0);
        return { status: listeStatus, body: { tag: tagSeiten[i], ...(i + 1 < tagSeiten.length ? { nextPageToken: `s${i + 1}` } : {}) } };
      }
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

test('tags, triggers and variables have an API path in the workspace; nothing else, never with other characters', () => {
  const a = { accountId: '1', containerId: '2', workspaceId: '3' };
  assert.equal(qa.kiElementPfad(a, 'trigger', '30'), 'accounts/1/containers/2/workspaces/3/triggers/30');
  assert.equal(qa.kiElementPfad(a, 'tag', '30'), 'accounts/1/containers/2/workspaces/3/tags/30');
  assert.equal(qa.kiElementPfad(a, 'folder', '30'), null);
  assert.equal(qa.kiElementPfad({ ...a, workspaceId: 'x/../4' }, 'tag', '30'), null);
  assert.equal(qa.kiTagListePfad(a), 'accounts/1/containers/2/workspaces/3/tags');
  assert.equal(qa.kiTagListePfad({ ...a, workspaceId: 'x/../4' }), null);
  assert.deepEqual(qa.KI_ELEMENT_ARTEN, ['tag', 'trigger', 'variable']);
});

// Triggers (correction Daniel 14.12.2026): fields of existing triggers only, the tags the trigger acts on are listed
// again before the write, every bolt of tags and variables still holds.
const PFAD_TRIGGER = 'https://tagmanager.googleapis.com/tagmanager/v2/accounts/1000/containers/2000/workspaces/7/triggers/30';
const PFAD_TAGS = 'https://tagmanager.googleapis.com/tagmanager/v2/accounts/1000/containers/2000/workspaces/7/tags';
const bed = (type, arg0, arg1, negate, mehr = []) => ({ type, parameter: [p('arg0', arg0), p('arg1', arg1), ...(negate === undefined ? [] : [p('negate', String(negate), 'boolean')]), ...mehr] });
const apiTrigger = (o = {}) => ({
  triggerId: '30',
  name: 'ce - purchase',
  type: 'customEvent',
  fingerprint: 'fp30',
  filter: [bed('contains', '{{Page URL}}', 'person@example.invalid', true)],
  customEventFilter: [bed('equals', '{{_event}}', 'purchase')],
  waitForTags: { type: 'boolean', value: 'false' },
  ...o,
});
const BETROFFEN = () => [
  { id: '10', name: 'GA4 - purchase Property A' },
  { id: '12', name: 'Ads - Kauf' },
];
const TAUFTRAG = (o = {}) =>
  AUFTRAG({
    vorschlag: { element_art: 'trigger', element_id: '30', feld: 'customEventFilter:1:rechts', alt: { art: 'auswahl', wert: 'purchase' }, neu: { art: 'auswahl', wert: 'begin_checkout' }, ...o.vorschlag },
    element: { typ: 'customEvent', name: 'ce - purchase', ...o.element },
    rest: { altRoh: 'purchase', neuRoh: 'begin_checkout', betroffen: BETROFFEN(), ...o.rest },
  });
const ohneStelle = (tr, gruppe, i) => ({ ...tr, [gruppe]: tr[gruppe].filter((_, j) => j !== i) });

test('trigger, condition rechts: protocol first, tag list, GET, PUT with fingerprint, GET; p_element carries betroffene_tags', async () => {
  const w = welt({ el: apiTrigger() });
  const r = await qa.schreibeKiVorschlag(TAUFTRAG(), w.d);
  assert.deepEqual(r, { ok: true, schritt: 'geschrieben', protokollNachtrag: false, entscheidungNachtrag: false });
  assert.deepEqual(w.log, ['clientId', 'hub GTM-TEST000', 'token', 'protokoll beabsichtigt', `GET ${PFAD_TAGS}`, `GET ${PFAD_TRIGGER}`, `PUT ${PFAD_TRIGGER}?fingerprint=fp30`, `GET ${PFAD_TRIGGER}`, 'protokoll geschrieben', 'entscheiden']);
  const b = w.body();
  assert.deepEqual(b.customEventFilter, [bed('equals', '{{_event}}', 'begin_checkout')]);
  // Exactly that one place: everything else as before.
  assert.deepEqual(ohneStelle(b, 'customEventFilter', 0), ohneStelle({ ...apiTrigger(), fingerprint: 'neu' }, 'customEventFilter', 0));
  // Both Hub functions: the element with the tags it acts on, names as in the structure, never an id in clear text.
  const element = { art: 'trigger', id: '30', typ: 'customEvent', name: 'ce - purchase', betroffene_tags: BETROFFEN() };
  for (const zeile of w.protokoll) assert.deepEqual(zeile.p_element, element);
  assert.deepEqual(w.entscheidungen[0].p_element, element);
  assert.equal(w.protokoll[0].p_feld, 'customEventFilter:1:rechts');
  // Tags and variables carry no betroffene_tags.
  const wt = welt();
  await qa.schreibeKiVorschlag(AUFTRAG(), wt.d);
  assert.equal('betroffene_tags' in wt.protokoll[0].p_element, false);
});

test('trigger, condition links (only a variable) and operator (type and negate, not_ = negated)', async () => {
  const wl = welt({ el: apiTrigger() });
  const rl = await qa.schreibeKiVorschlag(TAUFTRAG({ vorschlag: { feld: 'customEventFilter:1:links', alt: { art: 'variable', wert: '{{_event}}' }, neu: { art: 'variable', wert: '{{Event}}' } }, rest: { altRoh: '{{_event}}', neuRoh: '{{Event}}' } }), wl.d);
  assert.equal(rl.ok, true);
  assert.deepEqual(wl.body().customEventFilter, [bed('equals', '{{Event}}', 'purchase')]);
  // not_contains -> equals: type equals, negate false.
  const wo = welt({ el: apiTrigger() });
  const ro = await qa.schreibeKiVorschlag(TAUFTRAG({ vorschlag: { feld: 'filter:1:operator', alt: { art: 'auswahl', wert: 'not_contains' }, neu: { art: 'auswahl', wert: 'equals' } }, rest: { altRoh: 'not_contains', neuRoh: 'equals' } }), wo.d);
  assert.equal(ro.ok, true);
  assert.deepEqual(wo.body().filter, [bed('equals', '{{Page URL}}', 'person@example.invalid', false)]);
  // equals -> not_startsWith: negate added as true.
  const wn = welt({ el: apiTrigger() });
  const rn = await qa.schreibeKiVorschlag(TAUFTRAG({ vorschlag: { feld: 'customEventFilter:1:operator', alt: { art: 'auswahl', wert: 'equals' }, neu: { art: 'auswahl', wert: 'not_startsWith' } }, rest: { altRoh: 'equals', neuRoh: 'not_startsWith' } }), wn.d);
  assert.equal(rn.ok, true);
  assert.deepEqual(wn.body().customEventFilter, [bed('startsWith', '{{_event}}', 'purchase', true)]);
  // The old operator with its not_: contains is not not_contains.
  const wa = welt({ el: apiTrigger() });
  const ra = await qa.schreibeKiVorschlag(TAUFTRAG({ vorschlag: { feld: 'filter:1:operator', alt: { art: 'auswahl', wert: 'contains' }, neu: { art: 'auswahl', wert: 'equals' } }, rest: { altRoh: 'contains', neuRoh: 'equals' } }), wa.d);
  assert.equal(ra.grund, 'alt_passt_nicht');
  OHNE_SCHREIBEN(wa);
});

test('trigger, a setting: top-level field of the allowed list, or an entry of its parameter list, exactly once', async () => {
  const wt = welt({ el: apiTrigger() });
  const rt = await qa.schreibeKiVorschlag(TAUFTRAG({ vorschlag: { feld: 'waitForTags', alt: { art: 'auswahl', wert: 'false' }, neu: { art: 'auswahl', wert: 'true' } }, rest: { altRoh: 'false', neuRoh: 'true' } }), wt.d);
  assert.equal(rt.ok, true);
  assert.deepEqual(wt.body().waitForTags, { type: 'boolean', value: 'true' });
  const wp = welt({ el: apiTrigger({ parameter: [p('triggerStartOption', 'domReady')] }) });
  const rp = await qa.schreibeKiVorschlag(TAUFTRAG({ vorschlag: { feld: 'triggerStartOption', alt: { art: 'auswahl', wert: 'domReady' }, neu: { art: 'auswahl', wert: 'windowLoad' } }, rest: { altRoh: 'domReady', neuRoh: 'windowLoad' } }), wp.d);
  assert.equal(rp.ok, true);
  assert.deepEqual(wp.body().parameter, [p('triggerStartOption', 'windowLoad')]);
  // The same key at the top and in the list: not exactly once, not written. A top-level property outside the list.
  for (const [el, feld] of [
    [apiTrigger({ parameter: [p('waitForTags', 'false', 'boolean')] }), 'waitForTags'],
    [apiTrigger({ notes: { type: 'template', value: 'x' }, parameter: [p('notes', 'false', 'boolean')] }), 'notes'],
    [apiTrigger({ waitForTags: { type: 'integer', value: '2' } }), 'waitForTags'],
  ]) {
    const w = welt({ el });
    const r = await qa.schreibeKiVorschlag(TAUFTRAG({ vorschlag: { feld, alt: { art: 'auswahl', wert: 'false' }, neu: { art: 'auswahl', wert: 'true' } }, rest: { altRoh: 'false', neuRoh: 'true' } }), w.d);
    assert.equal(r.grund, 'feld_nicht_schreibbar', feld);
    OHNE_SCHREIBEN(w);
  }
});

test('trigger: refused fields (name, type, a group alone, uniqueTriggerId, unknown operator, links as text): nothing fetched', async () => {
  for (const [feld, neu] of [
    ['name', { art: 'text', wert: 'neu' }],
    ['type', { art: 'auswahl', wert: 'click' }],
    ['customEventFilter', { art: 'auswahl', wert: 'x' }],
    ['customEventFilter:1', { art: 'auswahl', wert: 'x' }],
    ['uniqueTriggerId', { art: 'auswahl', wert: 'x' }],
    ['filter:1:operator', { art: 'auswahl', wert: 'isNot' }],
    ['customEventFilter:1:links', { art: 'text', wert: 'event' }],
  ]) {
    const w = welt({ el: apiTrigger() });
    const r = await qa.schreibeKiVorschlag(TAUFTRAG({ vorschlag: { feld, neu }, rest: { neuRoh: neu.wert } }), w.d);
    assert.equal(r.grund, 'feld_nicht_schreibbar', feld);
    assert.deepEqual(w.log, ['clientId'], feld);
  }
  // A condition with more than arg0, arg1 and negate (ignore_case): not written. An operator the extension does not know.
  for (const el of [apiTrigger({ customEventFilter: [bed('matchRegex', '{{_event}}', 'purchase', undefined, [p('ignore_case', 'true', 'boolean')])] }), apiTrigger({ customEventFilter: [bed('op:9', '{{_event}}', 'purchase')] })]) {
    const w = welt({ el });
    const r = await qa.schreibeKiVorschlag(TAUFTRAG(), w.d);
    assert.equal(r.grund, 'feld_nicht_schreibbar');
    OHNE_SCHREIBEN(w);
  }
});

test('trigger: the tags that use it changed since the tick: not written, protocol with its own reason', async () => {
  // Tag 11 fires on the trigger now as well.
  const w = welt({ el: apiTrigger(), tagSeiten: [[...TAGS().slice(0, 1), { tagId: '11', firingTriggerId: ['30', '31'] }, TAGS()[2]]] });
  const r = await qa.schreibeKiVorschlag(TAUFTRAG(), w.d);
  assert.equal(r.grund, 'betroffene_tags_geaendert');
  OHNE_SCHREIBEN(w);
  assert.deepEqual(w.log.filter((x) => x.startsWith('GET')), [`GET ${PFAD_TAGS}`], 'the trigger itself is not even read');
  assert.deepEqual(w.protokoll.map((x) => [x.p_schritt, x.p_detail]), [['beabsichtigt', ''], ['fehler', 'betroffene_tags_geaendert']]);
  assert.deepEqual(w.entscheidungen, []);
  // One tag fewer than shown.
  const w2 = welt({ el: apiTrigger(), tagSeiten: [TAGS().slice(0, 2)] });
  assert.equal((await qa.schreibeKiVorschlag(TAUFTRAG(), w2.d)).grund, 'betroffene_tags_geaendert');
  OHNE_SCHREIBEN(w2);
  // The list cannot be read: not written.
  const w3 = welt({ el: apiTrigger(), listeStatus: 500 });
  assert.equal((await qa.schreibeKiVorschlag(TAUFTRAG(), w3.d)).grund, 'tags_lesen_fehlgeschlagen');
  OHNE_SCHREIBEN(w3);
  // Every page counts: tag 12 on the second page, the set is the same, written.
  const w4 = welt({ el: apiTrigger(), tagSeiten: [TAGS().slice(0, 2), TAGS().slice(2)] });
  assert.equal((await qa.schreibeKiVorschlag(TAUFTRAG(), w4.d)).ok, true);
  assert.ok(w4.log.includes(`GET ${PFAD_TAGS}?pageToken=s1`));
});

test('trigger: an order without the list of the tags, or with an id in a tag name: refused before anything is fetched', async () => {
  for (const betroffen of [undefined, null, 'x', [{ id: 'x', name: 'a' }], [{ id: '10' }], [{ id: '10', name: 'a' }, { id: '10', name: 'b' }]]) {
    const w = welt({ el: apiTrigger() });
    const r = await qa.schreibeKiVorschlag(TAUFTRAG({ rest: { betroffen } }), w.d);
    assert.equal(r.grund, 'betroffene_tags_fehlen', JSON.stringify(betroffen));
    assert.deepEqual(w.log, ['clientId']);
  }
  // A known empty list is a list: written when the workspace agrees.
  const w0 = welt({ el: apiTrigger(), tagSeiten: [[{ tagId: '11', firingTriggerId: ['31'] }]] });
  assert.equal((await qa.schreibeKiVorschlag(TAUFTRAG({ rest: { betroffen: [] } }), w0.d)).ok, true);
  assert.deepEqual(w0.protokoll[0].p_element.betroffene_tags, []);
  const wk = welt({ el: apiTrigger() });
  assert.equal((await qa.schreibeKiVorschlag(TAUFTRAG({ rest: { betroffen: [{ id: '10', name: `GA4 ${MARKER.property}` }, { id: '12', name: 'x' }] } }), wk.d)).grund, 'kennung_im_protokoll');
  assert.deepEqual(wk.log, ['clientId']);
});

test('trigger: the list fits the Hub contract (at most 100 tags, element at most 2000 bytes; names dropped first)', async () => {
  const el = { art: 'trigger', id: '30', typ: 'customEvent', name: 'ce - purchase' };
  const bytes = (x) => new TextEncoder().encode(JSON.stringify(x)).length;
  // Short list: with names.
  assert.deepEqual(qa.kiElementFuerHub(el, [{ id: '10', name: 'GA4 Kauf' }]).betroffene_tags, [{ id: '10', name: 'GA4 Kauf' }]);
  // 60 tags with long names do not fit: the ids go, the names stay local.
  const lang = Array.from({ length: 60 }, (_, i) => ({ id: String(100 + i), name: `GA4 - Ereignis mit einem langen Namen ${i}` }));
  const nurIds = qa.kiElementFuerHub(el, lang);
  assert.deepEqual(nurIds.betroffene_tags, lang.map((t) => ({ id: t.id })));
  assert.ok(bytes(nurIds) <= qa.KI_ELEMENT_MAX_BYTES);
  // Exactly 100 is allowed, 101 is not.
  const viele = (n) => Array.from({ length: n }, (_, i) => ({ id: String(i + 1), name: 't' }));
  assert.equal(qa.kiElementFuerHub(el, viele(qa.KI_BETROFFEN_MAX)).betroffene_tags.length, 100);
  assert.equal(qa.kiElementFuerHub(el, viele(101)), null);
  // In the write path: 101 tags are refused before anything is fetched (the Hub would refuse the protocol).
  const w = welt({ el: apiTrigger() });
  const r = await qa.schreibeKiVorschlag(TAUFTRAG({ rest: { betroffen: viele(101) } }), w.d);
  assert.equal(r.grund, 'zu_viele_betroffene_tags');
  assert.deepEqual(w.log, ['clientId']);
});

test('trigger: exactly one place changed, nothing else in the trigger', () => {
  const a = apiTrigger();
  const s = qa.kiTriggerStelle(a, 'customEventFilter:1:rechts', { art: 'auswahl', wert: 'x' });
  const ort = qa.kiOrt('trigger', a, 'customEventFilter:1:rechts', { art: 'auswahl', wert: 'x' });
  const b = ort.setze('x');
  assert.equal(qa.nurEineTriggerStelle(a, b, s), true);
  assert.equal(qa.nurEineTriggerStelle(a, { ...b, name: 'anders' }, s), false, 'the name');
  assert.equal(qa.nurEineTriggerStelle(a, { ...b, filter: [] }, s), false, 'a condition deleted');
  assert.equal(qa.nurEineTriggerStelle(a, { ...b, customEventFilter: [...b.customEventFilter, bed('equals', '{{_event}}', 'y')] }, s), false, 'a condition added');
  const c = structuredClone(b);
  c.customEventFilter[0].parameter[0].value = '{{Event}}';
  assert.equal(qa.nurEineTriggerStelle(a, c, s), false, 'links changed too');
  const d = structuredClone(b);
  d.customEventFilter[0].type = 'contains';
  assert.equal(qa.nurEineTriggerStelle(a, d, s), false, 'the operator changed too');
  assert.equal(qa.nurEineTriggerStelle(a, structuredClone(a), s), false, 'nothing changed');
  // The place itself follows the Hub's field forms: no place for an unknown operator or links as text.
  assert.equal(qa.kiTriggerStelle(a, 'filter:1:operator', { art: 'auswahl', wert: 'isNot' }), null);
  assert.equal(qa.kiTriggerStelle(a, 'customEventFilter:1:links', { art: 'text', wert: 'event' }), null);
  assert.deepEqual(qa.kiTriggerStelle(a, 'filter:1:operator', { art: 'auswahl', wert: 'not_equals' }), { art: 'bedingung', gruppe: 'filter', index: 0, teil: 'operator' });
});

test('panel side, trigger: the order carries the tags shown (names with placeholders), without them there is no order', () => {
  const e = eingabe();
  const bau = qa.baueAufbau(e);
  const ctx = { publicId: 'GTM-TEST000', accountId: '1000', containerId: '2000' };
  const v = { kennung: 'v1', befund: null, element_art: 'trigger', element_id: '30', feld: 'filter:1:operator', alt: { art: 'auswahl', wert: 'not_contains' }, neu: { art: 'auswahl', wert: 'not_equals' }, begruendung: 'x' };
  assert.deepEqual(qa.kiAufloesen(v, e.snap, bau.karte), { ok: true, element: { typ: 'customEvent', name: 'ce - purchase' }, altRoh: 'not_contains', neuRoh: 'not_equals' });
  assert.equal(qa.kiAuftrag(v, ctx, '7', e.snap, bau.karte), null, 'no list shown: no order');
  const liste = qa.betroffeneTags(e.snap, '30');
  const a = qa.kiAuftrag(v, ctx, '7', e.snap, bau.karte, liste);
  assert.deepEqual(a.betroffen.map((t) => t.id), ['10', '11', '12']);
  assert.equal(a.betroffen[0].name, 'GA4 - purchase Property A');
  assert.equal(JSON.stringify(a.betroffen).includes(MARKER.property), false, 'an id in clear text in a tag name');
  // links resolves a cleaned variable name back to the real one; rechts the real value of the condition.
  const vl = { ...v, feld: 'customEventFilter:1:links', alt: { art: 'variable', wert: '{{_event}}' }, neu: { art: 'variable', wert: '{{Page URL}}' } };
  assert.deepEqual([qa.kiAuftrag(vl, ctx, '7', e.snap, bau.karte, liste).altRoh, qa.kiAuftrag(vl, ctx, '7', e.snap, bau.karte, liste).neuRoh], ['{{_event}}', '{{Page URL}}']);
  assert.deepEqual(qa.kiAufloesen({ ...v, feld: 'filter:1:operator', neu: { art: 'auswahl', wert: 'isNot' } }, e.snap, bau.karte), { ok: false, grund: 'feld_nicht_schreibbar' });
});

// --- 0.9.3: moving a trigger of a tag (field ausloeser:<n> / sperren:<n>, Hub contract 2026-12-15c) -----------------
// TAGS(): at trigger 30 tags 10 (firing) and 12 (exception), at trigger 31 tags 11 and 12.
const AM30 = () => [{ id: '10', name: 'GA4 - purchase Property A' }, { id: '12', name: 'Ads - Kauf' }];
const AM31 = () => [{ id: '11', name: 'cHTML - Pixel' }, { id: '12', name: 'Ads - Kauf' }];
const UAUFTRAG = (o = {}) =>
  AUFTRAG({
    vorschlag: { feld: 'ausloeser:30', alt: { art: 'trigger', wert: '30' }, neu: { art: 'trigger', wert: '31' }, ...o.vorschlag },
    rest: { altRoh: '30', neuRoh: '31', betroffen: [{ id: '10', name: 'GA4 - purchase Property A' }], umstellen: { amAlten: AM30(), amNeuen: AM31() }, ...o.rest },
  });
const uTag = (o = {}) => apiTag({ mehr: { firingTriggerId: ['30'], ...o } });

test('Ausloeser umstellen: protocol first, tags at both triggers counted, GET, one id swapped, PUT, GET; the Hub gets both lists', async () => {
  const w = welt({ el: uTag() });
  const r = await qa.schreibeKiVorschlag(UAUFTRAG(), w.d);
  assert.deepEqual(r, { ok: true, schritt: 'geschrieben', protokollNachtrag: false, entscheidungNachtrag: false });
  assert.deepEqual(w.log, ['clientId', 'hub GTM-TEST000', 'token', 'protokoll beabsichtigt', `GET ${PFAD_TAGS}`, `GET ${PFAD_TAGS}`, `GET ${PFAD_TAG}`, `PUT ${PFAD_TAG}?fingerprint=fp10`, `GET ${PFAD_TAG}`, 'protokoll geschrieben', 'entscheiden']);
  // Exactly that one id: everything else in the tag as before.
  const { firingTriggerId, ...rest } = w.body();
  assert.deepEqual(firingTriggerId, ['31']);
  assert.deepEqual(rest, { ...apiTag(), fingerprint: 'neu' });
  const element = { art: 'tag', id: '10', typ: 'gaawe', name: 'GA4 - purchase Property A', betroffene_tags: [{ id: '10', name: 'GA4 - purchase Property A' }], tags_am_alten: AM30(), tags_am_neuen: AM31() };
  for (const zeile of w.protokoll) assert.deepEqual(zeile.p_element, element);
  assert.deepEqual(w.entscheidungen[0].p_element, element);
  assert.deepEqual([w.protokoll[0].p_feld, w.protokoll[0].p_alt, w.protokoll[0].p_neu.wert], ['ausloeser:30', { art: 'trigger', wert: '30', abdruck: await qa.sha256Hex('30') }, '31']);
});

test('Ausloeser umstellen: an exception (blockingTriggerId) moves in its own list, the firing list stays', async () => {
  const tags = [{ tagId: '10', firingTriggerId: ['30'], blockingTriggerId: ['32'] }, ...TAGS().slice(1)];
  const w = welt({ el: uTag({ blockingTriggerId: ['32'] }), tagSeiten: [tags] });
  const r = await qa.schreibeKiVorschlag(UAUFTRAG({ vorschlag: { feld: 'sperren:32', alt: { art: 'trigger', wert: '32' } }, rest: { altRoh: '32', umstellen: { amAlten: [{ id: '10', name: 'GA4 - purchase Property A' }], amNeuen: AM31() } } }), w.d);
  assert.equal(r.ok, true, r.grund);
  assert.deepEqual([w.body().firingTriggerId, w.body().blockingTriggerId], [['30'], ['31']]);
});

test('Ausloeser umstellen: the tags at the old or the new trigger changed since the tick: not written, own reason', async () => {
  // Tag 11 now fires on the old trigger as well.
  const w1 = welt({ el: uTag(), tagSeiten: [[TAGS()[0], { tagId: '11', firingTriggerId: ['30', '31'] }, TAGS()[2]]] });
  assert.equal((await qa.schreibeKiVorschlag(UAUFTRAG(), w1.d)).grund, 'betroffene_tags_geaendert');
  OHNE_SCHREIBEN(w1);
  assert.deepEqual(w1.log.filter((x) => x.startsWith('GET')), [`GET ${PFAD_TAGS}`], 'the tag itself is not even read');
  assert.deepEqual(w1.protokoll.map((x) => [x.p_schritt, x.p_detail]), [['beabsichtigt', ''], ['fehler', 'betroffene_tags_geaendert']]);
  // Tag 12 no longer at the new trigger (the old one is as shown).
  const w2 = welt({ el: uTag(), tagSeiten: [[TAGS()[0], TAGS()[1], { tagId: '12', blockingTriggerId: ['30'] }]] });
  assert.equal((await qa.schreibeKiVorschlag(UAUFTRAG(), w2.d)).grund, 'betroffene_tags_geaendert');
  OHNE_SCHREIBEN(w2);
  assert.equal(w2.log.filter((x) => x === `GET ${PFAD_TAGS}`).length, 2, 'both triggers were counted');
  // The list cannot be read.
  const w3 = welt({ el: uTag(), listeStatus: 500 });
  assert.equal((await qa.schreibeKiVorschlag(UAUFTRAG(), w3.d)).grund, 'tags_lesen_fehlgeschlagen');
  OHNE_SCHREIBEN(w3);
});

test('Ausloeser umstellen: bolts of the order, refused before anything is fetched', async () => {
  const faelle = [
    [{ vorschlag: { element_art: 'trigger', element_id: '30' } }, 'feld_nicht_schreibbar'],
    [{ vorschlag: { element_art: 'variable', element_id: '21' } }, 'feld_nicht_schreibbar'],
    [{ vorschlag: { neu: { art: 'auswahl', wert: '31' } } }, 'wert_nicht_schreibbar'],
    [{ vorschlag: { neu: { art: 'trigger', wert: '30' } }, rest: { neuRoh: '30' } }, 'wert_nicht_schreibbar'],
    [{ vorschlag: { neu: { art: 'trigger', wert: 'abc' } }, rest: { neuRoh: 'abc' } }, 'wert_nicht_schreibbar'],
    [{ vorschlag: { alt: { art: 'trigger', wert: '32' } }, rest: { altRoh: '32' } }, 'wert_nicht_schreibbar'],
    [{ rest: { neuRoh: '32' } }, 'wert_nicht_schreibbar'],
    [{ rest: { betroffen: undefined } }, 'betroffene_tags_fehlen'],
    [{ rest: { betroffen: [{ id: '11', name: 'x' }] } }, 'betroffene_tags_fehlen'],
    [{ rest: { betroffen: [{ id: '10', name: 'a' }, { id: '12', name: 'b' }] } }, 'betroffene_tags_fehlen'],
    [{ rest: { umstellen: undefined } }, 'betroffene_tags_fehlen'],
    [{ rest: { umstellen: { amAlten: AM30() } } }, 'betroffene_tags_fehlen'],
    [{ rest: { umstellen: { amAlten: AM30(), amNeuen: [{ id: 'x', name: 'a' }] } } }, 'betroffene_tags_fehlen'],
    [{ rest: { umstellen: { amAlten: Array.from({ length: 101 }, (_, i) => ({ id: String(i + 1), name: 't' })), amNeuen: [] } } }, 'zu_viele_betroffene_tags'],
    [{ rest: { umstellen: { amAlten: AM30(), amNeuen: [{ id: '11', name: `Pixel ${MARKER.ads}` }] } } }, 'kennung_im_protokoll'],
  ];
  for (const [o, grund] of faelle) {
    const w = welt({ el: uTag() });
    const r = await qa.schreibeKiVorschlag(UAUFTRAG(o), w.d);
    assert.equal(r.grund, grund, JSON.stringify(o));
    assert.deepEqual(w.log, ['clientId'], JSON.stringify(o));
  }
});

test('Ausloeser umstellen: the tag in the workspace decides; a write Google did not keep is an error', async () => {
  // The old trigger is not (or twice) in the list of the tag now: no place, not written.
  for (const firingTriggerId of [['31'], ['30', '30'], ['30', 'x']]) {
    const w = welt({ el: uTag({ firingTriggerId }) });
    assert.equal((await qa.schreibeKiVorschlag(UAUFTRAG(), w.d)).grund, 'feld_nicht_schreibbar', JSON.stringify(firingTriggerId));
    OHNE_SCHREIBEN(w);
  }
  // Google keeps the old list: the check after the write says so.
  const w = welt({ el: uTag(), putBehaelt: true });
  const r = await qa.schreibeKiVorschlag(UAUFTRAG(), w.d);
  assert.deepEqual([r.ok, r.grund], [false, 'kontrolle_fehlgeschlagen']);
  assert.equal(w.protokoll.at(-1).p_detail, 'alter Trigger noch da');
  assert.deepEqual(w.entscheidungen, []);
});

test('Ausloeser umstellen: exactly one entry of one list changes, the new number once in the list', () => {
  const el = { tagId: '10', type: 'gaawe', firingTriggerId: ['30', '33'], blockingTriggerId: ['32'], parameter: [p('eventName', 'purchase')] };
  const ort = qa.kiAusloeserOrt(el, 'ausloeser:30');
  assert.deepEqual([ort.wert, ort.typ], ['30', 'trigger']);
  const neu = ort.setze('31');
  assert.deepEqual(neu.firingTriggerId, ['31', '33']);
  assert.equal(ort.nurEins(neu), true);
  assert.equal(ort.nurEins({ ...neu, blockingTriggerId: ['31'] }), false, 'the other list changed too');
  assert.equal(ort.nurEins({ ...neu, firingTriggerId: ['31', '34'] }), false, 'two entries changed');
  assert.equal(ort.nurEins({ ...neu, firingTriggerId: ['33', '33'] }), false, 'the new number twice in the list');
  assert.equal(ort.nurEins({ ...neu, firingTriggerId: ['31'] }), false, 'an entry deleted');
  assert.equal(ort.nurEins({ ...neu, name: 'x' }), false, 'another field');
  assert.equal(ort.nurEins(structuredClone(el)), false, 'nothing changed');
  assert.equal(qa.kiAusloeserOrt(el, 'sperren:30'), null, '30 is no exception');
  assert.equal(qa.kiAusloeserOrt({ ...el, firingTriggerId: ['30', '30'] }, 'ausloeser:30'), null, 'twice');
  assert.equal(qa.kiOrt('trigger', el, 'ausloeser:30', { art: 'trigger', wert: '31' }), null, 'only at a tag');
  assert.equal(qa.kiOrt('tag', el, 'ausloeser:30', { art: 'auswahl', wert: '31' }), null, 'only a value of art trigger');
});

test('Ausloeser umstellen: the element fits the Hub contract (names dropped first, at most 100 per list)', () => {
  const el = { art: 'tag', id: '10', typ: 'gaawe', name: 'GA4 - Kauf' };
  const tag = { id: '10', name: 'GA4 - Kauf' };
  assert.deepEqual(qa.kiElementUmstellen(el, tag, AM30(), []), { ...el, betroffene_tags: [tag], tags_am_alten: AM30(), tags_am_neuen: [] });
  const lang = Array.from({ length: 60 }, (_, i) => ({ id: String(100 + i), name: `GA4 - Ereignis mit einem langen Namen ${i}` }));
  const kurz = qa.kiElementUmstellen(el, tag, lang, []);
  assert.deepEqual([kurz.betroffene_tags, kurz.tags_am_alten[0]], [[{ id: '10' }], { id: '100' }]);
  assert.ok(new TextEncoder().encode(JSON.stringify(kurz)).length <= qa.KI_ELEMENT_MAX_BYTES);
  const viele = (n) => Array.from({ length: n }, (_, i) => ({ id: String(i + 1), name: 't' }));
  assert.ok(qa.kiElementUmstellen(el, tag, viele(100), []));
  assert.equal(qa.kiElementUmstellen(el, tag, [], viele(101)), null);
});

test('panel side, Ausloeser umstellen: the order carries the tag and the tags at both triggers (placeholders), else none', () => {
  const e = eingabe();
  e.snap.triggers[31] = { kind: 'trigger', id: '31', name: `ce - kauf ${MARKER.property}`, type: 'customEvent', parameters: [], paramsComplete: true, raw: null, filters: { filter: [], customEventFilter: [], autoEventFilter: [] } };
  const bau = qa.baueAufbau(e);
  const ctx = { publicId: 'GTM-TEST000', accountId: '1000', containerId: '2000' };
  const v = { kennung: 'v1/1', befund: null, element_art: 'tag', element_id: '10', feld: 'ausloeser:30', alt: { art: 'trigger', wert: '30' }, neu: { art: 'trigger', wert: '31' }, begruendung: 'x' };
  const a = qa.kiAuftrag(v, ctx, '7', e.snap, bau.karte);
  assert.deepEqual([a.altRoh, a.neuRoh, a.betroffen.map((t) => t.id), a.umstellen.amAlten.map((t) => t.id), a.umstellen.amNeuen], ['30', '31', ['10'], ['10', '11', '12'], []]);
  assert.equal(JSON.stringify([a.betroffen, a.umstellen, a.element]).includes(MARKER.property), false, 'an id in clear text in a name');
  assert.equal(qa.kiRiegel(a), null, 'the order the panel builds passes the bolts of the service worker');
  // The new trigger not in the data, or the tag list not known: no order.
  assert.equal(qa.kiAuftrag({ ...v, neu: { art: 'trigger', wert: '99' } }, ctx, '7', e.snap, bau.karte), null);
  assert.equal(qa.kiAuftrag(v, ctx, '7', { ...e.snap, complete: false }, bau.karte), null, 'tag list not read whole');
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
