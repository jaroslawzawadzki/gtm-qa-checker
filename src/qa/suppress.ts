// Applies "not an error" exceptions to a lint result. Works on the unfiltered findings, so adding or
// removing an exception can be re-applied instantly without re-running QA. Matching uses the
// language-independent Finding.key, so exceptions survive a language switch.
import type { Suppression } from '../shared/exceptions';
import { isHubRule } from './hubRules';
import { AGGREGATE_RULES, countSeverities, narrow, type LintResult } from './linter';
import type { EntityRef, Finding } from './rules';

/** Rules whose findings change as entities come and go – matched by rule + entities only. */
const KEY_INDEPENDENT = new Set([...AGGREGATE_RULES, 'consent-overview']);

/** Name key: the only identity that works across containers (ids are per container). */
export const entityKey = (e: Pick<EntityRef, 'kind' | 'name'>) => `${e.kind}:${e.name}`;
/** Id key: used for exceptions limited to one container, where the id is known and stable. */
export const entityIdKey = (e: Pick<EntityRef, 'kind' | 'id'>) => `${e.kind}:${e.id}`;

export interface HiddenFinding {
  finding: Finding;
  suppressions: Suppression[];
  /** Hidden by the Hub's knowledge base (a colleague's marking or a released exception): who, when, why. */
  remote?: { art: 'urteil' | 'ausnahme'; wer: string; wann: string | null; warum: string; bis?: string | null }[];
}

/**
 * Is the entity covered by the exception? A container exception that stored ids matches by id only: renaming the
 * tag keeps the exception, and another tag that later gets the same name is NOT covered. Exceptions for all
 * containers, and container exceptions stored before ids were recorded, match by name as before.
 */
function covers(s: Suppression, e: EntityRef, containerId?: string): boolean {
  if (s.containerId && s.containerId === containerId && s.entityIds?.length) return s.entityIds.includes(entityIdKey(e));
  return s.entities.includes(entityKey(e));
}

/**
 * Rules that report one finding per field since 2026-12-03 (key "tagId|path"). An exception stored before that holds
 * the tag id alone as its key and no longer matches any finding. It is not dropped silently: the panel names it once.
 */
export const FELD_REGELN = new Set(['ga4-pii', 'data-tag-purchase']);
export const verfallenDurchFeldteilung = (s: Suppression): boolean => FELD_REGELN.has(s.rule) && !s.findingKey.includes('|');

export function applySuppressions(result: LintResult, suppressions: Suppression[], containerId?: string): LintResult {
  const visible: Finding[] = [];
  const hidden: HiddenFinding[] = [];

  for (const f of result.allFindings) {
    // Hub rules cannot be hidden locally: an exception to a Hub rule is released in the Hub (person, reason, end
    // date), and the Hub result is binding. A local "not an error" would make the preview disagree with the Hub.
    const matching = isHubRule(f.rule)
      ? []
      : suppressions.filter(
          (s) =>
            s.rule === f.rule &&
            (!s.containerId || s.containerId === containerId) &&
            (KEY_INDEPENDENT.has(f.rule) || s.findingKey === f.key),
        );
    if (!matching.length) {
      visible.push(f);
      continue;
    }
    const remaining = f.entities.filter((e) => !matching.some((s) => covers(s, e, containerId)));
    if (!remaining.length) hidden.push({ finding: f, suppressions: matching });
    // Aggregate findings resurface with only the new entities; others resurface whole when new entities appear.
    else if (AGGREGATE_RULES.has(f.rule)) visible.push(narrow(f, new Set(remaining.map((e) => `${e.kind}:${e.id}`))));
    else visible.push(f);
  }

  const verfallen = suppressions.filter((s) => verfallenDurchFeldteilung(s) && (!s.containerId || s.containerId === containerId));
  return { ...result, findings: visible, hidden, counts: countSeverities(visible), verfallen };
}
