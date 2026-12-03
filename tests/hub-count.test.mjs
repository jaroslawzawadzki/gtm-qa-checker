// Counts to the Hub after a full QA run (2026-12-03): per rule only the number of elements in the findings, with the
// container id, a new run id, the rule state and the extension version. The Hub side (agenten_geraet_befunde_zaehlen,
// migration database/2026-12-03d in the Hub repository) is tested there. Here: which pairs the extension builds, when
// it sends nothing, and how the general outbox (markings and counts) behaves.
//
// Counter-checks: `node tests/run.mjs --mutation-<name>` bundles the sources with one deliberate fault and runs this
// file against it; it must fail. `npm run test:gegenproben` runs all of them (tests/gegenproben.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);
qa.setLang('en');

const finding = (rule, n, from = 1, key = rule) => ({ rule, key, severity: 'warning', title: rule, message: '', details: [], entities: Array.from({ length: n }, (_, i) => ({ kind: 'tag', id: String(from + i), name: `Tag ${from + i}` })) });
const full = (findings) => ({ allFindings: findings, limitedTo: undefined });
const DETAILS = { regelstand: 'container.x@1', extensionVersion: '0.5.0' };

/** A Hub stand-in behind the real device transport: records what arrives, can be offline or say "counting off". */
function hub({ password = 'pw-1' } = {}) {
  const state = { online: true, countOff: false, calls: [], counts: [], marks: [], password };
  const raw = {
    async rpc(name, args) {
      if (!state.online) throw new qa.HubError('no connection', 0);
      state.calls.push(name);
      if (name === 'agenten_geraet_befunde_zaehlen') {
        if (state.countOff) throw new qa.HubError('Zaehlung ist ausgeschaltet (Festlegung extension_zaehlung)', 400, '55000');
        state.counts.push(args);
        return { angenommen: args.p_zaehlung.length, schon_da: 0 };
      }
      if (name === 'agenten_geraet_markierung_melden') {
        state.marks.push(args);
        return { neu: true };
      }
      throw new Error(`unexpected call ${name}`);
    },
  };
  return { state, transport: qa.deviceTransport(raw, async () => state.password) };
}
function ext(h, { enabled = true, linked = true, mem = new Map() } = {}) {
  let n = 0;
  const sync = new qa.HubSync({
    enabled: () => enabled,
    linked: () => linked,
    transport: h.transport,
    store: { get: async (k) => mem.get(k), set: async (k, v) => void mem.set(k, v) },
    now: () => 1764700000000 + n,
    random: () => `r${n++}abcdef`,
    uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  });
  return { sync, mem };
}

test('pairs: two findings of the same rule add up, a finding counts its elements (at least 1), Hub rules keep container.*', async () => {
  const pairs = qa.befundZaehlung([finding('hub:container.conversion_id_text', 2), finding('tag-paused', 3), finding('tag-paused', 1, 10), finding('data-type', 0)]);
  assert.deepEqual(pairs, [
    { regel: 'container.conversion_id_text', anzahl: 2 },
    { regel: 'extension.data-type', anzahl: 1 },
    { regel: 'extension.tag-paused', anzahl: 4 },
  ]);
  assert.deepEqual([qa.regelSchluessel('hub:container.conversion_id_text'), qa.regelSchluessel('tag-paused')], ['container.conversion_id_text', 'extension.tag-paused'], 'the keys are the Hub keys (regelSchluessel)');
});

test('pairs: per rule by element without duplicates; a rule split per field counts the tag once (2026-12-03)', async () => {
  // ga4-pii: three fields of tag 1 and one of tag 2 are four findings, but two elements.
  const pii = [finding('ga4-pii', 1, 1, '1|a'), finding('ga4-pii', 1, 1, '1|b'), finding('ga4-pii', 1, 1, '1|c'), finding('ga4-pii', 1, 2, '2|a')];
  assert.deepEqual(qa.befundZaehlung(pii), [{ regel: 'extension.ga4-pii', anzahl: 2 }]);
  // Overlapping elements of two findings of one rule count once; the same element under two rules counts in each.
  assert.deepEqual(qa.befundZaehlung([finding('tag-paused', 3), finding('tag-paused', 2), finding('unused-triggers', 2)]), [
    { regel: 'extension.tag-paused', anzahl: 3 },
    { regel: 'extension.unused-triggers', anzahl: 2 },
  ]);
  // Findings without elements: each finding (by key) is one.
  assert.deepEqual(qa.befundZaehlung([finding('data-type', 0, 1, 'x'), finding('data-type', 0, 1, 'y')]), [{ regel: 'extension.data-type', anzahl: 2 }]);
});

