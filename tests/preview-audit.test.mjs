// 0.9.3 (decision Daniel 15.12.2026): the preview check in Tag Assistant must not get in the way of the work.
// The pure rules in src/preview/auditPlan.ts, one test per promise; the wiring (src/preview/preview.ts) has no node test.
// Counter-checks: preview-* in tests/mutationen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);

const gespeichert = (settings) => {
  globalThis.chrome = { storage: { local: { get: async () => (settings === undefined ? {} : { settings }) } } };
};

test('the setting has three stages and the default is "only on the button"', async () => {
  assert.equal(qa.LIVE_AUDIT_STANDARD, 'knopf');
  assert.equal(qa.DEFAULT_SETTINGS.previewAudit, 'knopf');
  gespeichert(undefined);
  assert.equal((await qa.loadSettings()).previewAudit, 'knopf');
});

test('older settings: no stage stored means "button"; the AI switch of before stays as it was', async () => {
  gespeichert({ previewAutoAi: false, language: 'de' });
  const s = await qa.loadSettings();
  assert.equal(s.previewAudit, 'knopf');
  assert.equal(s.previewAutoAi, false);
  gespeichert({ previewAudit: 'auto' });
  assert.equal((await qa.loadSettings()).previewAudit, 'auto');
  gespeichert({ previewAudit: 'immer' });
  assert.equal((await qa.loadSettings()).previewAudit, 'knopf', 'an unknown value is the default, never automatic');
  delete globalThis.chrome;
});

test('off: no event is selected, whatever is open or asked for', () => {
  assert.deepEqual(qa.offeneKennungen(['a', 'b'], new Set(), new Set(['a', 'b']), 'aus'), []);
});

test('off: no AI request either, even with the AI switch on', () => {
  assert.equal(qa.kiPruefungErlaubt('aus', true), false);
  assert.equal(qa.kiPruefungErlaubt('knopf', true), true);
  assert.equal(qa.kiPruefungErlaubt('auto', false), false);
});

test('button: nothing before the button is pressed, then exactly the events open at that moment', () => {
  assert.deepEqual(qa.offeneKennungen(['a', 'b'], new Set(), null, 'knopf'), []);
  // "c" arrived after the press: not part of this run.
  assert.deepEqual(qa.offeneKennungen(['c', 'b', 'a'], new Set(['a']), new Set(['a', 'b']), 'knopf'), ['b']);
});

test('automatic: every event not checked yet, and only those', () => {
  assert.deepEqual(qa.offeneKennungen(['c', 'b', 'a'], new Set(['a']), null, 'auto'), ['c', 'b']);
});

test('a page change starts no new full run: checked events stay checked, only the new page is open', () => {
  const vorher = [
    { gruppe: true, text: 'shop.example/' },
    { gruppe: false, text: '3 Container Loaded' },
    { gruppe: false, text: '2 Initialization' },
  ];
  const geprueft = new Set(qa.ereignisKennungen(vorher).filter(Boolean));
  // Tag Assistant puts the new page on top (newest first).
  const nachher = [{ gruppe: true, text: 'shop.example/produkt' }, { gruppe: false, text: '1 Initialization' }, ...vorher];
  const ids = qa.ereignisKennungen(nachher).filter(Boolean);
  assert.deepEqual(qa.offeneKennungen(ids, geprueft, null, 'auto').length, 1);
});

test('the same number with other content is another event: another page, and the same page loaded again', () => {
  const zeilen = [
    { gruppe: true, text: 'shop.example/' },
    { gruppe: false, text: '1 Initialization' },
    { gruppe: true, text: 'shop.example/warenkorb' },
    { gruppe: false, text: '1 Initialization' },
    { gruppe: true, text: 'shop.example/' },
    { gruppe: false, text: '1 Initialization' },
  ];
  const ids = qa.ereignisKennungen(zeilen).filter(Boolean);
  assert.equal(new Set(ids).size, 3, ids.join(' / '));
});

test('a newer visit of the same page on top never takes the identity of the older one', () => {
  const alt = [
    { gruppe: true, text: 'shop.example/' },
    { gruppe: false, text: '1 Initialization' },
  ];
  const idAlt = qa.ereignisKennungen(alt)[1];
  const neu = qa.ereignisKennungen([{ gruppe: true, text: 'shop.example/' }, { gruppe: false, text: '1 Initialization' }, ...alt]);
  assert.equal(neu[3], idAlt, 'the older visit keeps its identity');
  assert.notEqual(neu[1], idAlt, 'the newer visit is new');
});

test('an older page whose rows are hidden (group folded) does not hand its identity to another page', () => {
  const alt = [
    { gruppe: true, text: 'shop.example/' },
    { gruppe: false, text: '1 Initialization' },
  ];
  const idAlt = qa.ereignisKennungen(alt)[1];
  // Later: a visit of another page, and the rows of the older page are not in the list (folded in Tag Assistant).
  const spaeter = qa.ereignisKennungen([{ gruppe: true, text: 'shop.example/kasse' }, { gruppe: false, text: '1 Initialization' }, { gruppe: true, text: 'shop.example/' }]);
  assert.notEqual(spaeter[1], idAlt);
});

test('group rows have no identity', () => {
  assert.deepEqual(qa.ereignisKennungen([{ gruppe: true, text: 'Summary' }]), [null]);
});

test('the collapsed line counts exactly what the card lists under "To check"', () => {
  const n = [
    { severity: 'critical', source: 'live' },
    { severity: 'warning', source: 'live' },
    { severity: 'info', source: 'live' },
    { severity: 'info', source: 'ai' },
  ];
  assert.equal(qa.zuPruefen(n).length, 3);
});

test('the panel starts collapsed; only "open" chosen in the same tab survives a reload', () => {
  assert.equal(qa.startOffen(null), false);
  assert.equal(qa.startOffen('0'), false);
  assert.equal(qa.startOffen('1'), true);
});
