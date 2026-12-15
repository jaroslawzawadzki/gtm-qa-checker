// 0.9.3 (decision Daniel 15.12.2026): the extension sends its version with every request to the Tracking Hub, header
// x-erweiterung-version, so the Hub can answer 0.9.2 and older (no header) in the form their contract accepts.
// Three request paths go to the Hub: the RPCs (rawTransport, under every device call), /ki/v1/einschaetzung and
// /ki/v1/<art>. Each test fakes the manifest through globalThis.chrome and reads the header of the real call.
//
// Counter-checks: version-kopf-* in tests/mutationen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);
qa.setLang('en');

const manifest = (version) => {
  globalThis.chrome = { runtime: { getManifest: () => ({ version }) } };
};
const calls = [];
const recording = (body) => async (url, opt) => {
  calls.push({ url, opt });
  return { ok: true, status: 200, json: async () => body };
};
const HUB = { url: 'https://hub.example.invalid/', password: 'device-password-attrappe' };

test('the header name is the one agreed with the Hub', () => {
  assert.equal(qa.VERSION_KOPF, 'x-erweiterung-version');
});

test('a Hub RPC carries the version of the manifest', async () => {
  manifest('0.9.3');
  calls.length = 0;
  await qa.rawTransport(async () => ({ url: 'https://hub.example.invalid', apikey: 'public-key' }), recording({})).rpc('agenten_geraet_status', {});
  assert.equal(calls[0].opt.headers['x-erweiterung-version'], '0.9.3');
  assert.equal(calls[0].opt.headers.apikey, 'public-key');
});

test('the assessment request carries the version', async () => {
  manifest('0.9.3');
  calls.length = 0;
  const inhalt = JSON.stringify({ container: 'GTM-ABC123', tags: [], trigger: [], variablen: [] });
  await qa.hubAiEinschaetzung(HUB, inhalt, recording({ leer: true, grund: 'x' }));
  assert.equal(calls.length, 1, 'the request went out');
  assert.equal(calls[0].opt.headers['x-erweiterung-version'], '0.9.3');
});

test('the summary and preview request carries the version', async () => {
  manifest('0.9.3');
  calls.length = 0;
  await qa.hubAiComplete(HUB, 'zusammenfassung', 'SYSTEM', '{"container":"GTM-ABC123"}', recording({ leer: false, text: 'ok' }));
  assert.equal(calls[0].opt.headers['x-erweiterung-version'], '0.9.3');
});

test('a version in another form, or none, sends no header (the Hub then treats the client as old)', async () => {
  for (const v of ['0.9.3 beta', '0.9', '', undefined]) {
    manifest(v);
    assert.deepEqual(qa.versionKopf(), {}, String(v));
  }
  delete globalThis.chrome;
  assert.equal(qa.erweiterungVersion(), null);
  calls.length = 0;
  await qa.rawTransport(async () => ({ url: 'https://hub.example.invalid', apikey: 'k' }), recording({})).rpc('x', {});
  assert.equal('x-erweiterung-version' in calls[0].opt.headers, false);
});
