// Pure logic of the compact panel (tab Checker and tab Settings). No chrome.*, no DOM: the tests run it as it is.
import type { DiffRequest, DiffResult } from '../../diff/diffEngine';
import type { LintResult } from '../../qa/linter';
import type { LintRequest } from '../../qa/qaService';
import type { Finding, Severity } from '../../qa/rules';
import type { MergedSettings, TeamSettings } from '../../shared/hubTeam';
import type { Progress } from '../loader';

/** How many findings the Checker shows before "Show more". */
export const TOP_N = 5;

const ORDER: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };

/**
 * The short list of the Checker: critical before warning before info, within one severity the order of the result.
 * `rest` is the number of findings that only the full list shows.
 */
export function topFindings<T extends Pick<Finding, 'severity'>>(findings: readonly T[], n: number = TOP_N): { top: T[]; rest: number } {
  const sorted = findings
    .map((f, i) => ({ f, i }))
    .sort((a, b) => ORDER[a.f.severity] - ORDER[b.f.severity] || a.i - b.i)
    .map((x) => x.f);
  const top = sorted.slice(0, n);
  return { top, rest: findings.length - top.length };
}

/**
 * Second line of a finding in the short list: the first concrete fix (element and the value it should have) of an
 * element that is still part of the finding. Null when the finding has no fix: then the line is left out, never invented.
 */
export function fixLine(f: Pick<Finding, 'entities' | 'fixes'>): { text: string; more: number } | null {
  const fixes = (f.fixes ?? []).filter((x) => x.suggestion.trim() && f.entities.some((e) => e.kind === x.entity.kind && e.id === x.entity.id));
  if (!fixes.length) return null;
  return { text: `${fixes[0].entity.name} → ${fixes[0].suggestion}`, more: fixes.length - 1 };
}

/**
 * First line of a finding in the short list: the affected element, so its name stays readable when the rule title is
 * cut. The first element and how many more; null for a finding without elements (then the title is the first line).
 */
export function elementLine(f: Pick<Finding, 'entities'>): { name: string; more: number } | null {
  return f.entities.length ? { name: f.entities[0].name, more: f.entities.length - 1 } : null;
}

/** Settings the Hub can deliver as team settings (src/shared/hubTeam.ts, TeamSettings). */
export const TEAM_FIELDS = ['namingPattern', 'expectedServerContainerUrl', 'namingTaxonomy', 'consentExempt', 'financialKeywords'] as const satisfies readonly (keyof TeamSettings)[];
export type TeamField = (typeof TEAM_FIELDS)[number];

/**
 * Which team-capable settings are an own switch or field, and which come from the Hub. A setting with a team value
 * (origin team or team+mine) is not an own field any more: Settings shows it as one read-only line.
 */
export function settingsFieldPlan(origin: MergedSettings['origin']): { own: TeamField[]; team: TeamField[] } {
  const team = TEAM_FIELDS.filter((k) => origin[k] === 'team' || origin[k] === 'team+mine');
  return { own: TEAM_FIELDS.filter((k) => !team.includes(k)), team };
}

export type AiOutcome = { state: 'with' } | { state: 'without' } | { state: 'failed'; why: string };

/** The AI and build steps of a report. */
export interface SummarySteps {
  /** Hub sync on and this profile linked: only then the AI summary is requested. */
  aiAvailable(): Promise<boolean>;
  /** The AI summary through the Hub; throws with the short message (AI off, not linked, limit, no connection). */
  summarize(): Promise<string>;
  /** Builds the report text, with the AI summary when there is one ('' = without). */
  build(aiSummary: string): Promise<string>;
}

/**
 * Requests the AI summary when the Hub path is available and puts it into the report. When the AI call fails the
 * report is still built, without AI, and the reason comes back for the status line.
 */
export async function withAiSummary(steps: SummarySteps): Promise<{ text: string; summary: string; ai: AiOutcome }> {
  let summary = '';
  let ai: AiOutcome = { state: 'without' };
  if (await steps.aiAvailable().catch(() => false)) {
    try {
      summary = (await steps.summarize()).trim();
      ai = summary ? { state: 'with' } : { state: 'failed', why: '' };
    } catch (e) {
      ai = { state: 'failed', why: e instanceof Error ? e.message : String(e) };
    }
  }
  const text = await steps.build(summary);
  return { text, summary, ai };
}

