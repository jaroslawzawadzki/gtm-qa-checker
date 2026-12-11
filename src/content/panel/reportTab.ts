// Report part of the Checker: "Create report" (prepared in the background after every Check container, copied with
// one click; the same button becomes "Copy to clipboard" only when the browser refused the copy), the editable report
// behind a disclosure, and the report options (shown under Settings, Advanced).
import { computeDiff } from '../../diff/diffService';
import { getLang } from '../../i18n';
import { buildLlmPayload } from '../../llm/payload';
import { buildReport, DEFAULT_REPORT_OPTIONS, type ReportOptions } from '../../report/markdown';
import { effectiveSettings, hubLink, teachAi } from '../../shared/hubSyncInstance';
import type { LlmResponse, RuntimeMsg } from '../../shared/messages';
import { loadSettings } from '../../shared/storage';
import type { DiffResult } from '../../diff/diffEngine';
import type { Controller } from '../content';
import type { Progress } from '../loader';
import { addAiSummary, changeSet, copyNow, copyOnClick, prepareReport, ReportPreparer, reportButtonAfter, reportKey, type PreparedReport, type ReportButtonMode } from './compact';
import { h } from './dom';
import { t } from './i18n';

/** Wait after a state change before the background preparation starts (several changes come in one burst). */
const PREPARE_DELAY_MS = 400;

export class ReportTab {
  readonly element = h('section', { class: 'report-bar' });
  /** Report options, rendered into Settings > Advanced. */
  readonly optionsElement = h('div', { class: 'report-options' });
  private readonly status = h('div', { class: 'status' });
  /** Small hint while the report is prepared in the background. */
  private readonly hint = h('div', { class: 'small muted prep-hint' });
  private readonly editor = h('textarea', { class: 'report', spellcheck: 'false' }) as HTMLTextAreaElement;
  private options: ReportOptions = { ...DEFAULT_REPORT_OPTIONS };
  private aiSummary = '';
  /** A click is waiting for the report (preparation still running): its progress goes to the status line. */
  private waiting = false;
  private editOpen = false;
  /** The report button: Create report, or Copy to clipboard when the browser refused the copy. */
  private mode: ReportButtonMode = 'create';
  /** The diff and QA result the report in the editor was built from. */
  private source: { diff: DiffResult | null; lint: Controller['lastLint'] } = { diff: null, lint: null };
  /** Results produced by the one-click flow (anything else in ctl.lastDiff/lastLint was made by hand). */
  private autoDiff: DiffResult | null = null;
  private autoLint: Controller['lastLint'] = null;
  /** Containers a report was generated for in this tab (the publish reminder skips them). */
  readonly reportedContainers = new Set<string>();
  /** The report prepared for the current state. */
  private readonly preparer = new ReportPreparer((key) => this.prepareNow(key));
  /** Number per Checker result: a new check or changed exceptions give a new result object, so a new key. */
  private readonly checkIds = new WeakMap<object, number>();
  private nextCheckId = 1;
  private prepTimer: ReturnType<typeof setTimeout> | null = null;
  /** Key whose background preparation failed. */
  private failedKey: string | null = null;

  constructor(private readonly ctl: Controller) {}

  /** The state the report belongs to: container, workspace, language, report options, Checker result. */
  private stateKey(): string {
    const ctx = this.ctl.store.context;
    const lint = this.ctl.lastLint;
    let check = 0;
    if (lint) {
      check = this.checkIds.get(lint) ?? 0;
      if (!check) this.checkIds.set(lint, (check = this.nextCheckId++));
    }
    return reportKey({ container: ctx.containerId ?? null, workspace: ctx.workspaceId ?? null, lang: getLang(), options: JSON.stringify(this.options), check });
  }

  /**
   * Something the report depends on may have changed (Check container finished, container or workspace, language,
   * report options). Once this container has a Checker result, the report for the new state is prepared in the
   * background, so the click on Create report can copy at once.
   */
  stateChanged(): void {
    if (this.prepTimer) return;
    this.prepTimer = setTimeout(() => {
      this.prepTimer = null;
      this.prepareInBackground();
    }, PREPARE_DELAY_MS);
  }

  private prepareInBackground(): void {
    if (!this.ctl.store.context.containerId || !this.ctl.lastLint) return;
    const key = this.stateKey();
    // A state whose preparation failed is not retried in the background (renders come often: no request loop);
    // the click tries again and shows the error.
    if (this.preparer.has(key) || key === this.failedKey) return;
    this.setHint(true);
    void this.preparer
      .ensure(key)
      .catch(() => void (this.failedKey = key))
      .finally(() => this.setHint(false));
  }

