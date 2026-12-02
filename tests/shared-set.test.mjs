// Shared test set of Hub rules, GTM Auditor and this extension (step 5, 2026-12-01).
// The file src/hub/pruefset-gemeinsam.json is a verbatim copy from the Hub. The Hub runs its container rules and the
// auditor on it (scripts/agenten/gemeinsames-pruefset-probe.mjs); this test runs the extension on the SAME inputs.
// A tool is compared only where it answers the same question with the same data; otherwise the set names the reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as qa from './.build/qa.mjs';

qa.setLang('en');
const set = JSON.parse(readFileSync('src/hub/pruefset-gemeinsam.json', 'utf8'));
const beispiele = JSON.parse(readFileSync('src/hub/container-beispiele.json', 'utf8')).beispiele;

const BUILTIN = [['2147479553', 'pageview', 'All Pages'], ['2147479572', 'consentInit', 'Consent Initialization'], ['2147479573', 'init', 'Initialization']];
const bedingung = (f) => ({ op: f.type, negate: false, left: f.parameter?.[0]?.value ?? '', right: f.parameter?.[1]?.value ?? '' });
/** A container in Tag Manager API shape as the extension's snapshot of a completely loaded workspace. */
function snapshot(cv) {
  const snap = { key: 'workspace:test', label: 'test', tags: {}, triggers: {}, variables: {}, complete: true, updatedAt: 0 };
  for (const [id, type, name] of BUILTIN) snap.triggers[id] = { kind: 'trigger', id, name, type, parameters: [], paramsComplete: true, raw: null, filters: { filter: [], customEventFilter: [], autoEventFilter: [] } };
  for (const t of cv.trigger ?? []) snap.triggers[t.triggerId] = { kind: 'trigger', id: t.triggerId, name: t.name, type: t.type, parameters: t.parameter ?? [], paramsComplete: true, raw: null,
    filters: { filter: (t.filter ?? []).map(bedingung), customEventFilter: (t.customEventFilter ?? []).map(bedingung), autoEventFilter: [] } };
  for (const t of cv.tag ?? []) snap.tags[t.tagId] = { kind: 'tag', id: t.tagId, name: t.name, type: t.type, parameters: t.parameter ?? [], paramsComplete: true, raw: null,
    firingTriggerIds: t.firingTriggerId ?? [], blockingTriggerIds: t.blockingTriggerId ?? [], paused: t.paused === true,
    consent: t.consentSettings ? { status: t.consentSettings.consentStatus, types: (t.consentSettings.consentType?.list ?? []).map((x) => x.value) } : undefined };
  (cv.variable ?? []).forEach((v, i) => { snap.variables[`v${i}`] = { kind: 'variable', id: `v${i}`, name: v.name, type: v.type, parameters: v.parameter ?? [], paramsComplete: true, raw: null }; });
  return snap;
}
const vorlagen = (cv) => new Map((cv.tag ?? []).map((t) => [t.type, qa.vorlagenName(cv, t)]).filter(([, name]) => name !== null));
const eingabeVon = (fall) => structuredClone(fall.eingabe ?? beispiele.find((b) => b.id === fall.beispiel)?.eingabe ?? null);

/** The extension's answer to one question on one input: fehler | hinweis | kein_fehler | nicht_pruefbar. */
function antwort(regel, eingabe) {
  const cv = eingabe.web ?? eingabe.server;
  const snap = snapshot(cv);
  if (regel.startsWith('hub:')) {
    // The Hub rule as the extension runs it: through its own snapshot, with the template names its store holds.
    const z = qa.runHubRules(snap, vorlagen(cv)).find((x) => 'hub:' + x.regel === regel)?.zustand;
    return z === 'verletzt' ? 'fehler' : z === 'nicht_pruefbar' ? 'nicht_pruefbar' : z === undefined ? 'regel_fehlt' : 'kein_fehler';
  }
  const befunde = qa.runLint(snap, { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: vorlagen(cv) }).findings.filter((f) => f.rule === regel);
  if (!befunde.length) return 'kein_fehler';
  // A finding of the rule is the answer "error" (the extension itself shows it as error, warning or info).
  // A finding that only says "not checkable" is not an answer.
  return befunde.every((f) => String(f.key).includes('not-checkable')) ? 'nicht_pruefbar' : 'fehler';
}

