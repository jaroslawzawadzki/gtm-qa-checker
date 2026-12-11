// Suggestions from the Hub next to the workspace check (plan section 3, contract vertrag-vorschlaege.md, mockup of
// 2026-12-11): reading the Hub answer, the four display cases without duplicate findings, when a Yes button may show,
// the panel label, the evidence line, decisions through the outbox, the website proposal from the triggers.
// Pure logic. Run with `npm test`. Counter-checks: vorschlag-*, entscheidung-*, website-* in tests/mutationen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);
qa.setLang('de');

const WERT = 'TEST0000-fake-code';
const ABDRUCK = await qa.sha256Hex(WERT);
const p = (key, value) => ({ type: 'template', key, value });

function vorschlag(o = {}) {
  return {
    vorschlag_id: 7,
    art: 'T1',
    element: { art: 'tag', id: '11', name: 'Meta - Purchase', typ: 'gaawe' },
    feld: 'testEventCode',
    alt: { laenge: WERT.length, abdruck: ABDRUCK },
    neu: { entfernen: true },
    titel: 'Test-Kennung ist live',
    text: 'Das Tag sendet mit Test-Kennung. Die Käufe landen im Testbereich.',
    beleg: { skeptiker: true, onsite: false, datum: '2026-12-11' },
    ja_erlaubt: true,
    grund_kein_ja: null,
    zustand: 'offen',
    ...o,
  };
}
const fall = (v, o = {}) => ({ fall_id: 12, regel_schluessel: 'container.testcode_live', abdruck: 'abd-1', version_id: '41', vorschlaege: [v], ...o });
const antwort = (faelle, o = {}) => qa.leseAntwort({ schreiben_an: true, regelstand: 'x', faelle, website: { host: null }, einzeltest: { erlaubt: false }, ...o });
const fund = (abdruck = 'abd-1', severity = 'warning') => ({ rule: 'hub:container.testcode_live', key: 'k', severity, title: 't', message: '', details: [], entities: [], hubTreffer: [{ tag_id: '11', abdruck }] });
function snap(wert = WERT, o = {}) {
  return {
    key: 'workspace:5',
    tags: { 11: { kind: 'tag', id: '11', name: 'Meta - Purchase', type: 'gaawe', parameters: [p('eventName', 'purchase'), p('testEventCode', wert)], paramsComplete: true, firingTriggerIds: [], blockingTriggerIds: [], paused: false, raw: null, ...o } },
  };
}

test('Hub answer: anything that grants is true only for exactly true; broken suggestions are dropped', () => {
  const a = qa.leseAntwort({
    schreiben_an: 'true',
    faelle: [{ fall_id: 1, vorschlaege: [vorschlag({ ja_erlaubt: 1 }), { vorschlag_id: 9 }, vorschlag({ vorschlag_id: 'x' })] }],
    einzeltest: { erlaubt: 'yes' },
  });
  assert.equal(a.schreiben_an, false);
  assert.equal(a.einzeltest.erlaubt, false);
  assert.equal(a.faelle[0].vorschlaege.length, 1);
  assert.equal(a.faelle[0].vorschlaege[0].ja_erlaubt, false);
  assert.deepEqual(qa.leseAntwort(null).faelle, []);
});

test('both: the case is in the workspace check and the value is the old one: Yes, with the local value', async () => {
  const [k] = await qa.ordneVorschlaege(antwort([fall(vorschlag())]), true, [fund()], snap());
  assert.equal(k.lage, 'beide');
  assert.equal(k.ja, true);
  assert.equal(k.altLokal, WERT, 'T1 value shown locally');
  assert.equal(k.ort, 'gaawe--testEventCode');
});

test('only in the Hub: grey, "wartet auf Veröffentlichung", no Yes, no local value', async () => {
  const [k] = await qa.ordneVorschlaege(antwort([fall(vorschlag())]), true, [fund('other')], snap());
  assert.equal(k.lage, 'nur_hub');
  assert.equal(k.ja, false);
  assert.equal(k.altLokal, null);
  assert.match(qa.keinJaText(k, true), /wartet auf Veröffentlichung/);
});

test('value changed in the workspace (same length, other value): text only "Wert hat sich geändert"', async () => {
  const [k] = await qa.ordneVorschlaege(antwort([fall(vorschlag())]), true, [fund()], snap('TEST0000-fake-codX'));
  assert.equal(k.lage, 'wert_geaendert');
  assert.equal(k.ja, false);
  assert.match(qa.keinJaText(k, true), /Wert hat sich geändert/);
});