test('pairs from a real lint: split rules count tags, not fields', async () => {
  const store = new qa.GtmStore();
  const p = (key, value) => ({ type: 'template', key, value });
  const row = (name, value) => ({ type: 'map', map: [p('parameter', name), p('parameterValue', value)] });
  store.ingest(qa.extractEntities({ exportFormatVersion: 2, containerVersion: { containerVersionId: '7', builtInVariable: [], trigger: [], variable: [],
    tag: [{ tagId: '1', name: 'GA4 lead', type: 'gaawe', firingTriggerId: ['2147479553'], parameter: [p('eventName', 'generate_lead'), { type: 'list', key: 'eventSettingsTable', list: [row('email', '{{DLV - email}}'), row('phone', '{{DLV - phone}}')] }] }] } }), null, 'test');
  const result = qa.runLint(store.snapshots.get('import:test'), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: store.templates });
  assert.equal(result.allFindings.filter((f) => f.rule === 'ga4-pii').length, 2, 'two findings, one per field');
  assert.deepEqual(qa.befundZaehlung(result.allFindings).find((x) => x.regel === 'extension.ga4-pii'), { regel: 'extension.ga4-pii', anzahl: 1 });
});

test('pairs from a real lint: the Hub rule hit of a Hub example arrives as container.* with its number of tags', async () => {
  const beispiele = JSON.parse(readFileSync('src/hub/container-beispiele.json', 'utf8')).beispiele;
  const v = structuredClone(beispiele.find((b) => b.id === 'conversion-id-falsch-text').eingabe.web);
  const store = new qa.GtmStore();
  store.ingest(qa.extractEntities({ exportFormatVersion: 2, containerVersion: { containerVersionId: '7', ...v, variable: (v.variable ?? []).map((x, i) => ({ variableId: String(100 + i), ...x })), builtInVariable: [] } }), null, 'test');
  const result = qa.runLint(store.snapshots.get('import:test'), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: store.templates });
  const pairs = qa.befundZaehlung(result.allFindings);
  assert.deepEqual(pairs.find((p) => p.regel === 'container.conversion_id_text'), { regel: 'container.conversion_id_text', anzahl: 2 });
  assert.ok(pairs.every((p) => /^(container|extension)\./.test(p.regel) && Number.isInteger(p.anzahl) && p.anzahl >= 1));
});

test('the count goes to agenten_geraet_befunde_zaehlen in exactly the agreed form, with a new run id per run', async () => {
  const h = hub();
  const { sync } = ext(h);
  const r = await sync.zaehlen({ container: 'GTM-TESTAA', result: full([finding('tag-paused', 2), finding('tag-paused', 1, 3)]), ...DETAILS });
  assert.deepEqual([r.queued, r.sent], [true, true]);
  assert.deepEqual(h.state.calls, ['agenten_geraet_befunde_zaehlen']);
  const c = h.state.counts[0];
  assert.deepEqual(Object.keys(c).sort(), ['p_container', 'p_details', 'p_kennwort', 'p_lauf_id', 'p_zaehlung']);
  assert.deepEqual([c.p_kennwort, c.p_container, c.p_zaehlung, c.p_details], ['pw-1', 'GTM-TESTAA', [{ regel: 'extension.tag-paused', anzahl: 3 }], { regelstand: 'container.x@1', extension_version: '0.5.0', modus: 'voll' }]);
  assert.match(c.p_lauf_id, /^[0-9a-f-]{36}$/);
  assert.ok(!JSON.stringify(c).includes('Tag 1'), 'no element names leave the extension');
  await sync.zaehlen({ container: 'GTM-TESTAA', result: full([finding('tag-paused', 1)]), ...DETAILS });
  assert.notEqual(h.state.counts[1].p_lauf_id, c.p_lauf_id, 'every run has its own run id');
});

test('nothing is sent or queued without the hubSync switch, without a link, or for a run limited to changed elements', async () => {
  const h = hub();
  const findings = [finding('tag-paused', 1)];
  const off = ext(h, { enabled: false });
  const unlinked = ext(h, { linked: false });
  const on = ext(h);
  assert.equal((await off.sync.zaehlen({ container: 'GTM-TESTAA', result: full(findings), ...DETAILS })).queued, false);
  assert.equal((await unlinked.sync.zaehlen({ container: 'GTM-TESTAA', result: full(findings), ...DETAILS })).queued, false);
  assert.equal((await on.sync.zaehlen({ container: 'GTM-TESTAA', result: { allFindings: findings, limitedTo: 3 }, ...DETAILS })).queued, false);
  assert.equal((await on.sync.zaehlen({ container: 'GTM-TESTAA', result: { allFindings: findings, limitedTo: 0 }, ...DETAILS })).queued, false, 'also when nothing changed');
  assert.equal((await on.sync.zaehlen({ container: undefined, result: full(findings), ...DETAILS })).queued, false);
  assert.deepEqual([h.state.calls.length, off.mem.size, unlinked.mem.size, (await on.sync.outbox()).length], [0, 0, 0, 0]);
});

