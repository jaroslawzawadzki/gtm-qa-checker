// Builds the sanitized JSON sent to the AI of the Tracking Hub: metadata and parameter structure only.
// The cleaning is the Hub's own file (src/hub/ki-bereinigung.mjs, via hub:sync), so the extension and the Hub remove the
// same things: Custom HTML / Custom JS code, secrets, personal fields, e-mail addresses, phone numbers, URL queries.
import type { DiffResult, FieldChange } from '../diff/diffEngine';
import type { LintResult } from '../qa/linter';
import type { GtmContext } from '../shared/types';
import { bereinigeText, bereinigeWert } from '../hub/ki-bereinigung.mjs';

const MAX_VALUE = 160;
const MAX_DETAILS = 6;

export function sanitizeText(text: string): string {
  return bereinigeText(text.replace(/Custom JS \([^)]*…\)/g, 'Custom JS')).slice(0, 400);
}

function sanitizeValue(field: string, value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const clean = bereinigeWert(field, value);
  return clean.length > MAX_VALUE ? `${clean.slice(0, MAX_VALUE)}…` : clean;
}

function sanitizeField(f: FieldChange) {
  return { field: f.field, before: sanitizeValue(f.field, f.before), after: sanitizeValue(f.field, f.after) };
}

export function buildLlmPayload(context: GtmContext, diff: DiffResult | null, lint: LintResult | null, templates: Map<string, string>) {
  return {
    container: context.publicId ?? context.containerId,
    diff: diff && {
      scope: diff.plan.description,
      from: diff.plan.base.label,
      to: diff.plan.target.label,
      publications: diff.timeline.map((t) => ({ version: t.versionId, name: t.name, changes: t.changes.length })),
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
      scope: lint.scopeLabel,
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