test('the check did not run on a workspace, or the tag has no parameters: nothing compared, no Yes', async () => {
  const s = snap();
  const [a] = await qa.ordneVorschlaege(antwort([fall(vorschlag())]), true, [fund()], { ...s, key: 'version:41' });
  assert.equal(a.lage, 'ohne_workspace');
  assert.equal(a.ja, false);
  const [b] = await qa.ordneVorschlaege(antwort([fall(vorschlag())]), true, [fund()], snap(WERT, { paramsComplete: false }));
  assert.equal(b.lage, 'ohne_workspace');
});

test('Yes only when everything holds: fresh answer, switch on, ja_erlaubt, kind in T1..T3, open, both, bolts', async () => {
  const ja = async (o = {}, frisch = true, schalter = true) =>
    (await qa.ordneVorschlaege(antwort([fall(vorschlag(o))], { schreiben_an: schalter }), frisch, [fund()], snap()))[0];
  assert.equal((await ja()).ja, true);
  assert.equal((await ja({}, false)).keinJa, 'nicht_frisch');
  assert.equal((await ja({}, true, false)).keinJa, 'schalter_aus');
  assert.equal((await ja({ ja_erlaubt: false, grund_kein_ja: 'regel_nicht_freigegeben' })).keinJa, 'hub_sagt_nein');
  assert.equal((await ja({ art: 'T4' })).keinJa, 'art_nicht_in_liste');
  assert.equal((await ja({ zustand: 'nein' })).keinJa, 'entschieden');
  assert.equal((await ja({ element: { art: 'tag', id: '11', name: 'x', typ: 'html' } })).ja, false);
  const k = await ja({ ja_erlaubt: false, grund_kein_ja: 'regel_nicht_freigegeben' });
  assert.match(qa.keinJaText(k, true), /nicht freigegeben/);
});

test('Yes shown but the OAuth client is missing: the card says so', async () => {
  const [k] = await qa.ordneVorschlaege(antwort([fall(vorschlag())]), true, [fund()], snap());
  assert.match(qa.keinJaText(k, false), /OAuth/);
  assert.equal(qa.keinJaText(k, true), null);
  assert.equal(qa.schreibenEingerichtet(`${qa.CLIENT_ID_PLATZHALTER}.apps.googleusercontent.com`), false);
  assert.equal(qa.schreibenEingerichtet(''), false);
  assert.equal(qa.schreibenEingerichtet('123-abc.apps.googleusercontent.com'), true);
});

test('dedup key: rule and fingerprint; a finding of another rule with the same fingerprint does not count', () => {
  const f = fall(vorschlag());
  assert.equal(qa.fallImWorkspace(f, [fund()]), true);
  assert.equal(qa.fallImWorkspace(f, [{ ...fund(), rule: 'hub:container.testcode_pausiert' }]), false);
  assert.equal(qa.fallImWorkspace(f, [fund('abd-2')]), false);
});

test('card place: measured field class, consent section, table row and unmeasured type go to the top', () => {
  assert.equal(qa.kartenOrt({ feld: 'eventName' }, 'gaawe'), 'gaawe--eventName');
  assert.equal(qa.kartenOrt({ feld: 'consentSettings.consentStatus' }, 'cvt_x'), 'consent');
  assert.equal(qa.kartenOrt({ feld: 'eventSettingsTable:debug_mode' }, 'gaawe'), null);
  assert.equal(qa.kartenOrt({ feld: 'orderId' }, 'awct'), null);
});

test('panel label: Vorschlag, nur Hinweis, wartet, angenommen only after a write, abgelehnt', () => {
  const k = { vorschlag: vorschlag(), lage: 'beide', ja: true };
  assert.equal(qa.etikett(k, null), 'vorschlag');
  assert.equal(qa.etikett({ ...k, ja: false }, null), 'hinweis');
  assert.equal(qa.etikett({ ...k, lage: 'nur_hub', ja: false }, null), 'wartet');
  assert.equal(qa.etikett(k, { art: 'ja', zeit: 1 }), 'angenommen');
  assert.equal(qa.etikett({ ...k, vorschlag: vorschlag({ zustand: 'ja' }) }, null), 'angenommen');
  assert.equal(qa.etikett(k, { art: 'nein', zeit: 1 }), 'abgelehnt');
  const order = qa.kartenReihenfolge(
    [
      { ...k, vorschlag: vorschlag({ vorschlag_id: 1, zustand: 'ja' }) },
      { ...k, ja: false, vorschlag: vorschlag({ vorschlag_id: 2 }) },
      { ...k, vorschlag: vorschlag({ vorschlag_id: 3 }) },
    ],
    () => null,
  );
  assert.deepEqual(order.map((x) => x.vorschlag.vorschlag_id), [3, 2, 1]);
});

