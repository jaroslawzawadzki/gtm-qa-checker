// Decisions made in this tab, per suggestion id, with the time. Kept in sessionStorage, so the card and the panel
// label still show "Im Arbeitsbereich angelegt" after the GTM view reloaded. The Hub is the store of record; this is
// only for display until the Hub answers with the new state.
import type { LokalerStand } from './vorschlagAnzeige';

const KEY = 'gtmqa-vorschlag-stand';

function lesen(): Record<string, LokalerStand> {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, LokalerStand>) : {};
  } catch {
    return {};
  }
}

export function lokalerStand(id: number): LokalerStand | null {
  const s = lesen()[String(id)];
  return s && (s.art === 'ja' || s.art === 'nein') && typeof s.zeit === 'number' ? s : null;
}

export function merkeStand(id: number, art: 'ja' | 'nein', zeit = Date.now()): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...lesen(), [String(id)]: { art, zeit } }));
  } catch {
    // Storage blocked: the state is shown until the next render only.
  }
}
