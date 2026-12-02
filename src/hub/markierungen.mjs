/**
 * Markierungen (Auftrag Daniel, 01.12.2026): "kein Fehler" und Daumen aus der Extension als Urteil eines Menschen in der
 * Wissensdatenbank, und zurueck. Dieses Modul traegt nur die reine Logik, die auf beiden Seiten dieselbe sein muss:
 * wie aus einem Befund die Abdruecke werden, wie eine Meldung aussieht, und wann eine Markierung einen Treffer verdeckt.
 * Kein Netz, keine Datenbank, keine Importe: dieselbe Datei laeuft im Hub (Node) und in der Extension (gtm-qa-checker,
 * src/hub/). Wer hier etwas aendert, zieht die Kopie dort nach (dort: npm run hub:sync, der Test vergleicht die Pruefsumme).
 *
 * Datenbank-Seite: database/2026-12-01b_agenten_markierungen.sql (public.agenten_markierung_melden, public.agenten_markierungen_lesen,
 * Sicht agenten.markierung_aktiv). Schalter: Festlegung markierungen.an, Standard aus.
 */

const text = (s) => (s === null || s === undefined ? "" : String(s));
const liste = (x) => (Array.isArray(x) ? x : x === null || x === undefined ? [] : [x]);

/** Abdruck ohne Krypto-Bibliothek (FNV-1a, zweimal 32 Bit): 16 Hex-Zeichen, in Node und Browser gleich. Wie in container-regeln.mjs. */
export function abdruckAus(teile) {
  const s = JSON.stringify(teile);
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c ^ (i & 0xff), 0x01000193);
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}

const SCHLUESSEL = /^[a-z0-9_.:-]{2,120}$/;
/**
 * Regel-Schluessel im Hub. Eine Hub-Regel behaelt ihren Schluessel (container.…). Eine eigene Regel der Extension bekommt
 * den Vorsatz "extension." und wird klein und ohne Sonderzeichen geschrieben: sie ist im Hub als Regel der Extension erkennbar.
 */
export function regelSchluessel(regel) {
  const r = text(regel).replace(/^hub:/, "");
  if (r.startsWith("container.")) return r;
  return "extension." + r.toLowerCase().replace(/[^a-z0-9_.:-]+/g, "-").slice(0, 100);
}

/**
 * Abdruecke der Sachverhalte, fuer die eine Markierung gilt.
 *   Hub-Regel: die Abdruecke der Treffer (aus container-regeln.mjs: Tag, Ausloeser, Einwilligung). nurTags grenzt auf Tag-Kennungen ein.
 *   Regel der Extension: je Element ein Abdruck aus Regel, Schluessel des Befunds, Art:Kennung des Elements UND den
 *   Werten, auf die sich die Regel stuetzt (werte am Element: seine Einstellung samt Ausloesern, Einwilligung und den
 *   Variablen, auf die es verweist). Ohne Element einer fuer den Befund als Ganzes (mit werte, wenn es welche gibt).
 *   Aendert sich einer dieser Werte, ist es ein neuer Sachverhalt, und eine Markierung fuer den alten greift nicht mehr.
 *   Ein Abdruck ohne Werte (nur Kennung) gilt weiter, auch wenn sich der Inhalt aendert: deshalb gibt die Extension
 *   die Werte immer mit (Auftrag Daniel, 01.12.2026, Schritt 0).
 */
export function abdrueckeAus({ regel, treffer = null, schluessel = "", elemente = [], nurTags = null, werte = null }) {
  if (treffer) {
    const nur = nurTags ? new Set(liste(nurTags).map(text)) : null;
    return [...new Set(liste(treffer).filter((t) => !nur || nur.has(text(t?.tag_id))).map((t) => text(t?.abdruck)).filter(Boolean))].sort();
  }
  const basis = ["extension", regelSchluessel(regel), text(schluessel)];
  const mit = (teile, w) => abdruckAus(w === null || w === undefined ? teile : [...teile, w]);
  const el = liste(elemente).map((e) => ({ id: `${text(e?.kind)}:${text(e?.id)}`, werte: e?.werte ?? null })).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return el.length ? [...new Set(el.map((e) => mit([...basis, e.id], e.werte)))].sort() : [mit(basis, werte)];
}

