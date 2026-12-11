// Compact panel (2026-12-11): the short list of the Checker, team settings without an own field, and "Create report"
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

/** Stand-in for the AI and build steps of "Create report"; records what happened. */
function steps({ available = true, summarize } = {}) {
  const log = { asked: 0 };
  return {
    log,
    steps: {
      aiAvailable: async () => available,
      summarize: async () => {
        log.asked++;
        return summarize();
      },
      build: async (ai) => `REPORT${ai ? `\nAI: ${ai}` : ''}`,
    },
  };
}

test('Create report with the Hub AI: the summary is part of the report', async () => {
  const s = steps({ summarize: () => ' Short summary. ' });
  const r = await qa.withAiSummary(s.steps);
  assert.deepEqual(r.ai, { state: 'with' });
  assert.equal(r.text, 'REPORT\nAI: Short summary.');
  assert.equal(r.summary, 'Short summary.');
});

test('Create report when the AI call fails: built without AI, the short reason comes back', async () => {
  for (const why of ['AI is switched off in the Tracking Hub.', 'Not linked with the Tracking Hub', 'daily AI limit', 'No connection to the Tracking Hub (fetch)']) {
    const s = steps({ summarize: () => { throw new Error(why); } });
    const r = await qa.withAiSummary(s.steps);
    assert.equal(r.text, 'REPORT', `built without AI (${why})`);
    assert.deepEqual(r.ai, { state: 'failed', why });
  }
});

test('Create report without the Hub path: no AI call, the report is built as before', async () => {
  const s = steps({ available: false, summarize: () => 'never' });
  const r = await qa.withAiSummary(s.steps);
  assert.equal(s.log.asked, 0);
  assert.equal(r.text, 'REPORT');
  assert.deepEqual(r.ai, { state: 'without' });
});

// --- 2026-12-11, Daniel's test of 0.6.0 in GTM ---------------------------------------------------------------------

const diffOf = (target, entities, base = 'version:4') => ({ plan: { base: { scope: base }, target: { scope: target } }, entities });
const ENTITY = { kind: 'tag', id: '7', status: 'modified', fields: [{ field: 'value', before: '{{DLV - a}}', after: '{{DLV - b}}' }] };
const DIFF = diffOf('workspace:5', [ENTITY]);

/**
 * Stand-in for the controller: runQa and runDiff store their results as the Checker's (as in content.ts),
 * checkForReport and diffForReport do not.
 */
function fakeCtl({ workspaceDiff = DIFF, rangeDiff = null } = {}) {
  const checker = { scope: 'workspace:5', counts: { critical: 0, warning: 16, info: 7 }, findings: [] };
  const checkerDiff = diffOf('workspace:5', []);
  const reportLint = (req) => ({ scope: req.scope, counts: { critical: 0, warning: 0, info: 0 }, findings: [] });
  return {
    checker,
    checkerDiff,
    lastLint: checker,
    lastDiff: checkerDiff,
    asked: [],
    diffs: [],
    async runQa(req) {
      this.lastLint = reportLint(req);
      return this.lastLint;
    },
    async runDiff(req) {
      this.lastDiff = req.mode === 'workspace' ? workspaceDiff : rangeDiff;
      return this.lastDiff;
    },
    async checkForReport(req) {
      this.asked.push(req);
      return reportLint(req);
    },
    async diffForReport(req) {
      this.diffs.push(req);
      return req.mode === 'workspace' ? workspaceDiff : rangeDiff;
    },
  };
}
const prepSteps = (o = {}) => ({
  workspaceId: '5',
  versions: () => ['12', '11'],
  onProgress: () => undefined,
  nothing: 'nothing to report',
  aiAvailable: async () => false,
  summarize: async () => '',
  build: async (_ai, lint) => `REPORT ${lint.counts.critical}/${lint.counts.warning}/${lint.counts.info}`,
  ...o,
});

test('report preparation never changes the Checker result: 16 warnings and 7 infos stay, the report has its own diff and QA', async () => {
  const ctl = fakeCtl();
  const r = await qa.prepareReport(ctl, 'K', prepSteps());
  assert.equal(ctl.lastLint, ctl.checker, 'the Checker result is the same object');
  assert.deepEqual(ctl.lastLint.counts, { critical: 0, warning: 16, info: 7 });
  assert.equal(ctl.lastDiff, ctl.checkerDiff, 'the last diff of the user is the same object');
  assert.deepEqual(r.lint.counts, { critical: 0, warning: 0, info: 0 });
  assert.equal(r.text, 'REPORT 0/0/0');
  assert.equal(r.key, 'K');
  assert.deepEqual(r.request, { mode: 'workspace', workspaceId: '5' });
  assert.equal(r.changes, qa.changeSet(DIFF));
  // QA on the changed elements of the diff, for the report.
  assert.equal(ctl.asked.length, 1);
  assert.equal(ctl.asked[0].scope, 'workspace:5');
  assert.equal(ctl.asked[0].onlyChangedIn, DIFF);
  // Nothing to report: an error, and the Checker result still untouched.
  await assert.rejects(qa.prepareReport(fakeCtl({ workspaceDiff: null }), 'K', prepSteps({ versions: () => [] })), /nothing to report/);
  assert.equal(ctl.lastLint, ctl.checker);
});

