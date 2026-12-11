// Findings in GTM's detail view of one element (2026-12-11): which element is open, its findings and counts, which
// fields could get a dot, and what a popover says. Pure logic from src/content/detailView.ts. Run with `npm test`.
//
// Counter-checks: the detail-* mutations in tests/mutationen.mjs (`npm run test:gegenproben`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);
qa.setLang('en');

const tag = (id, name) => ({ kind: 'tag', id, name });
const stelle = (entity, feld) => ({ entity, abschnitt: '', feld, ursache: [] });
const finding = (o) => ({ key: o.rule, details: [], message: `${o.rule} message`, title: `${o.rule} title`, ...o });

const T1 = tag('1', 'GA4 - sign_up');
const T2 = tag('2', 'GA4 - other');
const FINDINGS = [
  finding({ rule: 'ga4-pii', severity: 'warning', entities: [T1], stellen: [stelle(T1, 'eventSettingsTable[user_email]')] }),
  finding({ rule: 'data-type', severity: 'critical', entities: [T1, T2], stellen: [stelle(T1, 'eventSettingsTable[value]'), stelle(T2, 'eventSettingsTable[revenue]')] }),
  finding({ rule: 'ga4-currency', severity: 'warning', entities: [T1], stellen: [stelle(T1, 'eventSettingsTable[value]'), stelle(T1, 'eventSettingsTable[currency]')] }),
  finding({ rule: 'tag-no-trigger', severity: 'warning', entities: [T1] }),
  finding({ rule: 'naming-taxonomy', severity: 'warning', entities: [T1, T2], fixes: [{ entity: T2, suggestion: 'GA4 - other event', reason: 'r2' }, { entity: T1, suggestion: 'GA4 - sign_up event', reason: 'r1' }] }),
  finding({ rule: 'consent-overview', severity: 'info', entities: [T1] }),
  finding({ rule: 'ga4-event-format', severity: 'warning', entities: [T2], stellen: [stelle(T2, 'eventName')] }),
];

test('detail route: the element page of a tag, trigger or variable, never a list or another page', () => {
  const base = '#/container/accounts/1/containers/2/workspaces/5';
  assert.deepEqual(qa.detailRoute(`${base}/tags/12`), { kind: 'tag', id: '12' });
  assert.deepEqual(qa.detailRoute(`${base}/triggers/7?x=1`), { kind: 'trigger', id: '7' });
  assert.deepEqual(qa.detailRoute(`${base}/variables/33/`), { kind: 'variable', id: '33' });
  assert.equal(qa.detailRoute(`${base}/tags`), null);
  assert.equal(qa.detailRoute(`${base}/tags/`), null);
  assert.equal(qa.detailRoute(`${base}/tags/12abc`), null);
  assert.equal(qa.detailRoute('#/container/accounts/1/containers/2/versions/9/tags/12'), null);
  assert.equal(qa.detailRoute(`${base}/activities/2147480577`), null);
});

test('summary: only the open element, counted per colour like the list markers (naming blue, overviews out)', () => {
  const b = qa.detailBefunde(FINDINGS, 'tag', '1', true);
  assert.equal(b.name, 'GA4 - sign_up');
  assert.deepEqual(b.eintraege.map((e) => e.finding.rule), ['ga4-pii', 'data-type', 'ga4-currency', 'tag-no-trigger', 'naming-taxonomy']);
  assert.deepEqual(b.counts, { critical: 1, warning: 3, info: 1 });
  assert.equal(b.eintraege.find((e) => e.finding.rule === 'naming-taxonomy').severity, 'info');
  // Naming hidden in Settings: gone here too.
  assert.deepEqual(qa.detailBefunde(FINDINGS, 'tag', '1', false).counts, { critical: 1, warning: 3, info: 0 });
  // Same id, other kind: nothing. An element without findings: null (no summary at all).
  assert.equal(qa.detailBefunde(FINDINGS, 'variable', '1', true), null);
  assert.equal(qa.detailBefunde(FINDINGS, 'tag', '99', true), null);
});

test('fields: only places on the open element, one mark per field, a finding without a place is summary only', () => {
  const b = qa.detailBefunde(FINDINGS, 'tag', '1', true);
  assert.deepEqual(b.felder.map((m) => [m.feld, m.typ, m.suchtext, m.eintraege.map((e) => e.finding.rule).join('+')]), [
    ['eventSettingsTable[user_email]', 'tabellenzeile', 'user_email', 'ga4-pii'],
    ['eventSettingsTable[value]', 'tabellenzeile', 'value', 'data-type+ga4-currency'],
    ['eventSettingsTable[currency]', 'tabellenzeile', 'currency', 'ga4-currency'],
  ]);
  assert.equal(qa.schlimmste(b.felder[1].eintraege), 'critical');
  // The other tag's place is not on this element.
  const other = qa.detailBefunde(FINDINGS, 'tag', '2', true);
  assert.deepEqual(other.felder.map((m) => m.feld), ['eventSettingsTable[revenue]', 'eventName']);
  // A place with an empty field (the element as a whole) is no field.
  const whole = qa.detailBefunde([finding({ rule: 'x', severity: 'warning', entities: [T1], stellen: [stelle(T1, '')] })], 'tag', '1', true);
  assert.deepEqual(whole.felder, []);
  assert.equal(whole.counts.warning, 1);
});