/** What the report preparation needs from the controller (src/content/content.ts). */
export interface ReportCtl {
  /** QA for the report only: the result comes back and never replaces the Checker's result (ctl.lastLint). */
  checkForReport(req: LintRequest, onProgress: (p: Progress) => void): Promise<LintResult>;
  /** Diff for the report only: the result comes back and never replaces ctl.lastDiff. */
  diffForReport(req: DiffRequest, onProgress: (p: Progress) => void): Promise<DiffResult>;
}

export interface PrepareSteps {
  /** Workspace open in GTM; null = none (then only the latest publication can be reported). */
  workspaceId: string | null;
  /** Ids of the published versions, newest first. Read after the workspace diff, which loads the version list. */
  versions(): string[];
  onProgress(stage: 'diff' | 'qa', p: Progress): void;
  /** Message when there is nothing to report. */
  nothing: string;
  /** Hub sync on and this profile linked. Only asked here, the AI itself is not called in the preparation. */
  aiAvailable(): Promise<boolean>;
  build(aiSummary: string, lint: LintResult, diff: DiffResult): Promise<string>;
}

/** The AI step of the click on Create report. */
export interface AiSteps {
  summarize(lint: LintResult, diff: DiffResult): Promise<string>;
  build(aiSummary: string, lint: LintResult, diff: DiffResult): Promise<string>;
}

/** A report built in the background, with the state it belongs to. */
export interface PreparedReport {
  /** reportKey() of the state it was prepared for. */
  key: string;
  /** The diff request, so the change set can be recomputed from the store at click time. */
  request: DiffRequest;
  diff: DiffResult;
  lint: LintResult;
  text: string;
  summary: string;
  ai: AiOutcome;
  /** AI summary possible (Hub sync on, profile linked): then the click adds it before copying. */
  aiPossible: boolean;
  /** changeSet() of the diff the report was built from. */
  changes: string;
}

/**
 * Prepares "Create report": the user's changes (unsaved workspace changes, else the latest publication), QA on the
 * changed elements for the report, and the report text without AI. It copies nothing and never touches the Checker's
 * result or ctl.lastDiff (Daniel 2026-12-11: after the report the Checker showed 0/0/0 instead of 16 warnings and 7
 * infos), so it can run in the background after every Check container.
 * The AI summary is never requested here (Daniel 2026-12-11: AI only on the click on Create report, because every
 * call counts against the Hub's daily limit); addAiSummary does it on the click.
 */
export async function prepareReport(ctl: ReportCtl, key: string, s: PrepareSteps): Promise<PreparedReport> {
  let request: DiffRequest | null = null;
  let diff: DiffResult | null = null;
  const onDiff = (p: Progress) => s.onProgress('diff', p);
  if (s.workspaceId) {
    request = { mode: 'workspace', workspaceId: s.workspaceId };
    diff = await ctl.diffForReport(request, onDiff);
  }
  if (!diff?.entities.length) {
    // Nothing unsaved: the work was already published, report the latest publication.
    const [to, from] = s.versions();
    if (to && from) {
      request = { mode: 'range', fromVersionId: from, toVersionId: to };
      diff = await ctl.diffForReport(request, onDiff);
    }
  }
  const scope = diff?.plan.target.scope;
  if (!diff || !request || !scope) throw new Error(s.nothing);
  const lint = await ctl.checkForReport({ scope, onlyChangedIn: diff.entities.length ? diff : undefined }, (p) => s.onProgress('qa', p));
  const aiPossible = await s.aiAvailable().catch(() => false);
  const text = await s.build('', lint, diff);
  return { key, request, diff, lint, text, summary: '', ai: { state: 'without' }, aiPossible, changes: changeSet(diff) };
}

/**
 * The click on Create report: the AI summary for a prepared report, when it is possible. Without AI the prepared
 * report comes back as it is. When the AI call fails the prepared text stays, with the reason for the status line.
 */