test('evidence line: only what is true; nothing true = no line, not even a date', () => {
  assert.deepEqual(qa.belegTeile({ skeptiker: true, onsite: true, datum: '2026-12-11' }), ['skeptiker', 'onsite', 'datum']);
  assert.deepEqual(qa.belegTeile({ skeptiker: false, onsite: true, datum: null }), ['onsite']);
  assert.deepEqual(qa.belegTeile({ skeptiker: false, onsite: false, datum: '2026-12-11' }), []);
  assert.equal(qa.belegText({ vorschlag: vorschlag({ beleg: { skeptiker: true, onsite: true, datum: '2026-12-11' } }) }), 'Gegengeprüft vom Skeptiker · onsite belegt · 11.12.');
  assert.equal(qa.belegText({ vorschlag: vorschlag({ beleg: { skeptiker: false, onsite: false, datum: '2026-12-11' } }) }), null);
  assert.deepEqual(qa.leseAntwort({ faelle: [fall(vorschlag({ beleg: { skeptiker: 'ja', onsite: 1, datum: 'gestern' } }))] }).faelle[0].vorschlaege[0].beleg, { skeptiker: false, onsite: false, datum: null });
});

test('old and new as text: T1 without the local value shows only the length; T2, T3 from the Hub', () => {
  assert.equal(qa.vorschlagAltText({ vorschlag: vorschlag(), altLokal: null }), '18 Zeichen, Wert nur im Arbeitsbereich');
  assert.equal(qa.neuText({ vorschlag: vorschlag() }), '(leer)');
  assert.equal(qa.neuText({ vorschlag: vorschlag({ feld: 'eventSettingsTable:debug_mode' }) }), '(Zeile entfernt)');
  const t2 = vorschlag({ art: 'T2', alt: { consentStatus: 'needed', consentType: ['ad_storage'] }, neu: { consentStatus: 'notNeeded' } });
  assert.equal(qa.vorschlagAltText({ vorschlag: t2, altLokal: null }), 'needed (ad_storage)');
  assert.equal(qa.neuText({ vorschlag: t2 }), 'notNeeded');
});

// --- decisions through the outbox ---------------------------------------------------------------------------------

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
        if (name === 'agenten_vorschlaege_lesen') return { schreiben_an: true, faelle: [fall(vorschlag())] };
        return { ok: true };
      },
    },
    uuid: () => `00000000-0000-4000-8000-00000000000${++n}`,
  });
  return { sync, calls, map };
}

test('No with a reason goes through the outbox with its own id; the reason starts with the fixed code', async () => {
  const h = hub();
  const r = await h.sync.entscheiden({ vorschlag: 7, entscheidung: 'nein', grund: qa.grundText('kein_fehler', '  wird absichtlich so genutzt ') });
  assert.deepEqual(r, { queued: true, sent: true, why: undefined });
  assert.deepEqual(h.calls, [{ name: 'agenten_vorschlag_entscheiden', args: { p_vorschlag: 7, p_entscheidung: 'nein', p_grund: 'kein_fehler: wird absichtlich so genutzt', p_kennung: '00000000-0000-4000-8000-000000000001' } }]);
  assert.deepEqual(await h.sync.outbox(), []);
  assert.ok(qa.NEIN_GRUENDE.includes('kein_fehler'));
});

test('No without a connection waits in the outbox, keeps its id, and the suggestion is no longer open here', async () => {
  const h = hub({ fail: true });
  const r = await h.sync.entscheiden({ vorschlag: 7, entscheidung: 'nein', grund: 'spaeter' });
  assert.equal(r.queued, true);
  assert.equal(r.sent, false);
  const box = await h.sync.outbox();
  assert.equal(box.length, 1);
  assert.equal(box[0].entscheidung.p_kennung, '00000000-0000-4000-8000-000000000001');
  h.map.set('hubVorschlaege:GTM-TEST000', { schreiben_an: true, faelle: [fall(vorschlag())] });
  const v = await h.sync.vorschlaege('GTM-TEST000');
  assert.equal(v.fresh, false);
  assert.equal(v.antwort.faelle[0].vorschlaege[0].zustand, 'nein');
  // Next flush with a connection: same id, so the Hub stores it once.
  const ok = hub();
  ok.map.set('hubOutbox', box);
  await ok.sync.flush();
  assert.equal(ok.calls[0].args.p_kennung, '00000000-0000-4000-8000-000000000001');
});