test('field types: only a table row has a search text; everything else has no text to find it by', () => {
  assert.equal(qa.feldTyp('eventSettingsTable[email]'), 'tabellenzeile');
  assert.equal(qa.feldTyp('custom_data[value]'), 'tabellenzeile');
  assert.equal(qa.feldTyp('consentSettings'), 'consent');
  assert.equal(qa.feldTyp('firingTriggerId'), 'trigger');
  assert.equal(qa.feldTyp('Client Name'), 'trigger');
  for (const f of ['eventName', 'conversionId', 'server_container_url', 'measurementIdOverride', 'tagId', 'event_id']) {
    assert.equal(qa.feldTyp(f), 'parameter', f);
    assert.equal(qa.suchtext(f), null, f);
  }
  assert.equal(qa.suchtext('eventSettingsTable[email]'), 'email');
  assert.equal(qa.suchtext('consentSettings'), null);
});

test('no field type is placed in real GTM yet: there is no evidence of the detail view DOM', () => {
  assert.equal(qa.GEPRUEFTE_FELDTYPEN.size, 0);
  const m = { typ: 'tabellenzeile', suchtext: 'email' };
  let asked = 0;
  assert.equal(qa.feldZiel(m, qa.GEPRUEFTE_FELDTYPEN, () => (asked++, ['x'])), null);
  assert.equal(asked, 0, 'the page is not even searched');
});

test('dot: exactly one candidate; none or several = no dot (never guessed); no search text = no dot', () => {
  const on = new Set(['tabellenzeile']);
  const m = { typ: 'tabellenzeile', suchtext: 'email' };
  assert.equal(qa.feldZiel(m, on, () => ['a']), 'a');
  assert.equal(qa.feldZiel(m, on, () => []), null);
  assert.equal(qa.feldZiel(m, on, () => ['a', 'b']), null);
  assert.equal(qa.feldZiel({ typ: 'tabellenzeile', suchtext: null }, on, () => ['a']), null);
  assert.equal(qa.feldZiel({ typ: 'parameter', suchtext: 'x' }, on, () => ['a']), null);
});

test('popover: what the problem is; How to fix only with the rule\'s own fix for this element, never another one', () => {
  const b = qa.detailBefunde(FINDINGS, 'tag', '1', true);
  const pii = qa.eintragText(b.eintraege[0]);
  assert.deepEqual(pii, { problem: 'ga4-pii title', meldung: 'ga4-pii message', fix: null });
  const naming = qa.eintragText(b.eintraege.find((e) => e.finding.rule === 'naming-taxonomy'));
  assert.equal(naming.fix, 'GA4 - sign_up event');
  // Fix only for another element, or an empty suggestion: no fix.
  assert.equal(qa.eigenerFix({ fixes: [{ entity: T2, suggestion: 'x', reason: '' }] }, 'tag', '1'), null);
  assert.equal(qa.eigenerFix({ fixes: [{ entity: T1, suggestion: '  ', reason: '' }] }, 'tag', '1'), null);
  assert.equal(qa.eigenerFix({}, 'tag', '1'), null);
});

test('real linter: a GA4 personal-data finding lands on its table row, found by the row name', () => {
  const p = (key, value) => ({ type: 'template', key, value });
  const row = (name, value) => ({ type: 'map', map: [p('parameter', name), p('parameterValue', value)] });
  const store = new qa.GtmStore();
  store.ingest(qa.extractEntities({ exportFormatVersion: 2, containerVersion: { containerVersionId: '7', builtInVariable: [], trigger: [], variable: [],
    tag: [{ tagId: '1', name: 'GA4 lead', type: 'gaawe', firingTriggerId: ['2147479553'], parameter: [p('eventName', 'generate_lead'),
      { type: 'list', key: 'eventSettingsTable', list: [row('email', 'test@example.com'), row('page_type', 'shop')] }] }] } }), null, 'test');
  const r = qa.runLint(store.snapshots.get('import:test'), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: store.templates });
  const b = qa.detailBefunde(r.findings, 'tag', '1', true);
  const pii = b.felder.find((m) => m.eintraege.some((e) => e.finding.rule === 'ga4-pii'));
  assert.deepEqual([pii.feld, pii.typ, pii.suchtext], ['eventSettingsTable[email]', 'tabellenzeile', 'email']);
});
