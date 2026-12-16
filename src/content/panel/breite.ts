import { localStore } from '../../shared/extensionContext';
// Width of the panel (Daniel 2026-12-14, item 11). Default stays compact at 372 px. A grip on the left edge drags it
// from 372 px up to half the window width, the keyboard moves it too (the grip is a WAI-ARIA separator), a double click
// on the grip resets to 372. The chosen width is kept per Chrome profile (chrome.storage.local).
// Pure logic first, so the tests run it as it is; griffAnbringen() is the DOM part.
// From about 520 px the suggestion cards put old and new side by side (container query in vorschlagKarte.ts).

export const BREITE_STANDARD = 372;
export const BREITE_SCHRITT = 16;
export const BREITE_SCHRITT_GROSS = 64;
export const BREITE_SPEICHER = 'panelBreite';

/** Widest the panel may be: half the window, never below the default. */
export function breiteMax(fenster: number): number {
  return Math.max(BREITE_STANDARD, Math.floor(fenster / 2));
}

/** A width inside the allowed range; anything that is not a number is the default. */
export function breiteBegrenzt(w: unknown, fenster: number): number {
  if (typeof w !== 'number' || !Number.isFinite(w)) return BREITE_STANDARD;
  return Math.min(breiteMax(fenster), Math.max(BREITE_STANDARD, Math.round(w)));
}

/**
 * Width after a key on the grip; null for every other key. The grip is the left edge of a panel fixed to the right:
 * Left widens, Right narrows (Shift: bigger steps), Home is the default, End the widest.
 */
export function breiteNachTaste(w: number, key: string, shift: boolean, fenster: number): number | null {
  const schritt = shift ? BREITE_SCHRITT_GROSS : BREITE_SCHRITT;
  if (key === 'ArrowLeft') return breiteBegrenzt(w + schritt, fenster);
  if (key === 'ArrowRight') return breiteBegrenzt(w - schritt, fenster);
  if (key === 'Home') return BREITE_STANDARD;
  if (key === 'End') return breiteMax(fenster);
  return null;
}

/** Width while dragging: the panel ends at the right window edge, so it is the distance of the pointer to that edge. */
export function breiteAusZeiger(clientX: number, fenster: number): number {
  return breiteBegrenzt(fenster - clientX, fenster);
}

/** Puts the grip on the panel, applies the stored width and keeps it. Returns the grip (its label follows the language). */
export function griffAnbringen(panel: HTMLElement): HTMLElement {
  const griff = document.createElement('div');
  griff.className = 'breite-griff';
  griff.setAttribute('role', 'separator');
  griff.setAttribute('aria-orientation', 'vertical');
  griff.setAttribute('aria-valuemin', String(BREITE_STANDARD));
  griff.tabIndex = 0;
  // gewuenscht: the chosen width; breite: what the window allows of it right now.
  let gewuenscht: unknown = BREITE_STANDARD;
  let breite = BREITE_STANDARD;

  const anzeigen = () => {
    breite = breiteBegrenzt(gewuenscht, window.innerWidth);
    panel.style.width = `${breite}px`;
    griff.setAttribute('aria-valuenow', String(breite));
    griff.setAttribute('aria-valuemax', String(breiteMax(window.innerWidth)));
  };
  const setzen = (w: unknown, merken: boolean) => {
    gewuenscht = w;
    anzeigen();
    if (merken) void localStore.set({ [BREITE_SPEICHER]: breite }).catch(() => undefined);
  };
  setzen(BREITE_STANDARD, false);
  void localStore
    .get(BREITE_SPEICHER)
    .then((r) => setzen(r[BREITE_SPEICHER], false))
    .catch(() => undefined);

  griff.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    griff.setPointerCapture(e.pointerId);
    griff.classList.add('zieht');
    const ziehen = (m: PointerEvent) => setzen(breiteAusZeiger(m.clientX, window.innerWidth), false);
    const ende = () => {
      griff.removeEventListener('pointermove', ziehen);
      griff.removeEventListener('pointerup', ende);
      griff.removeEventListener('pointercancel', ende);
      griff.classList.remove('zieht');
      setzen(breite, true);
    };
    griff.addEventListener('pointermove', ziehen);
    griff.addEventListener('pointerup', ende);
    griff.addEventListener('pointercancel', ende);
  });
  griff.addEventListener('keydown', (e: KeyboardEvent) => {
    const w = breiteNachTaste(breite, e.key, e.shiftKey, window.innerWidth);
    if (w === null) return;
    e.preventDefault();
    e.stopPropagation();
    setzen(w, true);
  });
  griff.addEventListener('dblclick', () => setzen(BREITE_STANDARD, true));
  // A narrower window may make the chosen width too wide: shown narrower, the choice and the stored value stay.
  window.addEventListener('resize', anzeigen);
  panel.prepend(griff);
  return griff;
}
