// Markings from the Hub's knowledge base applied to a lint result: what a colleague marked "not an error" (or a
// released exception) hides the finding here too, with who, when and why. Which facts a marking covers is decided
// by the SAME code as in the Hub (src/hub/markierungen.mjs, a verbatim copy): the fingerprint of the fact.
import { abdrueckeAus, verdecktVon, type HubMarkierung } from '../hub/markierungen.mjs';
import { countSeverities, narrow, type LintResult } from './linter';
import type { EntityRef, Finding } from './rules';

/** The fact fingerprints of a finding, per entity (or one for the finding as a whole when it has no entities). */
export function findingMarks(f: Finding): { abdruck: string; entity: EntityRef | null }[] {
  if (f.hubTreffer) {
    // Hub rule: the fingerprints come from the Hub rule code itself (tag, triggers, consent settings).
    return f.hubTreffer.map((x) => ({ abdruck: x.abdruck, entity: f.entities.find((e) => e.kind === 'tag' && e.id === x.tag_id) ?? null }));
  }
  // Own rule: the linter computed the fingerprints with the element's values (src/qa/facts.ts). A finding that did
  // not come from the linter (Preview note) has only rule, key and element id to offer.
  const of = (e: EntityRef | null) => f.abdruecke?.[e ? `${e.kind}:${e.id}` : ''] ?? abdrueckeAus({ regel: f.rule, schluessel: f.key, elemente: e ? [e] : [] })[0];
  if (!f.entities.length) return [{ abdruck: of(null), entity: null }];
  return f.entities.map((e) => ({ abdruck: of(e), entity: e }));
}

/** Why a finding (or part of it) is hidden: the marking from the Hub. */
export interface RemoteNote {
  art: 'urteil' | 'ausnahme';
  wer: string;
  wann: string | null;
  warum: string;
  bis?: string | null;
}

/**
 * Hides what the Hub knows as "not an error". A finding whose facts are all covered moves to hidden with the notes;
 * a partly covered finding stays with the uncovered entities only. A finding that would be critical is hidden only
 * by a marking of a releaser (Daniel or Jaro), as in the Hub.
 */
export function applyHubMarkings(result: LintResult, markings: HubMarkierung[]): LintResult {
  if (!markings.length) return result;
  const findings: Finding[] = [];
  const hidden = [...result.hidden];
  for (const f of result.findings) {
    const marks = findingMarks(f);
    const covered = marks.map((m) => ({ m, by: verdecktVon(markings, f.rule, m.abdruck, { kritisch: f.severity === 'critical' }) }));
    const notes: RemoteNote[] = [];
    for (const { by } of covered) {
      if (by && !notes.some((n) => n.wer === by.wer && n.wann === by.wann && n.warum === by.warum)) notes.push({ art: by.art, wer: by.wer, wann: by.wann, warum: by.warum, bis: by.bis ?? null });
    }
    if (!notes.length) findings.push(f);
    else if (covered.every((c) => c.by)) hidden.push({ finding: f, suppressions: [], remote: notes });
    else {
      const left = covered.filter((c) => !c.by && c.m.entity).map((c) => `${c.m.entity!.kind}:${c.m.entity!.id}`);
      findings.push({ ...narrow(f, new Set(left)), hubTreffer: f.hubTreffer?.filter((x) => covered.some((c) => !c.by && c.m.abdruck === x.abdruck)) });
    }
  }
  return { ...result, findings, hidden, counts: countSeverities(findings) };
}
