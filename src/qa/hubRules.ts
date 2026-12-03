// Runs the Tracking Hub container rules (seven since 2026-12-01) on a snapshot, with the SAME rule code as the Hub
// (src/hub/container-regeln.mjs is a verbatim copy, see scripts/hub-sync.mjs). This file only converts the
// extension's normalized snapshot into the Tag Manager API shape the Hub rules read, and their result into findings.
//
// The local result is a preview. Binding is the Hub's result. All rules are drafts ("Testentwurf"): a hit is a
// suspicion, never "critical", until Daniel or Jaro have released the rule in the Hub.
import { CONTAINER_REGELN, hinweise, regelstand, wendeAn, type HubContainer, type HubEingabe, type HubErgebnis } from '../hub/container-regeln.mjs';
import type { GtmCondition, GtmParameter, GtmTag, Snapshot } from '../shared/types';
import { defineMessages } from '../i18n';
import type { EntityRef, Finding } from './rules';
import { hubStellen } from './stellen';

const t = defineMessages({
  en: {
    hit: 'Hub rule (draft, suspicion): {rule} ({count})',
    hitMessage: '{text} — Same rule code as the Tracking Hub ({state}). Local preview only; the Hub result is binding.',
    notCheckable: 'Hub rule not checkable: {rule}',
    fastScriptPaused: 'FAST Script is paused: not checkable, check live ({count})',
    fastScriptPausedMessage: 'Not an error and not exempt: from the container alone nobody can tell whether FAST runs through the page code. Look at the live page. Same fixed note as in the Tracking Hub.',
    notCheckableMessage: 'Not decided instead of guessed: {reason}',
    incomplete: 'parameters of {count} tag(s) are not loaded (load the full workspace/version)',
    uncertain: 'not decidable: {reason}',
  },
  de: {
    hit: 'Hub-Regel (Testentwurf, Verdacht): {rule} ({count})',
    hitMessage: '{text} — Gleicher Regel-Code wie im Tracking Hub ({state}). Nur lokale Vorschau; verbindlich ist das Ergebnis des Hubs.',
    notCheckable: 'Hub-Regel nicht prüfbar: {rule}',
    fastScriptPaused: 'FAST Script ist pausiert: nicht prüfbar, live nachsehen ({count})',
    fastScriptPausedMessage: 'Kein Fehler und keine Ausnahme: aus dem Container allein ist nicht entscheidbar, ob FAST über den Seitencode läuft. Auf der Live-Seite nachsehen. Derselbe feste Hinweis wie im Tracking Hub.',
    notCheckableMessage: 'Nicht entschieden statt geraten: {reason}',
    incomplete: 'Parameter von {count} Tag(s) sind nicht geladen (Workspace/Version vollständig laden)',
    uncertain: 'nicht entscheidbar: {reason}',
  },
  pl: {
    hit: 'Reguła Hub (wersja robocza, podejrzenie): {rule} ({count})',
    hitMessage: '{text} — Ten sam kod reguł co w Tracking Hub ({state}). Tylko lokalny podgląd; wiążący jest wynik z Huba.',
    notCheckable: 'Reguła Hub nie do sprawdzenia: {rule}',
    fastScriptPaused: 'FAST Script jest wstrzymany: nie da się sprawdzić, zobacz na żywo ({count})',
    fastScriptPausedMessage: 'To nie błąd i nie wyjątek: z samego kontenera nie da się stwierdzić, czy FAST działa przez kod strony. Sprawdź na stronie na żywo. Ta sama stała uwaga co w Tracking Hub.',
    notCheckableMessage: 'Brak rozstrzygnięcia zamiast zgadywania: {reason}',
    incomplete: 'parametry {count} tagów nie są wczytane (wczytaj cały workspace/wersję)',
    uncertain: 'nie do rozstrzygnięcia: {reason}',
  },
});

