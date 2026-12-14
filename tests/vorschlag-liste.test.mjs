// Block "Vorschläge" (Daniel 2026-12-14): tick box per change, grouped, "Ausgewählte umsetzen (n)".
// A tick is possible exactly where the single card has a Yes button; the number on the button is the number of
// writes; the writes run one after the other through the Yes action; a list write reloads GTM once at the end.
// Run with `npm test`. Counter-checks: liste-* in tests/mutationen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const mem = new Map();
globalThis.sessionStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
let neuGeladen = 0;
globalThis.location = { reload: () => neuGeladen++ };
let antwort = { ok: true };
const gesendet = [];
const local = {};
globalThis.chrome = {
  runtime: {
    id: 'test',
    getManifest: () => ({ version: '0.8.0', oauth2: { client_id: 'test.apps.googleusercontent.com' } }),
    sendMessage: async (msg) => (gesendet.push(msg), antwort),
  },
  storage: {
    local: { get: async () => ({ ...local }), set: async (o) => void Object.assign(local, o), remove: async () => undefined },
    onChanged: { addListener() {} },
  },
};

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);
qa.setLang('de');

const karte = (id, art = 'T3', mehr = {}) => ({
  vorschlag: { vorschlag_id: id, art, zustand: 'offen', element: { art: 'tag', id: String(id), name: `Tag ${id}`, typ: 'awct' }, feld: 'orderId' },
  fall: { fall_id: 1 },
  lage: 'beide',
  ja: true,
  keinJa: null,
  altLokal: null,
  ort: null,
  stufe: 'warning',
  ...mehr,
});
const keinStand = () => null;

test('a row can be ticked exactly when its card has a Yes button', () => {
  assert.equal(qa.waehlbar(karte(1), null, true), true);
  assert.equal(qa.waehlbar(karte(1), null, false), false, 'write path not set up');
  assert.equal(qa.waehlbar(karte(1, 'T3', { ja: false, keinJa: 'schalter_aus' }), null, true), false, 'switch off');
  assert.equal(qa.waehlbar(karte(1, 'T3', { ja: false, keinJa: 'hub_sagt_nein' }), null, true), false, 'rule not released');
  assert.equal(qa.waehlbar(karte(1, 'T3', { lage: 'nur_hub', ja: false, keinJa: 'lage' }), null, true), false, 'only in the Hub');
  assert.equal(qa.waehlbar(karte(1), { art: 'ja', zeit: 1 }, true), false, 'already created here');
  assert.equal(qa.waehlbar(karte(1), { art: 'nein', zeit: 1 }, true), false, 'declined here');
});

test('grouped by change kind: T1, T2, T3, then the rest; order inside a group kept', () => {
  const g = qa.gruppen([karte(1, 'T3'), karte(2, 'X9'), karte(3, 'T1'), karte(4, 'T3'), karte(5, 'T2')]);
  assert.deepEqual(g.map((x) => x.art), ['T1', 'T2', 'T3', 'X9']);
  assert.deepEqual(g[2].karten.map((k) => k.vorschlag.vorschlag_id), [1, 4]);
});

test('the number on the button counts only ticked rows that may still be written', () => {
  const karten = [karte(1), karte(2, 'T3', { ja: false, keinJa: 'schalter_aus' }), karte(3), karte(4)];
  const stand = (id) => (id === 3 ? { art: 'ja', zeit: 1 } : null);
  const wahl = qa.gewaehlte(karten, new Set([1, 2, 3]), stand, true);
  assert.deepEqual(wahl.map((k) => k.vorschlag.vorschlag_id), [1], 'not ticked (4), no Yes (2) and decided (3) do not count');
  assert.deepEqual(qa.gewaehlte(karten, new Set(), keinStand, true), [], 'nothing ticked: nothing to write');
  assert.deepEqual(qa.gewaehlte(karten, new Set([1, 3, 4]), keinStand, false), [], 'write path not set up: nothing');
});

test('one write after the other, never two at once; a failure does not stop the rest', async () => {
  let offen = 0;
  let maxOffen = 0;
  const reihenfolge = [];
  const meldungen = [];
  const ja = async (k) => {
    offen++;
    maxOffen = Math.max(maxOffen, offen);
    reihenfolge.push(k.vorschlag.vorschlag_id);
    await new Promise((r) => setTimeout(r, 5));
    offen--;
    if (k.vorschlag.vorschlag_id === 2) return { ok: false, text: 'Nicht angelegt: Google hat die Änderung abgelehnt.' };
    if (k.vorschlag.vorschlag_id === 3) throw new Error('weg');
    return { ok: true, text: '' };
  };
  const r = await qa.setzeUm([karte(1), karte(2), karte(3), karte(4)], ja, (k, e) => meldungen.push([k.vorschlag.vorschlag_id, e === null ? 'laeuft' : e.ok]));
  assert.equal(maxOffen, 1);
  assert.deepEqual(reihenfolge, [1, 2, 3, 4]);
  assert.deepEqual(r, { angelegt: 2, fehler: 2 });
  assert.deepEqual(meldungen, [[1, 'laeuft'], [1, true], [2, 'laeuft'], [2, false], [3, 'laeuft'], [3, false], [4, 'laeuft'], [4, true]]);
});

test('only an explicit ok: true counts as created', async () => {
  for (const a of [{ ok: 'true', text: '' }, { ok: 1, text: '' }, {}, { text: 'x' }]) {
    const r = await qa.setzeUm([karte(1)], async () => a);
    assert.deepEqual(r, { angelegt: 0, fehler: 1 }, JSON.stringify(a));
  }
});

test('list write: every change is its own write message, GTM reloads once at the end and not per change', async () => {
  const ctx = { publicId: 'GTM-TEST000', accountId: '1000', containerId: '2000' };
  const echteTimer = globalThis.setTimeout;
  const geplant = [];
  globalThis.setTimeout = (fn, ms) => (ms === 2500 ? (geplant.push(fn), 0) : echteTimer(fn, ms));
  try {
    const a = qa.kartenAktionen(ctx, '5');
    gesendet.length = 0;
    antwort = { ok: true };
    const r = await qa.setzeUm([karte(71), karte(72), karte(73)], (k) => a.ja(k, { ohneReload: true }));
    assert.deepEqual(r, { angelegt: 3, fehler: 0 });
    const schreiben = gesendet.filter((m) => m.type === 'vorschlag:schreiben');
    assert.deepEqual(schreiben.map((m) => m.auftrag.vorschlagId), [71, 72, 73], 'one write message per change, with its own suggestion id');
    assert.equal(geplant.length, 0, 'no reload planned per change');
    a.neuLaden();
    assert.equal(geplant.length, 1, 'one reload for the list');
    // The single card still reloads on its own.
    await a.ja(karte(74));
    assert.equal(geplant.length, 2);
  } finally {
    globalThis.setTimeout = echteTimer;
  }
});
