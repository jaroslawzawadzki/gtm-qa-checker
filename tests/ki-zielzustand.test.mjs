// Zielzustand (Daniel 15.12.2026): cards, the check program per step, creating a code-free variable, Decline with a
// reason and Ignore without a verdict. No real API call: the Hub and Google are fakes. Counter-checks: karten-*,
// ki-schritt-*, ki-anlegen-*, ki-karte-* in tests/mutationen.mjs. Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { antwort, eingabe, MARKER } from './ki-fixture.mjs';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);

const roh = eingabe();
const bau = qa.baueAufbau(roh);
/** As the panel asks it: every step resolved against the same snapshot and map, with the variables created before. */
const kontext = (mehr = {}) => ({
  aufbau: bau.aufbau,
  arbeitsbereich: true,
  eingebautBekannt: true,
  kennt: (x) => bau.karte.kennt(x),
  schreibenAn: true,
  schreibweg: (e, neue) => {
    const r = qa.kiAufloesen(e, roh.snap, bau.karte, neue);
    return r.ok ? null : r.grund;
  },
  nutzerdaten: null,
  ...mehr,
});
const anlegen = (mehr = {}) => ({ art: 'variable_anlegen', typ: 'v', name: 'DLV - ecommerce.currency_code', felder: [{ feld: 'name', art: 'text', wert: 'ecommerce.currency_code' }, { feld: 'dataLayerVersion', art: 'auswahl', wert: '2' }], ...mehr });
const aendern = (mehr = {}) => ({ art: 'aendern', element_art: 'tag', element_id: '10', feld: 'eventSettingsTable:currency', alt: { art: 'variable', wert: '{{DLV - currency}}' }, neu: { art: 'variable', wert: '{{DLV - ecommerce.currency_code}}' }, ...mehr });
const vorschlag = (schritte) => ({ kennung: 'v2', befund: 'b1', kurz: 'Waehrung aus der Datenschicht', begruendung: 'x', schritte });
const pruefe = (schritte, k = kontext(), ec = false) => qa.pruefeKiVorschlag(vorschlag(schritte), k, ec);

// --- check program per step -----------------------------------------------------------------------------------------

test('control: create a data layer variable in step 1, then set it in a field in step 2: can be accepted', () => {
  assert.deepEqual(pruefe([anlegen(), aendern()]), { haken: true });
  // Each change step has its own kennung <suggestion>/<step>, the creation counts as step 1.
  assert.deepEqual(qa.kiEinzelne(vorschlag([anlegen(), aendern()])).map((e) => e.kennung), ['v2/2']);
  assert.equal(qa.kiAnlage(vorschlag([anlegen(), aendern()])).name, 'DLV - ecommerce.currency_code');
});

test('the new variable counts only through its creation step: without it the later step names a missing variable', () => {
  assert.deepEqual(pruefe([aendern()]), { haken: false, grund: 'variable_fehlt', gruende: ['variable_fehlt'], schritt: 1 });
});

test('a variable may only be created in step 1', () => {
  const p = pruefe([aendern({ neu: { art: 'auswahl', wert: 'x' }, feld: 'eventName', alt: { art: 'auswahl', wert: 'purchase' } }), anlegen()]);
  assert.equal(p.haken, false);
  assert.equal(p.grund, 'anlage_nicht_zuerst');
  assert.equal(p.schritt, 2);
});

test('the name must be free: an existing variable of that name refuses the creation', () => {
  const p = pruefe([anlegen({ name: 'DLV - currency', felder: [{ feld: 'name', art: 'text', wert: 'currency' }] })]);
  assert.equal(p.haken, false);
  assert.ok(p.gruende.includes('name_vergeben'), p.gruende.join());
});

test('the name follows the naming rule (fixed prefix per type), checked by the Hub rules', () => {
  assert.equal(pruefe([anlegen({ name: 'ecommerce.currency_code' })]).grund, 'name_praefix');
  assert.equal(pruefe([anlegen({ typ: 'c', name: 'Waehrung', felder: [{ feld: 'value', art: 'text', wert: 'EUR' }] })]).grund, 'name_praefix');
  assert.deepEqual(pruefe([anlegen({ typ: 'c', name: 'CONST - Waehrung', felder: [{ feld: 'value', art: 'text', wert: 'EUR' }] })]), { haken: true });
});

test('only code-free types: Custom JavaScript, or a field the type does not have, is refused', () => {
  assert.equal(pruefe([anlegen({ typ: 'jsm', name: 'CJS - x', felder: [{ feld: 'javascript', art: 'text', wert: 'function(){}' }] })]).grund, 'anlage_typ');
  assert.equal(pruefe([anlegen({ felder: [{ feld: 'name', art: 'text', wert: 'ecommerce.currency_code' }, { feld: 'javascript', art: 'text', wert: 'x' }] })]).grund, 'anlage_feld');
  assert.equal(pruefe([anlegen({ felder: [{ feld: 'name', art: 'text', wert: 'document.cookie' }], name: 'DLV - document.cookie' })]).grund, 'anlage_feld', 'a path that reads like code is refused, the stricter side');
  assert.equal(pruefe([anlegen({ typ: 'c', name: 'CONST - x', felder: [{ feld: 'value', art: 'text', wert: 'function(){ return 1 }' }] })]).grund, 'anlage_feld');
});

