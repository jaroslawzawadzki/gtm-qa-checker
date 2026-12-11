// Runs all QA rules on a snapshot. Optionally keeps only findings that involve given entities
// (e.g. what changed in the last diff).
import type { Settings } from '../shared/storage';
import type { EntityKind, ScopeKey, Snapshot } from '../shared/types';
import { getLang, LOCALE } from '../i18n';
import { abdrueckeAus } from '../hub/markierungen.mjs';
import { entityFacts } from './facts';
import { HUB_REGELSTAND, hubFindings } from './hubRules';
import { t } from './i18n';
import { Resolver } from './resolver';
import { ALL_RULES, buildReferenceIndex, type Finding, type LintContext, type Severity } from './rules';
import { fieldUses, tagEvents } from './semantics';
import { analyzeSst, type SstInventory } from './sst';
import type { HiddenFinding } from './suppress';
import type { Suppression } from '../shared/exceptions';
import type { VorschlaegeAntwort } from '../shared/vorschlaege';

export interface LintOptions {
  /** "kind:id" keys; when set, only findings touching one of these entities are kept. */
  onlyEntities?: Set<string>;
  /** cvt_… type -> custom template name. */
  templates?: Map<string, string>;
  /**
   * Rule ids a human released in the Hub ("hub:container.…"), fetched from the Hub at runtime. Only these may show
   * "critical". Empty by default: without a link to the Hub nothing is critical.
   */
  approved?: ReadonlySet<string>;
  /** The Hub's current rule state. When it differs from the bundled one, the result carries the note "rule state outdated". */
  hubRegelstand?: string;
}

export interface LintResult {
  scope: ScopeKey;
  scopeLabel: string;
  createdAt: number;
  /** Visible findings (after agency exceptions). */
  findings: Finding[];
  /** Every finding before exceptions – lets exceptions be re-applied without re-running QA. */
  allFindings: Finding[];
  /** Findings hidden by agency exceptions. */
  hidden: HiddenFinding[];
  /** Local exceptions that no longer match because their rule now reports per field (src/qa/suppress.ts). */
  verfallen?: Suppression[];
  counts: Record<Severity, number>;
  checked: Record<EntityKind, number>;
  /** Server-side routing (null when nothing is sent to a server container). */
  sst: SstInventory | null;
  /** Set when results were limited to changed entities. */
  limitedTo?: number;
  warnings: string[];
  /** Suggestions of the Tracking Hub for this container, read together with the markings (only with the Hub switch on). */
  vorschlaege?: { antwort: VorschlaegeAntwort; fresh: boolean } | null;
}

const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };

/** Rules that list many independent entities in one finding (one detail line per entity). */
export const AGGREGATE_RULES = new Set([
  'tag-paused', 'tag-no-trigger', 'tag-missing-trigger', 'unused-triggers', 'unused-variables', 'not-checkable',
  'naming-convention', 'naming-taxonomy',
  // Not 'consent-inconsistent': its value is the comparison with the other variants.
]);

/** Keeps only the in-scope entities of an aggregate finding (and their detail lines). */
export function narrow(f: Finding, only: Set<string>): Finding {
  const entities = f.entities.filter((e) => only.has(`${e.kind}:${e.id}`));
  // Detail lines carry no id, only the display name. A line is kept when it belongs to a kept entity and to no
  // dropped one (two entities may share a name: then the line stays, rather than hiding a kept entity's line).
  const names = entities.map((e) => e.name);
  const details = f.details.filter((d) => names.some((n) => d === n || d.startsWith(`${n} `) || d.startsWith(`${n}:`)));
  return { ...f, entities, details, title: f.title.replace(/\((\d+)(\/\d+)?\)/, `(${entities.length})`) };
}