/** Rule state of the bundled Hub rule code: "key@version;…" – built the same way as agenten.container_regelstand() in the Hub. */
export const HUB_REGELSTAND: string = regelstand();

// Which rules may be shown as "critical" is not decided here: the list of rules a human released comes from the Hub
// at runtime (agenten_geraet_status, see src/shared/hubSync.ts approvedRules) and is passed to the linter. Without a
// link to the Hub the list is empty and nothing is critical.

const HUB_PREFIX = 'hub:';
export const isHubRule = (rule: string): boolean => rule.startsWith(HUB_PREFIX);

type ApiParameter = { type?: string; key?: string; value?: string; list?: ApiParameter[]; map?: ApiParameter[] };
const parameter = (p: GtmParameter): ApiParameter => ({ type: p.type, key: p.key, value: p.value, list: p.list?.map(parameter), map: p.map?.map(parameter) });
const condition = (c: GtmCondition) => ({ type: c.op, negate: c.negate, parameter: [{ key: 'arg0', value: c.left }, { key: 'arg1', value: c.right }] });

/** The snapshot as a container version in the Tag Manager API shape (ids stay ids, nothing is matched by name). */
export function snapshotToApi(snap: Snapshot, templates: Map<string, string> = new Map()): HubContainer {
  return {
    // Template names by tag type id (cvt_…). The Hub rules recognise FAST by the template name, never by the tag name.
    customTemplate: [...templates].map(([typ, name]) => ({ typ, name })),
    tag: Object.values(snap.tags).map((x) => ({
      tagId: x.id,
      name: x.name,
      type: x.type,
      paused: x.paused,
      firingTriggerId: x.firingTriggerIds,
      blockingTriggerId: x.blockingTriggerIds,
      consentSettings: x.consent ? { consentStatus: x.consent.status, consentType: { type: 'list', list: x.consent.types.map((value) => ({ type: 'template', value })) } } : undefined,
      parameter: x.parameters.map(parameter),
    })),
    trigger: Object.values(snap.triggers).map((x) => ({
      triggerId: x.id,
      name: x.name,
      type: x.type,
      filter: x.filters.filter.map(condition),
      customEventFilter: x.filters.customEventFilter.map(condition),
      autoEventFilter: x.filters.autoEventFilter.map(condition),
    })),
    variable: Object.values(snap.variables).map((x) => ({ variableId: x.id, name: x.name, type: x.type, parameter: x.parameters.map(parameter) })),
  };
}

/** Server containers are recognised by their tag types (sgtm…), not by a name. */
export const isServerContainer = (tags: GtmTag[]): boolean => tags.some((x) => x.type.startsWith('sgtm'));

/**
 * Why the snapshot cannot be judged at all, or null. A tag whose parameters were not loaded would look "clean" to
 * every rule – that would be guessing, so the rules are not run and report "not checkable" instead.
 */
export function hubNotCheckableReason(snap: Snapshot): string | null {
  const missing = Object.values(snap.tags).filter((x) => !x.paused && !x.paramsComplete).length;
  return missing ? t('incomplete', { count: missing }) : null;
}

/** Raw Hub results for a snapshot (one container: the partner container is unknown locally). */
export function runHubRules(snap: Snapshot, templates: Map<string, string> = new Map()): HubErgebnis[] {
  const reason = hubNotCheckableReason(snap);
  if (reason) return CONTAINER_REGELN.map((r) => ({ regel: r.schluessel, version: r.version, zustand: 'nicht_pruefbar' as const, treffer: [], unsicher: [], grund: reason }));
  const api = snapshotToApi(snap, templates);
  const eingabe: HubEingabe = isServerContainer(Object.values(snap.tags)) ? { web: null, server: api } : { web: api, server: null };
  return CONTAINER_REGELN.map((r) => wendeAn(r, eingabe));
}