test('outbox: entries written by 0.5.0 (markings without "art") are still handed in, next to counts', async () => {
  const h = hub();
  const mem = new Map();
  const old = { meldung: { p_container: 'GTM-TESTAA', p_regel: 'extension.tag-paused', p_abdruecke: ['0123456789abcdef'], p_ergebnis: 'widerlegt', p_begruendung: 'intended', p_markierung_id: 'm-old-0001', p_details: { herkunft: 'gtm-qa-checker', regel_version: null, tag_ids: [] } }, createdAt: 1764600000000 };
  mem.set('hubOutbox', [old]);
  const { sync } = ext(h, { mem });
  // The waiting old marking still counts for its author while it waits.
  assert.equal((await sync.outbox())[0].art, undefined);
  h.state.online = false;
  assert.equal((await sync.fetch('GTM-TESTAA')).markings.length, 1);
  h.state.online = true;
  // Sending a count empties the outbox: the old marking goes first.
  await sync.zaehlen({ container: 'GTM-TESTAA', result: full([finding('tag-paused', 1)]), ...DETAILS });
  assert.deepEqual(h.state.calls, ['agenten_geraet_markierung_melden', 'agenten_geraet_befunde_zaehlen']);
  assert.equal(h.state.marks[0].p_markierung_id, 'm-old-0001');
  assert.equal((await sync.outbox()).length, 0);
});

test('outbox: a refresh hands in what waits (markings and counts)', async () => {
  const h = hub();
  const { sync } = ext(h);
  h.state.online = false;
  await sync.zaehlen({ container: 'GTM-TESTAA', result: full([finding('tag-paused', 1)]), ...DETAILS });
  assert.equal((await sync.outbox()).length, 1);
  h.state.online = true;
  assert.deepEqual(await sync.refresh(), { sent: 1, left: 0, refused: 0, lastError: undefined });
  assert.equal(h.state.counts.length, 1);
});

test('55000 (counting off in the Hub): the count is dropped, not repeated, no further count until the next refresh; markings go on', async () => {
  const h = hub();
  const { sync } = ext(h);
  // A marking waits behind a count (offline), then the Hub answers 55000 to the count.
  h.state.online = false;
  await sync.zaehlen({ container: 'GTM-TESTAA', result: full([finding('tag-paused', 1)]), ...DETAILS });
  const f = { ...finding('tag-paused', 1), abdruecke: { 'tag:1': '0123456789abcdef' } };
  await sync.mark({ container: 'GTM-TESTAA', finding: f, verdict: 'wrong', reason: 'intended' });
  h.state.online = true;
  h.state.countOff = true;
  const r = await sync.flush();
  assert.deepEqual([r.sent, r.left, h.state.marks.length, h.state.counts.length], [1, 0, 1, 0], 'the marking is handed in, the count is dropped');
  assert.equal((await sync.outbox()).length, 0, 'the refused count is not kept');
  await sync.flush();
  assert.equal(h.state.calls.filter((c) => c === 'agenten_geraet_befunde_zaehlen').length, 1, 'not repeated');
  // No further count until the next refresh, even when the Hub would take it now.
  h.state.countOff = false;
  const blocked = await sync.zaehlen({ container: 'GTM-TESTAA', result: full([finding('tag-paused', 2)]), ...DETAILS });
  assert.deepEqual([blocked.sent, h.state.calls.filter((c) => c === 'agenten_geraet_befunde_zaehlen').length], [false, 1]);
  // Markings are not affected by the block.
  assert.equal((await sync.mark({ container: 'GTM-TESTAA', finding: f, verdict: 'correct' })).sent, true);
  // After the refresh counts go out again.
  await sync.refresh();
  assert.equal((await sync.zaehlen({ container: 'GTM-TESTAA', result: full([finding('tag-paused', 2)]), ...DETAILS })).sent, true);
  assert.equal(h.state.counts.length, 1);
});

test('at most 50 counts wait in the outbox, the oldest drop out, markings stay', async () => {
  const h = hub();
  const { sync } = ext(h);
  h.state.online = false;
  const f = { ...finding('tag-paused', 1), abdruecke: { 'tag:1': '0123456789abcdef' } };
  await sync.mark({ container: 'GTM-TESTAA', finding: f, verdict: 'wrong', reason: 'intended' });
  for (let i = 1; i <= 53; i++) await sync.zaehlen({ container: 'GTM-TESTAA', result: full([finding('tag-paused', i)]), ...DETAILS });
  const box = await sync.outbox();
  const counts = box.filter((e) => e.art === 'zaehlung');
  assert.equal(qa.MAX_COUNTS, 50);
  assert.deepEqual([box.length, counts.length, box.filter((e) => e.meldung).length], [51, 50, 1]);
  assert.deepEqual([counts[0].zaehlung.p_zaehlung[0].anzahl, counts[49].zaehlung.p_zaehlung[0].anzahl], [4, 53], 'the three oldest counts dropped out');
});