test('Enhanced Conversions: user-provided data only with user data in the data layer; today never (the Hub measures null)', () => {
  const upd = anlegen({ typ: 'awec', name: 'UPD - Kunde', felder: [{ feld: 'mode', art: 'auswahl', wert: 'MANUAL' }, { feld: 'email', art: 'variable', wert: '{{DLV - currency}}' }] });
  assert.equal(pruefe([upd]).grund, 'ec_ohne_nutzerdaten');
  assert.deepEqual(pruefe([upd], kontext({ nutzerdaten: true })), { haken: true });
  // A suggestion for the point Enhanced Conversions, even with change steps only.
  const nurAendern = [aendern({ feld: 'eventName', alt: { art: 'auswahl', wert: 'purchase' }, neu: { art: 'auswahl', wert: 'begin_checkout' } })];
  assert.equal(pruefe(nurAendern, kontext(), true).grund, 'ec_ohne_nutzerdaten');
  assert.deepEqual(pruefe(nurAendern, kontext(), false), { haken: true });
});

test('two steps on the same field: the second old value would not be the one of the workspace', () => {
  const s = aendern({ feld: 'eventName', alt: { art: 'auswahl', wert: 'purchase' }, neu: { art: 'auswahl', wert: 'begin_checkout' } });
  const p = pruefe([s, { ...s, alt: { art: 'auswahl', wert: 'begin_checkout' }, neu: { art: 'auswahl', wert: 'purchase' } }]);
  assert.equal(p.grund, 'schritt_doppelt');
  assert.equal(p.schritt, 2);
});

test('the first step that fails decides, with its number; every step runs through the check of 14.12.', () => {
  const p = pruefe([anlegen(), aendern({ alt: { art: 'variable', wert: '{{CONST - GA4 id}}' } })]);
  assert.deepEqual(p, { haken: false, grund: 'alt_passt_nicht', gruende: ['alt_passt_nicht'], schritt: 2 });
  const html = pruefe([aendern({ element_id: '11', feld: 'html', alt: { art: 'code', wert: null }, neu: { art: 'leer', wert: null } })]);
  assert.equal(html.haken, false);
  assert.ok(html.gruende.includes('html_tag'));
});

test('the AI write switch off: no suggestion and no creation can be accepted', () => {
  assert.equal(pruefe([anlegen(), aendern()], kontext({ schreibenAn: false })).haken, false);
  assert.ok(pruefe([anlegen()], kontext({ schreibenAn: false })).gruende.includes('schalter_aus'));
});

// --- the order for the API: real values only locally -----------------------------------------------------------------

test('order to create: the API gets real values (placeholder back to its id), the Hub the step as Claude wrote it', () => {
  const ctx = { publicId: 'GTM-TEST000', accountId: '1000', containerId: '2000' };
  const s = anlegen({ typ: 'c', name: 'CONST - Mess-ID', felder: [{ feld: 'value', art: 'text', wert: 'Property A' }] });
  const a = qa.kiAnlageAuftrag(s, 'v2/1', ctx, '7', roh.snap, bau.karte);
  assert.deepEqual(a.api, { name: 'CONST - Mess-ID', type: 'c', parameter: [{ type: 'template', key: 'value', value: MARKER.property }] });
  assert.equal(JSON.stringify(a.variable).includes(MARKER.property), false, 'the id went into the part for the Hub');
  const v = qa.kiAnlageAuftrag(anlegen(), 'v2/1', ctx, '7', roh.snap, bau.karte);
  assert.deepEqual(v.api.parameter, [{ type: 'template', key: 'name', value: 'ecommerce.currency_code' }, { type: 'integer', key: 'dataLayerVersion', value: '2' }]);
  assert.equal(qa.kiAnlageAuftrag(anlegen(), 'v2/1', ctx, null, roh.snap, bau.karte), null, 'no workspace: no order');
});

// --- the create module (service worker) -------------------------------------------------------------------------

const API = 'https://tagmanager.googleapis.com/tagmanager/v2/accounts/1000/containers/2000/workspaces/7/variables';
const ANLAGE = (o = {}) => ({
  container: 'GTM-TEST000',
  accountId: '1000',
  containerId: '2000',
  workspaceId: '7',
  kiKennung: 'v2/1',
  variable: { typ: 'v', name: 'DLV - ecommerce.currency_code', felder: [{ feld: 'name', art: 'text', wert: 'ecommerce.currency_code' }, { feld: 'dataLayerVersion', art: 'auswahl', wert: '2' }] },
  api: { name: 'DLV - ecommerce.currency_code', type: 'v', parameter: [{ type: 'template', key: 'name', value: 'ecommerce.currency_code' }, { type: 'integer', key: 'dataLayerVersion', value: '2' }] },
  ...o,
});

