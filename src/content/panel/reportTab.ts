// Report part of the Checker: "Copy report" (the one-click report, with the Hub AI summary when it is available), the
// editable report behind a disclosure, and the report options (shown under Settings, Advanced).
import { buildLlmPayload } from '../../llm/payload';
import { buildReport, DEFAULT_REPORT_OPTIONS, type ReportOptions } from '../../report/markdown';
import { effectiveSettings, hubLink, teachAi } from '../../shared/hubSyncInstance';
import type { LlmResponse, RuntimeMsg } from '../../shared/messages';
import { loadSettings } from '../../shared/storage';
import type { DiffResult } from '../../diff/diffEngine';
import type { Controller } from '../content';
import type { Progress } from '../loader';
import { copyReport } from './compact';
import { h } from './dom';
import { t } from './i18n';

export class ReportTab {
  readonly element = h('section', { class: 'report-bar' });
  /** Report options, rendered into Settings > Advanced. */
  readonly optionsElement = h('div', { class: 'report-options' });
  private readonly status = h('div', { class: 'status' });
  private readonly editor = h('textarea', { class: 'report', spellcheck: 'false' }) as HTMLTextAreaElement;
  private options: ReportOptions = { ...DEFAULT_REPORT_OPTIONS };
  private aiSummary = '';
  private running = false;
  private editOpen = false;
  /** Results produced by the one-click flow (anything else in ctl.lastDiff/lastLint was made by hand). */
  private autoDiff: DiffResult | null = null;
  private autoLint: Controller['lastLint'] = null;
  /** Containers a report was generated for in this tab (the publish reminder skips them). */
  readonly reportedContainers = new Set<string>();

  /** onResult: the one-click flow replaced ctl.lastLint (the Checker shows it). */
  constructor(
    private readonly ctl: Controller,
    private readonly onResult: () => void = () => undefined,
  ) {}

  /**
   * One-click report: compares the user's changes (unsaved workspace changes, otherwise the latest publication), runs
   * QA on the changed elements, asks the Hub AI for a summary when the Hub path is available, builds the report and
   * copies it to the clipboard. A failed AI call never stops the copy: the report goes out without AI.
   */
  async quickReport(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.show();
    const { store } = this.ctl;
    const ctx = store.context;
    const progress = (label: string) => (p: Progress) => this.setStatus(`${label}: ${p.label}${p.total ? ` – ${p.done}/${p.total}` : '…'}`);
    try {
      if (!ctx.containerId) throw new Error(t('qrNoContainer'));
      this.setStatus(`${t('qrDiff')}…`);
      let diff: DiffResult | null = null;
      if (ctx.workspaceId) diff = await this.ctl.runDiff({ mode: 'workspace', workspaceId: ctx.workspaceId }, progress(t('qrDiff')));
      if (!diff?.entities.length) {
        // Nothing unsaved: the work was already published – report the latest publication.
        const versions = [...store.versionHeaders.values()].filter((v) => !v.deleted).sort((a, b) => Number(b.versionId) - Number(a.versionId));
        if (versions.length >= 2) {
          diff = await this.ctl.runDiff({ mode: 'range', fromVersionId: versions[1].versionId, toVersionId: versions[0].versionId }, progress(t('qrDiff')));
        }
      }
      const scope = diff?.plan.target.scope;
      if (!diff || !scope) throw new Error(t('qrNothing'));
      this.setStatus(`${t('qrQa')}…`);
      this.autoDiff = diff;
      this.autoLint = await this.ctl.runQa({ scope, onlyChangedIn: diff.entities.length ? diff : undefined }, progress(t('qrQa')));
      this.onResult();
      const res = await copyReport({
        aiAvailable: async () => (await loadSettings()).hubSync === true && !!(await hubLink.linkedAs()),
        summarize: () => (this.setStatus(t('summarizing')), this.requestSummary()),
        build: async (summary) => {
          this.aiSummary = summary;
          await this.generate();
          return this.editor.value;
        },
        copy: () => this.tryCopy(),
      });
      if (!res.copied) this.setStatus(t('qrReadyCopy'), false);
      else if (res.ai.state === 'failed') this.setStatus(t('qrCopiedNoAi', { why: res.ai.why || t('noSwResponse') }), 'warn');
      else this.setStatus(res.ai.state === 'with' ? t('qrCopiedAi') : t('qrCopied'), true);
    } catch (err) {
      this.setStatus((err as Error).message, false);
    } finally {
      this.running = false;
      // Re-enable the button; the status line and editor are reused nodes, so their content stays.
      this.show();
    }
  }

  /** Container switched: the report and one-click results belong to the previous container. */
  resetForContainer(): void {
    this.aiSummary = '';
    this.editor.value = '';
    this.autoDiff = null;
    this.autoLint = null;
    this.setStatus('');
    this.show();
  }