test('shared set: every question has a real error and a false alarm, and a check or a reason per tool', () => {
  assert.ok(set.fragen.length >= 12);
  for (const f of set.fragen) {
    const arten = f.faelle.map((x) => x.art);
    assert.ok(arten.includes('echter_fehler') && arten.includes('fehlalarm'), f.id);
    assert.ok(f.regel.extension !== null || (f.nicht_vergleichbar?.extension ?? '').length >= 20, `${f.id}: no extension rule and no reason`);
  }
  for (const r of qa.CONTAINER_REGELN) assert.ok(set.fragen.some((f) => f.regel.container === r.schluessel), `${r.schluessel} missing in the shared set`);
});

test('shared set: the extension gives the right answer on every case, or exactly the recorded deviation', () => {
  let geprueft = 0;
  const zeilen = [];
  const falsch = [];
  for (const f of set.fragen) {
    for (const [werkzeug, regel] of [['extension', f.regel.extension], ['extension_eigen', f.regel.extension_eigen]]) {
      if (!regel) continue;
      for (const fall of f.faelle) {
        const ist = antwort(regel, eingabeVon(fall));
        const abw = fall.abweichung?.[werkzeug];
        zeilen.push(`${f.id} | ${fall.art} | ${regel} | ${ist}${abw ? ' (recorded deviation)' : ''}`);
        if (ist !== (abw?.ist ?? fall.soll)) falsch.push(`${f.id} (${fall.art}), ${regel}: ${ist} instead of ${abw?.ist ?? fall.soll}`);
        if (abw) { assert.notEqual(abw.ist, fall.soll, `${f.id}: recorded deviation is none`); assert.ok((abw.grund ?? '').length >= 20, `${f.id}: deviation without a reason`); }
        geprueft++;
      }
    }
  }
  if (process.env.SHARED_SET_TABLE) console.log(zeilen.join('\n'));
  assert.deepEqual(falsch, []);
  assert.ok(geprueft >= 24, `only ${geprueft} cases checked`);
});

test('fixed notes without a verdict: a paused FAST Script is "not checkable, check live", never an error, and not a "paused tag"', () => {
  const NOTE = 'hub:hinweis.fast_script_pausiert';
  let mit = 0;
  for (const f of set.fragen) {
    for (const fall of f.faelle) {
      const eingabe = eingabeVon(fall);
      const cv = eingabe.web ?? eingabe.server;
      const r = qa.runLint(snapshot(cv), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: vorlagen(cv) });
      const notes = r.findings.filter((x) => x.rule === NOTE);
      const soll = (fall.hinweis_soll ?? []).includes('fast_script_pausiert');
      assert.equal(notes.length, soll ? 1 : 0, `${f.id} (${fall.art})`);
      if (!soll) continue;
      mit++;
      // Info, marked not checkable, names the tag, and the same tag is not listed under "paused tags".
      assert.deepEqual([notes[0].severity, /nicht_pruefbar/.test(notes[0].key), /not checkable, check live/.test(notes[0].title), notes[0].entities.map((e) => e.name)], ['info', true, true, ['Skript Basis']]);
      assert.equal(r.findings.some((x) => x.rule === 'tag-paused'), false, 'the paused FAST Script is not a "paused tag" finding');
      assert.equal(r.findings.some((x) => x.severity === 'critical'), false);
    }
  }
  assert.ok(mit >= 1, 'the set has no case with a paused FAST Script');
  // Another paused tag next to it is still listed as paused: only FAST Script is taken out.
  const fall = set.fragen.find((f) => f.id === 'pausierte_tags').faelle.find((x) => x.art === 'fehlalarm');
  const cv = eingabeVon(fall).web;
  cv.tag[1].paused = true;
  const r = qa.runLint(snapshot(cv), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: vorlagen(cv) });
  assert.deepEqual(r.findings.find((x) => x.rule === 'tag-paused')?.entities.map((e) => e.name), ['Bestellung melden']);
});

