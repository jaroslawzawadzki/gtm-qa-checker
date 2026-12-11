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

/*
 * Strenge Bereinigung fuer die Extension (Arten zusammenfassung und vorschau), Entscheidung Daniel 12.12.2026:
 * "Strengere Erlaubnisliste: ja". Statt einer Sperrliste gilt eine Erlaubnisliste: an die KI gehen Feldnamen und
 * Struktur, Werte nur aus einer festen Liste, jeder mit Formpruefung. Jeder andere Wert wird durch seine Form ersetzt
 * ([Text, 12 Zeichen], [Zahl], [leer]). Element-Namen (Tag, Trigger, Variable) duerfen mit, gekuerzt auf 80 Zeichen und
 * durch die Muster-Bereinigung oben. Bestellnummern gehen nie mit, auch nicht als Abdruck: Dubletten rechnet die
 * Extension selbst und schickt nur das Kennzeichen (transaction_id_doppelt, transaction_id_anzahl).
 *
 * Der Hub wendet sie in kiAnfrage noch einmal an, vor dem Anbieter, so dass auch aeltere Extension-Fassungen sie
 * bekommen. Ein Text, der kein JSON ist, geht nur als Form.
 */

const MAX_NAME = 80;
const MAX_BEFUND = 300;
const MAX_LISTE = 40;
const MAX_DATENLAYER = 150;

const MUSTER_CONTAINER = /^GTM-[A-Z0-9]{4,12}$/;
const MUSTER_EREIGNIS = /^[\p{L}\p{N}_.:\- ]{1,60}$/u;
const MUSTER_FELDNAME = /^[A-Za-z0-9_.[\]-]{1,80}$/;
const MUSTER_AUFZAEHLUNG = /^[\p{L}\p{N} _-]{1,30}$/u;
/**
 * Ein Wert, der schon eine Form ist (auch aus der lockeren Bereinigung). Bleibt stehen, damit die zweite Bereinigung im
 * Hub das Ergebnis der Extension nicht noch einmal zur Form macht ([Text, 17 Zeichen] statt [Text, 3 Zeichen]).
 */
const MUSTER_FORM = /^\[(Text, \d{1,9} Zeichen|Zahl|Zahl als Text|leer|Objekt|Liste|Liste, \d{1,9} Eintraege|Objekt: [A-Za-z0-9_., -]{0,300}|E-Mail|Telefon|entfernt|verborgen|Code entfernt, \d{1,9} Zeichen|weitere \d{1,9} Eintraege|weitere Zeilen)\]$/;
const MUSTER_ZIFFERN = /^\d{1,12}$/;
const MUSTER_HOST = /^[a-z0-9]([a-z0-9-]{0,62}\.)+[a-z]{2,24}$/i;

/** Feldnamen, deren Werte Element-Namen sind (Tag, Trigger, Variable, Vorlage): gekuerzt und muster-bereinigt. */
const NAME_FELD = new Set(["name", "tag", "type", "template", "bridge", "entities", "revertedOrNetZero", "blockedByConsent", "notFired", "undefinedVariables", "fired"]);
/** Feldnamen, deren Werte Feldnamen sind (Parameter-Schluessel, Pfade). */
const FELDNAME_FELD = new Set(["field", "fields", "userData"]);
/** Feldnamen, deren Werte Ereignisnamen sind. */
const EREIGNIS_FELD = new Set(["event", "events"]);
/** Feldnamen mit Befund-Texten der Extension: Werte darin werden zur Form. */
const BEFUND_FELD = new Set(["title", "details"]);
/** Feldnamen mit einem Wert aus einer kleinen Menge (Art, Stufe, Status). */
const AUFZAEHLUNG_FELD = new Set(["kind", "severity", "status"]);
/** Feldnamen, deren Zahl mitgehen darf: Anzahlen, keine Messwerte. */
const ZAHL_FELD = new Set(["critical", "warning", "info", "changes", "more", "anzahl", "transaction_id_anzahl", "count"]);

