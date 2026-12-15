// Probe on the shipped service worker (it holds the write module): it must not contain a path for container versions,
// their release, a quick preview or a submit (contract vertrag-vorschlaege.md, hard bolts). tests/run.mjs bundles
// src/background/serviceWorker.ts exactly like build.mjs does. Counter-check: schreiben-pfad-* in tests/mutationen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const VERBOTEN = ['versions', 'create_version', 'publish', 'quick_preview', 'submit'];
const code = readFileSync(resolve(process.env.SW_BUNDLE ?? 'tests/.build/sw/background.js'), 'utf8');

// A word counts when no letter stands right before it: /versions/, :publish, "submit" are found, the point name
// enhanced_conversions of the Zielzustand contract (15.12.2026) is not (conversions is no API path).
test('service worker bundle: no versions, create_version, publish, quick_preview, submit (any case)', () => {
  const klein = code.toLowerCase();
  for (const wort of VERBOTEN) assert.equal(new RegExp(`(^|[^a-z])${wort}`).test(klein), false, `the bundle contains "${wort}"`);
});

test('the probe above still finds an API path: /versions/ and :publish are words of their own', () => {
  const findet = (text, wort) => new RegExp(`(^|[^a-z])${wort}`).test(text.toLowerCase());
  assert.equal(findet('containers/1/versions/2', 'versions'), true);
  assert.equal(findet("url.endsWith(':publish')", 'publish'), true);
  assert.equal(findet('enhanced_conversions', 'versions'), false);
});

test('service worker bundle: the write module is in it (the probe looks at the right file)', () => {
  assert.ok(code.includes('tagmanager.googleapis.com/tagmanager/v2/'), 'API address missing');
  assert.ok(code.includes('fingerprint='), 'fingerprint missing');
  // The write module for suggestions of Claude (2026-12-14) is in the same bundle, so the probe above covers it too.
  assert.ok(code.includes('ki:schreiben') && code.includes('kennung_im_protokoll'), 'write module for suggestions of Claude missing');
});