  /** After a language change: the generated report and AI summary are in the old language. */
  refresh(): void {
    const hadReport = !!this.editor.value || !!this.aiSummary;
    this.aiSummary = '';
    this.editor.value = '';
    this.setStatus('');
    this.show();
    if (hadReport) this.setStatus(t('reportLangChanged'));
  }

  show(): void {
    const { lastDiff: diff, lastLint: lint } = this.ctl;
    // Results the user produced by hand (Run QA, Diff under Advanced), not by the one-click flow.
    const manual = (!!diff && diff !== this.autoDiff) || (!!lint && lint !== this.autoLint);
    const sources = [
      diff && `${t('reportComparison')}: ${diff.plan.base.label} → ${diff.plan.target.label}`,
      lint && `QA: ${lint.scopeLabel} – ${lint.counts.critical}/${lint.counts.warning}/${lint.counts.info}`,
    ].filter(Boolean) as string[];

    this.element.replaceChildren(...[
      h('button', { class: 'btn primary wide', title: t('quickDesc'), disabled: this.running, onClick: () => void this.quickReport() }, t('copyReport')),
      this.status,
      this.editor.value || manual
        ? h(
            'details',
            { class: 'sub', open: this.editOpen, onToggle: (e: Event) => (this.editOpen = (e.currentTarget as HTMLDetailsElement).open) },
            h('summary', {}, t('reportEdit')),
            manual ? h('div', { class: 'sub-row' }, h('button', { class: 'link-btn', disabled: this.running, onClick: () => void this.generate() }, t('useCurrent'))) : null,
            ...(this.editor.value
              ? [
                  sources.length ? h('p', { class: 'small muted' }, sources.join(' · ')) : null,
                  h(
                    'div',
                    { class: 'row' },
                    h('button', { class: 'btn small', onClick: () => void this.copy() }, t('copy')),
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
                        h('pre', { class: 'params' }, this.payloadJson()),
                      )
                    : null,
                ]
              : []),
          )
        : null,
    ].filter((x): x is NonNullable<typeof x> => !!x));
    this.renderOptions();
  }

  /** Report options (Settings > Advanced). Toggling 'detailed' shows or hides its sub-options. */
  renderOptions(): void {
    const option = (key: 'detailed' | 'includeInfo' | 'includeChangeList', label: string) => {
      const box = h('input', { type: 'checkbox', checked: this.options[key] }) as HTMLInputElement;
      box.addEventListener('change', () => ((this.options[key] = box.checked), key === 'detailed' && this.renderOptions()));
      return h('label', { class: 'inline' }, box, ` ${label}`);
    };
    this.optionsElement.replaceChildren(
      option('detailed', t('optDetailed')),
      ...(this.options.detailed ? [option('includeChangeList', t('optChangeList')), option('includeInfo', t('optInfo'))] : []),
    );
  }

  private async generate(): Promise<void> {
    const { store, lastDiff: diff, lastLint: lint } = this.ctl;
    const scope = diff?.plan.target.scope ?? lint?.scope;
    this.editor.value = buildReport({
      context: store.context,
      diff,
      lint,
      snapshot: scope ? store.snapshots.get(scope) ?? null : null,
      templates: store.templates,
      settings: (await effectiveSettings()).settings,
      aiSummary: this.aiSummary,
      options: this.options,
    });
    if (store.context.containerId) this.reportedContainers.add(store.context.containerId);
    this.show(); // reveals the report tools and editor
    this.setStatus(t('reportReady', { n: this.editor.value.length }), true);
  }

  private payloadJson(): string {
    const { store, lastDiff, lastLint } = this.ctl;
    return JSON.stringify(buildLlmPayload(store.context, lastDiff, lastLint, store.templates), null, 1);
  }

  /** The AI summary through the Tracking Hub (via the service worker). Throws with the service worker's short message. */
  private async requestSummary(): Promise<string> {
    const response: LlmResponse = await chrome.runtime.sendMessage({ type: 'llm:summarize', input: this.payloadJson() } satisfies RuntimeMsg);
    if (!response?.ok) throw new Error(response?.error ?? t('noSwResponse'));
    return response.text;
  }

  /** Asks the AI of the Tracking Hub for a business summary, then rebuilds the report. */
  private async summarize(button: HTMLButtonElement): Promise<void> {
    button.disabled = true;
    this.setStatus(t('summarizing'));
    try {
      this.aiSummary = await this.requestSummary();
      await this.generate();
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

  private async copy(): Promise<void> {
    if (!this.editor.value) await this.generate();
    const copied = await this.tryCopy();
    this.setStatus(copied ? t('copied') : t('qrReadyCopy'), copied);
  }

  /** Clipboard API first; selection copy as fallback. Both can fail once the click's user activation expired. */
  private async tryCopy(): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(this.editor.value);
      return true;
    } catch {
      this.editor.select();
      return document.execCommand('copy');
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

  private setStatus(text: string, ok?: boolean | 'warn'): void {
    this.status.textContent = text;
    this.status.className = `status${ok === undefined ? '' : ok === 'warn' ? ' warn' : ok ? ' ok' : ' err'}`;
  }
}
