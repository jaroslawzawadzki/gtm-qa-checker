// False alarms found in the field check of 2026-12-01, each as an example with its counter-example.
// The input goes through the extension's REAL adapter and store (export format), not through hand-built snapshots:
// a test that sets the fields itself cannot notice that the adapter drops something.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as qa from './.build/qa.mjs';

qa.setLang('en');

/** A container version in the public Tag Manager format, loaded the way the extension loads an export file. */
function load(version, { settings = {} } = {}) {
  const store = new qa.GtmStore();
  store.ingest(qa.extractEntities({ exportFormatVersion: 2, containerVersion: { containerVersionId: '7', ...version } }), null, 'test');
  const snap = store.snapshots.get('import:test');
  return { store, snap, lint: (s = snap) => qa.runLint(s, { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false, ...settings }, { templates: store.templates }) };
}
const p = (key, value) => ({ type: 'template', key, value });
/** Form of the real case: a template tag reading two built-in variables that an old fixed list did not know. */
const mitEingebauten = (builtInVariable) => ({
  tag: [{ tagId: '1', name: 'Session recording', type: 'cvt_AAAAA', firingTriggerId: ['2147479553'], parameter: [p('sessionId', '{{Analytics Session ID}}'), p('userId', '{{Analytics Client ID}}'), p('page', '{{Page URL}}')] }],
  trigger: [], variable: [], builtInVariable,
});
const EINGEBAUT = [{ type: 'analyticsClientId', name: 'Analytics Client ID' }, { type: 'analyticsSessionId', name: 'Analytics Session ID' }, { type: 'pageUrl', name: 'Page URL' }];
const refs = (r) => r.allFindings.filter((f) => f.rule === 'missing-reference');

test('built-in variables come from the container data: enabled built-ins are known, whatever their name', () => {
  const { snap, lint } = load(mitEingebauten(EINGEBAUT));
  assert.deepEqual(Object.keys(snap.builtIns).sort(), ['Analytics Client ID', 'Analytics Session ID', 'Page URL']);
  assert.deepEqual(refs(lint()), [], 'no finding for built-in variables that are enabled in the container');
  // A built-in the extension has never heard of is known as soon as the container lists it.
  const neu = load({ ...mitEingebauten([...EINGEBAUT, { type: 'somethingNew', name: 'Brand New Built-in' }]), variable: [{ variableId: '5', name: 'c', type: 'c', parameter: [p('value', '{{Brand New Built-in}}')] }] });
  assert.deepEqual(refs(neu.lint()), []);
});

test('counter-example: a built-in that the container does NOT list is not known just because its name is familiar', () => {
  // Published version (import), "Page URL" not enabled: GTM would not have published that. Not checkable, never a finding.
  const r = refs(load(mitEingebauten(EINGEBAUT.slice(0, 2))).lint());
  assert.deepEqual(r.map((f) => [f.key, f.severity]), [['Page URL', 'info']]);
  assert.match(r[0].title, /not checkable/i);
});

test('unknown name: not checkable when the built-in list was not loaded, a warning only in a completely loaded workspace, never critical', () => {
  const { snap, lint } = load(mitEingebauten(EINGEBAUT.slice(0, 2)));
  // Built-in list not loaded at all (e.g. only single entities captured).
  const ohneListe = refs(lint({ ...snap, builtIns: undefined }));
  assert.deepEqual(ohneListe.map((f) => f.severity), ['info', 'info', 'info']);
  assert.ok(ohneListe.every((f) => /not checkable/i.test(f.title)));
  // Workspace, completely loaded, built-in list there: the one name that is really absent is a warning.
  const entwurf = refs(lint({ ...snap, key: 'workspace:3' }));
  assert.deepEqual(entwurf.map((f) => [f.key, f.severity]), [['Page URL', 'warning']]);
  // Same workspace, entities not completely loaded: not checkable.
  assert.deepEqual(refs(lint({ ...snap, key: 'workspace:3', complete: false })).map((f) => f.severity), ['info']);
});

test('nothing is critical without a rule released in the Hub, whatever a rule itself says', () => {
  // The list of released rules comes from the Hub at runtime (see tests/hub-marks.test.mjs). Without it: empty.
  // A conversion value that is fixed text: the data-type rule calls this critical.
  const { lint } = load({ tag: [{ tagId: '1', name: 'Ads purchase', type: 'awct', firingTriggerId: ['10'], parameter: [p('conversionId', '123456789'), p('conversionValue', 'abc'), p('orderId', '{{DLV - id}}')] }],
    trigger: [{ triggerId: '10', name: 'ce - purchase', type: 'customEvent', customEventFilter: [{ type: 'equals', parameter: [p('arg0', '{{_event}}'), p('arg1', 'purchase')] }] }],
    variable: [{ variableId: '3', name: 'DLV - id', type: 'v', parameter: [p('name', 'ecommerce.transaction_id')] }], builtInVariable: [] });
  const r = lint();
  const wert = r.allFindings.find((f) => f.rule === 'data-type');
  assert.equal(wert.severity, 'warning', 'the finding is still there, as a warning');
  assert.deepEqual(r.allFindings.filter((f) => f.severity === 'critical'), []);
});

