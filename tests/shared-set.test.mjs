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
