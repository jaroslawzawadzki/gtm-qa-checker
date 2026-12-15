// AI assessment of a container (Daniel 2026-12-14), read part: the payload "Aufbau ohne Code", the decision when a
// request is made (fingerprint), what is stored, and the answer that is discarded when it has not the fixed form.
// Run with `npm test`. Counter-checks: ki-aufbau-*, ki-speicher-*, ki-antwort-*, ki-anfrage-* in tests/mutationen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { MARKER, antwort, eingabe } from './ki-fixture.mjs';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);

const tag = (a, id) => a.tags.find((t) => t.id === id);
const feld = (e, name) => e.felder.find((f) => f.feld === name);

test('payload: ids are placeholders, no code, no order number, no e-mail leaves', () => {
  const bau = qa.baueAufbau(eingabe());
  assert.equal(bau.status, 'ok');
  for (const [name, marker] of Object.entries(MARKER)) assert.equal(bau.json.includes(marker), false, `the payload contains the planted ${name} marker`);
  assert.equal(/document\.|function\s*\(|<script/.test(bau.json), false, 'code text in the payload');
  const a = bau.aufbau;
  assert.equal(a.container, 'GTM-TEST000');
  assert.deepEqual([a.art, a.sprache], ['web', 'de']);
  // Custom HTML: the field stays as a name, its content is only the kind "code".
  assert.deepEqual(feld(tag(a, '11'), 'html'), { feld: 'html', art: 'code' });
  assert.deepEqual(feld(tag(a, '11'), 'supportDocumentWrite'), { feld: 'supportDocumentWrite', art: 'auswahl', wert: 'false' });
  // Custom JavaScript variable: only the labels of what the code reads.
  const js = a.variablen.find((v) => v.id === '20');
  assert.deepEqual(feld(js, 'javascript'), { feld: 'javascript', art: 'code' });
  assert.deepEqual(js.merkmale, ['dom_text', 'cookie', 'url']);
  // Measurement ids: one placeholder per id, the same in names and values.
  assert.deepEqual(feld(tag(a, '10'), 'measurementIdOverride'), { feld: 'measurementIdOverride', art: 'kennung', wert: 'Property A' });
  assert.equal(tag(a, '10').name, 'GA4 - purchase Property A');
  assert.deepEqual(feld(a.variablen.find((v) => v.id === '22'), 'value'), { feld: 'value', art: 'kennung', wert: 'Property A' });
  assert.deepEqual(feld(tag(a, '12'), 'conversionId'), { feld: 'conversionId', art: 'kennung', wert: 'Ads-Konto A' });
  assert.equal(bau.karte.zurueck('Property A'), MARKER.property, 'the map of the run leads back');
  // Table rows: name and classified value; an order number only as its shape, a variable reference stays.
  assert.deepEqual(feld(tag(a, '10'), 'eventSettingsTable').zeilen, [
    { name: 'transaction_id', art: 'text', wert: `[Text, ${MARKER.bestellung.length} Zeichen]` },
    { name: 'currency', art: 'variable', wert: '{{DLV - currency}}' },
    { name: 'user_email', art: 'text', wert: `[Text, ${MARKER.mail.length} Zeichen]` },
  ]);
  assert.deepEqual(feld(tag(a, '12'), 'orderId'), { feld: 'orderId', art: 'text', wert: `[Text, ${MARKER.bestellung2.length} Zeichen]` });
});

test('payload: consent, triggers with conditions, built-ins, rule findings as ids only, state without guesses', () => {
  const a = qa.baueAufbau(eingabe()).aufbau;
  assert.deepEqual(tag(a, '10').einwilligung, { status: 'needed', arten: ['ad_storage'] });
  assert.deepEqual(tag(a, '11').einwilligung, { status: 'unbekannt', arten: [] }, 'no consent block read: unknown, not notSet');
  assert.deepEqual([tag(a, '10').ausloeser, tag(a, '12').pausiert], [['30'], true]);
  // Each condition named by its group in the Tag Manager API v2 and its place in it, from 1 (Hub contract 14.12.2026).
  assert.deepEqual(a.trigger[0].bedingungen, [
    { feld: 'filter:1', operator: 'not_contains', links: { art: 'variable', wert: '{{Page URL}}' }, rechts: { art: 'text', wert: `[Text, ${MARKER.mail.length} Zeichen]` } },
    { feld: 'customEventFilter:1', operator: 'equals', links: { art: 'variable', wert: '{{_event}}' }, rechts: { art: 'auswahl', wert: 'purchase' } },
  ]);
  assert.deepEqual(a.eingebaut, ['Page URL', 'Event']);
  assert.deepEqual(a.regelbefunde, [{ regel: 'hub.container.fast_hinter_consent', stufe: 'kritisch', element_art: 'tag', element_id: '10', feld: 'eventSettingsTable:currency' }]);
  assert.deepEqual(a.stand, { version: null, arbeitsbereich: '7', geaendert: null, gelesen: '2026-12-14T09:00:00.000Z' });
});

test('payload: the cleaning is the shared one and applying it twice changes nothing', () => {
  const bau = qa.baueAufbau(eingabe());
  assert.equal(JSON.stringify(qa.bereinigeAufbau(bau.json)), bau.json);
  assert.equal(qa.baueAufbau({ ...eingabe(), container: undefined }).status, 'kein_container');
});

test('Custom JavaScript: labels from simple patterns, never code', () => {
  assert.deepEqual(qa.merkmaleAusCode('function(){ return document.getElementById("x").textContent; }'), ['dom_text']);
  assert.deepEqual(qa.merkmaleAusCode('function(){ return document.querySelector("x"); }'), [], 'an element without reading its text');
  assert.deepEqual(qa.merkmaleAusCode('function(){ return window.dataLayer.length + localStorage.getItem("a"); }'), ['datalayer', 'speicher']);
  assert.deepEqual(qa.merkmaleAusCode('function(){ fetch("/x"); return document.referrer; }'), ['url', 'netz']);
  assert.deepEqual(qa.merkmaleAusCode(undefined), []);
});

test('size limit: paused tags are left out first and counted, still too large sends nothing', () => {
  const voll = qa.baueAufbau(eingabe());
  const bytes = Buffer.byteLength(qa.kiKoerper('GTM-TEST000', voll.json));
  assert.equal(voll.gekuerzt, 0);
  const kurz = qa.baueAufbau(eingabe(), bytes - 1);
  assert.deepEqual([kurz.status, kurz.gekuerzt], ['ok', 1]);
  assert.equal(kurz.aufbau.tags.some((t) => t.pausiert), false);
  assert.equal(kurz.aufbau.tags.length, 2);
  assert.equal(qa.baueAufbau(eingabe(), 50).status, 'zu_gross');
  assert.equal(qa.KI_MAX_BYTES, 200000);
});

test('fingerprint: the time the data was read does not count, a changed field does', async () => {
  const a = await qa.kiAbdruck(qa.baueAufbau(eingabe()).aufbau);
  const spaeter = await qa.kiAbdruck(qa.baueAufbau(eingabe({ updatedAt: Date.UTC(2026, 11, 14, 11, 0, 0) })).aufbau);
  const anders = await qa.kiAbdruck(qa.baueAufbau(eingabe({ eventName: 'begin_checkout' })).aufbau);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(spaeter, a);
  assert.notEqual(anders, a);
});

function umwelt(antworten, gekoppelt = true) {
  const speicher = new Map();
  const u = {
    speicher,
    gesendet: [],
    gelesen: 0,
    gekoppelt: () => gekoppelt,
    lies: async (k) => (u.gelesen++, speicher.get(k)),
    schreibe: async (k, v) => void speicher.set(k, JSON.parse(JSON.stringify(v))),
    sende: async (inhalt) => (u.gesendet.push(inhalt), antworten.shift()),
    jetzt: () => 1765706400000,
  };
  return u;
}
const gut = () => ({ ok: true, text: JSON.stringify(antwort()) });

test('checkout evidence refreshes the answer once and expires', async t => {
  const previous = globalThis.chrome;
  t.after(() => { globalThis.chrome = previous; });
  const u = umwelt([gut(), gut(), gut()]);
  const read = () => qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u);
  let time = 0;
  globalThis.chrome = {storage:{local:{get:async ids=>({[ids[2]]:{event:'purchase',keys:['items'],time}})}}};
  await read();
  time = Date.now();
  assert.equal((await read()).gespeichert, false);
  assert.equal((await read()).gespeichert, true);
  time = 0;
  assert.equal((await read()).gespeichert, false);
  assert.equal(u.gesendet.length, 3);
});