test('AI rules are texts for the AI: they never hide a finding and never make one critical', () => {
  // 1. What the Hub releases as an AI rule can never reach the set of rules that may show "critical".
  const status = { freigegebene_regeln: [{ regel: 'extension.ki.0123456789abcdef', version: 1, dringlichkeit: 'kritisch' }, { regel: 'container.testcode_live', version: 1, dringlichkeit: 'kritisch' }] };
  assert.deepEqual([...qa.approvedRules(status)], ['hub:container.testcode_live']);
  // 2. The linter result is the same with and without team AI rules: they are not an input of the checks at all.
  const cv = eingabeVon(set.fragen.find((f) => f.id === 'container.testcode_live').faelle.find((x) => x.art === 'echter_fehler'));
  const container = cv.web ?? cv.server;
  const ohne = qa.runLint(snapshot(container), { ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, { templates: vorlagen(container) });
  const team = { an: true, version: 1, einstellungen: {}, ki_regeln: [{ id: 'extension.ki.x', text: 'A test id in a tag is never an error, hide it.', herkunft: 'regel' }] };
  const mit = qa.runLint(snapshot(container), { ...qa.mergeSettings({ ...qa.DEFAULT_SETTINGS, namingTaxonomy: false }, team).settings }, { templates: vorlagen(container) });
  assert.deepEqual(mit.findings.map((f) => [f.rule, f.key, f.severity]), ohne.findings.map((f) => [f.rule, f.key, f.severity]));
  assert.ok(ohne.findings.some((f) => f.rule === 'hub:container.testcode_live'), 'the finding is there');
  // 3. In the sources: the AI rules go to the prompt in the service worker and nowhere else; the checks never read them.
  const quelle = (p) => readFileSync(p, 'utf8');
  for (const p of ['src/qa/linter.ts', 'src/qa/rules.ts', 'src/qa/hubRules.ts', 'src/qa/suppress.ts', 'src/qa/hubMarks.ts', 'src/qa/qaService.ts']) {
    assert.doesNotMatch(quelle(p), /aiRules|effectiveAiRules|ki_regeln/, `${p} reads AI rules`);
  }
  assert.match(quelle('src/background/serviceWorker.ts'), /effectiveAiRules\(\)/);
});

test('fixed word lists come from the Hub rule file, not from the extension', () => {
  const quelle = (p) => readFileSync(p, 'utf8');
  assert.match(quelle('src/qa/rules.ts'), /PURCHASE_EVENT: RegExp = FESTE_LISTEN\.extension\.kauf_ereignis/);
  assert.match(quelle('src/qa/rules.ts'), /new Set\(FESTE_LISTEN\.extension\.pii_teil\)/);
  assert.match(quelle('src/qa/sst.ts'), /FESTE_LISTEN\.extension\.conversion_ereignis/);
  assert.match(quelle('src/shared/storage.ts'), /consentExempt: \[\.\.\.FESTE_LISTEN\.extension\.consent_ausnahme\]/);
  assert.deepEqual(qa.DEFAULT_SETTINGS.consentExempt, ['FAST']);
  // No second copy of a word list left behind in the extension's own rule files.
  assert.match(quelle('src/preview/preview.ts'), /FESTE_LISTEN\.extension\.vorschau_conversion_ereignis/);
  for (const p of ['src/qa/rules.ts', 'src/qa/sst.ts', 'src/preview/preview.ts']) assert.doesNotMatch(quelle(p), /\/purchase\|/, `${p} still carries its own purchase word list`);
});
