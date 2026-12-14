// Test build with auto-reload (Daniel 2026-12-11): only TESTFASSUNG=1 builds a background script that polls
// build-stamp.txt and reloads the extension, and a content script that reloads the GTM tab after it. The default build
// (npm run build) and the package (npm run package, store and team ZIP) must not contain either. Builds every entry
// with the settings of build.config.mjs and reads the bundles. Run with `npm test`.
//
// Counter-check: `node tests/run.mjs --mutation-testfassung-standard` switches the test build on by default (in a copy
// of build.config.mjs, BUILD_CONFIG), then this test must fail.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const cfg = await import(pathToFileURL(process.env.BUILD_CONFIG ?? resolve('build.config.mjs')).href);
/** Only the reload code contains these: its log mark, the stamp file, the reload call, the stored stamp. */
const MARK = '[gtmqa:testfassung]';
const BACKGROUND = [MARK, cfg.STAMP_FILE, 'chrome.runtime.reload(', 'testBuildStamp'];
// Not location.reload( itself: since 0.8.0 the write module reloads the GTM view after a written change
// (src/content/vorschlagAktionen.ts), in every build. The test build's tab reload is recognised by its mark and message.
const CONTENT = [MARK, 'extension reloaded: reloading this tab'];

/** All four bundles of one build variant, as text by entry name. */
async function bundles(dir, { prod, test: on }) {
  const outDir = resolve('tests/.build', dir);
  const out = {};
  for (const [name, entry] of Object.entries(cfg.ENTRIES)) {
    const config = cfg.entryConfig(name, entry, { outDir, prod, test: on });
    await build(config);
    out[name] = readFileSync(resolve(outDir, `${name}.js`), 'utf8');
  }
  return out;
}

test('test build only with TESTFASSUNG=1: no variable, another value or the package switch means off', () => {
  assert.equal(cfg.testfassung({}), false, 'default build');
  assert.equal(cfg.testfassung({ TESTFASSUNG: '0' }), false, 'npm run package sets 0');
  assert.equal(cfg.testfassung({ TESTFASSUNG: 'true' }), false);
  assert.equal(cfg.testfassung({ TESTFASSUNG: '1' }), true);
});

test('default build and package: no bundle has reload code or the stamp poller', async () => {
  const variants = [
    ['npm run build', await bundles('testfassung-standard', { prod: false, test: cfg.testfassung({}) })],
    ['npm run package', await bundles('testfassung-paket', { prod: true, test: cfg.testfassung({ TESTFASSUNG: '0' }) })],
  ];
  for (const [variant, files] of variants) {
    for (const [name, code] of Object.entries(files)) {
      for (const m of new Set([...BACKGROUND, ...CONTENT])) {
        assert.equal(code.includes(m), false, `${variant}, ${name}.js: contains ${m}`);
      }
      assert.equal(code.includes('__TESTFASSUNG__'), false, `${variant}, ${name}.js: the switch is replaced at build time`);
    }
  }
});

test('test build: manifest key gives the store ID (OAuth client of the store item); every other build has no key', async () => {
  const m = JSON.parse(readFileSync(resolve('public/manifest.json'), 'utf8'));
  assert.equal(m.key, undefined, 'public/manifest.json (store and team ZIP) must not carry a key');
  assert.equal(cfg.manifestFuer(m, false).key, undefined, 'default build and package: no key');
  const t = cfg.manifestFuer(m, true);
  assert.equal(await cfg.idAusKey(t.key), cfg.STORE_ID, 'test build: the key yields the store ID');
  assert.equal(cfg.STORE_ID, 'ikclfncgcicfkbpahgkdokokmgppbomd');
});

test('test build: the background polls the stamp and reloads, the GTM tab follows (the check above is not empty)', async () => {
  const files = await bundles('testfassung-test', { prod: false, test: cfg.testfassung({ TESTFASSUNG: '1' }) });
  for (const m of BACKGROUND) assert.equal(files.background.includes(m), true, `background.js of the test build: missing ${m}`);
  for (const m of CONTENT) assert.equal(files.content.includes(m), true, `content.js of the test build: missing ${m}`);
});
