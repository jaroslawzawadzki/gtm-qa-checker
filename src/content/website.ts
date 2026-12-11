// Website of a container (plan section 6). Stage 1: the Hub knows it (shown with source and date). Stage 3: a proposal
// from the container itself, confirmed with one click. Stage 4: typed, only when nothing else is there.
// Stage 2 (Tag Assistant preview) is not built: where the preview shows the site's domain was never measured [?].
//
// Stage 3 here reads only host names in trigger conditions on {{Page Hostname}} or {{Page URL}} (not negated).
// The container name is not used: where GTM shows it was not measured, and the extension does not read it [?].
import { normHost } from '../shared/hubSync';
import type { GtmTrigger } from '../shared/types';

const SEITEN_VARIABLE = /^\{\{\s*(page hostname|page url)\s*\}\}$/i;
const OPS = new Set(['equals', 'contains', 'startsWith', 'endsWith']);
/** Google's own hosts are never a shop's website. */
const FREMD = /(^|\.)(google|googletagmanager|googleapis|gstatic|doubleclick|youtube)\.[a-z.]+$/;

/** A host inside a condition value, or null. */
function hostIn(wert: string): string | null {
  const m = /(?:https?:\/\/)?((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})(?=$|[/:?#])/i.exec(wert.trim());
  if (!m) return null;
  const h = normHost(m[1]);
  return h && !FREMD.test(h) ? h : null;
}

/** Host names from the triggers, most frequent first, at most three. */
export function websiteVorschlaege(triggers: readonly Pick<GtmTrigger, 'filters'>[]): { host: string; anzahl: number }[] {
  const zahl = new Map<string, number>();
  for (const t of triggers) {
    for (const c of [...t.filters.filter, ...t.filters.customEventFilter, ...t.filters.autoEventFilter]) {
      if (c.negate || !OPS.has(c.op) || !SEITEN_VARIABLE.test(c.left)) continue;
      const h = hostIn(c.right);
      if (h) zahl.set(h, (zahl.get(h) ?? 0) + 1);
    }
  }
  return [...zahl]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, 3)
    .map(([host, anzahl]) => ({ host, anzahl }));
}
