// Findings in GTM's detail view of one element (2026-12-11): which element is open, its findings and counts, which
// fields get a dot (class <type>--<key>, measured types only, exactly one visible match), and what a popover says.
// Pure logic from src/content/detailView.ts. Run with `npm test`.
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
  finding({ rule: 'data-type', severity: 'critical', entities: [T1, T2], stellen: [stelle(T1, 'eventName'), stelle(T2, 'measurementIdOverride')] }),
  finding({ rule: 'ga4-event-format', severity: 'warning', entities: [T1], stellen: [stelle(T1, 'eventName'), stelle(T1, 'eventSettingsTable[currency]')] }),
  finding({ rule: 'tag-no-trigger', severity: 'warning', entities: [T1] }),
  finding({ rule: 'naming-taxonomy', severity: 'warning', entities: [T1, T2], fixes: [{ entity: T2, suggestion: 'GA4 - other event', reason: 'r2' }, { entity: T1, suggestion: 'GA4 - sign_up event', reason: 'r1' }] }),
  finding({ rule: 'consent-overview', severity: 'info', entities: [T1] }),
  finding({ rule: 'ga4-event-typo', severity: 'warning', entities: [T2], stellen: [stelle(T2, 'eventName')] }),
];

/** A stand-in for a DOM element: laid out or not, ng-hide on it or an ancestor or not. */
const el = (laidOut, ngHide = false) => ({ offsetParent: laidOut ? {} : null, closest: (sel) => (sel === '.ng-hide' && ngHide ? {} : null) });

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

test('open element: opened from a list (address stays on the list) it is found by the name in the view', () => {
  // Cowork test in real GTM, 2026-12-11: GA4 tag, Custom HTML tag, Bing tag opened from the tag list, hash unchanged.
  const base = '#/container/accounts/1/containers/2/workspaces/5';
  const ent = (id, name) => ({ id, name, type: 'x', parameters: [], paramsComplete: true });
  const snap = {
    tags: { 1: ent('1', 'GA4 - sign_up'), 2: ent('2', 'cHTML - Bing  UET'), 3: ent('3', 'Same') },
    triggers: { 7: ent('7', 'Same'), 8: ent('8', 'ce - sign_up') },
    variables: { 9: ent('9', 'Twice'), 10: ent('10', 'Twice') },
  };
  // list address, name in the sheet: the tag with that name (whitespace as GTM renders it)
  assert.deepEqual(qa.offenesElement(`${base}/tags`, '  GA4 - sign_up\n', snap), { kind: 'tag', id: '1' });
  assert.deepEqual(qa.offenesElement(`${base}/tags`, 'cHTML - Bing UET', snap), { kind: 'tag', id: '2' });
  // the list narrows the kind: "Same" is a tag and a trigger
  assert.deepEqual(qa.offenesElement(`${base}/triggers`, 'Same', snap), { kind: 'trigger', id: '7' });
  // no list in the address (overview): a name of two kinds is ambiguous, nothing shown
  assert.equal(qa.offenesElement(base, 'Same', snap), null);
  assert.deepEqual(qa.offenesElement(base, 'ce - sign_up', snap), { kind: 'trigger', id: '8' });
  // two elements of one kind with the same name, unknown name, no name, no data: nothing
  assert.equal(qa.offenesElement(`${base}/variables`, 'Twice', snap), null);
  assert.equal(qa.offenesElement(`${base}/tags`, 'Untitled Tag', snap), null);
  assert.equal(qa.offenesElement(`${base}/tags`, null, snap), null);
  assert.equal(qa.offenesElement(`${base}/tags`, 'GA4 - sign_up', null), null);
  // the address names the element: it wins when the name fits or is not known
  assert.deepEqual(qa.offenesElement(`${base}/tags/1`, 'GA4 - sign_up', snap), { kind: 'tag', id: '1' });
  assert.deepEqual(qa.offenesElement(`${base}/tags/1`, null, snap), { kind: 'tag', id: '1' });
  assert.deepEqual(qa.offenesElement(`${base}/tags/44`, 'New name', snap), { kind: 'tag', id: '44' });
  // the address names another element than the open view: the view counts, never the findings of the wrong element
  assert.deepEqual(qa.offenesElement(`${base}/tags/1`, 'cHTML - Bing UET', snap), { kind: 'tag', id: '2' });
  assert.equal(qa.offenesElement(`${base}/tags/1`, 'Untitled Tag', snap), null);
});