/** Hub results as findings. Hits are warnings (suspicion), "not checkable" is info; fulfilled rules produce nothing. */
export function hubFindings(snap: Snapshot, templates: Map<string, string> = new Map(), approved: ReadonlySet<string> = new Set()): Finding[] {
  const findings: Finding[] = [];
  const refOf = (id: string | null, name: string): EntityRef => ({ kind: 'tag', id: id ?? '', name: id && snap.tags[id] ? snap.tags[id].name : name });
  const server = isServerContainer(Object.values(snap.tags));
  for (const e of runHubRules(snap, templates)) {
    const regel = CONTAINER_REGELN.find((r) => r.schluessel === e.regel)!;
    // A rule about the other kind of container does not apply here. Saying "not checkable: web container not read"
    // on a server container would be noise, not information.
    if ((server && regel.braucht === 'container_web') || (!server && regel.braucht === 'container_server')) continue;
    // Display name from the Hub (the key stays the identity); older rule files without a name fall back to the key.
    const short = regel.name ?? e.regel.replace(/^container\./, '');
    if (e.zustand === 'verletzt') {
      findings.push({
        rule: HUB_PREFIX + e.regel,
        key: `${e.regel}@${e.version}`,
        // Critical only for a rule a human released in the Hub with urgency "kritisch"; a draft is a suspicion.
        severity: approved.has(HUB_PREFIX + e.regel) && regel.dringlichkeit === 'kritisch' ? 'critical' : 'warning',
        title: t('hit', { rule: short, count: e.treffer.length }),
        message: t('hitMessage', { text: regel.text, state: `${e.regel}@${e.version}` }),
        entities: e.treffer.map((x) => refOf(x.tag_id, x.tag)),
        hubTreffer: e.treffer.map((x) => ({ tag_id: x.tag_id, abdruck: x.abdruck })),
        // The exact place from the fields the Hub rule records with each hit (the Hub rule file stays unchanged).
        stellen: e.treffer.flatMap((x) => hubStellen(snap, refOf(x.tag_id, x.tag), x.felder ?? {})),
        details: [...e.treffer.map((x) => `${x.tag} [${x.typ}]: ${x.grund}`), ...e.unsicher.map((x) => `${x.tag} [${x.typ}]: ${t('uncertain', { reason: x.grund })}`),
          // The reason recorded at the rule in the Hub (e.g. a decision and the evaluation it refers to), verbatim.
          ...(regel.begruendung ? [regel.begruendung] : [])],
      });
    } else if (e.zustand === 'nicht_pruefbar') {
      findings.push({
        rule: HUB_PREFIX + e.regel,
        key: `${e.regel}@${e.version}|nicht_pruefbar`,
        severity: 'info',
        title: t('notCheckable', { rule: short }),
        message: t('notCheckableMessage', { reason: e.grund ?? regel.nicht_pruefbar }),
        entities: e.unsicher.map((x) => refOf(x.tag_id, x.tag)),
        details: e.unsicher.map((x) => `${x.tag} [${x.typ}]: ${x.grund}`),
      });
    }
  }
  // Fixed notes from the Hub's rule file that carry no verdict. A paused FAST Script tag: whether FAST runs through
  // the page code cannot be decided from the container, so it is neither exempted nor an error (decision Daniel,
  // 2026-12-02). Always "not checkable, check live", the same in the Hub and here.
  const api = snapshotToApi(snap, templates);
  for (const hint of hinweise(server ? { web: null, server: api } : { web: api, server: null })) {
    if (hint.art !== 'fast_script_pausiert' || !hint.schluessel) continue;
    findings.push({
      rule: HUB_PREFIX + hint.schluessel,
      key: `${hint.schluessel}@${hint.version}|nicht_pruefbar`,
      severity: 'info',
      title: t('fastScriptPaused', { count: hint.anzahl }),
      message: t('fastScriptPausedMessage'),
      entities: (hint.tags ?? []).map((x) => refOf(x.tag_id, x.tag)),
      details: (hint.tags ?? []).map((x) => x.tag),
    });
  }
  return findings;
}