test('same container state: the stored answer with its time, no request; changed: a request', async () => {
  const u = umwelt([gut(), gut()]);
  const erst = await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u);
  assert.deepEqual([erst.art, erst.gespeichert, erst.zeit, u.gesendet.length], ['ergebnis', false, 1765706400000, 1]);
  assert.equal(erst.antwort.einschaetzung.vorschlaege[0].kennung, 'v1');
  // What is stored: fingerprint, time, answer (no placeholder map, no real id), and the duration of the real run.
  assert.deepEqual([...u.speicher.keys()], ['kiEinschaetzung:GTM-TEST000', qa.DAUER_SCHLUESSEL]);
  const g = u.speicher.get('kiEinschaetzung:GTM-TEST000');
  assert.deepEqual(Object.keys(g).sort(), ['abdruck', 'antwort', 'gekuerzt', 'zeit']);
  assert.equal(JSON.stringify(g).includes(MARKER.property), false);

  const wieder = await qa.holeEinschaetzung(qa.baueAufbau(eingabe({ updatedAt: Date.UTC(2026, 11, 14, 12, 0, 0) })), u);
  assert.deepEqual([wieder.art, wieder.gespeichert, wieder.zeit, u.gesendet.length], ['ergebnis', true, 1765706400000, 1]);

  const anders = await qa.holeEinschaetzung(qa.baueAufbau(eingabe({ eventName: 'begin_checkout' })), u);
  assert.deepEqual([anders.art, anders.gespeichert, u.gesendet.length], ['ergebnis', false, 2]);
});