/** Werte, die unter einem bestimmten Feldnamen mitgehen duerfen, mit ihrer Formpruefung (gibt den Wert oder null). */
const WERT_ERLAUBT = [
  [/^(event|event_?name|_event)$/i, (v) => (/^[A-Za-z0-9_.:-]{1,40}$/.test(v) ? v : null)],
  [/^(currency|currency_?code|waehrung)$/i, (v) => (/^[A-Z]{3}$/.test(v) ? v : null)],
  [/^(ad_storage|analytics_storage|ad_user_data|ad_personalization|functionality_storage|personalization_storage|security_storage)$/i,
    (v) => (/^(granted|denied)$/i.test(v) ? v : null)],
  [/^(send_?to|measurement_?id|measurement_?id_?override|tag_?id)$/i, (v) => (/^(AW-\d{6,12}(\/[\w-]{1,40})?|G-[A-Z0-9]{4,12})$/.test(v) ? v : null)],
  [/^(server_?container_?url|transport_?url|host|hostname)$/i, (v) => nurHost(v)],
];

/** Nur der Host einer Adresse (ohne Pfad, Abfrage, Anker), oder null, wenn es keiner ist. */
function nurHost(v) {
  const m = /^(?:https?:\/\/)?([a-z0-9.-]{1,253})(?::\d{1,5})?(?:[/?#]|$)/i.exec(v.trim());
  return m && MUSTER_HOST.test(m[1]) ? m[1].toLowerCase() : null;
}

/** Die Form eines Werts statt des Werts. Wahrheitswerte und null sind selbst schon Form. */
export function form(w) {
  if (w === null || w === undefined || typeof w === "boolean") return w ?? null;
  if (typeof w === "number") return "[Zahl]";
  if (Array.isArray(w)) return `[Liste, ${w.length} Eintraege]`;
  if (typeof w === "object") return `[Objekt: ${Object.keys(w).slice(0, 12).map(schluesselName).join(", ")}]`;
  const s = String(w);
  if (MUSTER_FORM.test(s)) return s;
  if (s.trim() === "") return "[leer]";
  if (/^-?\d+(?:[.,]\d+)?$/.test(s.trim())) return "[Zahl als Text]";
  return `[Text, ${s.length} Zeichen]`;
}

/** Ein Element-Name: Muster-Bereinigung, Leerraum zusammengezogen, hoechstens 80 Zeichen. */
function elementName(s) {
  if (typeof s !== "string") return form(s);
  const t = bereinigeFliesstext(s).replace(/\s+/g, " ").trim();
  return t.length > MAX_NAME ? `${t.slice(0, MAX_NAME)}...` : t;
}

/** Ein Schluessel eines Objekts: Feldnamen bleiben, alles andere (Namen als Schluessel) wie ein Element-Name. */
function schluesselName(k) {
  return MUSTER_FELDNAME.test(k) ? k : elementName(k);
}

/** Der Kern eines Feldnamens: eventSettingsTable[currency] -> currency, DLV - ecommerce.currency -> currency. */
function feldKern(feld) {
  return /([A-Za-z0-9_]+)\]?\s*$/.exec(typeof feld === "string" ? feld : "")?.[1] ?? "";
}

/** Ein Wert unter einem Feldnamen: der Wert, wenn Feld und Form auf der Erlaubnisliste stehen, sonst seine Form. */
export function wertOderForm(feld, wert) {
  if (typeof wert !== "string") return typeof wert === "boolean" || wert == null ? wert ?? null : form(wert);
  const v = wert.trim();
  if (VARIABLEN_BEZUG.test(v) && v.length <= MAX_NAME + 4) return elementName(v);
  if (/^(true|false)$/.test(v)) return v;
  const kern = feldKern(feld);
  for (const [muster, pruefe] of WERT_ERLAUBT) {
    if (!muster.test(kern)) continue;
    const erlaubt = pruefe(v);
    if (erlaubt !== null) return erlaubt;
  }
  return form(wert);
}

/** Bekannte Anfaenge einer Quellen-Zeile in Befund-Details (describeSource der Extension, EN, DE, PL). */
const QUELLE_ANFANG = /^(dataLayer|constant|Konstante|stała|hard-coded|fest eingetragen|wpisane|JS variable|JS-Variable|zmienna JS|Custom JS|cookie|URL|source|Quelle|źródło|\{\{|\((none|keiner|brak)\))/i;

/** Ein Befund-Text der Extension: Namen und Pfade bleiben, Werte darin werden zur Form, Custom JS ohne Auszug. */
export function befundText(s) {
  if (typeof s !== "string") return form(s);
  const t = s
    // Custom JS (<Auszug>...) mitsamt Auszug; schliesst der Auszug auch die Klammer der Quelle, bleibt sie stehen.
    .replace(/Custom JS \([^\n]*/g, (m) => (m.endsWith("))") ? "Custom JS)" : "Custom JS"))
    .replace(/( = )([^\n]*?)(?=  \(|$)/gm, (m, gleich, wert, stelle, ganz) => {
      if (wert.startsWith("[") || VARIABLEN_BEZUG.test(wert)) return m;
      const feld = /(\S+)$/.exec(ganz.slice(0, stelle))?.[1] ?? "";
      const w = wertOderForm(feld, wert);
      return gleich + (typeof w === "string" ? w : String(w));
    })
    .replace(/"([^"\n]*)"|„([^“”\n]*)[“”]/g, (m, a, b) => {
      const inhalt = a ?? b ?? "";
      return VARIABLEN_BEZUG.test(inhalt) || /^[A-Z]{3}$/.test(inhalt) ? m : form(inhalt);
    })
    .replace(/^(\s*▸ )(.*)$/gm, (m, kopf, rest) => (QUELLE_ANFANG.test(rest) || rest.startsWith("[") ? m : kopf + form(rest)));
  const sauber = bereinigeFliesstext(t);
  return sauber.length > MAX_BEFUND ? `${sauber.slice(0, MAX_BEFUND)}...` : sauber;
}

/**
 * Der dataLayer-Text aus der Vorschau (Tag Assistant) als Baum aus Schluesseln und Formen, eine Zeile je Schluessel,
 * eingerueckt nach Tiefe. Werte bleiben nur, wo die Erlaubnisliste sie zulaesst (event, currency). Kein Schluessel
 * erkannt: nur die Form des ganzen Texts.
 */
export function datenLayerForm(text) {
  if (typeof text !== "string") return form(text);
  const s = text;
  const zeilen = [];
  let tiefe = 0;
  let i = 0;
  const leseString = (q) => {
    let j = i + 1;
    let aus = "";
    while (j < s.length && s[j] !== q) {
      if (s[j] === "\\") j++;
      aus += s[j] ?? "";
      j++;
    }
    i = j + 1;
    return aus;
  };
  while (i < s.length) {
    if (zeilen.length >= MAX_DATENLAYER) { zeilen.push("[weitere Zeilen]"); break; }
    const c = s[i];
    if (c === "{" || c === "[") { tiefe++; i++; continue; }
    if (c === "}" || c === "]") { tiefe = Math.max(0, tiefe - 1); i++; continue; }
    if (tiefe > 0) {
      const m = /^(?:"([^"\n]{1,80})"|'([^'\n]{1,80})'|([A-Za-z_$][\w$.-]{0,79}))\s*:/.exec(s.slice(i, i + 100));
      if (m) {
        const schluessel = m[1] ?? m[2] ?? m[3];
        i += m[0].length;
        while (s[i] === " ") i++;
        const d = s[i];
        let wert;
        if (d === '"' || d === "'") wert = wertOderForm(schluessel, leseString(d));
        else if (d === "{") wert = "[Objekt]";
        else if (d === "[") wert = "[Liste]";
        else {
          const roh = /^[^,}\]\s]*/.exec(s.slice(i))[0];
          i += roh.length;
          wert = /^(true|false)$/.test(roh) ? roh : /^(null|undefined)$/.test(roh) ? "[leer]" : /^-?[\d.]+(e[+-]?\d+)?$/i.test(roh) ? "[Zahl]" : form(roh);
        }
        zeilen.push(`${"  ".repeat(tiefe - 1)}${schluesselName(schluessel)}: ${wert}`);
        continue;
      }
      if (c === '"' || c === "'") { leseString(c); continue; }
    }
    i++;
  }
  return zeilen.length ? zeilen : form(text);
}

