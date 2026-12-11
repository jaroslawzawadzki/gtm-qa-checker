// The coloured number dot of the markers inside GTM (list rows, left menu, detail view): one look everywhere.
import type { Severity } from '../qa/rules';

export const COLORS: Record<Severity, string> = { critical: '#ef4444', warning: '#f59e0b', info: '#3b82f6' };

/** Filled = own findings; hollow ring = findings in elements the tag uses. */
export function markerDot(sev: Severity, n: number, filled: boolean): HTMLElement {
  const dot = document.createElement('span');
  dot.textContent = String(n);
  dot.style.cssText =
    `display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;box-sizing:border-box;` +
    `border-radius:9px;font:600 11px/1 Roboto,Arial,sans-serif;` +
    (filled
      ? `background:${COLORS[sev]};color:#fff;box-shadow:0 1px 2px rgba(0,0,0,.2);`
      : `background:#fff;color:${COLORS[sev]};border:2px solid ${COLORS[sev]};`);
  return dot;
}