test('a failed answer is not stored and says why in one state', async () => {
  for (const [grund, soll] of [['Anbieter-Fehler', 'anbieter'], ['KI ist aus', 'ki_aus'], ['Limit erreicht', 'limit'], ['zu gross', 'zu_gross'], ['nicht gekoppelt', 'nicht_gekoppelt'], ['Antwort ungueltig', 'verworfen'], ['etwas Neues', 'sonst']]) {
    const u = umwelt([{ ok: false, grund }]);
    const z = await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u);
    assert.deepEqual([z.art, z.grund, u.speicher.size], ['kein', soll, 0], grund);
  }
});

test('an answer that has not the fixed form is discarded whole, with the reason, and not stored', async () => {
  const mitMehr = antwort();
  mitMehr.einschaetzung.extra = 'x';
  const u = umwelt([{ ok: true, text: JSON.stringify(mitMehr) }]);
  assert.deepEqual(await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u), { art: 'kein', grund: 'verworfen', detail: 'Felder der Antwort' });
  assert.equal(u.speicher.size, 0);

  // Without website data there can be no contradiction and no finding from the website.
  const widerspruch = antwort();
  widerspruch.einschaetzung.widersprueche = [{ was: 'a', container: 'b', website: 'c' }];
  assert.deepEqual(qa.leseKiAntwort(widerspruch), { ok: false, grund: 'Widerspruch ohne Website-Daten' });
  const mitWebsite = antwort();
  mitWebsite.einschaetzung.widersprueche = [{ was: 'a', container: 'b', website: 'c' }];
  mitWebsite.quellen = { ...mitWebsite.quellen, website: { host: 'shop.example.invalid', lauf: '2026-12-13T08:00:00Z', aelter_als_container: true }, ohne_website: false };
  assert.equal(qa.leseKiAntwort(mitWebsite).ok, true);
  // The sources must be whole.
  assert.deepEqual(qa.leseKiAntwort({ einschaetzung: antwort().einschaetzung }), { ok: false, grund: 'quellen' });
  assert.deepEqual(qa.leseKiAntwort({ ...antwort(), quellen: { ...antwort().quellen, ohne_website: false } }), { ok: false, grund: 'quellen' });
  assert.deepEqual(qa.leseKiAntwort('kein json'), { ok: false, grund: 'kein JSON' });
});

