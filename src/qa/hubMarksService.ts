// Applies the team's markings from the Hub to a lint result and attaches the Hub's suggestions for the container
// (only with the Hub switch on). Read first, then show: both are fetched before the result is shown (Satz C).
import { hubSync, hubSyncState } from '../shared/hubSyncInstance';
import { applyHubMarkings } from './hubMarks';
import type { LintResult } from './linter';

export { hubSync, hubSyncState };

/** Applies what the Hub knows as "not an error" for this container. With the switch off the result is unchanged. */
export async function withHubMarkings(result: LintResult, publicId: string | undefined): Promise<LintResult> {
  const [{ markings }, vorschlaege] = await Promise.all([hubSync.fetch(publicId), hubSync.vorschlaege(publicId)]);
  const marked = applyHubMarkings(result, markings);
  return { ...marked, vorschlaege: vorschlaege.antwort.faelle.length || vorschlaege.antwort.website.host || vorschlaege.fresh ? vorschlaege : null };
}
