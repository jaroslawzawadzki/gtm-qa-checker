// Applies the team's markings from the Hub to a lint result (only with the Hub switch on).
import { hubSync, hubSyncState } from '../shared/hubSyncInstance';
import { applyHubMarkings } from './hubMarks';
import type { LintResult } from './linter';

export { hubSync, hubSyncState };

/** Applies what the Hub knows as "not an error" for this container. With the switch off the result is unchanged. */
export async function withHubMarkings(result: LintResult, publicId: string | undefined): Promise<LintResult> {
  const { markings } = await hubSync.fetch(publicId);
  return applyHubMarkings(result, markings);
}