test('a stored answer of another form is not shown: it is asked again', async () => {
  const u = umwelt([gut(), gut()]);
  await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u);
  u.speicher.get('kiEinschaetzung:GTM-TEST000').antwort.einschaetzung.extra = 'alt';
  const z = await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u);
  assert.deepEqual([z.art, z.gespeichert, u.gesendet.length], ['ergebnis', false, 2]);
});

test('not linked or too large: no request, nothing read from the store', async () => {
  const u = umwelt([gut()], false);
  assert.deepEqual(await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u), { art: 'kein', grund: 'nicht_gekoppelt' });
  const v = umwelt([gut()]);
  assert.deepEqual(await qa.holeEinschaetzung(qa.baueAufbau(eingabe(), 50), v), { art: 'kein', grund: 'zu_gross' });
  assert.deepEqual([u.gesendet.length, v.gesendet.length, u.gelesen, v.gelesen], [0, 0, 0, 0]);
});

const HUB = { url: 'https://hub.example.invalid/', password: 'device-password-attrappe' };

test('the call: POST /ki/v1/einschaetzung with container and content only, no instruction', async () => {
  const calls = [];
  const fetchMock = (status, body) => async (url, opt) => (calls.push({ url, opt }), { ok: status >= 200 && status < 300, status, json: async () => body });
  const bau = qa.baueAufbau(eingabe());
  const r = await qa.hubAiEinschaetzung(HUB, bau.json, fetchMock(200, { leer: false, text: '{"x":1}' }));
  assert.deepEqual(r, { ok: true, text: '{"x":1}' });
  assert.equal(calls[0].url, 'https://hub.example.invalid/ki/v1/einschaetzung');
  assert.equal(calls[0].opt.method, 'POST');
  assert.equal(calls[0].opt.headers.Authorization, 'Bearer device-password-attrappe');
  const body = JSON.parse(calls[0].opt.body);
  assert.deepEqual(Object.keys(body).sort(), ['container', 'inhalt']);
  assert.deepEqual([body.container, body.inhalt], ['GTM-TEST000', bau.json]);

  // The service worker cleans once more: a raw structure handed to it does not leave as it came.
  const roh = JSON.stringify(qa.rohAufbau(eingabe(), qa.platzhalterKarte()));
  assert.ok(roh.includes(MARKER.html), 'the raw structure still holds the code (otherwise this check is empty)');
  await qa.hubAiEinschaetzung(HUB, roh, fetchMock(200, { leer: false, text: '{}' }));
  assert.equal(calls[1].opt.body.includes(MARKER.html) || calls[1].opt.body.includes(MARKER.bestellung), false);

  for (const [status, body2, soll] of [[403, null, 'KI ist aus'], [401, null, 'nicht gekoppelt'], [429, null, 'Limit erreicht'], [413, null, 'zu gross'], [200, { leer: true, grund: 'Anbieter-Fehler' }, 'Anbieter-Fehler'], [500, null, 'HTTP 500']])
    assert.deepEqual(await qa.hubAiEinschaetzung(HUB, bau.json, fetchMock(status, body2)), { ok: false, grund: soll });

  const vorher = calls.length;
  assert.deepEqual(await qa.hubAiEinschaetzung(null, bau.json, fetchMock(200, {})), { ok: false, grund: 'nicht gekoppelt' });
  assert.deepEqual(await qa.hubAiEinschaetzung(HUB, '{"kein":"aufbau"}', fetchMock(200, {})), { ok: false, grund: 'Anfrage ungueltig' });
  assert.equal(calls.length, vorher, 'not linked or not a structure: no request');
});

// --- loading state (Daniel 15.12.2026): stations, running time, usual duration, time limit, stored answer --------

const mitWebsite = () => {
  const a = antwort();
  a.quellen = { ...a.quellen, website: { host: 'shop.example.invalid', lauf: '2026-12-13T08:00:00Z', aelter_als_container: false }, ohne_website: false };
  return a;
};