export async function addAiSummary(r: PreparedReport, s: AiSteps): Promise<PreparedReport> {
  if (!r.aiPossible) return r;
  const res = await withAiSummary({
    aiAvailable: async () => true,
    summarize: () => s.summarize(r.lint, r.diff),
    build: (summary) => (summary ? s.build(summary, r.lint, r.diff) : Promise.resolve(r.text)),
  });
  return { ...r, ...res };
}

/** The state a prepared report belongs to. A new Checker result (new check, changed exceptions) gets a new `check`. */
export interface ReportState {
  container: string | null;
  workspace: string | null;
  lang: string;
  /** The report options, serialised. */
  options: string;
  check: number;
}

export const reportKey = (s: ReportState): string => JSON.stringify([s.container, s.workspace, s.lang, s.options, s.check]);

/** Fingerprint of the change set of a diff: both sides and every changed element with its changed fields. */
export function changeSet(diff: Pick<DiffResult, 'plan' | 'entities'>): string {
  const entities = diff.entities.map((e) => JSON.stringify([e.kind, e.id, e.status, e.fields.map((f) => [f.field, f.before ?? null, f.after ?? null])])).sort();
  return JSON.stringify([diff.plan.base.scope, diff.plan.target.scope, entities]);
}

/**
 * Keeps the one report prepared for the current state. `ensure` starts (or joins) the preparation for a key;
 * `ready` hands out the finished report only while its key and its change set are still the current ones.
 */
interface PrepEntry {
  key: string;
  promise: Promise<PreparedReport>;
  done: PreparedReport | null;
  /** The AI step of the click for this state, running or done; a failed one is not kept. */
  ai: Promise<PreparedReport> | null;
  aiDone: PreparedReport | null;
}

export class ReportPreparer {
  private current: PrepEntry | null = null;

  constructor(private readonly run: (key: string) => Promise<PreparedReport>) {}

  ensure(key: string): Promise<PreparedReport> {
    if (this.current?.key === key) return this.current.promise;
    const entry: PrepEntry = { key, promise: Promise.resolve(null as never), done: null, ai: null, aiDone: null };
    entry.promise = this.run(key).then(
      (r) => {
        if (this.current === entry) entry.done = r;
        return r;
      },
      (e: unknown) => {
        // A failed preparation is not kept: the next click starts a new one and shows its error.
        if (this.current === entry) this.current = null;
        throw e;
      },
    );
    this.current = entry;
    return entry.promise;
  }

  /** Preparation for this key running or done. */
  has(key: string): boolean {
    return this.current?.key === key;
  }

  /**
   * The finished report for `key`, synchronously, when the change set in the store is still the one the report was
   * built from (`changesNow` recomputes it). Otherwise null, and a stale report is dropped.
   */
  ready(key: string, changesNow: (r: PreparedReport) => string): PreparedReport | null {
    const done = this.current?.key === key ? this.current.done : null;
    if (!done) return null;
    let now: string | null = null;
    try {
      now = changesNow(done);
    } catch {
      now = null;
    }
    if (now !== done.changes) {
      this.current = null;
      return null;
    }
    return done;
  }

  /**
   * The report the click can copy at once: the prepared one when no AI summary is possible, else only the one that
   * already has its AI step done. Null = the click has to wait (ClipboardItem path).
   */
  final(key: string, changesNow: (r: PreparedReport) => string): PreparedReport | null {
    const base = this.ready(key, changesNow);
    if (!base) return null;
    if (!base.aiPossible) return base;
    return this.current?.aiDone ?? null;
  }

  /**
   * Adds the AI summary to the prepared report of `key`, once per state: a second click joins the running call or
   * gets its result. A failed AI step (limit, no connection) is not kept, the next click asks again.
   */
  withAi(key: string, base: PreparedReport, enrich: (r: PreparedReport) => Promise<PreparedReport>): Promise<PreparedReport> {
    const entry = this.current?.key === key ? this.current : null;
    if (!entry) return enrich(base);
    if (entry.ai) return entry.ai;
    const forget = () => {
      if (this.current === entry) entry.ai = null;
    };
    entry.ai = enrich(base).then(
      (r) => {
        if (r.ai.state === 'failed') forget();
        else if (this.current === entry) entry.aiDone = r;
        return r;
      },
      (e: unknown) => {
        forget();
        throw e;
      },
    );
    return entry.ai;
  }

