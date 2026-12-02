// The values a finding rests on, per element: the element's whole configuration as loaded (type, name, parameters,
// triggers with their conditions, consent settings, paused) plus the variables it refers to. A marking in the Hub
// ("not an error") is tied to the fingerprint of these values: when one of them changes, it is a new fact and the
// marking no longer covers it. Taking the whole configuration is deliberately wide: a marking may lapse once too
// often, but never keeps hiding something that changed.
import type { EntityKind, GtmParameter, Snapshot } from '../shared/types';
import { Resolver } from './resolver';

const params = (list: GtmParameter[]): unknown => list.map((p) => [p.key ?? '', p.type ?? '', p.value ?? '', p.list ? params(p.list) : null, p.map ? params(p.map) : null]);

function variableFacts(snap: Snapshot, names: string[], depth: number, seen: Set<string>): unknown {
  const byName = new Map(Object.values(snap.variables).map((v) => [v.name, v]));
  return [...new Set(names)].sort().map((name) => {
    const v = byName.get(name);
    if (!v) return [name, snap.builtIns?.[name] ?? null];
    if (depth >= 3 || seen.has(name)) return [name, v.type];
    const inner = new Set(seen).add(name);
    return [name, v.type, params(v.parameters), variableFacts(snap, references(v.parameters), depth + 1, inner)];
  });
}

const references = (list: GtmParameter[]): string[] => Resolver.references(JSON.stringify(list));

/** Canonical facts of one element, or null when it is not in the snapshot. */
export function entityFacts(snap: Snapshot, kind: EntityKind, id: string): unknown {
  if (kind === 'tag') {
    const x = snap.tags[id];
    if (!x) return null;
    const trigger = (tid: string) => {
      const tr = snap.triggers[tid];
      return tr ? [tr.name, tr.type, Object.entries(tr.filters).map(([k, cs]) => [k, cs.map((c) => [c.op, c.negate, c.left, c.right])])] : [tid];
    };
    return [x.name, x.type, x.paused, x.consent ? [x.consent.status, [...x.consent.types].sort()] : null, params(x.parameters), x.firingTriggerIds.map(trigger), x.blockingTriggerIds.map(trigger), variableFacts(snap, references(x.parameters), 0, new Set())];
  }
  if (kind === 'trigger') {
    const x = snap.triggers[id];
    if (!x) return null;
    const conds = Object.entries(x.filters).map(([k, cs]) => [k, cs.map((c) => [c.op, c.negate, c.left, c.right])]);
    return [x.name, x.type, conds, variableFacts(snap, Resolver.references(JSON.stringify(conds)), 0, new Set())];
  }
  const x = snap.variables[id];
  return x ? [x.name, x.type, params(x.parameters), variableFacts(snap, references(x.parameters), 0, new Set([x.name]))] : null;
}