test('stations move on only when the step really happened; the website is known only from the answer', async () => {
  const anfrage = { art: 'laedt', schritt: 'anfrage', seit: 0, ueblich: null };
  assert.deepEqual(qa.kiStationen(anfrage), { container: 'fertig', website: 'wartet', claude: 'laeuft' }, 'while the request is out the website is not known: it waits, no tick');
  assert.deepEqual(qa.kiStationen({ ...anfrage, schritt: 'pruefen', website: true }), { container: 'fertig', website: 'fertig', claude: 'prueft' });
  assert.deepEqual(qa.kiStationen({ ...anfrage, schritt: 'pruefen', website: false }), { container: 'fertig', website: 'ohne', claude: 'prueft' });

  const ohne = await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), umwelt([gut()]));
  assert.deepEqual(qa.kiStationen(ohne), { container: 'fertig', website: 'ohne', claude: 'fertig' }, 'no website result: "without website data", never a tick');
  const mit = await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), umwelt([{ ok: true, text: JSON.stringify(mitWebsite()) }]));
  assert.deepEqual(qa.kiStationen(mit), { container: 'fertig', website: 'fertig', claude: 'fertig' });

  // A stored answer, no answer, nothing yet: no stations at all.
  assert.equal(qa.kiStationen({ ...ohne, gespeichert: true }), null);
  assert.equal(qa.kiStationen({ art: 'kein', grund: 'limit' }), null);
  assert.equal(qa.kiStationen({ art: 'still' }), null);
});

test('stored answer: no request, no loading state, no duration; "assess again" goes past the store', async () => {
  const u = umwelt([gut(), gut()]);
  const angefragt = [];
  const erst = await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u, { beiAnfrage: (seit) => angefragt.push(seit) });
  assert.deepEqual([erst.gespeichert, angefragt.length], [false, 1], 'a real request announces itself once');
  const wieder = await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u, { beiAnfrage: (seit) => angefragt.push(seit) });
  assert.deepEqual([wieder.art, wieder.gespeichert, wieder.dauer, angefragt.length, u.gesendet.length], ['ergebnis', true, null, 1, 1], 'from the store: no loading state, no request');
  const neu = await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u, { neu: true, beiAnfrage: (seit) => angefragt.push(seit) });
  assert.deepEqual([neu.gespeichert, angefragt.length, u.gesendet.length], [false, 2, 2], '"assess again": a new request although the container is unchanged');
});

test('the usual duration comes from real runs only, needs at least three and is their median', async () => {
  assert.equal(qa.DAUER_MIN, 3);
  assert.equal(qa.ueblicheDauer(undefined), null);
  assert.equal(qa.ueblicheDauer([20000, 30000]), null, 'two runs: no usual duration, no guess');
  assert.equal(qa.ueblicheDauer([30000, 10000, 20000]), 20000);
  assert.equal(qa.ueblicheDauer([40000, 10000, 20000, 30000]), 25000);
  assert.equal(qa.ueblicheDauer(['x', -5, null, NaN, 10000, 20000]), null, 'entries that are not a duration do not count');
  const voll = Array.from({ length: 14 }, (_, i) => (i + 1) * 1000);
  assert.deepEqual(qa.dauerDazu(voll, 99000), [6000, 7000, 8000, 9000, 10000, 11000, 12000, 13000, 14000, 99000], 'at most the last ten');

  // A real run stores its duration; a stored answer, a failure and a discarded answer do not.
  let uhr = 1765706400000;
  const u = umwelt([{ ok: false, grund: 'Limit erreicht' }, { ok: true, text: '{"kaputt":1}' }, gut()]);
  u.jetzt = () => (uhr += 7000);
  u.sende = async (inhalt) => (u.gesendet.push(inhalt), uhr += 23000, [{ ok: false, grund: 'Limit erreicht' }, { ok: true, text: '{"kaputt":1}' }, gut()][u.gesendet.length - 1]);
  await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u);
  await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u);
  assert.equal(u.speicher.get(qa.DAUER_SCHLUESSEL), undefined, 'failure and discarded answer: no duration');
  const ok = await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u);
  assert.equal(ok.dauer, 30000, 'from the request going out to the answer');
  assert.deepEqual(u.speicher.get(qa.DAUER_SCHLUESSEL), [30000]);
  await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u);
  assert.deepEqual(u.speicher.get(qa.DAUER_SCHLUESSEL), [30000], 'the stored answer adds no duration');
});

