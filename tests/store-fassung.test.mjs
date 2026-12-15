// Store build 0.9.0 WITH the write part (Daniel 14.12.2026, npm run package:store). Builds every entry with the settings
// of build.config.mjs as the store package does (prod, no test build, write part on) and reads the bundles and the
// manifest. The variant without the write part (--ohne-schreibteil) stays as a switch and is checked too.
// Counter-checks: store-* in tests/mutationen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const cfg = await import(pathToFileURL(process.env.BUILD_CONFIG ?? resolve('build.config.mjs')).href);

/** Only the write path contains these (service worker: API, token, messages; content: the messages, Yes, ticks). */
const BACKGROUND = ['tagmanager.googleapis.com/tagmanager/v2/', 'getAuthToken', 'vorschlag:schreiben', 'ki:schreiben', 'ki:anlegen', 'ki:vorpruefen', 'kennung_im_protokoll'];
// Since the cards (15.12.2026) the tick boxes are gone; the steps of a card of Claude go out as ki:vorpruefen, ki:anlegen
// and ki:schreiben, a rule card through the Yes of its single card (ohneReload).
const CONTENT = ['vorschlag:schreiben', 'ki:schreiben', 'ki:anlegen', 'ki:vorpruefen', '"vk-ja"', '"vk-form"', 'ohneReload'];

/** Permissions and hosts of 0.8.2 in the Chrome Web Store, plus the write part of 0.9.0. */
const HOSTS_082 = ['https://tagmanager.google.com/*', 'https://tagassistant.google.com/*', 'https://hub-db.smarketer.de/*'];
const WRITE_HOST = 'https://tagmanager.googleapis.com/*';

async function bundles(dir, schreibteil) {
  const outDir = resolve('tests/.build', dir);
  const out = {};
  for (const [name, entry] of Object.entries(cfg.ENTRIES)) {
    // As package.mjs builds it: prod, TESTFASSUNG off.
    await build(cfg.entryConfig(name, entry, { outDir, prod: true, test: cfg.testfassung({ TESTFASSUNG: '0' }), schreibteil }));
    out[name] = readFileSync(resolve(outDir, `${name}.js`), 'utf8');
  }
  return out;
}

const quelle = () => JSON.parse(readFileSync('public/manifest.json', 'utf8'));
const mitId = (m) => ({ ...m, oauth2: { ...m.oauth2, client_id: '123-fake.apps.googleusercontent.com' } });

test('store manifest 0.9.0: identity, oauth2, Tag Manager host, storage, the three hosts of 0.8.2, no key', () => {
  const q = quelle();
  const m = cfg.storeManifest({ ...q, key: 'x' });
  assert.equal('key' in m, false, 'store manifest carries a key');
  // 0.9.3 (15.12.2026): version header to the Hub, unknown steps lock only their card, moving a trigger is written.
  assert.equal(m.version, '0.9.3');
  assert.equal(JSON.parse(readFileSync('package.json', 'utf8')).version, '0.9.3', 'package.json has another version');
  assert.deepEqual([...m.permissions].sort(), ['identity', 'storage']);
  assert.deepEqual(m.host_permissions, [...HOSTS_082, WRITE_HOST]);
  assert.deepEqual(m.oauth2.scopes, [cfg.WRITE_SCOPE]);
  assert.equal(m.description, cfg.STORE_DESCRIPTION);
  assert.equal(m.background.service_worker, 'background.js', 'manifest.json points to the bundle in the root');
  // Nothing missing except the client id: exactly one place to fill in.
  assert.deepEqual(cfg.storeMaengel(mitId(m)), []);
});

