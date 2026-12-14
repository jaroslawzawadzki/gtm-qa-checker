// Store build without the write part (Daniel 14.12.2026, npm run package:store). Builds every entry with the settings of
// build.config.mjs, once as store build and once as the normal package, and reads the bundles and the manifest.
// The normal package must contain the markers the store build must not: so the check is not empty.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const cfg = await import(pathToFileURL(process.env.BUILD_CONFIG ?? resolve('build.config.mjs')).href);

/** Only the write path contains these (service worker: API, token, message; content: the message, the Yes button). */
const BACKGROUND = ['tagmanager.googleapis.com/tagmanager/v2/', 'getAuthToken', 'vorschlag:schreiben'];
const CONTENT = ['vorschlag:schreiben', '"vk-ja"', '"vk-form"', 'vl-haken"', 'vl-umsetzen"', 'ohneReload', 'ki-haken"'];

/** Permissions and hosts of 0.6.0 as it is in the Chrome Web Store (GTM-QA-Checker-Store/paket-0.6.0/manifest.json). */
const STORE_060 = {
  permissions: ['storage'],
  host_permissions: ['https://tagmanager.google.com/*', 'https://tagassistant.google.com/*', 'https://hub-db.smarketer.de/*'],
};

async function bundles(dir, schreibteil) {
  const outDir = resolve('tests/.build', dir);
  const out = {};
  for (const [name, entry] of Object.entries(cfg.ENTRIES)) {
    await build(cfg.entryConfig(name, entry, { outDir, prod: true, schreibteil }));
    out[name] = readFileSync(resolve(outDir, `${name}.js`), 'utf8');
  }
  return out;
}

const vergleich = (a, b) => Number(a) - Number(b);
const teile = (v) => v.split('.').map(Number);
const hoeher = (a, b) => {
  const [x, y] = [teile(a), teile(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return vergleich(x[i] ?? 0, y[i] ?? 0) > 0;
  return false;
};

test('store manifest: permissions and hosts as 0.6.0 in the store, no oauth2, version above 0.6.0', () => {
  const quelle = JSON.parse(readFileSync('public/manifest.json', 'utf8'));
  const m = cfg.storeManifest(quelle);
  assert.equal('oauth2' in m, false);
  assert.equal('key' in cfg.storeManifest({ ...quelle, key: 'x' }), false, 'store manifest carries a key');
  assert.deepEqual(m.permissions, STORE_060.permissions);
  assert.deepEqual(m.host_permissions, STORE_060.host_permissions);
  assert.equal(m.version, cfg.STORE_VERSION);
  assert.equal(m.description, 'Finds tracking errors in Google Tag Manager containers and Preview, shows how to fix them and builds a change report.');
  assert.ok(hoeher(m.version, '0.6.0'), `${m.version} is not above 0.6.0`);
  // The source manifest keeps the write part (the normal package and the test build need it).
  assert.ok(quelle.oauth2 && quelle.permissions.includes('identity'), 'public/manifest.json lost the write part');
});

test('store build: no bundle has the write path, the normal package has it', async () => {
  const store = await bundles('store-ohne-schreibteil', false);
  const voll = await bundles('store-mit-schreibteil', true);
  for (const m of BACKGROUND) {
    assert.equal(store.background.includes(m), false, `store background.js contains ${m}`);
    assert.equal(voll.background.includes(m), true, `normal background.js misses ${m} (the check would be empty)`);
  }
  for (const m of CONTENT) {
    assert.equal(store.content.includes(m), false, `store content.js contains ${m}`);
    assert.equal(voll.content.includes(m), true, `normal content.js misses ${m} (the check would be empty)`);
  }
  for (const [name, code] of Object.entries(store)) assert.equal(code.includes('__SCHREIBTEIL__'), false, `${name}.js: the switch is replaced at build time`);
  // Suggestions stay visible with a box that cannot be ticked, and the reason next to it (Daniel 14.12.2026).
  assert.ok(store.content.includes('vl-haken-aus'), 'store content.js misses the disabled tick box');
  assert.ok(store.content.includes('Schreiben kommt mit der nächsten Fassung'), 'store content.js misses the reason');
});
