// The one HubSync of the extension's pages, wired to the settings switch (hubSync, default off).
// Kept apart from the QA code so that the Preview script can send thumbs without bundling the linter.
import { extensionHubSync } from './hubSync';
import { loadSettings } from './storage';

/** Last known state of the switch, for code that renders synchronously (refreshed on every sync call). */
export const hubSyncState = { on: false };

export const hubSync = extensionHubSync(async () => {
  hubSyncState.on = (await loadSettings()).hubSync === true;
  return hubSyncState.on;
});