test('report preparation: nothing unsaved, the latest publication is reported (newest against the one before)', async () => {
  const range = diffOf('version:12', [ENTITY], 'version:11');
  const ctl = fakeCtl({ workspaceDiff: diffOf('workspace:5', []), rangeDiff: range });
  const r = await qa.prepareReport(ctl, 'K', prepSteps());
  assert.deepEqual(r.request, { mode: 'range', fromVersionId: '11', toVersionId: '12' });
  assert.equal(r.diff, range);
  assert.equal(ctl.lastDiff, ctl.checkerDiff);
});

test('report button: copied = Create report; refused = the same button becomes Copy to clipboard (last fallback)', () => {
  assert.equal(qa.reportButtonAfter(true), 'create');
  assert.equal(qa.reportButtonAfter(false), 'copy');
});

// --- 2026-12-11, Daniel's test of 0.7.0 in real Chrome: one click must copy ----------------------------------------

/** Clipboard stand-in: records synchronous calls; `write` reads the ClipboardItem's promise like Chrome does. */
function fakeClipboard({ refuse = false } = {}) {
  const log = { calls: [], texts: [] };
  return {
    log,
    clipboard: {
      writeText(text) {
        log.calls.push('writeText');
        if (refuse) return Promise.reject(new Error('NotAllowedError'));
        log.texts.push(text);
        return Promise.resolve();
      },
      write(items) {
        log.calls.push('write');
        if (refuse) return Promise.reject(new Error('NotAllowedError'));
        return items[0].data.then(async (blob) => void log.texts.push(await blob.text()));
      },
    },
    item: (data) => ({ data }),
  };
}

test('one click, report prepared: the clipboard is written synchronously in the click, nothing awaited before', async () => {
  const c = fakeClipboard();
  let built = 0;
  const res = qa.copyOnClick({ ready: 'PREPARED', build: async () => (built++, 'NEVER'), clipboard: c.clipboard, item: c.item, fallback: () => false });
  assert.deepEqual(c.log.calls, ['writeText'], 'called before the click handler returns');
  assert.deepEqual(c.log.texts, ['PREPARED']);
  assert.equal(res.path, 'ready');
  assert.deepEqual(await res.done, { copied: true });
  assert.equal(built, 0, 'nothing is built again');
});

test('one click, report not ready: clipboard.write with a ClipboardItem whose data is the report to come, called in the click', async () => {
  const c = fakeClipboard();
  let finish;
  const report = new Promise((r) => (finish = r));
  const res = qa.copyOnClick({ ready: null, build: () => report, clipboard: c.clipboard, item: c.item, fallback: () => false });
  assert.deepEqual(c.log.calls, ['write'], 'ClipboardItem write called synchronously, before the report exists');
  assert.equal(res.path, 'promise');
  finish('LATE REPORT');
  assert.deepEqual(await res.done, { copied: true });
  assert.deepEqual(c.log.texts, ['LATE REPORT']);
});

test('one click: only when the browser refuses everything does Copy to clipboard appear; a failed preparation shows its error', async () => {
  const c = fakeClipboard({ refuse: true });
  let fallback = 0;
  const res = qa.copyOnClick({ ready: null, build: async () => 'R', clipboard: c.clipboard, item: c.item, fallback: () => (fallback++, false) });
  assert.deepEqual(await res.done, { copied: false });
  assert.equal(fallback, 1);
  assert.equal(qa.reportButtonAfter(false), 'copy');
  const failed = qa.copyOnClick({ ready: null, build: async () => { throw new Error('nothing to report'); }, clipboard: fakeClipboard().clipboard, item: c.item, fallback: () => false });
  await assert.rejects(failed.done, /nothing to report/);
  // Without ClipboardItem in the browser: copy after building (the second click is the fallback then).
  const c2 = fakeClipboard();
  const after = qa.copyOnClick({ ready: null, build: async () => 'R2', clipboard: { writeText: c2.clipboard.writeText }, fallback: () => false });
  assert.equal(after.path, 'after');
  assert.deepEqual(await after.done, { copied: true });
});