test('No without a reason is refused before anything is queued', async () => {
  const h = hub();
  assert.equal((await h.sync.entscheiden({ vorschlag: 7, entscheidung: 'nein', grund: ' ' })).queued, false);
  assert.equal(h.calls.length, 0);
});

test('suggestions are read fresh and remembered; switch off: nothing asked', async () => {
  const h = hub();
  const v = await h.sync.vorschlaege('GTM-TEST000');
  assert.equal(v.fresh, true);
  assert.equal(h.calls[0].name, 'agenten_vorschlaege_lesen');
  assert.deepEqual(h.calls[0].args, { p_container: 'GTM-TEST000' });
  const off = new qa.HubSync({ enabled: () => false, store: { get: async () => undefined, set: async () => undefined }, transport: { rpc: async () => assert.fail('called') } });
  assert.deepEqual((await off.vorschlaege('GTM-TEST000')).antwort.faelle, []);
});

test('device functions: the suggestion calls map to their agenten_geraet_ names with the password', async () => {
  const seen = [];
  const dev = qa.deviceTransport({ rpc: async (name, args) => (seen.push([name, args.p_kennwort]), {}) }, async () => 'pw');
  for (const n of ['agenten_vorschlaege_lesen', 'agenten_vorschlag_entscheiden', 'agenten_aenderung_protokollieren', 'agenten_website_melden', 'agenten_einzeltest_anfordern', 'agenten_einzeltest_lesen']) await dev.rpc(n, {});
  assert.deepEqual(seen.map((x) => x[0]), ['agenten_geraet_vorschlaege_lesen', 'agenten_geraet_vorschlag_entscheiden', 'agenten_geraet_aenderung_protokollieren', 'agenten_geraet_website_melden', 'agenten_geraet_einzeltest_anfordern', 'agenten_geraet_einzeltest_lesen']);
  assert.ok(seen.every((x) => x[1] === 'pw'));
});

// --- website ------------------------------------------------------------------------------------------------------

const trigger = (...conds) => ({ filters: { filter: conds, customEventFilter: [], autoEventFilter: [] } });
const cond = (left, right, op = 'equals', negate = false) => ({ op, negate, left, right });

test('website proposal from the triggers: Page Hostname and Page URL, not negated, most frequent first', () => {
  const v = qa.websiteVorschlaege([
    trigger(cond('{{Page Hostname}}', 'www.shop-test.example')),
    trigger(cond('{{Page URL}}', 'https://www.shop-test.example/checkout', 'contains')),
    trigger(cond('{{Page Hostname}}', 'staging.shop-test.example', 'equals', true)),
    trigger(cond('{{Page Hostname}}', 'other-test.example', 'contains')),
    trigger(cond('{{Event}}', 'gtm.js')),
    trigger(cond('{{Page URL}}', 'https://www.googletagmanager.com/x', 'contains')),
  ]);
  assert.deepEqual(v, [{ host: 'www.shop-test.example', anzahl: 2 }, { host: 'other-test.example', anzahl: 1 }]);
});

test('host normalised like the Hub: lower case, no scheme, path or port; nonsense refused', () => {
  assert.equal(qa.normHost('HTTPS://Shop-Test.Example:443/a?b'), 'shop-test.example');
  assert.equal(qa.normHost('localhost'), null);
  assert.equal(qa.normHost('a b.example'), null);
});

test('single test: without a website never passed; another container is said; the Hub source is named', () => {
  assert.match(qa.einzeltestText({ status: 'fertig', ergebnis: { bestanden: true }, grund: null }, false), /nicht messbar/);
  assert.match(qa.einzeltestText({ status: 'fertig', ergebnis: { bestanden: true }, grund: null }, true), /bestanden/);
  assert.match(qa.einzeltestText({ status: 'abgelehnt', ergebnis: null, grund: 'website_laedt_anderen_container' }, true), /anderen Container/);
  assert.equal(qa.leseEinzeltest({ status: 'kaputt' }).status, 'keiner');
  assert.equal(qa.quelleLabel(null), 'aus dem Hub');
  assert.equal(qa.quelleLabel(3), 'bestätigt');
  assert.equal(qa.quelleLabel(4), 'eingegeben');
});
