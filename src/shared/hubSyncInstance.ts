// The one Hub connection of the extension's pages, wired to the settings (switch hubSync, default off; Hub address
// and public client key). Kept apart from the QA code so that the Preview script can send thumbs without bundling
// the linter.
import { addAiRule, loadExceptions } from './exceptions';
import { approvedRules, extensionHub, proposeContainer, type HubResult, type HubStatus } from './hubSync';
import { HubTeamStore, mergeAiRules, mergeSettings, type MergedAiRule, type MergedSettings } from './hubTeam';
import { loadSettings } from './storage';
import type { LintResult } from '../qa/linter';

/** Last known state, for code that renders synchronously (refreshed on every Hub call). */
export const hubSyncState: { on: boolean; linkedAs: string | null; status: HubStatus | null } = { on: false, linkedAs: null, status: null };

const hub = extensionHub(
  async () => {
    hubSyncState.on = (await loadSettings()).hubSync === true;
    return hubSyncState.on;
  },
  async () => {
    const s = await loadSettings();
    return s.hubUrl && s.hubKey ? { url: s.hubUrl, apikey: s.hubKey } : null;
  },
);

export const hubSync = hub.sync;
export const hubLink = hub.link;
/** Calls as the linked person (device password added). Suggestions, protocol, website, single test. */
export const hubDevice = hub.device;
/** Team settings and team AI rules from the Hub (same switch as the markings: hubSync, default off). */
export const hubTeam = new HubTeamStore({ enabled: async () => (await loadSettings()).hubSync === true, transport: hub.device, store: hub.store });

/**
 * What an AI call through the Hub needs: the Hub address and the device password of the link. null without the Hub
 * switch, without a Hub address or without a link. The password never leaves the service worker except to the Hub.
 */
export async function hubAiAccess(): Promise<{ url: string; password: string } | null> {
  const s = await loadSettings();
  if (!s.hubSync || !s.hubUrl) return null;
  const password = await hubLink.password();
  return password ? { url: s.hubUrl, password } : null;
}

/** The settings the checks run with:the team's values from the Hub where it has them, the person's own otherwise. */
export async function effectiveSettings(): Promise<MergedSettings> {
  return mergeSettings(await loadSettings(), await hubTeam.team());
}

/** The AI rules in use: the team's from the Hub, then the person's own ("only mine"). */
export async function effectiveAiRules(): Promise<MergedAiRule[]> {
  return mergeAiRules((await loadExceptions()).aiRules, await hubTeam.team());
}

/**
 * "Also teach the AI": the rule is stored here as before (it works at once, only for this person) and, with the Hub
 * switch on, handed to the Hub as a rule proposal. Returns whether the local rule is new.
 */
export async function teachAi(text: string, details: { container?: string; regel?: string } = {}): Promise<boolean> {
  const added = await addAiRule(text);
  await hubTeam.propose(text, details).catch(() => undefined);
  return added;
}

/** Refreshes "linked as", the Hub's rule state and the released rules. Without the switch: nothing is asked. */
export async function refreshHub(): Promise<void> {
  if (!(await loadSettings()).hubSync) {
    Object.assign(hubSyncState, { on: false, linkedAs: null, status: null });
    return;
  }
  hubSyncState.on = true;
  hubSyncState.linkedAs = await hubLink.linkedAs();
  hubSyncState.status = hubSyncState.linkedAs ? await hubLink.refreshStatus(hub.device) : null;
  hubSyncState.linkedAs = await hubLink.linkedAs();
  // Read first, then report: the team's settings and AI rules, before a check runs with them.
  if (hubSyncState.linkedAs) await hubTeam.refresh();
  // Whatever waits in the outbox (markings, counts) is handed in; counting may be on again in the Hub.
  await hub.sync.refresh().catch(() => undefined);
}

/**
 * After a full QA run ("Check container" without "only changed"): per rule the number of findings goes to the Hub, with the
 * container id, the rule state the check ran with and the extension version. Only with the switch on and a linked
 * profile (HubSync.zaehlen checks both). Never throws.
 */
export async function countToHub(container: string | undefined, result: Pick<LintResult, 'allFindings' | 'limitedTo'>, regelstand: string): Promise<void> {
  await hub.sync.zaehlen({ container, result, regelstand, extensionVersion: chrome.runtime.getManifest().version }).catch(() => undefined);
}

/** Step 7: proposes the open container for the Hub's inventory, as the linked person. Throws without a link or connection. */
export async function proposeToHub(container: string | undefined, art: 'web' | 'server'): Promise<{ neu: boolean; bekannt: boolean }> {
  if (!(await loadSettings()).hubSync) throw new Error('Hub switch is off');
  return proposeContainer(hub.device, container, art);
}

/** Rule ids that may show "critical": released by a human in the Hub. Empty without a link or with the switch off. */
export const approvedHubRules = (): Set<string> => approvedRules(hubSyncState.status);

/** The Hub's result for one container (container, version, rule state, time), or null without a link / connection. */
export async function hubResult(container: string | undefined, versionId?: string): Promise<HubResult | null> {
  if (!container || !hubSyncState.on || !(await hubLink.linkedAs())) return null;
  try {
    return (await hub.device.rpc('agenten_ergebnis', { p_container: container, p_version_id: versionId ?? null })) as HubResult;
  } catch {
    return null;
  }
}
