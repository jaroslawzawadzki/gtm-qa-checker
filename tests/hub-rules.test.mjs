// Tests for the Hub alignment (2026-12-01). Run with `npm test` (tests/run.mjs builds tests/.build/qa.mjs first).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as qa from './.build/qa.mjs';

qa.setLang('en');
const beispiele = JSON.parse(readFileSync('src/hub/container-beispiele.json', 'utf8')).beispiele;
const stand = JSON.parse(readFileSync('src/hub/STAND.json', 'utf8'));

const BUILTIN = [['2147479553', 'pageview', 'All Pages'], ['2147479572', 'consentInit', 'Consent Initialization'], ['2147479573', 'init', 'Initialization']];
const bedingung = (f) => ({ op: f.type, negate: false, left: f.parameter?.[0]?.value ?? '', right: f.parameter?.[1]?.value ?? '' });
/** A container in Tag Manager API shape (as in the Hub examples) as the extension's snapshot. */
function snapshot(cv, { paramsComplete = true } = {}) {
  const snap = { key: 'import:test', label: 'test', tags: {}, triggers: {}, variables: {}, complete: true, updatedAt: 0 };
  for (const [id, type, name] of BUILTIN) snap.triggers[id] = { kind: 'trigger', id, name, type, parameters: [], paramsComplete: true, raw: null, filters: { filter: [], customEventFilter: [], autoEventFilter: [] } };
  for (const t of cv.trigger ?? []) snap.triggers[t.triggerId] = { kind: 'trigger', id: t.triggerId, name: t.name, type: t.type, parameters: [], paramsComplete: true, raw: null,
    filters: { filter: (t.filter ?? []).map(bedingung), customEventFilter: (t.customEventFilter ?? []).map(bedingung), autoEventFilter: [] } };
  for (const t of cv.tag ?? []) snap.tags[t.tagId] = { kind: 'tag', id: t.tagId, name: t.name, type: t.type, parameters: paramsComplete ? t.parameter ?? [] : [], paramsComplete, raw: null,
    firingTriggerIds: t.firingTriggerId ?? [], blockingTriggerIds: t.blockingTriggerId ?? [], paused: t.paused === true,
    consent: t.consentSettings ? { status: t.consentSettings.consentStatus, types: (t.consentSettings.consentType?.list ?? []).map((x) => x.value) } : undefined };
  (cv.variable ?? []).forEach((v, i) => { snap.variables[`v${i}`] = { kind: 'variable', id: `v${i}`, name: v.name, type: v.type, parameters: v.parameter ?? [], paramsComplete: true, raw: null }; });
  return snap;
}
/** Template names by tag type id, as the extension's store holds them (the Hub example carries them in customTemplate). */
const vorlagen = (cv) => new Map((cv.tag ?? []).map((t) => [t.type, qa.vorlagenName(cv, t)]).filter(([, name]) => name !== null));
const bsp = (id) => structuredClone(beispiele.find((b) => b.id === id).eingabe);
const lint = (snap, settings = {}) => qa.runLint(snap, { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false, ...settings });

test('same rule code as the Hub: the bundled copy gives every Hub example its expected result', () => {
  assert.ok(beispiele.length >= 39);
  for (const b of beispiele) {
    const r = qa.wendeAn(qa.regelNachSchluessel(b.regel), b.eingabe);
    assert.deepEqual([r.zustand, r.treffer.length], [b.soll, b.soll_treffer], b.id);
  }
});

test('rule state: bundled code, STAND.json and the list of rules agree', () => {
  assert.equal(qa.HUB_REGELSTAND, stand.regelstand);
  assert.equal(qa.HUB_REGELSTAND, qa.regelstand());
  assert.equal(qa.CONTAINER_REGELN.length, 9);
  assert.match(qa.HUB_REGELSTAND, /^container\.[a-z_]+@\d+(;container\.[a-z_]+@\d+){8}$/);
  assert.ok(qa.CONTAINER_REGELN.every((r) => r.name), 'every Hub rule has a display name');
});

