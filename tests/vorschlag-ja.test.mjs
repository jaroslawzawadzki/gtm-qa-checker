// Yes on a card (mockup 2026-12-11): the write goes first; only an explicit ok: true from the service worker counts.
// On any refusal or odd answer the card gets one sentence and nothing is remembered or shown as accepted.
// Run with `npm test`. Counter-check: ja-vor-schreiben in tests/mutationen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const mem = new Map();
globalThis.sessionStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.location = { reload() {} };
let antwort = null;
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

const karte = (id) => ({ vorschlag: { vorschlag_id: id }, fall: {}, lage: 'beide', ja: true, keinJa: null, altLokal: null, ort: null, stufe: 'warning' });
const ctx = { publicId: 'GTM-TEST000', accountId: '1000', containerId: '2000' };

async function ja(id, a) {
  antwort = a;
  let danach = 0;
  const r = await qa.kartenAktionen(ctx, '5', { nachEntscheidung: () => danach++ }).ja(karte(id));
  return { r, danach };
}

test('write refused: one sentence, nothing remembered, no decision step', async () => {
  const { r, danach } = await ja(21, { ok: false, grund: 'alt_passt_nicht', geschrieben: false });
  assert.equal(r.ok, false);
  assert.match(r.text, /^Nicht angelegt: /);
  assert.doesNotMatch(r.text, /undefined/);
  assert.equal(qa.lokalerStand(21), null);
  assert.equal(danach, 0);
  assert.equal(gesendet.at(-1).type, 'vorschlag:schreiben');
  assert.equal(gesendet.at(-1).auftrag.vorschlagId, 21);
});

test('odd answers are refusals with a readable reason, never "accepted"', async () => {
  for (const [i, a] of [undefined, null, 'ok', { ok: 'true' }, { ok: false }, { ok: 1, grund: 'x' }].entries()) {
    const { r, danach } = await ja(30 + i, a);
    assert.equal(r.ok, false, JSON.stringify(a));
    assert.doesNotMatch(r.text, /undefined/, JSON.stringify(a));
    assert.equal(qa.lokalerStand(30 + i), null, JSON.stringify(a));
    assert.equal(danach, 0, JSON.stringify(a));
  }
});

test('written: remembered as Yes, then the decision step', async () => {
  const { r, danach } = await ja(22, { ok: true, schritt: 'geschrieben', protokollNachtrag: false });
  assert.equal(r.ok, true);
  assert.equal(qa.lokalerStand(22)?.art, 'ja');
  assert.equal(danach, 1);
});

test('without workspace ids nothing is sent', async () => {
  const vorher = gesendet.length;
  antwort = { ok: true };
  const r = await qa.kartenAktionen({ publicId: 'GTM-TEST000' }, null, {}).ja(karte(23));
  assert.equal(r.ok, false);
  assert.equal(gesendet.length, vorher);
  assert.equal(qa.lokalerStand(23), null);
});