function welt({ ki_schreiben = true, clientId = 'abc.apps.googleusercontent.com', protokollFehler = null, namen = ['DLV - currency'], postStatus = 200, nachher = null } = {}) {
  const log = [];
  const protokoll = [];
  const posts = [];
  const d = {
    clientId: () => (log.push('clientId'), clientId),
    hubLesen: async (c) => (log.push(`hub ${c}`), qa.leseAntwort({ schreiben_an: true, ki_schreiben, faelle: [] })),
    protokoll: async (args) => {
      log.push(`protokoll ${args.p_schritt}`);
      protokoll.push(structuredClone(args));
      if (protokollFehler && protokollFehler(args.p_schritt)) throw protokollFehler(args.p_schritt);
      return { ok: true };
    },
    token: async () => (log.push('token'), 'tok'),
    http: async (method, url, token, body) => {
      log.push(`${method} ${url}`);
      assert.equal(token, 'tok');
      if (method === 'GET' && url === API) return { status: 200, body: { variable: namen.map((name, i) => ({ variableId: String(21 + i), name })) } };
      if (method === 'POST' && url === API) {
        posts.push(structuredClone(body));
        return { status: postStatus, body: postStatus === 200 ? { variableId: '99', ...body } : { error: 'x' } };
      }
      if (method === 'GET' && url === `${API}/99`) return { status: 200, body: nachher ?? { variableId: '99', ...posts[0] } };
      return { status: 404, body: null };
    },
    uuid: () => 'u-1',
  };
  return { d, log, protokoll, posts };
}

test('create: protocol first, the name read free in the workspace, POST, read again, protocol written with the new id', async () => {
  const w = welt();
  const r = await qa.legeKiVariableAn(ANLAGE(), w.d);
  assert.deepEqual(r, { ok: true, neueId: '99', protokollNachtrag: false });
  assert.deepEqual(w.log, ['clientId', 'hub GTM-TEST000', 'token', 'protokoll beabsichtigt', `GET ${API}`, `POST ${API}`, `GET ${API}/99`, 'protokoll geschrieben']);
  assert.deepEqual(w.posts, [ANLAGE().api]);
  assert.equal(w.protokoll[1].p_neue_id, '99');
  assert.equal(w.protokoll[0].p_ki_kennung, 'v2/1');
  assert.deepEqual(w.protokoll[0].p_variable, ANLAGE().variable);
});

test('create: OAuth client still the placeholder: refused before anything else', async () => {
  const w = welt({ clientId: 'OAUTH_CLIENT_ID_FEHLT_BITTE_EINTRAGEN' });
  assert.equal((await qa.legeKiVariableAn(ANLAGE(), w.d)).grund, 'oauth_client_fehlt');
  assert.deepEqual(w.log, ['clientId']);
});

test('create: the Hub switch off: no login, no protocol, no API call', async () => {
  const w = welt({ ki_schreiben: false });
  assert.equal((await qa.legeKiVariableAn(ANLAGE(), w.d)).grund, 'schalter_aus');
  assert.deepEqual(w.log, ['clientId', 'hub GTM-TEST000']);
});

test('create: the Hub does not take "beabsichtigt": nothing is read or created', async () => {
  const w = welt({ protokollFehler: (s) => (s === 'beabsichtigt' ? Object.assign(new Error('off'), { code: '55000' }) : null) });
  assert.equal((await qa.legeKiVariableAn(ANLAGE(), w.d)).grund, 'schalter_aus');
  assert.equal(w.log.some((x) => /^(GET|POST) /.test(x)), false);
});

test('create: the name exists in the workspace now: nothing created, protocol abgelehnt_name_vergeben', async () => {
  const w = welt({ namen: ['DLV - currency', 'DLV - ecommerce.currency_code'] });
  assert.equal((await qa.legeKiVariableAn(ANLAGE(), w.d)).grund, 'name_vergeben');
  assert.equal(w.posts.length, 0);
  assert.deepEqual(w.protokoll.map((p) => p.p_schritt), ['beabsichtigt', 'abgelehnt_name_vergeben']);
});

test('create: the variable list of the workspace cannot be read: nothing created, the name does not count as free', async () => {
  const w = welt();
  const http = w.d.http;
  w.d.http = async (method, url, token, body) => (method === 'GET' && url === API ? { status: 500, body: null } : http(method, url, token, body));
  assert.equal((await qa.legeKiVariableAn(ANLAGE(), w.d)).grund, 'variablen_lesen_fehlgeschlagen');
  assert.equal(w.posts.length, 0);
  assert.deepEqual(w.protokoll.map((p) => p.p_schritt), ['beabsichtigt', 'fehler']);
});