test('through the extension snapshot: one-container Hub examples give the same result as in the Hub', () => {
  let geprueft = 0;
  for (const b of beispiele) {
    const { web, server } = b.eingabe;
    if (!web || server) continue; // two containers or server-only: see the next test
    const r = qa.runHubRules(snapshot(web), vorlagen(web)).find((x) => x.regel === b.regel);
    // Locally the partner container is unknown: where the Hub example says "no server container", the preview cannot know that.
    const soll = b.regel === 'container.kauf_doppelt_ohne_entdopplung' ? 'nicht_pruefbar' : b.soll;
    assert.deepEqual([r.zustand, r.treffer.length], [soll, soll === 'nicht_pruefbar' ? 0 : b.soll_treffer], b.id);
    geprueft++;
  }
  assert.ok(geprueft >= 12, `only ${geprueft} examples checked`);
});

test('not checkable instead of guessing: purchase de-duplication needs both containers', () => {
  const r = qa.runHubRules(snapshot(bsp('kauf-doppelt-falsch-ohne-event-id').web)).find((x) => x.regel === 'container.kauf_doppelt_ohne_entdopplung');
  assert.equal(r.zustand, 'nicht_pruefbar');
  const f = qa.hubFindings(snapshot(bsp('kauf-doppelt-falsch-ohne-event-id').web)).find((x) => x.rule === 'hub:container.kauf_doppelt_ohne_entdopplung');
  assert.equal(f.severity, 'info');
  assert.match(f.title, /not checkable/i);
});

test('not checkable instead of guessing: tags without loaded parameters', () => {
  const web = bsp('conversion-id-falsch-text').web;
  const voll = lint(snapshot(web));
  assert.equal(voll.allFindings.find((f) => f.rule === 'hub:container.conversion_id_text').entities.length, 2);
  const leer = lint(snapshot(web, { paramsComplete: false }));
  const hub = leer.allFindings.filter((f) => qa.isHubRule(f.rule));
  assert.equal(hub.length, 8);
  assert.ok(hub.every((f) => f.severity === 'info' && /not checkable/i.test(f.title)), 'all eight Hub rules that apply to a web container must say "not checkable" (the ninth is about server containers)');
  const nc = leer.allFindings.find((f) => f.rule === 'not-checkable');
  assert.deepEqual(nc.entities.map((e) => e.id).sort(), ['1', '2', '3']);
  assert.equal(leer.allFindings.filter((f) => f.severity !== 'info' && f.entities.some((e) => e.kind === 'tag') && !['tag-missing-trigger'].includes(f.rule)).length, 0, 'no rule may judge a tag it could not read');
});

test('Hub findings: suspicion only (never critical), entities by id, and no local "not an error"', () => {
  const snap = snapshot(bsp('conversion-id-falsch-text').web);
  const r = lint(snap);
  const f = r.allFindings.find((x) => x.rule === 'hub:container.conversion_id_text');
  assert.equal(f.severity, 'warning');
  assert.deepEqual(f.entities.map((e) => [e.kind, e.id]), [['tag', '1'], ['tag', '2']]);
  assert.equal(f.key, 'container.conversion_id_text@1');
  assert.ok(r.allFindings.filter((x) => qa.isHubRule(x.rule)).every((x) => x.severity !== 'critical'));
  const versteckt = qa.applySuppressions(r, [{ id: 's', rule: f.rule, findingKey: f.key, entities: f.entities.map((e) => `tag:${e.name}`), entityIds: ['tag:1', 'tag:2'], containerId: 'c1', title: '', createdAt: 0 }], 'c1');
  assert.ok(versteckt.findings.some((x) => x.rule === f.rule), 'a Hub finding must stay visible');
  assert.equal(versteckt.hidden.length, 0);
});

