// Keyboard of the panel's tab list (WAI-ARIA tabs pattern). Pure logic, so the tests run it as it is; the DOM part is
// renderNav() in panel.ts.
// Cowork test in real GTM, 2026-12-11: ArrowRight did not switch, no focus in the panel after a click. Since then a
// click on a tab always puts the focus on the selected tab, also when the click comes without a mouse focus.

/** Index of the tab Left / Right go to (wrapping at both ends); null for every other key. */
export function tabNachTaste(i: number, key: string, anzahl: number): number | null {
  if (anzahl < 1) return null;
  if (key === 'ArrowRight') return (i + 1) % anzahl;
  if (key === 'ArrowLeft') return (i + anzahl - 1) % anzahl;
  return null;
}

/** One tab stop for the whole tab list: only the selected tab is reachable with Tab. */
export function tabStop(ausgewaehlt: boolean): '0' | '-1' {
  return ausgewaehlt ? '0' : '-1';
}