// Own limit of 5 s: without the time limit the request would wait for ever, and so would this test.
test('time limit: derived from the Hub (120 s model, 150 s nginx), the wait ends with "time exceeded"', { timeout: 5000 }, async () => {
  assert.equal(qa.KI_ZEITLIMIT_MS, 145000);
  const haengt = (url, opt) =>
    new Promise((_, ab) => opt.signal?.addEventListener('abort', () => ab(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  const r = await qa.hubAiEinschaetzung(HUB, qa.baueAufbau(eingabe()).json, haengt, 20);
  assert.deepEqual(r, { ok: false, grund: 'Zeit ueberschritten' });
  // A body that hangs counts the same.
  const kopfDa = async (url, opt) => ({ ok: true, status: 200, json: () => haengt(url, opt) });
  assert.deepEqual(await qa.hubAiEinschaetzung(HUB, qa.baueAufbau(eingabe()).json, kopfDa, 20), { ok: false, grund: 'Zeit ueberschritten' });
  // A network error stays "no connection".
  const weg = async () => {
    throw new TypeError('Failed to fetch');
  };
  assert.deepEqual(await qa.hubAiEinschaetzung(HUB, qa.baueAufbau(eingabe()).json, weg, 20), { ok: false, grund: 'keine Verbindung' });

  // The panel's states: time exceeded, Hub not reachable (nginx answers "Dienst nicht erreichbar").
  assert.deepEqual(qa.grundAus('Zeit ueberschritten'), { grund: 'zeit' });
  assert.deepEqual(qa.grundAus('Dienst nicht erreichbar'), { grund: 'keine_verbindung' });
  assert.deepEqual(qa.grundAus('keine Verbindung'), { grund: 'keine_verbindung' });
  // "Try again" everywhere except where the structure itself is the reason.
  for (const g of ['nicht_gekoppelt', 'limit', 'keine_verbindung', 'zeit', 'anbieter', 'verworfen', 'ki_aus']) assert.equal(qa.erneutSinnvoll(g), true, g);
  assert.equal(qa.erneutSinnvoll('zu_gross'), false);
});

test('Fehler vom Hub oder abgeschnittene Antwort: "Einschaetzung gerade nicht verfuegbar", Grund darunter, Regelkarten bleiben', () => {
  qa.setLang('de');
  try {
    // A cut answer comes from the Hub as "Antwort ungueltig".
    const abgeschnitten = qa.grundAus('Antwort ungueltig');
    for (const [g, d] of [[abgeschnitten.grund, abgeschnitten.detail], ['anbieter', 'Anbieter-Fehler'], ['zeit'], ['keine_verbindung'], ['anfrage'], ['sonst', 'x']]) {
      const t = qa.keinTexte(g, d);
      assert.equal(t.haupt, 'Einschätzung gerade nicht verfügbar.', g);
      assert.ok(t.grund && t.grund.length > 0, g);
      assert.equal(qa.erneutSinnvoll(g), true, g);
    }
    // Settings keep their own line.
    assert.deepEqual(qa.keinTexte('ki_aus'), { haupt: 'KI ist im Tracking Hub aus: keine Einschätzung.', grund: null });
    assert.equal(qa.keinTexte('zu_gross').grund, null);
  } finally {
    qa.setLang('en');
  }
  assert.equal(qa.keinTexte('zeit').haupt, 'Assessment not available right now.');
  // Without an assessment the rule cards are still there.
  const regel = { vorschlag: { vorschlag_id: 3, element: { art: 'tag', id: '10', name: 'x' } }, stufe: 'warnung' };
  assert.deepEqual(qa.kartenAus(null, [regel]).map((k) => k.quelle), ['regel']);
});