test('built-in triggers: a tag on All Pages has a trigger, also in the export format (which does not list built-in triggers)', () => {
  const { snap, lint } = load({ tag: [{ tagId: '1', name: 'Ads conversion', type: 'awct', firingTriggerId: ['2147479553'], parameter: [p('conversionId', '123456789')] },
    { tagId: '2', name: 'Early tag', type: 'html', firingTriggerId: ['2147479572'], blockingTriggerId: ['2147479999'], parameter: [p('html', '<script></script>')] }], trigger: [], variable: [], builtInVariable: [] });
  const r = lint();
  assert.equal(r.allFindings.some((f) => f.rule === 'tag-missing-trigger'), false);
  assert.ok(r.allFindings.some((f) => f.rule === 'conversion-all-pages'), 'and the built-in trigger keeps its type: the conversion on All Pages is seen');
  // Even when the built-in triggers were not loaded at all (ids in GTM's reserved range), they are not "missing".
  assert.equal(lint({ ...snap, triggers: {} }).allFindings.some((f) => f.rule === 'tag-missing-trigger'), false);
});

test('counter-example: a trigger that is really absent is not checkable in a published version, a warning in a complete workspace', () => {
  const { snap, lint } = load({ tag: [{ tagId: '1', name: 'Tag', type: 'html', firingTriggerId: ['77'], parameter: [p('html', '<script></script>')] }], trigger: [], variable: [], builtInVariable: [] });
  assert.deepEqual(lint().allFindings.filter((f) => f.rule === 'tag-missing-trigger').map((f) => f.severity), ['info']);
  assert.deepEqual(lint({ ...snap, key: 'workspace:3' }).allFindings.filter((f) => f.rule === 'tag-missing-trigger').map((f) => f.severity), ['warning']);
});

test('tag sequencing: a tag without a trigger that another tag runs as its setup tag is not "without trigger"', () => {
  const tags = (setupTag) => ({ tag: [{ tagId: '1', name: 'Activate', type: 'html', parameter: [p('html', '<script></script>')] },
    { tagId: '2', name: 'Main', type: 'html', firingTriggerId: ['2147479553'], parameter: [p('html', '<script></script>')], ...(setupTag ? { setupTag: [{ tagName: 'Activate' }] } : {}) }], trigger: [], variable: [], builtInVariable: [] });
  const ohne = (v) => load(v).lint().allFindings.find((f) => f.rule === 'tag-no-trigger')?.entities.map((e) => e.id) ?? [];
  assert.deepEqual(ohne(tags(true)), []);
  assert.deepEqual(ohne(tags(false)), ['1'], 'counter-example: without the sequencing the tag is reported');
});

test('template names come from the export: FAST is recognised in an imported container', () => {
  const fast = (name) => ({ tag: [{ tagId: '1', name: 'Script', type: 'cvt_FFFFF', firingTriggerId: ['2147479553'], parameter: [] }], trigger: [], variable: [], builtInVariable: [],
    customTemplate: [{ templateId: '6', name, galleryReference: { galleryTemplateId: 'FFFFF' } }] });
  const hit = (v) => load(v).lint().allFindings.some((f) => f.rule === 'hub:container.dritt_tag_ohne_einwilligung' && f.severity === 'warning');
  assert.equal(hit(fast('FAST Script')), false);
  assert.equal(hit(fast('Some Pixel')), true, 'counter-example: another template is reported');
});

test('a Hub rule about web containers says nothing on a server container', () => {
  const { lint } = load({ tag: [{ tagId: '1', name: 'GA4', type: 'sgtmgaaw', firingTriggerId: ['10'], parameter: [] }], trigger: [{ triggerId: '10', name: 'all', type: 'always' }], variable: [], builtInVariable: [] });
  const hub = lint().allFindings.filter((f) => qa.isHubRule(f.rule)).map((f) => f.rule);
  assert.deepEqual(hub.filter((x) => /dritt_tag|kundendaten|consent_standard|fast_hinter/.test(x)), []);
  // Counter-example: a web container still gets "not checkable" where a rule could not decide.
  const web = load({ tag: [{ tagId: '1', name: 'Pixel', type: 'cvt_HHHHH', firingTriggerId: ['40'], parameter: [] }],
    trigger: [{ triggerId: '40', name: 'event', type: 'customEvent', customEventFilter: [{ type: 'equals', parameter: [p('arg0', '{{_event}}'), p('arg1', 'cmpEvent')] }] }], variable: [], builtInVariable: [] });
  assert.ok(web.lint().allFindings.some((f) => f.rule === 'hub:container.dritt_tag_ohne_einwilligung' && f.severity === 'info'));
});
