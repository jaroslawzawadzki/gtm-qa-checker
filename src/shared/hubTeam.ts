// Team settings and team AI rules from the Tracking Hub (step 6, 2026-12-01). Pure logic plus a small store; no chrome.*
// here, so the tests can run it.
//
// What holds for everyone lives in the Hub (its setting "extension_team"). What a person adds in their own extension
// stays there and is shown as "only mine". "Also teach the AI" additionally becomes a rule proposal in the Hub: it
// reaches the whole team only after a human released it there.
import type { HubTransport, KeyValue } from './hubSync';
import { HubError } from './hubSync';
import type { Settings } from './storage';

export interface TeamAiRule {
  id: string;
  text: string;
  /** festlegung: from the Hub's team setting. regel: a proposal a human released in the Hub. */
  herkunft: 'festlegung' | 'regel';
  vorgeschlagen_von?: string;
}

export type TeamSettings = Partial<Pick<Settings, 'namingPattern' | 'expectedServerContainerUrl' | 'namingTaxonomy' | 'consentExempt' | 'financialKeywords'>>;

/** The Hub's answer (function agenten_geraet_team). `an: false`: the Hub's switch is off, nothing applies. */
export interface HubTeam {
  an: boolean;
  version?: number;
  einstellungen?: TeamSettings;
  ki_regeln?: TeamAiRule[];
}

export type Origin = 'team' | 'mine' | 'team+mine';

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const isOn = (team: HubTeam | null | undefined): team is HubTeam => !!team && team.an === true;

/** Team list first, then the person's own additions (entries the team list does not have). */
function mergeList(team: readonly string[] | undefined, mine: readonly string[]): { all: string[]; onlyMine: string[] } {
  const base = (team ?? []).map((x) => x.trim()).filter(Boolean);
  const known = new Set(base.map(norm));
  const onlyMine = mine.map((x) => x.trim()).filter((x) => x && !known.has(norm(x)));
  return { all: [...base, ...onlyMine], onlyMine };
}

export interface MergedSettings {
  settings: Settings;
  /** Per team-capable setting: where the value in use comes from. Empty without a team answer. */
  origin: Partial<Record<keyof TeamSettings, Origin>>;
  /** List entries that exist only in this extension ("only mine"). */
  onlyMine: { consentExempt: string[]; financialKeywords: { gross: string[]; net: string[]; neutral: string[] } };
}

/**
 * The settings the checks run with: the team's value where the Hub has one, the person's own value otherwise.
 * - Lists (consent exemptions, keywords): team entries plus the person's own additions.
 * - Text fields: the team's text when it is not empty; an empty team text leaves the person's own.
 * - Switches: the team's value when the Hub sends one.
 * Without a team answer (switch off, not linked, Hub's switch off) the local settings come back unchanged.
 */
export function mergeSettings(local: Settings, team: HubTeam | null | undefined): MergedSettings {
  const none = { consentExempt: [], financialKeywords: { gross: [], net: [], neutral: [] } };
  if (!isOn(team)) return { settings: local, origin: {}, onlyMine: none };
  const e = team.einstellungen ?? {};
  const origin: MergedSettings['origin'] = {};
  const settings: Settings = { ...local, financialKeywords: { ...local.financialKeywords } };

  for (const key of ['namingPattern', 'expectedServerContainerUrl'] as const) {
    // Taken as written (a naming rule is a pattern, a trailing blank can be part of it); only "empty" is judged trimmed.
    const teamText = typeof e[key] === 'string' ? (e[key] as string) : '';
    if (teamText.trim()) { settings[key] = teamText; origin[key] = 'team'; }
    else if (local[key].trim()) origin[key] = 'mine';
  }
  if (typeof e.namingTaxonomy === 'boolean') { settings.namingTaxonomy = e.namingTaxonomy; origin.namingTaxonomy = 'team'; }

  const exempt = mergeList(Array.isArray(e.consentExempt) ? e.consentExempt : undefined, local.consentExempt);
  if (Array.isArray(e.consentExempt)) { settings.consentExempt = exempt.all; origin.consentExempt = exempt.onlyMine.length ? 'team+mine' : 'team'; }

  const onlyMine = { consentExempt: Array.isArray(e.consentExempt) ? exempt.onlyMine : [], financialKeywords: { gross: [] as string[], net: [] as string[], neutral: [] as string[] } };
  if (e.financialKeywords && typeof e.financialKeywords === 'object') {
    let mine = false;
    for (const k of ['gross', 'net', 'neutral'] as const) {
      const m = mergeList(Array.isArray(e.financialKeywords[k]) ? e.financialKeywords[k] : undefined, local.financialKeywords[k]);
      if (Array.isArray(e.financialKeywords[k])) { settings.financialKeywords[k] = m.all; onlyMine.financialKeywords[k] = m.onlyMine; mine ||= m.onlyMine.length > 0; }
    }
    origin.financialKeywords = mine ? 'team+mine' : 'team';
  }
  return { settings, origin, onlyMine };
}