test('per tag type: a Google tag without additional consent is not an error; a banner tag is not a third-party tag', () => {
  const google = { tag: [{ tagId: '1', name: 'GA4', type: 'googtag', firingTriggerId: ['2147479553'], consentSettings: { consentStatus: 'notSet' }, parameter: [{ type: 'template', key: 'tagId', value: 'G-TEST000000' }] },
    { tagId: '2', name: 'Ads', type: 'awct', firingTriggerId: ['2147479553'], parameter: [{ type: 'template', key: 'conversionId', value: '123456789' }] }], trigger: [], variable: [] };
  const r = lint(snapshot(google));
  assert.equal(r.allFindings.some((f) => f.rule === 'hub:container.dritt_tag_ohne_einwilligung'), false);
  assert.ok(r.allFindings.filter((f) => /consent/.test(f.rule)).every((f) => f.severity === 'info'), 'consent findings on Google tags are info only');
  const mitVorlagen = (id) => { const web = bsp(id).web; return qa.runLint(snapshot(web), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: vorlagen(web) }); };
  const banner = mitVorlagen('dritt-tag-richtig-banner');
  assert.equal(banner.allFindings.some((f) => f.rule === 'hub:container.dritt_tag_ohne_einwilligung'), false);
  const overview = banner.allFindings.find((f) => f.rule === 'consent-overview');
  assert.ok(!overview || !overview.entities.some((e) => ['1', '2', '3'].includes(e.id)), 'banner tags are not part of the consent overview');
  // Narrower banner exemption (2026-12-01): firing on Consent Initialization alone does not make a banner tag.
  const nurInit = mitVorlagen('dritt-tag-falsch-nur-consent-init');
  assert.deepEqual(nurInit.allFindings.find((f) => f.rule === 'hub:container.dritt_tag_ohne_einwilligung').entities.map((e) => e.id), ['1', '2']);
  // The template tag on an own Consent Initialization trigger stays in the consent overview (Custom HTML without a known platform is never listed there).
  assert.ok(nurInit.allFindings.find((f) => f.rule === 'consent-overview').entities.some((e) => e.id === '2'), 'such a tag stays in the consent overview');
  // A tag on a banner event (cmpEvent): not checkable, no hit; the display name comes from the Hub.
  const ereignis = mitVorlagen('dritt-tag-nicht-pruefbar-banner-ereignis').allFindings.find((f) => f.rule === 'hub:container.dritt_tag_ohne_einwilligung');
  assert.equal(ereignis.severity, 'info');
  assert.match(ereignis.title, /Tag ohne Einwilligungs-Einstellung \(kein Google-Tag\)/);
  assert.ok(ereignis.details.every((d) => /live in drei Faellen messen/.test(d)));
  const pixel = lint(snapshot(bsp('dritt-tag-falsch-cmp-mit-pixel').web));
  assert.equal(pixel.allFindings.find((f) => f.rule === 'hub:container.dritt_tag_ohne_einwilligung').entities.length, 1);
});

