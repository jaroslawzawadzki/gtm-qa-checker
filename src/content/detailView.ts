// Findings in GTM's detail view of one tag, trigger or variable (Daniel, 2026-12-11). Pure logic: no chrome.*, no DOM,
// so the tests run it as it is. The DOM part is src/content/detailMarks.ts.
//
// What is known about GTM (measured once in real GTM on 2026-12-11: one web container, English UI, one GA4 event tag
// and one Data Layer variable, read only):
//  - The element page address: .../workspaces/<n>/tags|triggers|variables/<id> (also the list row links, overlay.ts).
//  - Opened from a list (Cowork test in real GTM, 2026-12-11): the address stays on the list, the view lies over it as
//    .gtm-sheet. Then the element is found by the name in the sheet (.gtm-veditor_entity-name), see offenesElement().
//  - The open view sits in .gtm-sheet. Every template field is its own vt-* element with the class
//    <template type>--<parameter key> (e.g. gaawe--eventName, v--name), independent of the UI language.
//  - Not measured: other template types, the trigger view, how the read-only view shows table rows. Those findings stay
//    in the summary at the top; nothing is guessed.
import type { Finding, Fix, Severity } from '../qa/rules';
import { NAMING_RULES, OVERVIEW_RULES } from '../shared/previewQa';
import type { EntityKind, Snapshot } from '../shared/types';

export const SEVERITIES: Severity[] = ['critical', 'warning', 'info'];
const ROUTE_KIND: Record<string, EntityKind> = { tags: 'tag', triggers: 'trigger', variables: 'variable' };

/** The element whose page is open, from the GTM address; null on lists and every other page. */
export function detailRoute(hash: string): { kind: EntityKind; id: string } | null {
  const m = /\/workspaces\/\d+\/(tags|triggers|variables)\/(\d+)(?:[/?]|$)/.exec(hash);
  return m ? { kind: ROUTE_KIND[m[1]], id: m[2] } : null;
}

const KIND_LISTE: Record<EntityKind, 'tags' | 'triggers' | 'variables'> = { tag: 'tags', trigger: 'triggers', variable: 'variables' };
const nameNorm = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * The element whose view is open. The address first; when it names no element (opened from a list, the address stays
 * on the list) or names another element than the one in the open view: the element with exactly the name shown in the
 * view. A list address (.../tags) narrows the kind. No name, an unknown name or a name that fits more than one element
 * = null: nothing is shown rather than findings of a wrong element.
 */
export function offenesElement(
  hash: string,
  sichtbarerName: string | null,
  snap: Pick<Snapshot, 'tags' | 'triggers' | 'variables'> | null,
): { kind: EntityKind; id: string } | null {
  const route = detailRoute(hash);
  const name = sichtbarerName ? nameNorm(sichtbarerName) : '';
  if (!name || !snap) return route;
  if (route) {
    const bekannt = snap[KIND_LISTE[route.kind]][route.id]?.name;
    if (bekannt === undefined || nameNorm(bekannt) === name) return route;
  }
  const liste = /\/workspaces\/\d+\/(tags|triggers|variables)\b/.exec(hash)?.[1];
  const arten = (Object.keys(KIND_LISTE) as EntityKind[]).filter((k) => !liste || KIND_LISTE[k] === liste);
  const treffer = arten.flatMap((kind) =>
    Object.values(snap[KIND_LISTE[kind]])
      .filter((e) => nameNorm(e.name) === name)
      .map((e) => ({ kind, id: e.id })),
  );
  return treffer.length === 1 ? treffer[0] : null;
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

/** Template types whose field classes were measured in real GTM: GA4 event tag and Data Layer variable. */
export const GEMESSENE_TYPEN: ReadonlySet<string> = new Set(['gaawe', 'v']);

/** Template type of a tag or variable from the container data; '' when unknown (triggers: their view is not measured). */
export function vorlagenTyp(snap: Pick<Snapshot, 'tags' | 'variables'> | null, kind: EntityKind, id: string): string {
  if (!snap) return '';
  return (kind === 'tag' ? snap.tags[id]?.type : kind === 'variable' ? snap.variables[id]?.type : undefined) ?? '';
}

/**
 * Class of the field in the detail view (<type>--<key>), or null. Only a plain parameter key of a measured template
 * type: a table row (eventSettingsTable[x]) or a nested path has no measured element, an unknown type has no class.
 */
export function feldKlasse(typ: string, feld: string): string | null {
  if (!GEMESSENE_TYPEN.has(typ) || !/^\w+$/.test(feld)) return null;
  return `${typ}--${feld}`;
}

/** The part of a DOM element the visibility rule needs (tests pass plain objects). */
export interface Sichtbar {
  readonly offsetParent: unknown;
  closest(selector: string): unknown;
}

/** Shown in the page: laid out (offsetParent) and not hidden by AngularJS (ng-hide on it or an ancestor). */
export function istSichtbar(el: Sichtbar): boolean {
  return el.offsetParent !== null && !el.closest('.ng-hide');
}

/** The field element: exactly one match, and visible. 0, more than 1, or hidden = no dot (summary only). */
export function feldZiel<T extends Sichtbar>(treffer: readonly T[]): T | null {
  return treffer.length === 1 && istSichtbar(treffer[0]) ? treffer[0] : null;
}

export interface DetailEintrag {
  finding: Finding;
  severity: Severity;
  /** The rule's own fix for this element, or null. Never invented: without it there is no "How to fix". */
  fix: Fix | null;
}

export interface FeldMarke {
  feld: string;
  /** <type>--<key>, or null: then this field gets no dot. */
  klasse: string | null;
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

/** Findings of one element (template type `typ`, '' = unknown) for its detail view; null when it has none. */
export function detailBefunde(findings: readonly Finding[], kind: EntityKind, id: string, includeNaming: boolean, typ: string): DetailBefunde | null {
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
      const m = felder.get(s.feld) ?? { feld: s.feld, klasse: feldKlasse(typ, s.feld), eintraege: [] };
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

/** Text of one entry in a popover: what the problem is, and how to fix it only when the rule has a fix for this element. */
export function eintragText(e: DetailEintrag): { problem: string; meldung: string; fix: string | null } {
  return { problem: e.finding.title, meldung: e.finding.message, fix: e.fix ? e.fix.suggestion : null };
}