test('create: the variable read back is not as sent: error, protocol fehler', async () => {
  const w = welt({ nachher: { variableId: '99', name: 'DLV - ecommerce.currency_code', type: 'v', parameter: [] } });
  assert.equal((await qa.legeKiVariableAn(ANLAGE(), w.d)).grund, 'kontrolle_fehlgeschlagen');
  assert.deepEqual(w.protokoll.map((p) => p.p_schritt), ['beabsichtigt', 'fehler']);
});

test('create bolts: only code-free types, the body is exactly the step, no code, kennung form, no id to the Hub', () => {
  const ok = ANLAGE();
  assert.equal(qa.kiAnlageRiegel(ok), null);
  assert.equal(qa.kiAnlageRiegel(ANLAGE({ variable: { ...ok.variable, typ: 'jsm' }, api: { ...ok.api, type: 'jsm' } })), 'anlage_typ');
  assert.equal(qa.kiAnlageRiegel(ANLAGE({ api: { ...ok.api, type: 'jsm' } })), 'anlage_typ', 'the body type differs from the step');
  assert.equal(qa.kiAnlageRiegel(ANLAGE({ api: { ...ok.api, name: 'DLV - other' } })), 'name_praefix');
  assert.equal(qa.kiAnlageRiegel(ANLAGE({ api: { ...ok.api, parameter: [...ok.api.parameter, { type: 'template', key: 'javascript', value: 'x' }] } })), 'anlage_feld');
  assert.equal(qa.kiAnlageRiegel(ANLAGE({ api: { ...ok.api, parameter: [{ type: 'template', key: 'name', value: 'ecommerce.currency_code' }, { type: 'template', key: 'dataLayerVersion', value: '2' }] } })), 'anlage_feld', 'wrong parameter type');
  const c = { typ: 'c', name: 'CONST - x', felder: [{ feld: 'value', art: 'text', wert: 'Property A' }] };
  assert.equal(qa.kiAnlageRiegel(ANLAGE({ variable: c, api: { name: 'CONST - x', type: 'c', parameter: [{ type: 'template', key: 'value', value: 'document.cookie' }] } })), 'anlage_feld', 'code without braces');
  assert.equal(qa.kiAnlageRiegel(ANLAGE({ kiKennung: 'v2' })), 'ki_kennung');
  const mitId = { typ: 'c', name: 'CONST - x', felder: [{ feld: 'value', art: 'text', wert: MARKER.property }] };
  assert.equal(qa.kiAnlageRiegel(ANLAGE({ variable: mitId, api: { name: 'CONST - x', type: 'c', parameter: [{ type: 'template', key: 'value', value: MARKER.property }] } })), 'kennung_im_protokoll');
});

test('before the first write: every old value is read, nothing written, nothing to the Hub', async () => {
  const log = [];
  const d = {
    clientId: () => 'abc.apps.googleusercontent.com',
    token: async () => 'tok',
    http: async (method, url) => {
      log.push(`${method} ${url}`);
      return { status: 200, body: { tagId: '10', type: 'gaawe', fingerprint: 'f', parameter: [{ type: 'template', key: 'eventName', value: 'purchase' }] } };
    },
  };
  const auftrag = (alt) => ({
    container: 'GTM-TEST000', accountId: '1000', containerId: '2000', workspaceId: '7',
    vorschlag: { kennung: 'v2/2', element_art: 'tag', element_id: '10', feld: 'eventName', alt: { art: 'auswahl', wert: 'purchase' }, neu: { art: 'auswahl', wert: 'begin_checkout' } },
    element: { typ: 'gaawe', name: 'GA4' }, altRoh: alt, neuRoh: 'begin_checkout',
  });
  assert.equal(await qa.kiVorpruefen(auftrag('purchase'), d), null);
  assert.equal(await qa.kiVorpruefen(auftrag('add_to_cart'), d), 'alt_passt_nicht');
  assert.ok(log.every((x) => x.startsWith('GET ')), log.join());
});

// --- cards ----------------------------------------------------------------------------------------------------------

const regelKarte = (id, schwere) => ({ vorschlag: { vorschlag_id: id, element: { art: 'tag', id: '10', name: 'x' } }, stufe: schwere });

test('cards: one per finding with its action, one per rule suggestion; core by effect and severity, optional folded', () => {
  const e = antwort().einschaetzung;
  const karten = qa.kartenAus(e, [regelKarte(5, 'critical')]);
  assert.deepEqual(karten.map((k) => k.id), ['c:b1', 'c:b2', 'r:5']);
  assert.equal(karten[0].aktion.art, 'vorschlag');
  assert.equal(karten[1].aktion.art, 'von_hand');
  const { kern, rest } = qa.ordne(karten);
  assert.deepEqual(kern.map((k) => k.id), ['r:5', 'c:b1'], 'critical rule (effect high) before the GA4 finding (effect medium)');
  assert.deepEqual(rest.map((k) => k.id), ['c:b2']);
});