test('consent exemption: by tag type id or template name, never by the tag name; FAST exempt by default, FAST behind consent is a warning', () => {
  assert.deepEqual(qa.DEFAULT_SETTINGS.consentExempt, ['FAST']);
  const cv = { tag: [{ tagId: '1', name: 'FAST - Purchase', type: 'cvt_PIXEL', firingTriggerId: ['2147479553'], consentSettings: { consentStatus: 'needed', consentType: { list: [{ value: 'ad_storage' }] } }, parameter: [] }], trigger: [], variable: [] };
  const exempt = (settings, templates) => qa.runLint(snapshot(cv), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false, ...settings }, { templates }).allFindings.some((f) => f.rule === 'consent-exempt-blocked');
  assert.equal(exempt({ consentExempt: ['FAST'] }, new Map([['cvt_PIXEL', 'Some Pixel']])), false, 'the tag NAME must not exempt a tag');
  assert.equal(exempt({ consentExempt: ['cvt_PIXEL'] }, new Map()), true, 'type id exempts');
  assert.equal(exempt({ consentExempt: ['FAST'] }, new Map([['cvt_PIXEL', 'FAST Conversion']])), true, 'template name exempts');
  assert.equal(exempt({ consentExempt: [] }, new Map([['cvt_PIXEL', 'FAST Conversion']])), false, 'an empty list exempts nothing');
  assert.equal(exempt({}, new Map([['cvt_PIXEL', 'FAST Conversion']])), true, 'FAST is exempt by default');
  assert.equal(exempt({}, new Map([['cvt_PIXEL', 'Breakfast Pixel']])), false, 'whole words only');
  const f = qa.runLint(snapshot(cv), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: new Map([['cvt_PIXEL', 'FAST Conversion']]) }).allFindings.find((x) => x.rule === 'consent-exempt-blocked');
  assert.equal(f.severity, 'warning', 'FAST behind consent is a setup error, not an info');
  // Without consent on the FAST tag there is nothing to report.
  const ohne = structuredClone(cv);
  delete ohne.tag[0].consentSettings;
  assert.equal(qa.runLint(snapshot(ohne), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: new Map([['cvt_PIXEL', 'FAST Conversion']]) }).allFindings.some((x) => x.rule === 'consent-exempt-blocked'), false);
});

test('FAST, Hub and extension say the same: no consent suspicion for FAST; FAST behind consent is a warning from both', () => {
  const run = (id) => { const web = bsp(id).web; return qa.runLint(snapshot(web), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: vorlagen(web) }).allFindings; };
  // FAST Script and FAST Conversion without consent settings: nothing about consent, from neither side.
  const ohne = run('dritt-tag-richtig-fast');
  assert.deepEqual(ohne.filter((f) => /dritt_tag|fast_hinter|consent-exempt/.test(f.rule)).map((f) => f.rule), []);
  assert.ok(!ohne.find((f) => f.rule === 'consent-overview')?.entities.length, 'FAST tags are not part of the consent overview');
  // FAST behind consent: the Hub rule and the extension rule both report it, both as a warning, on the same two tags.
  const hinter = run('fast-consent-falsch-needed');
  const hub = hinter.find((f) => f.rule === 'hub:container.fast_hinter_consent');
  const eigen = hinter.find((f) => f.rule === 'consent-exempt-blocked');
  assert.deepEqual([hub.severity, eigen.severity], ['warning', 'warning']);
  assert.deepEqual(hub.entities.map((e) => e.id).sort(), eigen.entities.map((e) => e.id).sort());
  assert.deepEqual(hub.entities.map((e) => e.id), ['1', '2']);
  assert.ok(hub.details.some((d) => /Entscheidung Daniel, 01\.12\.2026/.test(d)), 'the reason recorded at the Hub rule is shown');
  // FAST only in the tag name exempts nothing, on either side.
  const nurName = run('dritt-tag-falsch-fast-nur-im-tagnamen');
  assert.equal(nurName.find((f) => f.rule === 'hub:container.dritt_tag_ohne_einwilligung').entities.length, 2);
  assert.equal(nurName.some((f) => f.rule === 'consent-exempt-blocked' || f.rule === 'hub:container.fast_hinter_consent'), false);
  // Without template names the extension cannot know: the Hub rule says "not checkable", it does not guess from the tag name.
  const web = bsp('fast-consent-falsch-needed').web;
  const blind = qa.runHubRules(snapshot(web)).find((x) => x.regel === 'container.fast_hinter_consent');
  assert.equal(blind.zustand, 'nicht_pruefbar');
});