test('report key: container, workspace, language, report options and Checker result each make a new state', () => {
  const base = { container: '2000', workspace: '5', lang: 'en', options: '{"detailed":false}', check: 1 };
  const key = qa.reportKey(base);
  assert.equal(qa.reportKey({ ...base }), key);
  for (const change of [{ container: '3000' }, { workspace: '6' }, { lang: 'de' }, { options: '{"detailed":true}' }, { check: 2 }]) {
    assert.notEqual(qa.reportKey({ ...base, ...change }), key, JSON.stringify(change));
  }
});

test('change set: same elements in another order are the same; another value is another change set', () => {
  const other = { kind: 'variable', id: '9', status: 'added', fields: [] };
  assert.equal(qa.changeSet(diffOf('workspace:5', [ENTITY, other])), qa.changeSet(diffOf('workspace:5', [other, ENTITY])));
  const edited = { ...ENTITY, fields: [{ field: 'value', before: '{{DLV - a}}', after: '{{DLV - c}}' }] };
  assert.notEqual(qa.changeSet(diffOf('workspace:5', [edited])), qa.changeSet(DIFF));
});

/** A preparer whose runs produce "REPORT <key> #<n>" and are counted. */
function preparer(changes = () => 'C') {
  let runs = 0;
  const p = new qa.ReportPreparer(async (key) => ({ key, text: `REPORT ${key} #${++runs}`, changes: changes(), request: {} }));
  return { p, runs: () => runs };
}

test('prepared report cache: one preparation per state, handed out only for the same state and the same change set', async () => {
  const { p, runs } = preparer();
  const now = () => 'C';
  assert.equal(p.ready('A', now), null, 'nothing prepared yet');
  const first = p.ensure('A');
  assert.equal(p.ensure('A'), first, 'a second call joins the running preparation');
  assert.equal(p.ready('A', now), null, 'not ready while it runs');
  await first;
  assert.equal(p.ready('A', now).text, 'REPORT A #1');
  assert.equal(runs(), 1);
  // New check, other workspace, language or options = other key: the old report is not handed out.
  assert.equal(p.ready('B', now), null);
  // Same key, but the data in GTM changed since: stale, dropped, the next ensure builds again.
  assert.equal(p.ready('A', () => 'C2'), null);
  assert.equal(p.ready('A', now), null, 'the stale report is gone');
  await p.ensure('A');
  assert.equal(p.ready('A', now).text, 'REPORT A #2');
  p.invalidate();
  assert.equal(p.ready('A', now), null);
});

test('state changed after preparing: the click copies the report of the new state, never the stale one', async () => {
  const { p } = preparer();
  await p.ensure('OLD-CHECK');
  const c = fakeClipboard();
  // The user ran Check container again (new key) and clicks before the new preparation finished.
  const key = 'NEW-CHECK';
  const ready = p.ready(key, () => 'C');
  const res = qa.copyOnClick({ ready: ready?.text ?? null, build: () => p.ensure(key).then((r) => r.text), clipboard: c.clipboard, item: c.item, fallback: () => false });
  assert.equal(res.path, 'promise');
  await res.done;
  assert.deepEqual(c.log.texts, ['REPORT NEW-CHECK #2']);
});

test('a failed preparation is not kept: the next click starts a new one', async () => {
  let fail = true;
  const p = new qa.ReportPreparer(async (key) => {
    if (fail) throw new Error('no connection');
    return { key, text: 'OK', changes: 'C', request: {} };
  });
  await assert.rejects(p.ensure('A'), /no connection/);
  fail = false;
  assert.equal((await p.ensure('A')).text, 'OK');
});

// --- 2026-12-11, Daniel: report prepared in the background, AI only on the click on Create report ----------------

/** prepSteps with AI possible; counts the AI calls. */
function aiSteps({ fail = false } = {}) {
  const calls = { summarize: 0 };
  const steps = prepSteps({
    aiAvailable: async () => true,
    summarize: async () => {
      calls.summarize++;
      if (fail) throw new Error('limit reached');
      return 'AI SUMMARY';
    },
    build: async (ai, lint) => `REPORT ${lint.counts.critical}/${lint.counts.warning}/${lint.counts.info}${ai ? ` + ${ai}` : ''}`,
  });
  return { calls, steps };
}

test('background preparation never calls the AI, even when it is possible; the report waits for the click', async () => {
  const { calls, steps } = aiSteps();
  const r = await qa.prepareReport(fakeCtl(), 'K', steps);
  assert.equal(calls.summarize, 0, 'no AI call in the background');
  assert.equal(r.text, 'REPORT 0/0/0');
  assert.equal(r.aiPossible, true);
  assert.deepEqual(r.ai, { state: 'without' });
  // Not linked or Hub sync off: nothing to add on the click.
  const plain = await qa.prepareReport(fakeCtl(), 'K', prepSteps());
  assert.equal(plain.aiPossible, false);
  assert.equal(await qa.addAiSummary(plain, steps), plain);
});

