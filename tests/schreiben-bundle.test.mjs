// Probe on the shipped service worker (it holds the write module): it must not contain a path for container versions,
// their release, a quick preview or a submit (contract vertrag-vorschlaege.md, hard bolts). tests/run.mjs bundles
// src/background/serviceWorker.ts exactly like build.mjs does. Counter-check: schreiben-pfad-* in tests/mutationen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const VERBOTEN = ['versions', 'create_version', 'publish', 'quick_preview', 'submit'];
const code = readFileSync(resolve(process.env.SW_BUNDLE ?? 'tests/.build/sw/background.js'), 'utf8');

test('service worker bundle: no versions, create_version, publish, quick_preview, submit (any case)', () => {
  const klein = code.toLowerCase();
  for (const wort of VERBOTEN) assert.equal(klein.includes(wort), false, `the bundle contains "${wort}"`);
});

test('service worker bundle: the write module is in it (the probe looks at the right file)', () => {
  assert.ok(code.includes('tagmanager.googleapis.com/tagmanager/v2/'), 'API address missing');
  assert.ok(code.includes('fingerprint='), 'fingerprint missing');
  // The write module for suggestions of Claude (2026-12-14) is in the same bundle, so the probe above covers it too.
  assert.ok(code.includes('ki:schreiben') && code.includes('kennung_im_protokoll'), 'write module for suggestions of Claude missing');
});