test('new Hub rules through the extension: test code in a paused tag, several purchase tags in the server on different clients', () => {
  const pausiert = qa.hubFindings(snapshot({ ...bsp('testcode-pausiert-falsch-server').server, tag: [...bsp('testcode-pausiert-falsch-server').server.tag, { tagId: '9', name: 'Server tag', type: 'sgtmgaaw', firingTriggerId: ['10'], parameter: [] }] }));
  const p = pausiert.find((f) => f.rule === 'hub:container.testcode_pausiert');
  assert.equal(p.severity, 'warning');
  assert.deepEqual(p.entities.map((e) => e.id), ['1']);
  assert.ok(p.details.some((d) => /Vor dem Einschalten entfernen\./.test(d)));
  assert.equal(pausiert.some((f) => f.rule === 'hub:container.testcode_live'), false, 'a paused tag is not "test code live"');
  const mehrfach = qa.hubFindings(snapshot(bsp('kauf-mehrfach-falsch-zwei-clients').server)).find((f) => f.rule === 'hub:container.kauf_mehrfach_im_server');
  assert.deepEqual(mehrfach.entities.map((e) => e.id), ['1', '2', '3']);
  assert.equal(qa.hubFindings(snapshot(bsp('kauf-mehrfach-richtig-ein-client').server)).some((f) => f.rule === 'hub:container.kauf_mehrfach_im_server'), false);
});

test('SST server address findings are warnings, never critical', () => {
  const tag = (id, url) => ({ tagId: id, name: `Google tag ${id}`, type: 'googtag', firingTriggerId: ['2147479553'], parameter: [{ type: 'template', key: 'tagId', value: `G-TEST00000${id}` },
    { type: 'list', key: 'configSettingsTable', list: [{ type: 'map', map: [{ key: 'parameter', value: 'server_container_url' }, { key: 'parameterValue', value: url }] }] }] });
  const cv = { tag: [tag('1', 'https://sst.example.test'), tag('2', 'https://ss.example.test')], trigger: [], variable: [] };
  const r = lint(snapshot(cv), { expectedServerContainerUrl: 'https://sst.example.test' });
  const sst = r.allFindings.filter((f) => ['sst-url-mismatch', 'sst-url-expected'].includes(f.rule));
  assert.deepEqual(sst.map((f) => f.rule).sort(), ['sst-url-expected', 'sst-url-mismatch']);
  assert.ok(sst.every((f) => f.severity === 'warning'));
});

test('purchase without transaction id: the trigger NAME does not count; unreadable = not checkable', () => {
  const ads = (triggerId) => ({ tagId: '1', name: 'Ads conversion', type: 'awct', firingTriggerId: [triggerId], parameter: [{ type: 'template', key: 'conversionId', value: '123456789' }, { type: 'template', key: 'conversionValue', value: '{{DLV - value}}' }] });
  const variable = [{ name: 'DLV - value', type: 'v', parameter: [{ key: 'name', value: 'ecommerce.value' }] }];
  const ce = (name, event) => ({ triggerId: '10', name, type: 'customEvent', customEventFilter: [{ type: 'equals', parameter: [{ key: 'arg0', value: '{{_event}}' }, { key: 'arg1', value: event }] }] });
  const found = (cv) => lint(snapshot(cv)).allFindings.filter((f) => f.rule === 'conversion-no-transaction-id').map((f) => f.severity);
  assert.deepEqual(found({ tag: [ads('10')], trigger: [ce('ce - something', 'purchase')], variable }), ['warning'], 'condition says purchase');
  assert.deepEqual(found({ tag: [ads('10')], trigger: [ce('ce - purchase', 'add_to_cart')], variable }), [], 'the name says purchase, the condition does not');
  const group = { triggerId: '10', name: 'Purchase group', type: 'triggerGroup' };
  assert.deepEqual(found({ tag: [ads('10')], trigger: [group], variable }), ['info'], 'no readable condition: not checkable, not a guess from the name');
  assert.deepEqual(found({ tag: [ads('99')], trigger: [], variable }), ['info'], 'missing trigger: not checkable');
  const ga4 = { tagId: '1', name: 'GA4 event', type: 'gaawe', firingTriggerId: ['10'], parameter: [{ type: 'template', key: 'eventName', value: 'purchase' },
    { type: 'list', key: 'eventSettingsTable', list: [{ type: 'map', map: [{ key: 'parameter', value: 'value' }, { key: 'parameterValue', value: '{{DLV - value}}' }] }] }] };
  assert.deepEqual(found({ tag: [ga4], trigger: [group], variable }), ['warning'], 'the event name in the tag settles it');
});