test('summary: only the open element, counted per colour like the list markers (naming blue, overviews out)', () => {
  const b = qa.detailBefunde(FINDINGS, 'tag', '1', true, 'gaawe');
  assert.equal(b.name, 'GA4 - sign_up');
  assert.deepEqual(b.eintraege.map((e) => e.finding.rule), ['ga4-pii', 'data-type', 'ga4-event-format', 'tag-no-trigger', 'naming-taxonomy']);
  assert.deepEqual(b.counts, { critical: 1, warning: 3, info: 1 });
  assert.equal(b.eintraege.find((e) => e.finding.rule === 'naming-taxonomy').severity, 'info');
  // Naming hidden in Settings: gone here too.
  assert.deepEqual(qa.detailBefunde(FINDINGS, 'tag', '1', false, 'gaawe').counts, { critical: 1, warning: 3, info: 0 });
  // Same id, other kind: nothing. An element without findings: null (no summary at all).
  assert.equal(qa.detailBefunde(FINDINGS, 'variable', '1', true, 'v'), null);
  assert.equal(qa.detailBefunde(FINDINGS, 'tag', '99', true, 'gaawe'), null);
});

test('fields: only places on the open element, one mark per field, the class only for a plain key of a measured type', () => {
  const b = qa.detailBefunde(FINDINGS, 'tag', '1', true, 'gaawe');
  assert.deepEqual(b.felder.map((m) => [m.feld, m.klasse, m.eintraege.map((e) => e.finding.rule).join('+')]), [
    ['eventSettingsTable[user_email]', null, 'ga4-pii'],
    ['eventName', 'gaawe--eventName', 'data-type+ga4-event-format'],
    ['eventSettingsTable[currency]', null, 'ga4-event-format'],
  ]);
  assert.equal(qa.schlimmste(b.felder[1].eintraege), 'critical');
  // The other tag's places are not on this element.
  const other = qa.detailBefunde(FINDINGS, 'tag', '2', true, 'gaawe');
  assert.deepEqual(other.felder.map((m) => m.klasse), ['gaawe--measurementIdOverride', 'gaawe--eventName']);
  // Unknown template type: the fields stay, but none has a class (summary only).
  assert.deepEqual(qa.detailBefunde(FINDINGS, 'tag', '1', true, '').felder.map((m) => m.klasse), [null, null, null]);
  // A place with an empty field (the element as a whole) is no field.
  const whole = qa.detailBefunde([finding({ rule: 'x', severity: 'warning', entities: [T1], stellen: [stelle(T1, '')] })], 'tag', '1', true, 'gaawe');
  assert.deepEqual(whole.felder, []);
  assert.equal(whole.counts.warning, 1);
});

test('class: measured types gaawe and v only; table rows, nested paths and unknown types get none', () => {
  assert.deepEqual([...qa.GEMESSENE_TYPEN].sort(), ['gaawe', 'v']);
  assert.equal(qa.feldKlasse('gaawe', 'eventName'), 'gaawe--eventName');
  assert.equal(qa.feldKlasse('gaawe', 'measurementIdOverride'), 'gaawe--measurementIdOverride');
  assert.equal(qa.feldKlasse('v', 'name'), 'v--name');
  // Table rows: the read view of the rows is not measured, so no dot on a row and none on the table.
  for (const f of ['eventSettingsTable[email]', 'userProperties[phone]', 'eventParameters[x]', 'custom_data[value]']) assert.equal(qa.feldKlasse('gaawe', f), null, f);
  assert.equal(qa.feldKlasse('gaawe', 'a.b'), null);
  assert.equal(qa.feldKlasse('gaawe', 'Client Name'), null);
  // Template types that were not measured.
  for (const typ of ['awct', 'googtag', 'html', 'cvt_123_45', 'customEvent', '']) assert.equal(qa.feldKlasse(typ, 'eventName'), null, typ);
});

