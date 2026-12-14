// The block "Vorschläge" of the panel (Daniel 2026-12-14): one row per change with a tick box, old and new, grouped
// by change kind, and one button "Ausgewählte umsetzen (n)" with a confirmation in the panel.
// Pure logic: no chrome.*, no DOM. The rows are drawn by panel/qaTab.ts.
//
// What stays as it was: every change is its own write through the same Yes action as the single card (service worker,
// every bolt there, Hub protocol per change). Nothing is ticked by default, a tick is only possible where the single
// card has a Yes button, and nothing is written before the confirmation.
import { etikett, type LokalerStand, type VorschlagKarte } from './vorschlagAnzeige';

type Stand = (id: number) => LokalerStand | null;

/** May this row be ticked? Exactly when its card has a Yes button: Yes allowed, write path set up, not decided. */
export function waehlbar(k: VorschlagKarte, stand: LokalerStand | null, schreibenEingerichtet: boolean): boolean {
  return schreibenEingerichtet && k.ja === true && etikett(k, stand) === 'vorschlag';
}

const ART_RANG = ['T1', 'T2', 'T3'];

/** The cards grouped by change kind: T1, T2, T3, then every other kind in the order it first appears. */
export function gruppen(karten: readonly VorschlagKarte[]): { art: string; karten: VorschlagKarte[] }[] {
  const nach = new Map<string, VorschlagKarte[]>();
  for (const k of karten) {
    const liste = nach.get(k.vorschlag.art);
    if (liste) liste.push(k);
    else nach.set(k.vorschlag.art, [k]);
  }
  const rang = (art: string): number => (ART_RANG.includes(art) ? ART_RANG.indexOf(art) : ART_RANG.length);
  return [...nach.entries()]
    .map(([art, liste], i) => ({ art, karten: liste, i }))
    .sort((a, b) => rang(a.art) - rang(b.art) || a.i - b.i)
    .map(({ art, karten: liste }) => ({ art, karten: liste }));
}

/**
 * The ticked cards that may still be written, in the order shown. A tick on a row that lost its Yes meanwhile
 * (decided, switch off, value changed) does not count: the number on the button is the number of writes.
 */
export function gewaehlte(karten: readonly VorschlagKarte[], auswahl: ReadonlySet<number>, stand: Stand, schreibenEingerichtet: boolean): VorschlagKarte[] {
  return gruppen(karten)
    .flatMap((g) => g.karten)
    .filter((k) => auswahl.has(k.vorschlag.vorschlag_id) && waehlbar(k, stand(k.vorschlag.vorschlag_id), schreibenEingerichtet));
}

export interface UmsetzErgebnis {
  ok: boolean;
  text: string;
}

/**
 * Writes the given cards one after the other, never two at once (each write reads the workspace first). A refused or
 * failed write does not stop the others: every change stands for itself and gets its own result. Used for the rule
 * suggestions and for the suggestions of Claude alike.
 */
export async function setzeUm<T>(
  karten: readonly T[],
  ja: (k: T) => Promise<UmsetzErgebnis>,
  melde: (k: T, r: UmsetzErgebnis | null) => void = () => undefined,
): Promise<{ angelegt: number; fehler: number }> {
  let angelegt = 0;
  let fehler = 0;
  for (const k of karten) {
    melde(k, null);
    let r: UmsetzErgebnis;
    try {
      r = await ja(k);
    } catch {
      r = { ok: false, text: '' };
    }
    if (r.ok === true) angelegt++;
    else fehler++;
    melde(k, { ok: r.ok === true, text: r.text });
  }
  return { angelegt, fehler };
}