test('target state: x met of y; does not apply leaves y, unclear stays in y and is never met', () => {
  const z = antwort().einschaetzung.zielzustand;
  assert.deepEqual(qa.zielzustandZahl(z), { erfuellt: 1, von: 8 });
  assert.deepEqual(qa.offenePunkte(z).length, 7);
  assert.ok(!qa.offenePunkte(z).includes('haupt_conversion'));
});

test('card choice: Accept only while allowed; Ignore hides without a verdict; a new container state forgets all', () => {
  const w = new qa.KartenWahl();
  w.stand('a');
  assert.equal(w.vormerken('c:b1', false), false, 'the check program says no: no Accept');
  assert.equal(w.vormerken('c:b1', true), true);
  assert.deepEqual(w.zustand('c:b1'), { art: 'vorgemerkt' });
  const karten = [{ id: 'c:b1' }, { id: 'c:b2' }];
  assert.deepEqual(w.zuSchreiben(karten, () => true).map((k) => k.id), ['c:b1']);
  assert.deepEqual(w.zuSchreiben(karten, () => false), [], 'a card the check program no longer allows is not written');
  w.ignorieren('c:b1');
  assert.equal(w.istIgnoriert('c:b1'), true);
  assert.deepEqual(w.zuSchreiben(karten, () => true), [], 'an ignored card is not written');
  w.vormerken('c:b1', true);
  assert.deepEqual(w.zuSchreiben(karten, () => true), [], 'not even when it is accepted while hidden');
  w.einblenden();
  assert.equal(w.istIgnoriert('c:b1'), false);
  w.setze('c:b2', { art: 'geschrieben' });
  assert.equal(w.vormerken('c:b2', true), false, 'a written card cannot be accepted again');
  assert.equal(w.stand('a'), false);
  assert.equal(w.stand('b', ['c:b2']), true);
  assert.deepEqual(w.zustand('c:b2'), { art: 'offen' });
  assert.equal(w.istIgnoriert('c:b2'), true, 'ignored ids of the stored state come back');
});

// --- Decline and Ignore to the Hub ---------------------------------------------------------------------------------

function hub({ fail = false } = {}) {
  const calls = [];
  const map = new Map();
  let n = 0;
  const sync = new qa.HubSync({
    enabled: () => true,
    store: { get: async (k) => map.get(k), set: async (k, v) => void map.set(k, v) },
    transport: {
      rpc: async (name, args) => {
        if (fail) throw new qa.HubError('offline', 0);
        calls.push({ name, args });
        return { ok: true };
      },
    },
    uuid: () => `00000000-0000-4000-8000-00000000000${++n}`,
  });
  return { sync, calls, map };
}
const ABDRUCK = 'a'.repeat(64);
const KARTE = { befund: 'b1', aktion: 'vorschlag', ki_kennung: 'v1', punkt: 'ga4_ereignisse', was: 'Der Ereignisname ist ein fester Text.' };

test('Decline: one of the four reasons and an optional text go to the Hub with their own id, through the outbox', async () => {
  const h = hub();
  const r = await h.sync.karteEntscheiden({ p_container: 'GTM-TEST000', p_abdruck: ABDRUCK, p_karte: KARTE, p_entscheidung: 'abgelehnt', p_grund: 'bereits_bekannt', p_text: '  steht im Ticket  ' });
  assert.deepEqual(r, { queued: true, sent: true, why: undefined });
  assert.deepEqual(h.calls, [
    { name: 'agenten_ki_karte_entscheiden', args: { p_container: 'GTM-TEST000', p_abdruck: ABDRUCK, p_karte: KARTE, p_entscheidung: 'abgelehnt', p_grund: 'bereits_bekannt', p_text: 'steht im Ticket', p_kennung: '00000000-0000-4000-8000-000000000001' } },
  ]);
  const ohne = hub();
  assert.equal((await ohne.sync.karteEntscheiden({ p_container: 'GTM-TEST000', p_abdruck: ABDRUCK, p_karte: KARTE, p_entscheidung: 'abgelehnt', p_grund: 'kein_fehler', p_text: null })).queued, false, 'a reason outside the four');
  assert.equal(ohne.calls.length, 0);
});

test('Ignore: no verdict, so no reason and no text go out, even when handed in', async () => {
  const h = hub();
  await h.sync.karteEntscheiden({ p_container: 'GTM-TEST000', p_abdruck: ABDRUCK, p_karte: KARTE, p_entscheidung: 'ignoriert', p_grund: 'nicht_wichtig', p_text: 'x' });
  assert.equal(h.calls[0].args.p_grund, null);
  assert.equal(h.calls[0].args.p_text, null);
  assert.equal(h.calls[0].args.p_entscheidung, 'ignoriert');
});

