// Cowork test in real GTM, 2026-12-11: ArrowRight did not switch the panel tabs; the test build's auto-reload must not
// reload a GTM tab with an open detail view. Pure logic from src/content/panel/tabTasten.ts and
// src/content/testReload.ts. Run with `npm test`.
//
// Counter-checks: the tasten-* and neuladen-* mutations in tests/mutationen.mjs (`npm run test:gegenproben`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);

test('tab keys: Right and Left switch with wrap at both ends, every other key does nothing', () => {
  assert.equal(qa.tabNachTaste(0, 'ArrowRight', 2), 1);
  assert.equal(qa.tabNachTaste(1, 'ArrowRight', 2), 0);
  assert.equal(qa.tabNachTaste(1, 'ArrowLeft', 2), 0);
  assert.equal(qa.tabNachTaste(0, 'ArrowLeft', 2), 1);
  assert.equal(qa.tabNachTaste(2, 'ArrowLeft', 5), 1);
  assert.equal(qa.tabNachTaste(0, 'Enter', 2), null);
  assert.equal(qa.tabNachTaste(0, 'ArrowDown', 2), null);
  assert.equal(qa.tabNachTaste(0, 'ArrowRight', 0), null);
});

test('tab stop: only the selected tab is reachable with Tab', () => {
  assert.equal(qa.tabStop(true), '0');
  assert.equal(qa.tabStop(false), '-1');
});

test('test build reload: the GTM tab reloads only without an open detail view, else a hint', () => {
  assert.equal(qa.nachErweiterungsNeuladen(0), 'neu_laden');
  assert.equal(qa.nachErweiterungsNeuladen(1), 'hinweis');
  assert.equal(qa.nachErweiterungsNeuladen(2), 'hinweis');
});
