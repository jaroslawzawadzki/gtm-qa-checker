/**
 * Bereinigung vor jeder KI-Anfrage (Plan A, docs/auftraege/2026-12-03-ki-ein-weg-plan.md, Abschnitt 3).
 *
 * Eine Datei fuer Hub und Extension: die Extension kopiert sie mit `npm run hub:sync` nach src/hub/ und bereinigt vor
 * dem Senden, kiAnfrage in ki.mjs bereinigt noch einmal vor dem Weiterleiten an den Anbieter. Deshalb reines
 * JavaScript ohne Import, lauffaehig in Node und im Browser.
 *
 * Entfernt: Code (Custom HTML, Custom JS, Skript-Bloecke), Werte von Feldern mit Geheimnis-Namen, E-Mail-Adressen,
 * Telefonnummern, Werte von Feldern mit Personen-Namen (E-Mail, Telefon, Vorname, Adresse ...), Abfrage und Anker von
 * Adressen (alles ab ? oder #) und Klick-Kennungen wie gclid auch ausserhalb einer vollstaendigen Adresse.
 * Bleibt: Container-ID, Namen und Typen, Ereignisnamen, Hosts und Pfade, GTM-Variablenbezuege wie {{dlv - email}}.
 *
 * Ein Text, der als JSON lesbar ist, wird als Baum bereinigt (Feldname entscheidet mit); jeder andere als Fliesstext.
 * Die Telefon-Erkennung verlangt + oder 0 am Anfang und kein Buchstabe, Punkt, Strich oder Schraegstrich davor, damit
 * Kennungen wie AW-123456789, G-0ABC oder Versionsnummern stehen bleiben.
 */

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const TELEFON = /(?<![\w./-])(?:\+\d[\d \-()/]{6,}\d|0\d{2,5}[ \-/]\d[\d \-/]{4,}\d)/g;
const ADRESSE = /\b(?:https?:\/\/|www\.)[^\s"'<>?#]*[?#][^\s"'<>]*/gi;
const KLICK_KENNUNG = /([?&])(?:gclid|gbraid|wbraid|dclid|fbclid|msclkid|ttclid|twclid|li_fat_id|_gl|mc_eid|email|token)=[^\s&"'#<>]*/gi;
const SKRIPT = /<script\b[\s\S]*?(?:<\/script\s*>|$)/gi;

const CODE_FELD = /(^|[._-])(html|javascript|js|code|script|customscript)$/i;
const CODE_TEXT = /<script|<\/?[a-z]+[\s>]|function\s*\(|=>|document\.|window\./i;
const GEHEIM_FELD = /api[_-]?key|token|secret|password|passwd|passwort|kennwort|auth/i;
const PERSON_FELD = /e-?mail|phone|telefon|\btel\b|mobile|handy|first.?name|last.?name|full.?name|vorname|nachname|address|adresse|street|stra(ss|ß)e|\bzip\b|\bplz\b|postal|city|stadt|birth|geburt/i;
const VARIABLEN_BEZUG = /^\s*\{\{[^{}]+\}\}\s*$/;

/** Fliesstext ohne Code-Bloecke, E-Mails, Telefonnummern, Abfragen und Anker von Adressen. */
function bereinigeFliesstext(s) {
  return s
    .replace(SKRIPT, (m) => `[Code entfernt, ${m.length} Zeichen]`)
    .replace(EMAIL, "[E-Mail]")
    .replace(ADRESSE, (m) => m.replace(/[?#][\s\S]*$/, ""))
    .replace(KLICK_KENNUNG, "$1[entfernt]")
    .replace(TELEFON, "[Telefon]");
}

/**
 * Ein Wert unter einem Feldnamen. Code-Felder und Werte, die wie Code aussehen, werden ersetzt; Geheimnis- und
 * Personen-Felder ebenso, ausser der Wert ist nur ein GTM-Variablenbezug.
 */
export function bereinigeWert(feld, wert) {
  if (typeof wert !== "string") return wert;
  const name = typeof feld === "string" ? feld : "";
  if (CODE_FELD.test(name) || CODE_TEXT.test(wert)) return `[Code entfernt, ${wert.length} Zeichen]`;
  if (wert !== "" && !VARIABLEN_BEZUG.test(wert) && (GEHEIM_FELD.test(name) || PERSON_FELD.test(name))) return "[verborgen]";
  return bereinigeFliesstext(wert);
}

function baum(x, feld) {
  if (typeof x === "string") return bereinigeWert(feld, x);
  if (Array.isArray(x)) return x.map((y) => baum(y, feld));
  if (x && typeof x === "object") {
    // GTM-Parameter tragen ihren Namen in "key" und den Wert in "value": {"type":"template","key":"html","value":"..."}.
    const gtmName = typeof x.key === "string" ? x.key : null;
    const aus = {};
    for (const [k, v] of Object.entries(x)) aus[k] = baum(v, k === "value" && gtmName ? gtmName : k);
    return aus;
  }
  return x;
}

/** Ein Text vor dem Senden. JSON wird als Baum bereinigt und wieder als JSON ausgegeben, alles andere als Fliesstext. */
export function bereinigeText(s) {
  if (typeof s !== "string") return s;
  const t = s.trim();
  if (t.startsWith("{") || t.startsWith("[")) {
    let j;
    try { j = JSON.parse(t); } catch { j = undefined; }
    if (j !== undefined) return JSON.stringify(baum(j, ""));
  }
  return bereinigeFliesstext(s);
}