export interface MergedAiRule {
  text: string;
  origin: 'team' | 'mine';
  /** Local id (removable) for an own rule; the Hub's id for a team rule (not removable here). */
  id: string;
}

/** AI rules in use: the team's rules, then the person's own that the team does not already have (same text counts once). */
export function mergeAiRules(local: readonly { id: string; text: string }[], team: HubTeam | null | undefined): MergedAiRule[] {
  if (!isOn(team)) return local.map((r) => ({ id: r.id, text: r.text, origin: 'mine' as const }));
  const teamRules = (team.ki_regeln ?? []).filter((r) => r?.text?.trim());
  const known = new Set(teamRules.map((r) => norm(r.text)));
  return [
    ...teamRules.map((r) => ({ id: r.id, text: r.text.trim(), origin: 'team' as const })),
    ...local.filter((r) => !known.has(norm(r.text))).map((r) => ({ id: r.id, text: r.text, origin: 'mine' as const })),
  ];
}

const TEAM = 'hubTeam';
const PROPOSALS = 'hubAiProposals';

interface Proposal {
  text: string;
  details: { container?: string; regel?: string };
}

/** Reads the team values from the Hub, remembers the last answer, and hands rule proposals to the Hub. */
export class HubTeamStore {
  constructor(private readonly o: { enabled: () => boolean | Promise<boolean>; transport: HubTransport; store: KeyValue }) {}

  /** Last known team answer. Null with the switch off: then nothing from the Hub applies, not even a remembered answer. */
  async team(): Promise<HubTeam | null> {
    if (!(await this.o.enabled())) return null;
    const v = await this.o.store.get(TEAM);
    return v && typeof v === 'object' ? (v as HubTeam) : null;
  }

  /** Fetches the team values. Without a connection the last known answer stays. */
  async refresh(): Promise<HubTeam | null> {
    if (!(await this.o.enabled())) return null;
    try {
      const t = (await this.o.transport.rpc('agenten_team', {})) as HubTeam;
      await this.o.store.set(TEAM, t);
    } catch {
      // not linked or no connection: keep what we know
    }
    await this.flush();
    return this.team();
  }

  async pending(): Promise<Proposal[]> {
    const v = await this.o.store.get(PROPOSALS);
    return Array.isArray(v) ? (v as Proposal[]) : [];
  }

  /**
   * "Also teach the AI": the rule text as a proposal to the Hub. Queued first, so it is handed in later when there
   * is no connection or no link yet. The Hub counts the same text once.
   */
  async propose(text: string, details: Proposal['details'] = {}): Promise<{ queued: boolean; sent: boolean }> {
    const clean = text.trim().replace(/\s+/g, ' ');
    if (!clean || !(await this.o.enabled())) return { queued: false, sent: false };
    const list = await this.pending();
    if (!list.some((p) => norm(p.text) === norm(clean))) await this.o.store.set(PROPOSALS, [...list, { text: clean.slice(0, 1000), details }]);
    const { sent } = await this.flush();
    return { queued: true, sent: sent > 0 && !(await this.pending()).some((p) => norm(p.text) === norm(clean)) };
  }

  /** Hands in what waits. A proposal the Hub refuses for good (too short, switch off there) is dropped, not retried forever. */
  async flush(): Promise<{ sent: number; left: number }> {
    if (!(await this.o.enabled())) return { sent: 0, left: (await this.pending()).length };
    let sent = 0;
    const left: Proposal[] = [];
    for (const p of await this.pending()) {
      try {
        await this.o.transport.rpc('agenten_ki_regel_vorschlagen', { p_text: p.text, p_details: p.details });
        sent++;
      } catch (e) {
        const refused = e instanceof HubError && e.status >= 400 && e.status < 500 && e.code !== '28000' && e.code !== '55000';
        if (!refused) left.push(p);
      }
    }
    await this.o.store.set(PROPOSALS, left);
    return { sent, left: left.length };
  }
}
