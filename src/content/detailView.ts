// Findings in GTM's detail view of one tag, trigger or variable (Daniel, 2026-12-11). Pure logic: no chrome.*, no DOM,
// so the tests run it as it is. The DOM part is src/content/detailMarks.ts.
//
// What is known about GTM and what is not:
//  - The address of an element page is known: .../workspaces/<n>/tags|triggers|variables/<id>. The list rows link to it
//    (overlay.ts reads the id from that href) and the panel's element links open it (qaTab.ts elementUrl).
//  - The DOM of the detail view itself is NOT known: the repo has no selector, fixture or measurement of it
//    (docs/2026-12-03-dokladne-miejsce.md, "Otwarte": measure first). So no field type is placed in real GTM yet
//    (GEPRUEFTE_FELDTYPEN is empty) and the element's findings show only in the summary at the top.
import type { Finding, Fix, Severity } from '../qa/rules';
import { feldName } from '../qa/stellen';
import { NAMING_RULES, OVERVIEW_RULES } from '../shared/previewQa';
import type { EntityKind } from '../shared/types';

export const SEVERITIES: Severity[] = ['critical', 'warning', 'info'];
const ROUTE_KIND: Record<string, EntityKind> = { tags: 'tag', triggers: 'trigger', variables: 'variable' };

/** The element whose page is open, from the GTM address; null on lists and every other page. */
export function detailRoute(hash: string): { kind: EntityKind; id: string } | null {
  const m = /\/workspaces\/\d+\/(tags|triggers|variables)\/(\d+)(?:[/?]|$)/.exec(hash);
  return m ? { kind: ROUTE_KIND[m[1]], id: m[2] } : null;
}

/**
 * Colour of a finding in the markers inside GTM, the same as the list markers (overlay.ts): naming findings are always
 * info (or hidden), overviews are not shown. null = not shown.
 */
export function markSeverity(f: Pick<Finding, 'rule' | 'severity'>, includeNaming: boolean): Severity | null {
  const naming = NAMING_RULES.has(f.rule);
  if ((naming && !includeNaming) || OVERVIEW_RULES.has(f.rule)) return null;
  return naming ? 'info' : f.severity;
}

/**
 * Kind of field, by the path the QA result gives it (Stelle.feld):
 *  - tabellenzeile: a row of a table parameter, e.g. eventSettingsTable[email]; the row name is text the container holds;
 *  - consent / trigger: the consent settings and the trigger lists of an element;
 *  - parameter: any other parameter (event name, conversion id, server address, ...), shown in GTM under a translated label.
 */
export type Feldtyp = 'tabellenzeile' | 'consent' | 'trigger' | 'parameter';

export function feldTyp(feld: string): Feldtyp {
  if (/^[\w.]+\[[^\]]+\]$/.test(feld)) return 'tabellenzeile';
  if (feld === 'consentSettings') return 'consent';
  if (/^(firingTriggerId|blockingTriggerId|Client Name)$/.test(feld)) return 'trigger';
  return 'parameter';
}

/**
 * The text by which a field could be found in the detail view, or null. Only a table row has one: its row name, which
 * the container itself holds. Every other field is shown under a label GTM translates, and those labels are not known.
 */
export function suchtext(feld: string): string | null {
  return feldTyp(feld) === 'tabellenzeile' ? feldName(feld) : null;
}

/**
 * Field types whose place in GTM's detail view is checked against real GTM. Empty: there is no evidence of that DOM in
 * the repo. Add a type only after measuring it in real GTM; until then every field shows only in the summary.
 */
export const GEPRUEFTE_FELDTYPEN: ReadonlySet<Feldtyp> = new Set<Feldtyp>();

export interface DetailEintrag {
  finding: Finding;
  severity: Severity;
  /** The rule's own fix for this element, or null. Never invented: without it there is no "How to fix". */
  fix: Fix | null;
}

export interface FeldMarke {
  feld: string;
  typ: Feldtyp;
  suchtext: string | null;
  eintraege: DetailEintrag[];
}

export interface DetailBefunde {
  /** Name of the element as the QA result has it. */
  name: string;
  counts: Record<Severity, number>;
  eintraege: DetailEintrag[];
  /** Fields of this element with a finding, in the order they first appear. */
  felder: FeldMarke[];
}

/** The element's own fix in a finding (non-empty suggestion), else null. */
export function eigenerFix(f: Pick<Finding, 'fixes'>, kind: EntityKind, id: string): Fix | null {
  return f.fixes?.find((x) => x.entity.kind === kind && x.entity.id === id && x.suggestion.trim() !== '') ?? null;
}

/** Findings of one element for its detail view; null when it has none. */
export function detailBefunde(findings: readonly Finding[], kind: EntityKind, id: string, includeNaming: boolean): DetailBefunde | null {
  const counts: Record<Severity, number> = { critical: 0, warning: 0, info: 0 };
  const eintraege: DetailEintrag[] = [];
  const felder = new Map<string, FeldMarke>();
  let name = '';
  for (const f of findings) {
    const own = f.entities.find((e) => e.kind === kind && e.id === id);
    const severity = own ? markSeverity(f, includeNaming) : null;
    if (!own || !severity) continue;
    name ||= own.name;
    counts[severity]++;
    const eintrag: DetailEintrag = { finding: f, severity, fix: eigenerFix(f, kind, id) };
    eintraege.push(eintrag);
    // A field only where the finding names one on this element; no place = summary only.
    for (const s of f.stellen ?? []) {
      if (s.entity.kind !== kind || s.entity.id !== id || !s.feld) continue;
      const m = felder.get(s.feld) ?? { feld: s.feld, typ: feldTyp(s.feld), suchtext: suchtext(s.feld), eintraege: [] };
      if (!m.eintraege.includes(eintrag)) m.eintraege.push(eintrag);
      felder.set(s.feld, m);
    }
  }
  return eintraege.length ? { name, counts, eintraege, felder: [...felder.values()] } : null;
}

/** Worst severity of a list of entries. */
export function schlimmste(eintraege: readonly Pick<DetailEintrag, 'severity'>[]): Severity {
  return SEVERITIES.find((s) => eintraege.some((e) => e.severity === s)) ?? 'info';
}

/**
 * Whether a field gets a dot: its type is checked, it has a search text, and exactly one place in the page matches it.
 * 0 or more than 1 candidates = no dot (never guessed); the finding stays in the summary.
 */
export function feldZiel<T>(m: Pick<FeldMarke, 'typ' | 'suchtext'>, feldtypen: ReadonlySet<Feldtyp>, kandidaten: () => readonly T[]): T | null {
  if (!feldtypen.has(m.typ) || !m.suchtext) return null;
  const c = kandidaten();
  return c.length === 1 ? c[0] : null;
}

/** Text of one entry in a popover: what the problem is, and how to fix it only when the rule has a fix for this element. */
export function eintragText(e: DetailEintrag): { problem: string; meldung: string; fix: string | null } {
  return { problem: e.finding.title, meldung: e.finding.message, fix: e.fix ? e.fix.suggestion : null };
}