  /** Builds the report for `key`: diff, QA for the report, text without AI. Copies nothing, shows nothing, calls no AI. */
  private prepareNow(key: string): Promise<PreparedReport> {
    const { store } = this.ctl;
    const workspaceId = store.context.workspaceId ?? null;
    const progress = (stage: 'diff' | 'qa', p: Progress) => {
      if (this.waiting) this.setStatus(`${stage === 'diff' ? t('qrDiff') : t('qrQa')}: ${p.label}${p.total ? ` (${p.done}/${p.total})` : '…'}`);
    };
    return prepareReport(this.ctl, key, {
      workspaceId,
      versions: () =>
        [...store.versionHeaders.values()]
          .filter((v) => !v.deleted)
          .sort((a, b) => Number(b.versionId) - Number(a.versionId))
          .map((v) => v.versionId),
      onProgress: progress,
      nothing: t('qrNothing'),
      aiAvailable: async () => (await loadSettings()).hubSync === true && !!(await hubLink.linkedAs()),
      build: (summary, lint, diff) => this.buildText(diff, lint, summary),
    });
  }

  /** The AI step of the click: the summary through the Hub, then the text with it (Daniel 2026-12-11: AI only on the click). */
  private addAi(r: PreparedReport): Promise<PreparedReport> {
    return addAiSummary(r, {
      summarize: (lint, diff) => {
        if (this.waiting) this.setStatus(t('summarizing'));
        return this.requestSummary(this.payloadJson(diff, lint));
      },
      build: (summary, lint, diff) => this.buildText(diff, lint, summary),
    });
  }

  /**
   * "Create report", one click. The clipboard call happens synchronously in this click handler: the prepared report
   * directly, otherwise a ClipboardItem whose data is the report still being built (see copyOnClick in compact.ts).
   * Only when the browser refuses both does the button become Copy to clipboard.
   */
  quickReport(): void {
    if (!this.ctl.store.context.containerId) {
      this.setStatus(t('qrNoContainer'), false);
      return;
    }
    const key = this.stateKey();
    // The change set is recomputed from the store (no network): changed data in GTM makes the prepared report stale.
    // Ready at once only without AI, or when this state's AI step is already done; otherwise the click waits for it.
    const ready = this.preparer.final(key, (r) => changeSet(computeDiff(r.request, this.ctl.store)));
    const entry = ready ? Promise.resolve(ready) : this.preparer.ensure(key).then((r) => this.preparer.withAi(key, r, (b) => this.addAi(b)));
    const res = copyOnClick({
      ready: ready?.text ?? null,
      build: () => entry.then((r) => r.text),
      clipboard: navigator.clipboard,
      item: typeof ClipboardItem === 'function' ? (data: Promise<Blob>) => new ClipboardItem({ 'text/plain': data }) : undefined,
      fallback: (text) => this.selectionCopy(text),
    });
    if (res.path !== 'ready') {
      this.waiting = true;
      this.setHint(false);
      this.setStatus(t('qrPreparing'));
    }
    void Promise.all([entry, res.done])
      .then(([r, { copied }]) => {
        this.apply(r);
        this.mode = reportButtonAfter(copied);
        if (!copied) this.setStatus(t('qrReadyCopy'), true);
        else if (r.ai.state === 'failed') this.setStatus(t('qrCopiedNoAi', { why: r.ai.why || t('noSwResponse') }), 'warn');
        else this.setStatus(r.ai.state === 'with' ? t('qrCopiedAi') : t('qrCopied'), true);
      })
      .catch((err: unknown) => this.setStatus(err instanceof Error ? err.message : String(err), false))
      .finally(() => {
        this.waiting = false;
        this.setHint(false);
        this.show();
      });
  }

  /** The report that was copied goes into the editor (Edit report), with its sources. */
  private apply(r: PreparedReport): void {
    this.autoDiff = r.diff;
    this.autoLint = r.lint;
    this.aiSummary = r.summary;
    this.source = { diff: r.diff, lint: r.lint };
    this.editor.value = r.text;
    if (this.ctl.store.context.containerId) this.reportedContainers.add(this.ctl.store.context.containerId);
  }