test('without a connection the decision waits in the outbox with its id and goes later, once', async () => {
  const h = hub({ fail: true });
  const r = await h.sync.karteEntscheiden({ p_container: 'GTM-TEST000', p_abdruck: ABDRUCK, p_karte: KARTE, p_entscheidung: 'ignoriert', p_grund: null, p_text: null });
  assert.deepEqual([r.queued, r.sent], [true, false]);
  const box = await h.sync.outbox();
  assert.equal(box.length, 1);
  const ok = hub();
  ok.map.set('hubOutbox', box);
  await ok.sync.flush();
  assert.equal(ok.calls[0].name, 'agenten_ki_karte_entscheiden');
  assert.equal(ok.calls[0].args.p_kennung, '00000000-0000-4000-8000-000000000001');
  assert.deepEqual(await ok.sync.outbox(), []);
});

// --- Hub contract since #325: moving the firing trigger of a tag (15.12.2026) -------------------------------------
const umhaengen = (feld = 'ausloeser:30') => ({ art: 'aendern', element_art: 'tag', element_id: '10', feld, alt: { art: 'trigger', wert: '30' }, neu: { art: 'trigger', wert: '31' } });

test('Hub-Vertrag: eine Antwort mit "Ausloeser umstellen" wird angenommen, nicht ganz verworfen', () => {
  const e = structuredClone(antwort().einschaetzung);
  e.vorschlaege[0].schritte = [umhaengen()];
  const p = qa.pruefeEinschaetzung(JSON.stringify(e), { mitWebsite: true });
  assert.equal(p.ok, true, p.grund);
});

// --- 0.9.3: moving a trigger of a tag is written (Daniel 15.12.2026, Hub contract 2026-12-15c) ------------------------
/** The fixture plus trigger 31 (no tag) and 32 (exception of tag 12): tag 10 fires on 30, tag 12 fires on 30 and blocks on 32. */
const mitTriggern = (ueber = (e) => e) => {
  const e = eingabe();
  const leer = { filter: [], customEventFilter: [{ op: 'equals', negate: false, left: '{{_event}}', right: 'kauf' }], autoEventFilter: [] };
  e.snap.triggers[31] = { kind: 'trigger', id: '31', name: 'ce - kauf', type: 'customEvent', parameters: [], paramsComplete: true, raw: null, filters: leer };
  e.snap.triggers[32] = { kind: 'trigger', id: '32', name: 'ce - intern', type: 'customEvent', parameters: [], paramsComplete: true, raw: null, filters: leer };
  e.snap.tags[12].blockingTriggerIds = ['32'];
  return ueber(e);
};
/** The check as the panel asks it, with the list of the tags at a trigger from the same data. */
const kontextU = (e, mehr = {}) => {
  const b = qa.baueAufbau(e);
  return kontext({
    aufbau: b.aufbau,
    kennt: (x) => b.karte.kennt(x),
    schreibweg: (x, neue) => {
      const r = qa.kiAufloesen(x, e.snap, b.karte, neue);
      return r.ok ? null : r.grund;
    },
    betroffen: (id) => qa.betroffeneTags(e.snap, id),
    ...mehr,
  });
};
const umstellen = (o = {}) => ({ art: 'aendern', element_art: 'tag', element_id: '10', feld: 'ausloeser:30', alt: { art: 'trigger', wert: '30' }, neu: { art: 'trigger', wert: '31' }, ...o });

test('Ausloeser umstellen: control, firing trigger and exception can be accepted when every condition holds', () => {
  const e = mitTriggern();
  assert.deepEqual(pruefe([umstellen()], kontextU(e)), { haken: true });
  assert.deepEqual(pruefe([umstellen({ element_id: '12', feld: 'sperren:32', alt: { art: 'trigger', wert: '32' } })], kontextU(e)), { haken: true });
});

test('PFLICHT: Ausloeser umstellen ohne die Tags an beiden Triggern bekommt keinen Haken', () => {
  const e = mitTriggern();
  // Without the list function, the list of the old trigger unknown, or the list of the new one unknown.
  for (const betroffen of [undefined, () => null, (id) => (id === '31' ? null : qa.betroffeneTags(e.snap, id))]) {
    const p = pruefe([umstellen()], kontextU(e, { betroffen }));
    assert.deepEqual([p.haken, p.gruende], [false, ['betroffene_tags_fehlen']], String(betroffen));
  }
  // More than 100 tags at one of the two triggers.
  const viele = Array.from({ length: 101 }, (_, i) => ({ id: String(100 + i), name: 't', sperrt: false }));
  assert.deepEqual(pruefe([umstellen()], kontextU(e, { betroffen: (id) => (id === '31' ? viele : qa.betroffeneTags(e.snap, id)) })).gruende, ['zu_viele_betroffene_tags']);
});