test('click: the AI summary is added to the prepared report; a failed AI call keeps the prepared text with the reason', async () => {
  const ok = aiSteps();
  const base = await qa.prepareReport(fakeCtl(), 'K', ok.steps);
  const withAi = await qa.addAiSummary(base, ok.steps);
  assert.equal(ok.calls.summarize, 1);
  assert.equal(withAi.text, 'REPORT 0/0/0 + AI SUMMARY');
  assert.deepEqual(withAi.ai, { state: 'with' });
  assert.equal(withAi.summary, 'AI SUMMARY');
  const bad = aiSteps({ fail: true });
  const failed = await qa.addAiSummary(base, bad.steps);
  assert.equal(failed.text, 'REPORT 0/0/0');
  assert.deepEqual(failed.ai, { state: 'failed', why: 'limit reached' });
});

test('one click with AI: not copied at once, the ClipboardItem waits for the AI; one AI call per state, a failed one is retried', async () => {
  const { calls, steps } = aiSteps();
  const p = new qa.ReportPreparer((key) => qa.prepareReport(fakeCtl(), key, steps));
  const now = (r) => r.changes;
  await p.ensure('K');
  assert.equal(calls.summarize, 0, 'prepared in the background, no AI yet');
  assert.equal(p.ready('K', now).text, 'REPORT 0/0/0');
  assert.equal(p.final('K', now), null, 'with AI possible the prepared text is not copied at once');
  const click = () => {
    const ready = p.final('K', now);
    const c = fakeClipboard();
    const res = qa.copyOnClick({
      ready: ready?.text ?? null,
      build: () => (ready ? Promise.resolve(ready) : p.ensure('K').then((r) => p.withAi('K', r, (b) => qa.addAiSummary(b, steps)))).then((r) => r.text),
      clipboard: c.clipboard,
      item: c.item,
      fallback: () => false,
    });
    return { c, res };
  };
  const first = click();
  assert.equal(first.res.path, 'promise');
  await first.res.done;
  assert.deepEqual(first.c.log.texts, ['REPORT 0/0/0 + AI SUMMARY']);
  assert.equal(calls.summarize, 1);
  // Second click on the same state: copied at once, no second AI call.
  const second = click();
  assert.equal(second.res.path, 'ready');
  await second.res.done;
  assert.deepEqual(second.c.log.texts, ['REPORT 0/0/0 + AI SUMMARY']);
  assert.equal(calls.summarize, 1);
  // Two clicks while the AI runs join one call.
  const bad = aiSteps({ fail: true });
  const p2 = new qa.ReportPreparer((key) => qa.prepareReport(fakeCtl(), key, bad.steps));
  const base = await p2.ensure('K');
  const enrich = (b) => qa.addAiSummary(b, bad.steps);
  const [a, b] = await Promise.all([p2.withAi('K', base, enrich), p2.withAi('K', base, enrich)]);
  assert.equal(bad.calls.summarize, 1, 'joined');
  assert.equal(a, b);
  assert.equal(p2.final('K', now), null, 'a failed AI step is not kept');
  await p2.withAi('K', base, enrich);
  assert.equal(bad.calls.summarize, 2, 'the next click asks again');
});

test('Copy to clipboard: the clipboard is called within the click, before anything is awaited; fallback only on refusal', async () => {
  let written = null;
  const pending = qa.copyNow('REPORT', { writeText: (text) => ((written = text), Promise.resolve()) }, () => false);
  assert.equal(written, 'REPORT', 'called synchronously, while the click still counts as user activation');
  assert.equal(await pending, true);
  let fallback = 0;
  assert.equal(await qa.copyNow('R', { writeText: () => Promise.reject(new Error('NotAllowedError')) }, () => (fallback++, true)), true);
  assert.equal(await qa.copyNow('R', { writeText: () => { throw new Error('no clipboard'); } }, () => (fallback++, false)), false);
  assert.equal(fallback, 2);
  assert.equal(await qa.copyNow('R', { writeText: () => Promise.resolve() }, () => (fallback++, false)), true);
  assert.equal(fallback, 2, 'no fallback when the clipboard accepted');
});

test('short list: the element name comes first and whole, with the number of further elements', () => {
  const long = 'GA4 - purchase - Checkout Step 3 - Payment Provider Redirect (server side, EU) - very long name';
  assert.deepEqual(qa.elementLine({ entities: [{ kind: 'tag', id: '1', name: long }, { kind: 'tag', id: '2', name: 'B' }] }), { name: long, more: 1 });
  assert.deepEqual(qa.elementLine({ entities: [{ kind: 'variable', id: '3', name: 'DLV - value' }] }), { name: 'DLV - value', more: 0 });
  assert.equal(qa.elementLine({ entities: [] }), null);
});
