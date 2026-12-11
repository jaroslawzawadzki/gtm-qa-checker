// Pure logic of the compact panel (tab Checker and tab Settings). No chrome.*, no DOM: the tests run it as it is.
import type { DiffResult } from '../../diff/diffEngine';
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

/** The steps of "Create report" after the one-click report has its diff and QA result. */
export interface CopyReportSteps {
  /** Hub sync on and this profile linked: only then the AI summary is requested. */
  aiAvailable(): Promise<boolean>;
  /** The AI summary through the Hub; throws with the short message (AI off, not linked, limit, no connection). */
  summarize(): Promise<string>;
  /** Builds the report text, with the AI summary when there is one ('' = without). */
  build(aiSummary: string): Promise<string>;
  /** Clipboard; false when the browser refused it. */
  copy(text: string): Promise<boolean>;
}

/**
 * "Create report": requests the AI summary when the Hub path is available and puts it into the report. When the AI
 * call fails the report is still built and copied, without AI, and the reason comes back for the status line.
 */
export async function copyReport(steps: CopyReportSteps): Promise<{ text: string; copied: boolean; ai: AiOutcome }> {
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
  return { text, copied: await steps.copy(text), ai };
}

/** What "Create report" needs from the controller (src/content/content.ts). */
export interface ReportCtl {
  /** QA for the report only: the result comes back and never replaces the Checker's result (ctl.lastLint). */
  checkForReport(req: LintRequest, onProgress: (p: Progress) => void): Promise<LintResult>;
}

export interface CreateReportSteps extends Pick<CopyReportSteps, 'aiAvailable' | 'copy'> {
  /** The user's changes: unsaved workspace changes, else the latest publication; null = nothing to report. */
  diff(): Promise<DiffResult | null>;
  onProgress(p: Progress): void;
  /** Message when there is nothing to report. */
  nothing: string;
  summarize(lint: LintResult, diff: DiffResult): Promise<string>;
  build(aiSummary: string, lint: LintResult, diff: DiffResult): Promise<string>;
}

/**
 * "Create report": the changes, QA on the changed elements for the report, the AI summary when available, the report,
 * and the attempt to copy it. The report's QA result is returned to the caller; the Checker's result stays as it was
 * (Daniel 2026-12-11: after the report the Checker showed 0/0/0 instead of 16 warnings and 7 infos).
 */
export async function createReport(ctl: ReportCtl, s: CreateReportSteps): Promise<{ diff: DiffResult; lint: LintResult; text: string; copied: boolean; ai: AiOutcome }> {
  const diff = await s.diff();
  const scope = diff?.plan.target.scope;
  if (!diff || !scope) throw new Error(s.nothing);
  const lint = await ctl.checkForReport({ scope, onlyChangedIn: diff.entities.length ? diff : undefined }, (p) => s.onProgress(p));
  const res = await copyReport({ aiAvailable: s.aiAvailable, summarize: () => s.summarize(lint, diff), build: (summary) => s.build(summary, lint, diff), copy: s.copy });
  return { diff, lint, ...res };
}

/**
 * The one report button: "Create report", and when the copy after creating failed (the click's permission to write to
 * the clipboard is used up after the waits), the same button becomes "Copy to clipboard" until it has copied.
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