test('Ausloeser umstellen: every reason of the check, each from an input only that reason meets', () => {
  const e = mitTriggern();
  const g = (s, mehr = {}, ee = e) => pruefe([umstellen(s)], kontextU(ee, mehr)).gruende;
  assert.deepEqual(g({}, { arbeitsbereich: false }), ['kein_arbeitsbereich']);
  assert.deepEqual(g({ element_art: 'trigger', element_id: '30' }), ['feld_nicht_schreibbar'], 'only at a tag');
  assert.deepEqual(g({ element_id: '99' }), ['element_fehlt']);
  assert.deepEqual(g({ element_id: '11' }), ['html_tag']);
  assert.deepEqual(g({ alt: { art: 'trigger', wert: '32' } }), ['alt_passt_nicht'], 'old value is not the number of the field');
  assert.deepEqual(g({ feld: 'ausloeser:32', alt: { art: 'trigger', wert: '32' } }), ['alt_passt_nicht'], 'tag 10 does not fire on 32');
  assert.deepEqual(g({ feld: 'sperren:30' }), ['alt_passt_nicht'], 'trigger 30 is no exception of tag 10');
  assert.deepEqual(g({ neu: { art: 'auswahl', wert: '31' } }), ['neu_art']);
  assert.deepEqual(g({ neu: { art: 'trigger', wert: '99' } }), ['trigger_fehlt'], 'not in the container');
  assert.deepEqual(g({ neu: { art: 'trigger', wert: '30' } }), ['trigger_fehlt'], 'the same as the old one');
  const zwei = mitTriggern((x) => ((x.snap.tags[10].firingTriggerIds = ['30', '31']), x));
  assert.deepEqual(g({}, {}, zwei), ['trigger_fehlt'], 'already at the tag in that list');
  assert.deepEqual(g({}, { schreibenAn: false }), ['schalter_aus']);
  // The write path decides last; without a write path there is no tick.
  assert.deepEqual(g({}, { schreibweg: () => 'wert_nicht_schreibbar' }), ['wert_nicht_schreibbar']);
  assert.deepEqual(g({}, { schreibweg: undefined }), ['feld_nicht_schreibbar']);
  // In a card with other steps the step that fails is named.
  const p = pruefe([aendern({ feld: 'eventName', alt: { art: 'auswahl', wert: 'purchase' }, neu: { art: 'auswahl', wert: 'x' } }), umstellen({ neu: { art: 'trigger', wert: '99' } })], kontextU(e));
  assert.deepEqual([p.grund, p.schritt], ['trigger_fehlt', 2]);
});

test('Ausloeser umstellen: the tags at both triggers, and the lines of the card and the confirmation', () => {
  const e = mitTriggern();
  const am = qa.umstellenTags(e.snap, umstellen());
  assert.deepEqual([am.alt, am.neu, am.amAlten.map((t) => t.id), am.amNeuen.map((t) => t.id)], ['30', '31', ['10', '11', '12'], []]);
  const ex = qa.umstellenTags(e.snap, umstellen({ element_id: '12', feld: 'sperren:32', alt: { art: 'trigger', wert: '32' }, neu: { art: 'trigger', wert: '30' } }));
  assert.deepEqual(ex.amAlten.map((t) => [t.id, t.sperrt]), [['12', true]]);
  assert.equal(qa.umstellenTags(e.snap, umstellen({ feld: 'eventName' })), null, 'no such move');
  qa.setLang('de');
  try {
    const namen = { 'tag/10': 'GA4 - Kauf', 'trigger/30': 'ce - purchase', 'trigger/31': 'ce - kauf' };
    const d = { name: (a, id) => namen[`${a}/${id}`] ?? null, zeige: (s) => s, betroffen: () => null };
    const tags = { amAlten: [{ id: '10', name: 'GA4 - Kauf', sperrt: false }, { id: '12', name: 'Ads - Kauf', sperrt: true }], amNeuen: [] };
    assert.deepEqual(qa.umstellenZeilen(umstellen(), tags, d), ['Tags an ce - purchase: GA4 - Kauf, Ads - Kauf (Ausnahme)', 'Kein Tag an ce - kauf']);
    const k = { quelle: 'claude', id: 'c:b1', rolle: 'kern', wirkung: 'hoch', stufe: 'warnung', befund: antwort().einschaetzung.befunde[0], aktion: { art: 'vorschlag', v: vorschlag([umstellen()]) } };
    assert.deepEqual(qa.bestaetigenZeilen(k, { ...d, umstellen: () => tags }), [
      'GA4 - Kauf · Trigger (Auslösung): ce - purchase → ce - kauf (Tags an ce - purchase: GA4 - Kauf, Ads - Kauf (Ausnahme); Kein Tag an ce - kauf)',
    ]);
    assert.equal(qa.kiGrundText('trigger_fehlt').length > 0, true);
  } finally {
    qa.setLang('en');
  }
});