test('store package refused while oauth2.client_id is the placeholder; the message names the place', () => {
  // The source manifest carries the real client id since 15.12.2026 (Daniel); the placeholder case is built here.
  assert.equal(cfg.clientIdGesetzt(cfg.storeManifest(quelle())), true);
  const roh = quelle();
  const m = cfg.storeManifest({ ...roh, oauth2: { ...roh.oauth2, client_id: `${cfg.CLIENT_ID_PLATZHALTER}.apps.googleusercontent.com` } });
  assert.equal(cfg.clientIdGesetzt(m), false);
  assert.equal(cfg.clientIdGesetzt(mitId(m)), true);
  assert.equal(cfg.clientIdGesetzt({ ...m, oauth2: { ...m.oauth2, client_id: '' } }), false);
  assert.equal(cfg.clientIdGesetzt({ ...m, oauth2: undefined }), false);
  const maengel = cfg.storeMaengel(m);
  assert.deepEqual(maengel, [cfg.CLIENT_ID_MELDUNG]);
  assert.match(cfg.CLIENT_ID_MELDUNG, /public\/manifest\.json/);
  assert.match(cfg.CLIENT_ID_MELDUNG, /oauth2\.client_id/);
  assert.match(cfg.CLIENT_ID_MELDUNG, /npm run package:store/);
});

test('store package refused with a key, INSTALL.txt, the stamp file, self reload code or a missing write permission', () => {
  const m = mitId(cfg.storeManifest(quelle()));
  assert.deepEqual(cfg.storeMaengel({ ...m, key: 'x' }), ['key in the manifest']);
  assert.deepEqual(cfg.storeMaengel(m, { dateien: ['manifest.json', 'INSTALL.txt'] }), ['INSTALL.txt']);
  assert.deepEqual(cfg.storeMaengel(m, { dateien: [cfg.STAMP_FILE] }), [cfg.STAMP_FILE]);
  assert.equal(cfg.storeMaengel(m, { code: 'x; chrome.runtime.reload(); y' }).length, 1);
  assert.equal(cfg.storeMaengel({ ...m, permissions: ['storage'] }).length, 1);
  assert.equal(cfg.storeMaengel({ ...m, host_permissions: HOSTS_082 }).length, 1);
  assert.equal(cfg.storeMaengel({ ...m, oauth2: { ...m.oauth2, scopes: [] } }).length, 1);
});

test('store bundles: the write path for rule and Claude suggestions is in them, no self reload code', async () => {
  const store = await bundles('store-090', true);
  for (const s of BACKGROUND) assert.equal(store.background.includes(s), true, `store background.js misses ${s}`);
  for (const s of CONTENT) assert.equal(store.content.includes(s), true, `store content.js misses ${s}`);
  const alles = Object.values(store).join('\n');
  assert.deepEqual(cfg.storeMaengel(mitId(cfg.storeManifest(quelle())), { code: alles, dateien: ['manifest.json', 'background.js'] }), []);
  for (const s of cfg.SELBST_NEULADEN) assert.equal(alles.includes(s), false, `store bundle contains ${s}`);
  for (const [name, code] of Object.entries(store)) {
    assert.equal(code.includes('__SCHREIBTEIL__'), false, `${name}.js: the switch is replaced at build time`);
    assert.equal(code.includes('__TESTFASSUNG__'), false, `${name}.js: the switch is replaced at build time`);
  }
  // The greyed-out boxes of 0.8.3 ("Schreiben kommt mit der nächsten Fassung") are not in 0.9.0.
  assert.equal(store.content.includes('vl-haken-aus'), false, 'store content.js still has the disabled tick box of 0.8.3');
  // The cards with Accept and the fixed footer are in the store build.
  for (const s of ['kk-ja', 'kf-umsetzen']) assert.ok(store.content.includes(s), `store content.js misses ${s}`);
});

test('switch --ohne-schreibteil: no write path in any bundle, manifest without oauth2, identity and the API host', async () => {
  const m = cfg.storeManifest(quelle(), { schreibteil: false });
  assert.equal('oauth2' in m, false);
  assert.deepEqual(m.permissions, ['storage']);
  assert.deepEqual(m.host_permissions, HOSTS_082);
  assert.deepEqual(cfg.storeMaengel(m, { schreibteil: false }), []);
  const ohne = await bundles('store-ohne-schreibteil', false);
  for (const s of BACKGROUND) assert.equal(ohne.background.includes(s), false, `background.js without the write part contains ${s}`);
  for (const s of CONTENT) assert.equal(ohne.content.includes(s), false, `content.js without the write part contains ${s}`);
  // Without the write part the card still shows Accept, locked, with the line why (kk-sperre).
  assert.ok(ohne.content.includes('kk-sperre'), 'without the write part: the line why Accept is locked is missing');
});