/** Kennung einer Markierung: macht das Nachreichen idempotent. zufall kommt vom Aufrufer (Extension: crypto.getRandomValues). */
export function markierungsKennung(zeit, zufall) {
  return `m${Number(zeit).toString(36)}-${text(zufall).replace(/[^A-Za-z0-9]/g, "").slice(0, 24) || "0"}`.padEnd(8, "0");
}

/**
 * Meldung an public.agenten_markierung_melden, geprueft. Wirft bei einer Meldung, die der Hub ablehnen wuerde: lieber hier
 * mit Grund als spaeter in der Warteschlange.
 *   ergebnis  widerlegt (kein Fehler) | bestaetigt (doch ein Fehler)
 */
export function meldung({ container, regel, abdruecke, ergebnis, begruendung = "", kennung, tagIds = [], regelVersion = null, herkunft = "gtm-qa-checker" }) {
  const p = {
    p_container: text(container), p_regel: regelSchluessel(regel), p_abdruecke: [...new Set(liste(abdruecke).map(text))].sort(),
    p_ergebnis: text(ergebnis), p_begruendung: text(begruendung).trim(), p_markierung_id: text(kennung),
    p_details: { herkunft: text(herkunft).slice(0, 40), regel_version: regelVersion, tag_ids: liste(tagIds).map(text).slice(0, 200) },
  };
  if (!/^GTM-[A-Z0-9]+$/.test(p.p_container)) throw new Error("Container-Kennung fehlt (GTM-...)");
  if (!SCHLUESSEL.test(p.p_regel)) throw new Error("Regel-Schluessel ungueltig");
  if (!["widerlegt", "bestaetigt"].includes(p.p_ergebnis)) throw new Error("Urteil: widerlegt oder bestaetigt");
  if (p.p_ergebnis === "widerlegt" && !p.p_begruendung) throw new Error("Kein Fehler braucht eine Begruendung");
  if (p.p_abdruecke.length < 1 || p.p_abdruecke.length > 200 || p.p_abdruecke.some((a) => !/^[0-9a-f]{8,64}$/.test(a))) throw new Error("ein bis 200 Abdruecke erwartet");
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(p.p_markierung_id)) throw new Error("Kennung der Markierung fehlt");
  return p;
}

/**
 * Die Markierung, die einen Treffer verdeckt, oder null. kritisch: der Treffer waere kritisch (freigegebene Regel mit
 * Dringlichkeit kritisch); dann zaehlt nur die Markierung eines Freigebers. Eine Ausnahme kommt immer von einem Freigeber.
 */
export function verdecktVon(markierungen, regel, abdruck, { kritisch = false } = {}) {
  const k = regelSchluessel(regel);
  return liste(markierungen).find((m) => text(m?.regel ?? m?.regel_schluessel) === k && text(m?.abdruck) === text(abdruck) && (!kritisch || m?.von_freigeber === true)) ?? null;
}

/** Teilt die Abdruecke eines Befunds in sichtbare und verdeckte. verdeckt: [{ abdruck, art, wer, wann, warum, bis }]. */
export function teile(markierungen, regel, abdruecke, opt = {}) {
  const sichtbar = [], verdeckt = [];
  for (const a of liste(abdruecke)) {
    const m = verdecktVon(markierungen, regel, a, opt);
    if (m) verdeckt.push({ abdruck: text(a), art: text(m.art) || "urteil", wer: text(m.wer), wann: m.wann ?? null, warum: text(m.warum ?? m.begruendung), bis: m.bis ?? null });
    else sichtbar.push(text(a));
  }
  return { sichtbar, verdeckt };
}

/**
 * Schwelle fuer einen Regel-Vorschlag an den Wissens-Pruefer (Vorschlag, Daniel legt sie fest; der Wert steht in der
 * Festlegung markierungen.regelvorschlag). Begruendung:
 *   3 Shops    ein Shop ist ein Einzelfall (dafuer gibt es die Ausnahme), zwei koennen derselbe Kunde mit zwei Laendern sein.
 *   2 Personen eine Person ist eine Meinung; erst die zweite zeigt, dass es nicht an einer Lesart liegt.
 *   90 Tage    aeltere Markierungen gehoeren oft zu einer frueheren Fassung der Regel oder des Containers.
 */
export const REGELVORSCHLAG_SCHWELLE = Object.freeze({ shops: 3, personen: 2, tage: 90 });