// --- 0.9.3: an unknown step locks only its own card (Daniel 15.12.2026) -------------------------------------------
const TAG_ANLEGEN = { art: 'tag_anlegen', typ: 'gaawe', name: 'GA4 - Kauf', felder: [{ feld: 'eventName', art: 'text', wert: 'purchase' }], ausloeser: ['30'] };

test('unknown step: the stored answer keeps the lock after a reload (the raw answer is stored, read again)', async () => {
  const roh = antwort();
  roh.einschaetzung.vorschlaege[0].schritte.push(TAG_ANLEGEN);
  const speicher = new Map();
  const u = {
    gekoppelt: () => true,
    lies: async (k) => speicher.get(k),
    schreibe: async (k, v) => void speicher.set(k, JSON.parse(JSON.stringify(v))),
    sende: async () => ({ ok: true, text: JSON.stringify(roh) }),
    jetzt: () => 1765706400000,
  };
  const erst = await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u);
  const wieder = await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u);
  assert.deepEqual([erst.art, wieder.art, wieder.gespeichert], ['ergebnis', 'ergebnis', true]);
  for (const r of [erst, wieder]) assert.deepEqual(r.antwort.gesperrt.map((x) => [x.kennung, x.schritt, x.art]), [['v1', 2, 'tag_anlegen']]);
});

test('unknown step (tag_anlegen, an invented future kind): the answer stays, that card is locked with its reason, the rest is usable', () => {
  const roh = antwort();
  roh.einschaetzung.befunde.push({ ...structuredClone(roh.einschaetzung.befunde[0]), kennung: 'b9', punkt: 'ga4_ereignisse', was: 'Ein Kauf-Tag fehlt.' });
  roh.einschaetzung.vorschlaege.push({ kennung: 'v9', befund: 'b9', kurz: 'Kauf-Tag anlegen', begruendung: 'Darum.', schritte: [TAG_ANLEGEN] });
  const g = qa.leseKiAntwort(roh);
  assert.equal(g.ok, true, g.grund);
  assert.deepEqual(g.antwort.gesperrt.map((x) => [x.kennung, x.schritt, x.art, x.grund]), [['v9', 1, 'tag_anlegen', 'schritt_unbekannt']]);
  const gesperrt = new Map(g.antwort.gesperrt.map((x) => [x.kennung, x.schritt]));
  const v9 = g.antwort.einschaetzung.vorschlaege.find((v) => v.kennung === 'v9');
  assert.deepEqual(qa.pruefeKiVorschlag(v9, kontext({ gesperrt })), { haken: false, grund: 'schritt_unbekannt', gruende: ['schritt_unbekannt'], schritt: 1 });
  // A known step next to the unknown one does not unlock the card; the other suggestion stays as it was.
  const v1 = g.antwort.einschaetzung.vorschlaege.find((v) => v.kennung === 'v1');
  assert.deepEqual(qa.pruefeKiVorschlag(v1, kontext({ gesperrt })), qa.pruefeKiVorschlag(v1, kontext()));
  // The stored form is the raw answer: read again (a stored answer after a reload), the card is still locked.
  const wieder = qa.leseKiAntwort(JSON.stringify(g.roh));
  assert.deepEqual(wieder.antwort.gesperrt, g.antwort.gesperrt);
  // The sentence of the reason in all three languages.
  for (const l of ['en', 'de', 'pl']) {
    qa.setLang(l);
    assert.ok(qa.kiGrundText('schritt_unbekannt').length > 10, l);
  }
  qa.setLang('en');
  // Outside the hard limits the whole answer is still discarded.
  const hart = antwort();
  hart.einschaetzung.vorschlaege[0].schritte = [{ ...TAG_ANLEGEN, html: '<script>x</script>' }];
  assert.equal(qa.leseKiAntwort(hart).ok, false);
});

test('Ausloeser umstellen: GTM-Begriff und Name des Triggers auf der Karte', () => {
  qa.setLang('de');
  try {
    assert.equal(qa.feldAnzeige('tag', 'ausloeser:30'), 'Trigger (Auslösung)');
    assert.equal(qa.feldAnzeige('tag', 'sperren:30'), 'Ausnahme');
    const k = { quelle: 'claude', id: 'c:b1', rolle: 'kern', wirkung: 'hoch', stufe: 'warnung', befund: antwort().einschaetzung.befunde[0], aktion: { art: 'vorschlag', v: vorschlag([umhaengen()]) } };
    const namen = { 'tag/10': 'GA4 - Kauf', 'trigger/30': 'ce - purchase', 'trigger/31': 'ce - purchase ohne Einwilligung' };
    const zeilen = qa.bestaetigenZeilen(k, { name: (a, id) => namen[`${a}/${id}`] ?? null, zeige: (s) => s, betroffen: () => null });
    assert.deepEqual(zeilen, ['GA4 - Kauf · Trigger (Auslösung): ce - purchase → ce - purchase ohne Einwilligung']);
  } finally {
    qa.setLang('en');
  }
});