  /** Second click after a refused copy: copies right away, within this click. */
  private copyFromButton(): void {
    void copyNow(this.editor.value, navigator.clipboard, (text) => this.selectionCopy(text)).then((copied) => {
      if (copied) this.mode = 'create';
      this.setStatus(copied ? t('qrCopied') : t('copyFailed'), copied);
      this.show();
    });
  }

  /** Container switched: the report and one-click results belong to the previous container. */
  resetForContainer(): void {
    this.preparer.invalidate();
    this.aiSummary = '';
    this.editor.value = '';
    this.mode = 'create';
    this.source = { diff: null, lint: null };
    this.autoDiff = null;
    this.autoLint = null;
    this.setStatus('');
    this.setHint(false);
    this.show();
  }

  /** After a language change: the generated report and AI summary are in the old language. */
  refresh(): void {
    this.preparer.invalidate();
    const hadReport = !!this.editor.value || !!this.aiSummary;
    this.aiSummary = '';
    this.editor.value = '';
    this.mode = 'create';
    this.setStatus('');
    this.show();
    if (hadReport) this.setStatus(t('reportLangChanged'));
    this.stateChanged();
  }

  show(): void {
    const { lastDiff, lastLint } = this.ctl;
    // Results the user produced by hand (Check container, Diff under Advanced), not by the one-click flow.
    const manual = (!!lastDiff && lastDiff !== this.autoDiff) || (!!lastLint && lastLint !== this.autoLint);
    // What the report in the editor was built from.
    const { diff, lint } = this.source;
    const sources = [
      diff && `${t('reportComparison')}: ${diff.plan.base.label} → ${diff.plan.target.label}`,
      lint && `QA: ${lint.scopeLabel} – ${lint.counts.critical}/${lint.counts.warning}/${lint.counts.info}`,
    ].filter(Boolean) as string[];
    const copyMode = this.mode === 'copy' && !!this.editor.value;

    this.element.replaceChildren(...[
      copyMode
        ? h('button', { class: 'btn primary wide', onClick: () => this.copyFromButton() }, t('copy'))
        : // Never disabled: while the report is prepared a click still copies (ClipboardItem with the report to come).
          h('button', { class: 'btn primary wide', title: t('quickDesc'), onClick: () => this.quickReport() }, t('createReport')),
      this.hint,
      this.status,
      this.editor.value || manual
        ? h(
            'details',
            { class: 'sub', open: this.editOpen, onToggle: (e: Event) => (this.editOpen = (e.currentTarget as HTMLDetailsElement).open) },
            h('summary', {}, t('reportEdit')),
            manual ? h('div', { class: 'sub-row' }, h('button', { class: 'link-btn', onClick: () => void this.generate(lastDiff, lastLint) }, t('useCurrent'))) : null,
            ...(this.editor.value
              ? [
                  sources.length ? h('p', { class: 'small muted' }, sources.join(' · ')) : null,
                  h(
                    'div',
                    { class: 'row' },
                    h('button', { class: 'btn small', onClick: () => this.copyFromButton() }, t('copy')),
                    h('button', { class: 'btn small', onClick: () => this.download() }, t('downloadMd')),
                    h('button', { class: 'btn small', disabled: !diff && !lint, onClick: (e: Event) => void this.summarize(e.currentTarget as HTMLButtonElement) }, t('aiSummary')),
                    h('button', { class: 'btn small', title: t('selToRuleTitle'), onClick: () => void this.selectionToRule() }, t('selToRule')),
                  ),
                  h('div', { style: 'margin-top:8px' }, this.editor),
                  diff || lint
                    ? h(
                        'details',
                        { class: 'plain-sub' },
                        h('summary', { class: 'small', title: t('payloadNote') }, t('payloadPreview')),
                        h('pre', { class: 'params' }, this.payloadJson(diff, lint)),
                      )
                    : null,
                ]
              : []),
          )
        : null,
    ].filter((x): x is NonNullable<typeof x> => !!x));
    this.renderOptions();
  }

  /** Report options (Settings > Advanced). Toggling 'detailed' shows or hides its sub-options. A change re-prepares the report. */
  renderOptions(): void {
    const option = (key: 'detailed' | 'includeInfo' | 'includeChangeList', label: string) => {
      const box = h('input', { type: 'checkbox', checked: this.options[key] }) as HTMLInputElement;
      box.addEventListener('change', () => {
        this.options[key] = box.checked;
        if (key === 'detailed') this.renderOptions();
        this.stateChanged();
      });
      return h('label', { class: 'inline' }, box, ` ${label}`);
    };
    this.optionsElement.replaceChildren(
      option('detailed', t('optDetailed')),
      ...(this.options.detailed ? [option('includeChangeList', t('optChangeList')), option('includeInfo', t('optInfo'))] : []),
    );
  }

