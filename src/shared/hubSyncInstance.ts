// The one Hub connection of the extension's pages, wired to the settings (switch hubSync, default off; Hub address
// and public client key). Kept apart from the QA code so that the Preview script can send thumbs without bundling
// the linter.
import { approvedRules, extensionHub, type HubResult, type HubStatus } from './hubSync';
import { loadSettings } from './storage';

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