/** Eine Zeile, die schon aus datenLayerForm kommt (Extension), noch einmal geprueft: Schluessel und Form oder Wert. */
function datenLayerZeile(z) {
  if (typeof z !== "string") return form(z);
  if (z === "[weitere Zeilen]") return z;
  const m = /^( {0,40})([^:\n]{1,80}): (.*)$/.exec(z);
  if (!m) return form(z);
  const [, einzug, schluessel, wert] = m;
  return `${einzug}${schluesselName(schluessel)}: ${/^(true|false)$/.test(wert) ? wert : wertOderForm(schluessel, wert)}`;
}

/** Ein Wert im strengen Baum, entschieden nach seinem Feldnamen (und dem des Elternobjekts). */
function streng(x, feld, eltern) {
  if (x === null || x === undefined || typeof x === "boolean") return x ?? null;
  if (typeof x === "number") return ZAHL_FELD.has(feld) ? x : "[Zahl]";
  if (Array.isArray(x)) {
    const aus = x.slice(0, MAX_LISTE).map((y) => streng(y, feld, eltern));
    if (x.length > MAX_LISTE) aus.push(`[weitere ${x.length - MAX_LISTE} Eintraege]`);
    return aus;
  }
  if (typeof x === "object") {
    const aus = {};
    // Ein Feld mit seinem Wert daneben: {"field": "currency", "before": "...", "after": "..."}, GTM {"key", "value"}.
    const nebenFeld = typeof x.field === "string" ? x.field : typeof x.key === "string" ? x.key : null;
    for (const [k, v] of Object.entries(x)) {
      const name = schluesselName(k);
      if (k === "dataLayer" && Array.isArray(v)) {
        aus[name] = v.slice(0, MAX_DATENLAYER + 1).map(datenLayerZeile);
      } else if (k === "variables" && v && typeof v === "object" && !Array.isArray(v)) {
        aus[name] = Object.fromEntries(Object.entries(v).slice(0, MAX_LISTE).map(([n, w]) => [elementName(n), wertOderForm(n, w)]));
      } else if (k === "staticQa" && v && typeof v === "object" && !Array.isArray(v)) {
        aus[name] = Object.fromEntries(Object.entries(v).slice(0, MAX_LISTE).map(([n, w]) => [elementName(n), Array.isArray(w) ? w.slice(0, MAX_LISTE).map(befundText) : befundText(w)]));
      } else if (nebenFeld !== null && (k === "before" || k === "after" || k === "value")) {
        aus[name] = typeof v === "string" ? wertOderForm(nebenFeld, v) : form(v);
      } else {
        aus[name] = streng(v, k, feld);
      }
    }
    return aus;
  }
  if (typeof x !== "string") return form(x);
  if (feld === "name" && eltern === "publications") return form(x);
  if (feld === "container") return MUSTER_CONTAINER.test(x) ? x : form(x);
  if (feld === "version") return MUSTER_ZIFFERN.test(x) ? x : form(x);
  // Stand einer Seite des Vergleichs: nur Nummer oder Schluessel wie version:12, workspace:5. Beschriftungen tragen Namen.
  if (feld === "from" || feld === "to") return /^((version|workspace):)?\d{1,12}$/.test(x) ? x : form(x);
  // Die Beschreibung des Umfangs nennt Arbeitsbereich oder Version beim Namen.
  if (feld === "scope") return form(x);
  if (feld === "dataLayer") return datenLayerForm(x);
  if (feld === "hosts" || feld === "host") return nurHost(x) ?? form(x);
  if (NAME_FELD.has(feld)) return elementName(x);
  if (FELDNAME_FELD.has(feld)) return MUSTER_FELDNAME.test(x) ? x : form(x);
  if (EREIGNIS_FELD.has(feld)) return MUSTER_EREIGNIS.test(x) ? x : form(x);
  if (BEFUND_FELD.has(feld)) return befundText(x);
  if (AUFZAEHLUNG_FELD.has(feld)) return MUSTER_AUFZAEHLUNG.test(x) ? x : form(x);
  return wertOderForm(feld, x);
}

/**
 * Ein Text der Extension vor dem Senden, streng: JSON wird nach der Erlaubnisliste bereinigt und wieder als JSON
 * ausgegeben; ein Text, der kein JSON ist, geht nur als Form.
 */
export function bereinigeStreng(s) {
  if (typeof s !== "string") return JSON.stringify(form(s));
  const t = s.trim();
  let j;
  if (t.startsWith("{") || t.startsWith("[")) {
    try { j = JSON.parse(t); } catch { j = undefined; }
  }
  return j === undefined ? form(s) : JSON.stringify(streng(j, "", ""));
}