test('template type from the container data: tags and variables; triggers and unknown elements have none', () => {
  const snap = { tags: { 1: { type: 'gaawe' } }, variables: { 5: { type: 'v' } } };
  assert.equal(qa.vorlagenTyp(snap, 'tag', '1'), 'gaawe');
  assert.equal(qa.vorlagenTyp(snap, 'variable', '5'), 'v');
  assert.equal(qa.vorlagenTyp(snap, 'tag', '9'), '');
  assert.equal(qa.vorlagenTyp(snap, 'trigger', '1'), '');
  assert.equal(qa.vorlagenTyp(null, 'tag', '1'), '');
});

test('dot: exactly one visible match; none, two, not laid out or under ng-hide = no dot', () => {
  const ok = el(true);
  assert.equal(qa.istSichtbar(ok), true);
  assert.equal(qa.istSichtbar(el(false)), false);
  assert.equal(qa.istSichtbar(el(true, true)), false);
  assert.equal(qa.feldZiel([ok]), ok);
  assert.equal(qa.feldZiel([]), null);
  assert.equal(qa.feldZiel([ok, el(true)]), null);
  assert.equal(qa.feldZiel([el(false)]), null);
  assert.equal(qa.feldZiel([el(true, true)]), null);
});

test('popover: what the problem is; How to fix only with the rule\'s own fix for this element, never another one', () => {
  const b = qa.detailBefunde(FINDINGS, 'tag', '1', true, 'gaawe');
  const pii = qa.eintragText(b.eintraege[0]);
  assert.deepEqual(pii, { problem: 'ga4-pii title', meldung: 'ga4-pii message', fix: null });
  const naming = qa.eintragText(b.eintraege.find((e) => e.finding.rule === 'naming-taxonomy'));
  assert.equal(naming.fix, 'GA4 - sign_up event');
  // Fix only for another element, or an empty suggestion: no fix.
  assert.equal(qa.eigenerFix({ fixes: [{ entity: T2, suggestion: 'x', reason: '' }] }, 'tag', '1'), null);
  assert.equal(qa.eigenerFix({ fixes: [{ entity: T1, suggestion: '  ', reason: '' }] }, 'tag', '1'), null);
  assert.equal(qa.eigenerFix({}, 'tag', '1'), null);
});

test('real linter: the event name finding gets gaawe--eventName, a personal-data table row gets no class', () => {
  // Template type from the container data, through the real adapter and store.
  const p = (key, value) => ({ type: 'template', key, value });
  const row = (name, value) => ({ type: 'map', map: [p('parameter', name), p('parameterValue', value)] });
  const store = new qa.GtmStore();
  store.ingest(qa.extractEntities({ exportFormatVersion: 2, containerVersion: { containerVersionId: '7', builtInVariable: [], trigger: [], variable: [],
    tag: [{ tagId: '1', name: 'GA4 lead', type: 'gaawe', firingTriggerId: ['2147479553'], parameter: [p('eventName', 'Generate Lead'),
      { type: 'list', key: 'eventSettingsTable', list: [row('email', 'test@example.com'), row('page_type', 'shop')] }] }] } }), null, 'test');
  const snap = store.snapshots.get('import:test');
  const r = qa.runLint(snap, { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: store.templates });
  const b = qa.detailBefunde(r.findings, 'tag', '1', true, qa.vorlagenTyp(snap, 'tag', '1'));
  const of = (rule) => b.felder.find((m) => m.eintraege.some((e) => e.finding.rule === rule));
  assert.deepEqual([of('ga4-pii').feld, of('ga4-pii').klasse], ['eventSettingsTable[email]', null]);
  // 'Generate Lead' is close to generate_lead: the event name rule reports it as a typo, on the field eventName.
  assert.deepEqual([of('ga4-event-typo').feld, of('ga4-event-typo').klasse], ['eventName', 'gaawe--eventName']);
});