  /** The report text from a diff, a QA result and the AI summary. */
  private async buildText(diff: DiffResult | null, lint: Controller['lastLint'], aiSummary: string): Promise<string> {
    const { store } = this.ctl;
    const scope = diff?.plan.target.scope ?? lint?.scope;
    return buildReport({
      context: store.context,
      diff,
      lint,
      snapshot: scope ? store.snapshots.get(scope) ?? null : null,
      templates: store.templates,
      settings: (await effectiveSettings()).settings,
      aiSummary,
      options: this.options,
    });
  }

  /** Builds the report into the editor from a diff and a QA result (the user's own via Use current, or AI summary). */
  private async generate(diff: DiffResult | null, lint: Controller['lastLint']): Promise<void> {
    const { store } = this.ctl;
    this.source = { diff, lint };
    this.editor.value = await this.buildText(diff, lint, this.aiSummary);
    if (store.context.containerId) this.reportedContainers.add(store.context.containerId);
    this.show(); // reveals the report tools and editor
    this.setStatus(t('reportReady', { n: this.editor.value.length }), true);
  }

  private payloadJson(diff: DiffResult | null, lint: Controller['lastLint']): string {
    const { store } = this.ctl;
    return JSON.stringify(buildLlmPayload(store.context, diff, lint, store.templates), null, 1);
  }

  /** The AI summary through the Tracking Hub (via the service worker). Throws with the service worker's short message. */
  private async requestSummary(input: string): Promise<string> {
    const response: LlmResponse = await chrome.runtime.sendMessage({ type: 'llm:summarize', input } satisfies RuntimeMsg);
    if (!response?.ok) throw new Error(response?.error ?? t('noSwResponse'));
    return response.text;
  }

  /** Asks the AI of the Tracking Hub for a business summary, then rebuilds the report. */
  private async summarize(button: HTMLButtonElement): Promise<void> {
    button.disabled = true;
    this.setStatus(t('summarizing'));
    try {
      const { diff, lint } = this.source;
      this.aiSummary = await this.requestSummary(this.payloadJson(diff, lint));
      await this.generate(diff, lint);
      this.setStatus(t('summaryAdded', { model: 'Tracking Hub' }), true);
    } catch (err) {
      this.setStatus((err as Error).message, false);
    } finally {
      button.disabled = false;
    }
  }

  /** Turns a selected fragment of the AI summary into an agency rule for future summaries. */
  private async selectionToRule(): Promise<void> {
    const selected = this.editor.value.slice(this.editor.selectionStart, this.editor.selectionEnd).trim();
    if (!selected) {
      this.setStatus(t('selectFragment'), false);
      return;
    }
    const text = window.prompt(t('rulePrompt'), selected.replace(/^[\s*\-\d.]+/, ''));
    if (!text?.trim()) return;
    // Stored here, and with the Hub switch on also handed to the Hub as a rule proposal.
    const added = await teachAi(text, { container: this.ctl.store.context.publicId });
    this.setStatus(added ? t('ruleAdded') : t('ruleExists'), added);
  }

  /**
   * Fallback: copy through a selection in a rendered, invisible text field. The report editor itself cannot be used,
   * it sits in the closed Edit report section and has no selection there.
   */
  private selectionCopy(text: string): boolean {
    const area = h('textarea', { readonly: true, style: 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;' }) as HTMLTextAreaElement;
    area.value = text;
    this.element.append(area);
    area.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      area.remove();
    }
  }

  private download(): void {
    if (!this.editor.value) return;
    const blob = new Blob([this.editor.value], { type: 'text/markdown' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `${t('reportFilePrefix')}-${this.ctl.store.context.publicId ?? t('containerFallback')}-${new Date().toISOString().slice(0, 10)}.md` });
    this.element.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 120_000);
  }

  private setHint(on: boolean): void {
    this.hint.textContent = on && !this.waiting ? t('qrPreparing') : '';
  }

  private setStatus(text: string, ok?: boolean | 'warn'): void {
    this.status.textContent = text;
    this.status.className = `status${ok === undefined ? '' : ok === 'warn' ? ' warn' : ok ? ' ok' : ' err'}`;
  }
}
