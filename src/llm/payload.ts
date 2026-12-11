// Builds the JSON sent to the AI of the Tracking Hub: metadata and parameter structure only.
// The cleaning is the Hub's own file (src/hub/ki-bereinigung.mjs, via hub:sync), strict allowlist since 2026-12-12
// (decision Daniel): values only where field and format are on the list, every other value as its shape
// ([Text, n Zeichen], [Zahl], [leer]); no version or workspace names; finding texts keep names and paths, their values
// become shapes. providers.ts applies the same cleaning to the whole text once more, and the Hub a third time.
import type { DiffResult, FieldChange } from '../diff/diffEngine';
import type { LintResult } from '../qa/linter';
import type { GtmContext } from '../shared/types';
import { befundText, wertOderForm } from '../hub/ki-bereinigung.mjs';

const MAX_DETAILS = 6;

export function sanitizeText(text: string): string {
  return befundText(text);
}

function sanitizeValue(field: string, value: string | undefined) {
  return value === undefined ? undefined : wertOderForm(field, value);
}

function sanitizeField(f: FieldChange) {
  return { field: f.field, before: sanitizeValue(f.field, f.before), after: sanitizeValue(f.field, f.after) };
}

export function buildLlmPayload(context: GtmContext, diff: DiffResult | null, lint: LintResult | null, templates: Map<string, string>) {
  return {
    container: context.publicId ?? context.containerId,
    diff: diff && {
      // The side as its key (version:12, workspace:5), not its label: labels carry workspace and version names.
      from: diff.plan.base.scope,
      to: diff.plan.target.scope,
      publications: diff.timeline.map((t) => ({ version: t.versionId, changes: t.changes.length })),
      changes: diff.entities.map((e) => ({
        kind: e.kind,
        name: e.name,
        type: templates.get(e.type) ?? e.type,
        status: e.status,
        // Added entities: only the shape (field names), modified: the changed values.
        fields: e.status === 'modified' ? e.fields.map(sanitizeField) : e.fields.map((f) => f.field),
      })),
      revertedOrNetZero: diff.touchedButUnchanged.map((c) => c.name),
    },
    qa: lint && {
      counts: lint.counts,
      findings: lint.findings
        .filter((f) => f.severity !== 'info')
        .map((f) => ({ severity: f.severity, title: sanitizeText(f.title), details: f.details.slice(0, MAX_DETAILS).map(sanitizeText) })),
      // Names are included so the model never has to guess which tag a finding refers to.
      info: lint.findings
        .filter((f) => f.severity === 'info')
        .map((f) => ({ title: sanitizeText(f.title), entities: f.entities.slice(0, MAX_DETAILS).map((e) => e.name), more: Math.max(0, f.entities.length - MAX_DETAILS) })),
      sst: lint.sst && {
        hosts: lint.sst.hosts,
        routes: lint.sst.routes.map((r) => ({ bridge: r.bridge, tag: r.tag.name, events: r.events, fields: r.fields, userData: r.userData })),
      },
    },
  };
}
