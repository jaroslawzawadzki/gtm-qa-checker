// What the Tag Assistant audit may do, and how it knows an event again (decision Daniel 15.12.2026, 0.9.3: "the preview
// check must not get in the way of the work"). Pure: no chrome.*, no DOM, so every promise has a node test
// (tests/preview-audit.test.mjs) and a counter-check (preview-* in tests/mutationen.mjs). The wiring is src/preview/preview.ts.

/** Setting "Live audit in Tag Assistant": off, only on the button "Check events", automatic (the behaviour before 0.9.3). */
export type LiveAuditStufe = 'aus' | 'knopf' | 'auto';
export const LIVE_AUDIT_STUFEN: readonly LiveAuditStufe[] = ['aus', 'knopf', 'auto'];
export const LIVE_AUDIT_STANDARD: LiveAuditStufe = 'knopf';

/** A stored value of any form: one of the three stages, else the default (a settings object of an older version has none). */
export function liveAuditStufe(wert: unknown): LiveAuditStufe {
  return LIVE_AUDIT_STUFEN.find((s) => s === wert) ?? LIVE_AUDIT_STANDARD;
}

/**
 * The events the audit may select now, in the order given. Never one that is checked already (a page change or a reload
 * of Tag Assistant does not start a new full run). Off: none at all, so no click and no AI request. Button: only the
 * events that were open when the button was pressed (`runde`); without a pressed button none. Automatic: every open one.
 */
export function offeneKennungen(alle: readonly string[], geprueft: ReadonlySet<string>, runde: ReadonlySet<string> | null, stufe: LiveAuditStufe): string[] {
  if (stufe === 'aus') return [];
  const neu = alle.filter((k) => !geprueft.has(k));
  if (stufe === 'auto') return neu;
  return runde ? neu.filter((k) => runde.has(k)) : [];
}

/** AI review of checked events: never with the audit off; otherwise as the switch "AI review" (previewAutoAi) says. */
export function kiPruefungErlaubt(stufe: LiveAuditStufe, autoKi: boolean): boolean {
  return autoKi && stufe !== 'aus';
}

/** A row of Tag Assistant's message list, read from the DOM: a page group (or the summary) or an event ("23 Click"). */
export interface ListenZeile {
  gruppe: boolean;
  text: string;
}

/**
 * The identity of every event row (null for group rows), for rows in the DOM order of Tag Assistant: newest first.
 * An event is its text (number and name) within its page group (the nearest group row above it), plus how many earlier
 * groups of the same page carry the same event, counted from the oldest. A new page (also the same address again) adds
 * new identities and never takes one that is already checked; the same number on another page, or on the same page
 * loaded again, is another event.
 */
export function ereignisKennungen(zeilen: readonly ListenZeile[]): (string | null)[] {
  let gruppe = '';
  const roh = zeilen.map((z) => {
    if (z.gruppe) {
      gruppe = z.text;
      return null;
    }
    return `${gruppe} | ${z.text}`;
  });
  // Count from the oldest end, so a newer page put on top never moves the identity of an older one.
  const gesehen = new Map<string, number>();
  const kennung: (string | null)[] = new Array(roh.length).fill(null);
  for (let i = roh.length - 1; i >= 0; i--) {
    const r = roh[i];
    if (r === null) continue;
    const n = gesehen.get(r) ?? 0;
    gesehen.set(r, n + 1);
    kennung[i] = `${r} #${n}`;
  }
  return kennung;
}

/** A note as the card lists it under "To check": warnings and errors, information only when it comes from the AI. */
export interface Hinweis {
  severity: 'critical' | 'warning' | 'info';
  source: 'live' | 'ai';
}

/** The notes the card lists under "To check"; their number is the one line of the collapsed panel. */
export function zuPruefen<T extends Hinweis>(hinweise: readonly T[]): T[] {
  return hinweise.filter((n) => n.severity !== 'info' || n.source === 'ai');
}

/** The small panel starts collapsed; only an "open" chosen in this same tab survives a reload of Tag Assistant. */
export function startOffen(gespeichert: string | null): boolean {
  return gespeichert === '1';
}
