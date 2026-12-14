// Panel width (Daniel 2026-12-14, item 11): 372 px default, up to half the window, keyboard on the grip, reset to 372.
// Pure logic from src/content/panel/breite.ts. Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);

test('width: 372 to half the window, never below 372, anything else is the default', () => {
  assert.equal(qa.BREITE_STANDARD, 372);
  assert.equal(qa.breiteMax(1600), 800);
  assert.equal(qa.breiteMax(600), 372, 'a narrow window never goes below the default');
  assert.equal(qa.breiteBegrenzt(500, 1600), 500);
  assert.equal(qa.breiteBegrenzt(300, 1600), 372);
  assert.equal(qa.breiteBegrenzt(1200, 1600), 800);
  assert.equal(qa.breiteBegrenzt(undefined, 1600), 372, 'nothing stored');
  assert.equal(qa.breiteBegrenzt('600', 1600), 372, 'a stored value that is not a number');
  assert.equal(qa.breiteBegrenzt(Number.NaN, 1600), 372);
});

test('keys on the grip: Left widens, Right narrows, Shift for bigger steps, Home 372, End half; others do nothing', () => {
  assert.equal(qa.breiteNachTaste(372, 'ArrowLeft', false, 1600), 388);
  assert.equal(qa.breiteNachTaste(500, 'ArrowRight', false, 1600), 484);
  assert.equal(qa.breiteNachTaste(372, 'ArrowLeft', true, 1600), 436);
  assert.equal(qa.breiteNachTaste(380, 'ArrowRight', false, 1600), 372, 'stops at the default');
  assert.equal(qa.breiteNachTaste(795, 'ArrowLeft', false, 1600), 800, 'stops at half the window');
  assert.equal(qa.breiteNachTaste(600, 'Home', false, 1600), 372);
  assert.equal(qa.breiteNachTaste(372, 'End', false, 1600), 800);
  assert.equal(qa.breiteNachTaste(500, 'Enter', false, 1600), null);
  assert.equal(qa.breiteNachTaste(500, 'ArrowDown', false, 1600), null);
});

test('drag: width is the distance of the pointer to the right window edge, inside the range', () => {
  assert.equal(qa.breiteAusZeiger(1000, 1600), 600);
  assert.equal(qa.breiteAusZeiger(1500, 1600), 372);
  assert.equal(qa.breiteAusZeiger(100, 1600), 800);
});