export function countSeverities(findings: Finding[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { critical: 0, warning: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;
  return counts;
}

export function runLint(snap: Snapshot, settings: Settings, opts: LintOptions = {}): LintResult {
  const tags = Object.values(snap.tags);
  const triggers = Object.values(snap.triggers);
  const variables = Object.values(snap.variables);
  const resolver = new Resolver(snap);
  const ctx: LintContext = {
    snap,
    settings,
    resolver,
    tags,
    // "Not checkable" instead of guessing: a tag whose parameters were not loaded would pass every rule that reads
    // parameters. Such tags are left out of the rules and listed in one "not checkable" finding below.
    active: tags.filter((t) => !t.paused && t.paramsComplete),
    triggers,
    variables,
    uses: tags.flatMap((t) => fieldUses(t, resolver)),
    events: new Map(tags.map((t) => [t.id, tagEvents(t, snap)])),
    references: buildReferenceIndex(tags, triggers, variables),
    templates: opts.templates ?? new Map(),
    sstRouted: new Set(),
  };

  const sst = analyzeSst(ctx);
  for (const r of sst.inventory?.routes ?? []) ctx.sstRouted.add(r.tag.id);
  const approved = opts.approved ?? new Set<string>();
  let findings = [...ALL_RULES.flatMap((rule) => rule(ctx)), ...sst.findings, ...hubFindings(snap, ctx.templates, approved)];
  // "Critical" needs a rule a human has released in the Hub (opts.approved, read from the Hub). Everything else a rule
  // calls critical is shown as a warning: one place, so a new rule cannot bring an unreviewed "critical" with it.
  findings = findings.map((f) => (f.severity === 'critical' && !approved.has(f.rule) ? { ...f, severity: 'warning' as const } : f));
  const notLoaded = tags.filter((x) => !x.paused && !x.paramsComplete);
  if (notLoaded.length) {
    findings.push({
      rule: 'not-checkable',
      key: 'not-checkable',
      severity: 'info',
      title: t('notCheckableTitle', { count: notLoaded.length }),
      message: t('notCheckableMessage'),
      entities: notLoaded.map((x) => ({ kind: x.kind, id: x.id, name: x.name })),
      details: notLoaded.map((x) => `${x.name} [${x.type}]`),
    });
  }
  // Fingerprint of the fact behind each finding of an own rule (Hub rules bring theirs): what a marking in the Hub's
  // knowledge base is tied to. It contains the values of the element, so a changed element is a new fact.
  findings = findings.map((f) => {
    if (f.hubTreffer) return f;
    const abdruecke: Record<string, string> = {};
    for (const e of f.entities) abdruecke[`${e.kind}:${e.id}`] = abdrueckeAus({ regel: f.rule, schluessel: f.key, elemente: [{ kind: e.kind, id: e.id, werte: entityFacts(snap, e.kind, e.id) }] })[0];
    if (!f.entities.length) abdruecke[''] = abdrueckeAus({ regel: f.rule, schluessel: f.key })[0];
    return { ...f, abdruecke };
  });
  if (opts.onlyEntities) {
    const only = opts.onlyEntities;
    findings = findings
      .filter((f) => f.entities.some((e) => only.has(`${e.kind}:${e.id}`)))
      .map((f) => (AGGREGATE_RULES.has(f.rule) ? narrow(f, only) : f));
  }
  findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.title.localeCompare(b.title, LOCALE[getLang()]));

  const warnings: string[] = [];
  if (!snap.complete) warnings.push(t('warnIncomplete'));
  // The Hub checks with another rule state than the one bundled here: say so, the results may differ.
  if (opts.hubRegelstand && opts.hubRegelstand !== HUB_REGELSTAND) warnings.push(t('warnRuleStateOutdated'));
  const missing = [...tags, ...variables].filter((e) => !e.paramsComplete).length;
  if (missing) warnings.push(t('warnNoParams', { count: missing }));

  return {
    scope: snap.key,
    scopeLabel: snap.label,
    createdAt: Date.now(),
    findings,
    allFindings: findings,
    hidden: [],
    counts: countSeverities(findings),
    checked: { tag: tags.length, trigger: triggers.length, variable: variables.length },
    sst: sst.inventory,
    limitedTo: opts.onlyEntities?.size,
    warnings,
  };
}
