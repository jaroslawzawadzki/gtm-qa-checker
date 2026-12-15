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

test('same container state: the stored answer with its time, no request; changed: a request', async () => {
  const u = umwelt([gut(), gut()]);
  const erst = await qa.holeEinschaetzung(qa.baueAufbau(eingabe()), u);
  assert.deepEqual([erst.art, erst.gespeichert, erst.zeit, u.gesendet.length], ['ergebnis', false, 1765706400000, 1]);
  assert.equal(erst.antwort.einschaetzung.vorschlaege[0].kennung, 'v1');
  // What is stored: fingerprint, time, answer. No placeholder map, no real id.
  assert.deepEqual([...u.speicher.keys()], ['kiEinschaetzung:GTM-TEST000']);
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