test('ids instead of names: a broken reference belongs to the entity that holds it, not to a namesake', () => {
  const cv = { tag: [{ tagId: '1', name: 'Shared name', type: 'html', firingTriggerId: ['2147479553'], parameter: [{ type: 'template', key: 'html', value: '<script>var a = {{Gone}};</script>' }] }],
    trigger: [], variable: [{ name: 'Shared name', type: 'c', parameter: [{ key: 'value', value: 'x' }] }] };
  const f = lint(snapshot(cv)).allFindings.find((x) => x.rule === 'missing-reference');
  assert.deepEqual(f.entities.map((e) => `${e.kind}:${e.id}`), ['tag:1']);
});

test('ids instead of names: a container exception follows the id (rename keeps it, a namesake is not covered)', () => {
  const cv = (name1, name2) => ({ tag: [{ tagId: '1', name: name1, type: 'html', paused: true, firingTriggerId: ['2147479553'], parameter: [] }, { tagId: '2', name: name2, type: 'html', paused: true, firingTriggerId: ['2147479553'], parameter: [] }], trigger: [], variable: [] });
  const paused = (r) => r.findings.find((f) => f.rule === 'tag-paused')?.entities.map((e) => e.id) ?? [];
  const s = { id: 's', rule: 'tag-paused', findingKey: 'tag-paused', entities: ['tag:Old'], entityIds: ['tag:1'], containerId: 'c1', title: '', createdAt: 0 };
  assert.deepEqual(paused(qa.applySuppressions(lint(snapshot(cv('Old', 'Other'))), [s], 'c1')), ['2']);
  assert.deepEqual(paused(qa.applySuppressions(lint(snapshot(cv('Renamed', 'Other'))), [s], 'c1')), ['2'], 'renaming the tag keeps the exception');
  assert.deepEqual(paused(qa.applySuppressions(lint(snapshot(cv('Renamed', 'Old'))), [s], 'c1')), ['2'], 'another tag taking the old name is not covered');
  // Exceptions for all containers, and lists stored before ids existed, still match by name.
  const alt = { ...s, entityIds: undefined };
  assert.deepEqual(paused(qa.applySuppressions(lint(snapshot(cv('Old', 'Other'))), [alt], 'c1')), ['2']);
  const alle = { ...s, containerId: undefined };
  assert.deepEqual(paused(qa.applySuppressions(lint(snapshot(cv('Old', 'Other'))), [alle], 'c2')), ['2']);
});

test('GA4 personal data: whole name parts, flags are not personal data', () => {
  for (const n of ['email', 'user_email', 'e_mail', 'customerPhone', 'billing_address', 'telefon']) assert.equal(qa.isPiiParameterName(n), true, n);
  for (const n of ['email_opt_in', 'has_email', 'email_hash', 'address_type', 'mailbox_count', 'headphones', 'emailer']) assert.equal(qa.isPiiParameterName(n), false, n);
  const cv = (name, value) => ({ tag: [{ tagId: '1', name: 'GA4 event', type: 'gaawe', firingTriggerId: ['2147479553'], parameter: [{ type: 'template', key: 'eventName', value: 'sign_up' },
    { type: 'list', key: 'eventSettingsTable', list: [{ type: 'map', map: [{ key: 'parameter', value: name }, { key: 'parameterValue', value }] }] }] }], trigger: [], variable: [] });
  const pii = (name, value) => lint(snapshot(cv(name, value))).allFindings.some((f) => f.rule === 'ga4-pii');
  assert.equal(pii('user_email', '{{dlv - email}}'), true);
  assert.equal(pii('email_opt_in', '{{dlv - optin}}'), false);
  assert.equal(pii('email', 'true'), false);
});
