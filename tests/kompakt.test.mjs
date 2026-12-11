// Compact panel (2026-12-11): the short list of the Checker, team settings without an own field, and "Copy report"
// with and without the Hub AI. Pure logic from src/content/panel/compact.ts. Run with `npm test`.
//
// Counter-checks: `node tests/run.mjs --mutation-<name>` with the kompakt-* mutations in tests/mutationen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const qa = await import(pathToFileURL(resolve(process.env.QA_BUNDLE ?? 'tests/.build/qa.mjs')).href);
qa.setLang('en');

const finding = (id, severity, fixes) => ({
  id,
  severity,
  entities: [{ kind: 'tag', id: `t${id}`, name: `Tag ${id}` }],
  ...(fixes ? { fixes } : {}),
});

test('top five: critical before warning before info, the result order within one severity, the rest counted', () => {
  const list = [
    finding('i1', 'info'),
    finding('w1', 'warning'),
    finding('c1', 'critical'),
    finding('i2', 'info'),
    finding('w2', 'warning'),
    finding('c2', 'critical'),
    finding('w3', 'warning'),
    finding('i3', 'info'),
  ];
  const { top, rest } = qa.topFindings(list);
  assert.equal(qa.TOP_N, 5);
  assert.deepEqual(top.map((f) => f.id), ['c1', 'c2', 'w1', 'w2', 'w3']);
  assert.equal(rest, 3);
  // Fewer than five: all of them, nothing left; the input list is not reordered.
  assert.deepEqual(qa.topFindings(list.slice(0, 2)).top.map((f) => f.id), ['w1', 'i1']);
  assert.equal(qa.topFindings(list.slice(0, 2)).rest, 0);
  assert.equal(list[0].id, 'i1');
});

test('fix line: the first fix of an element still in the finding; no fix, no line', () => {
  const fix = (id, suggestion) => ({ entity: { kind: 'tag', id, name: `Tag ${id}` }, suggestion, reason: 'r' });
  const f = { ...finding('a', 'info'), entities: [{ kind: 'tag', id: 't1', name: 'Tag t1' }, { kind: 'tag', id: 't2', name: 'Tag t2' }] };
  assert.deepEqual(qa.fixLine({ ...f, fixes: [fix('gone', 'X'), fix('t1', 'GA4 - purchase'), fix('t2', 'GA4 - lead')] }), { text: 'Tag t1 → GA4 - purchase', more: 1 });
  assert.equal(qa.fixLine(f), null);
  assert.equal(qa.fixLine({ ...f, fixes: [fix('gone', 'X')] }), null, 'a fix for an element no longer in the finding is not shown');
});

test('a setting the Hub delivers is no own field; a setting without a team value stays an own field', () => {
  const local = { ...qa.DEFAULT_SETTINGS, namingPattern: '^mine - ', expectedServerContainerUrl: 'https://sgtm.example.invalid' };
  const team = { an: true, version: 4, einstellungen: { namingPattern: '^team - ', namingTaxonomy: false, consentExempt: ['FAST'] } };
  const plan = qa.settingsFieldPlan(qa.mergeSettings(local, team).origin);
  assert.deepEqual(plan.team, ['namingPattern', 'namingTaxonomy', 'consentExempt']);
  assert.deepEqual(plan.own, ['expectedServerContainerUrl', 'financialKeywords']);
  // Without a team answer (Hub switch off, not linked) every field is an own field.
  assert.deepEqual(qa.settingsFieldPlan(qa.mergeSettings(local, null).origin), { own: [...qa.TEAM_FIELDS], team: [] });
  // An empty team text is no team value: the own field stays.
  const empty = qa.settingsFieldPlan(qa.mergeSettings(local, { an: true, einstellungen: { namingPattern: '  ' } }).origin);
  assert.ok(empty.own.includes('namingPattern'));
});

/** Stand-in for the steps of "Copy report"; records what happened. */
function steps({ available = true, summarize } = {}) {
  const log = { copied: null, asked: 0 };
  return {
    log,
    steps: {
      aiAvailable: async () => available,
      summarize: async () => {
        log.asked++;
        return summarize();
      },
      build: async (ai) => `REPORT${ai ? `\nAI: ${ai}` : ''}`,
      copy: async (text) => ((log.copied = text), true),
    },
  };
}

test('Copy report with the Hub AI: the summary is part of the copied report', async () => {
  const s = steps({ summarize: () => ' Short summary. ' });
  const r = await qa.copyReport(s.steps);
  assert.deepEqual(r.ai, { state: 'with' });
  assert.equal(s.log.copied, 'REPORT\nAI: Short summary.');
  assert.equal(r.copied, true);
});

test('Copy report when the AI call fails: copied without AI, the short reason comes back', async () => {
  for (const why of ['AI is switched off in the Tracking Hub.', 'Not linked with the Tracking Hub', 'daily AI limit', 'No connection to the Tracking Hub (fetch)']) {
    const s = steps({ summarize: () => { throw new Error(why); } });
    const r = await qa.copyReport(s.steps);
    assert.equal(s.log.copied, 'REPORT', `copied without AI (${why})`);
    assert.deepEqual(r.ai, { state: 'failed', why });
  }
});

test('Copy report without the Hub path: no AI call, the report is copied as before', async () => {
  const s = steps({ available: false, summarize: () => 'never' });
  const r = await qa.copyReport(s.steps);
  assert.equal(s.log.asked, 0);
  assert.equal(s.log.copied, 'REPORT');
  assert.deepEqual(r.ai, { state: 'without' });
});