  invalidate(): void {
    this.current = null;
  }
}

/** What the click on "Create report" needs. */
export interface ClickCopy<I> {
  /** The prepared report when it is current, else null. */
  ready: string | null;
  /** The report for the current state (joins a running preparation). */
  build(): Promise<string>;
  clipboard: { writeText(text: string): Promise<void>; write?(items: I[]): Promise<void> };
  /** ClipboardItem for text/plain with data that is still a promise; absent when the browser has no ClipboardItem. */
  item?: (data: Promise<Blob>) => I;
  /** Selection copy, used when the clipboard refuses. */
  fallback(text: string): boolean;
}

/**
 * The click on "Create report". Everything up to the clipboard call runs synchronously inside the click handler,
 * because Chrome lets a page write to the clipboard only within the click's transient user activation (Chrome 107 and
 * later, unless the clipboard-write permission is granted; MDN browser-compat-data, api.Clipboard.writeText). The
 * activation lasts about 5 seconds; diff, QA and AI summary take longer, so 0.7.0 asked for a second click.
 * - ready: the prepared report is current, it is written at once (writeText).
 * - promise: not ready yet; clipboard.write gets a ClipboardItem whose data is a promise of the report, called now, so
 *   the activation of this click covers the write that completes when the report is built. Chrome accepts a promise
 *   that resolves to a Blob from Chrome 98 (to a string from 133); MDN browser-compat-data api.ClipboardItem.ClipboardItem,
 *   and https://developer.mozilla.org/en-US/docs/Web/API/ClipboardItem/ClipboardItem. No time limit for the promise is
 *   documented there [?]; measured in Chromium 151 (new headless mode, no clipboard grant): a promise resolving after
 *   3, 12 and 30 seconds was accepted, while writeText 6 seconds after the click was refused (4 seconds: accepted).
 * - after: no ClipboardItem in this browser; copy when the report is built (often refused, then the second click).
 * `done` rejects with the preparation's error (e.g. nothing to report).
 */
export function copyOnClick<I>(o: ClickCopy<I>): { path: 'ready' | 'promise' | 'after'; done: Promise<{ copied: boolean }> } {
  if (o.ready !== null) return { path: 'ready', done: copyNow(o.ready, o.clipboard, o.fallback).then((copied) => ({ copied })) };
  const text = o.build();
  const write = o.clipboard.write;
  if (o.item && write) {
    const blob = text.then((t) => new Blob([t], { type: 'text/plain' }));
    blob.catch(() => undefined); // the error itself comes back through `done`
    let written: Promise<boolean>;
    try {
      written = write.call(o.clipboard, [o.item(blob)]).then(
        () => true,
        () => false,
      );
    } catch {
      written = Promise.resolve(false);
    }
    // Refused: one more try with the finished text (works while the click's activation still lasts), then the second click.
    return { path: 'promise', done: text.then(async (t) => ({ copied: (await written) || (await copyNow(t, o.clipboard, o.fallback)) })) };
  }
  return { path: 'after', done: text.then((t) => copyNow(t, o.clipboard, o.fallback)).then((copied) => ({ copied })) };
}

/**
 * The one report button: "Create report", and when the copy failed (the browser refused even the ClipboardItem write),
 * the same button becomes "Copy to clipboard" until it has copied. The last fallback, never the normal path.
 */
export type ReportButtonMode = 'create' | 'copy';
export const reportButtonAfter = (copied: boolean): ReportButtonMode => (copied ? 'create' : 'copy');

/**
 * Copies with the click that is still running: the clipboard call is made before anything is awaited, so the click's
 * user activation is still valid. The fallback (selection copy) runs only when the clipboard refuses.
 */
export function copyNow(text: string, clipboard: { writeText(text: string): Promise<void> }, fallback: (text: string) => boolean): Promise<boolean> {
  let pending: Promise<void>;
  try {
    pending = clipboard.writeText(text);
  } catch {
    return Promise.resolve(fallback(text));
  }
  return pending.then(
    () => true,
    () => fallback(text),
  );
}
