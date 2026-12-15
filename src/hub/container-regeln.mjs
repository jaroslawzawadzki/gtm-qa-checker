/**
 * Container-Regeln (Auftrag 30.11.2026, Block A2): feste Regeln ueber die veroeffentlichte Version eines GTM-Containers.
 * Kein Sprachmodell, kein Netz, keine Datenbank: jede Regel ist eine reine Funktion eingabe -> ergebnis.
 *
 * Wissen liegt in der Wissensdatenbank (agenten.regel, Migration 2026-11-30a): Text, Version und Status jeder Regel stehen
 * dort. Diese Datei traegt nur die Pruef-Logik je Schluessel und Version. Passt die Version in der Datenbank nicht zur
 * Version hier, prueft der Checker die Regel nicht (container-pruefung.mjs, "Regelstand passt nicht").
 *
 * eingabe: { web, server, kein_server }  web/server: Live-Version in der Form der Tag Manager API (roh oder unter
 *   containerVersion), null wenn nicht gelesen. kein_server: true, wenn belegt ist, dass der Shop keinen Server-Container hat.
 * ergebnis: { regel, version, zustand, treffer[], unsicher[], grund }
 *   zustand  verletzt | eingehalten | nicht_pruefbar | nicht_anwendbar
 *   treffer  [{ container, tag, typ, grund, felder, abdruck }]  abdruck: Sachverhalt fuer Ausnahmen (Tag, Ausloeser, Consent)
 *   unsicher [{ container, tag, typ, grund }]  was die Regel nicht entscheiden konnte
 *
 * Eine Meldung aus diesen Regeln behauptet nur die Konfiguration. Ob ein Tag gesendet hat, ist eine andere Frage und
 * braucht einen eigenen Beleg aus einer Messung (Auftrag A2).
 */
// Keine Importe: dieselbe Datei laeuft im Worker (Node) und in der Browser-Erweiterung (gtm-qa-checker, src/hub/).
// Wer hier etwas aendert, zieht die Kopie dort nach (dort: npm run hub:sync, der Test vergleicht die Pruefsumme).

const kern = (v) => (v && typeof v === "object" ? (v.containerVersion && typeof v.containerVersion === "object" ? v.containerVersion : v) : null);
const liste = (x) => (Array.isArray(x) ? x : x === null || x === undefined ? [] : [x]);
const klein = (s) => String(s ?? "").toLowerCase().replace(/[_\s-]/g, "");
const text = (s) => (s === null || s === undefined ? "" : String(s));
const wahr = (s) => s === true || klein(s) === "true";

export const TRIGGER_CONSENT_INIT = "2147479572";
const EINGEBAUT = { 2147479553: "All Pages", [TRIGGER_CONSENT_INIT]: "Consent Initialization", 2147479573: "Initialization" };

/** Tag-Typen von Google: sie pruefen die Einwilligung selbst (Auftrag A2, "Google-Tags pruefen Consent selbst"). */
export function istGoogleTyp(typ) {
  const t = text(typ);
  return /^(googtag|gaawe|gaawc|awct|sp|gclidw|awud|flc|fls|ua|gcs|opt|awcc|awj|img_ga)$/.test(t) || /^(dest_|sgtm)/.test(t);
}

const aktiv = (tag) => !wahr(tag?.paused);
const param = (tag, key) => liste(tag?.parameter).find((p) => p?.key === key);
const paramWert = (tag, key) => text(param(tag, key)?.value);
/** Listen-Parameter als Zeilen { schluessel: wert }. */
function zeilen(p) {
  return liste(p?.list).map((e) => Object.fromEntries(liste(e?.map).map((m) => [text(m?.key), text(m?.value)])));
}
const consentStatus = (tag) => klein(tag?.consentSettings?.consentStatus) || "notset";
const consentListe = (tag) => liste(tag?.consentSettings?.consentType?.list).map((x) => text(x?.value)).filter(Boolean).sort();

/**
 * Loest einen Parameterwert auf. Fester Text bleibt, {{Konstante}} wird zum Wert der Konstanten-Variable, alles andere
 * ist erst zur Laufzeit bekannt. Rueckgabe { art: "fest" | "variabel" | "leer", wert, ueber }.
 */
export function aufloesen(cv, wert, tiefe = 0) {
  const w = text(wert).trim();
  if (!w) return { art: "leer", wert: "" };
  const m = w.match(/^\{\{([^{}]+)\}\}$/);
  if (!m) return w.includes("{{") ? { art: "variabel", wert: null, ueber: "Text mit Variable" } : { art: "fest", wert: w };
  if (tiefe > 3) return { art: "variabel", wert: null, ueber: m[1] };
  const v = liste(cv?.variable).find((x) => x?.name === m[1]);
  if (!v || v.type !== "c") return { art: "variabel", wert: null, ueber: m[1] };
  const r = aufloesen(cv, paramWert(v, "value"), tiefe + 1);
  return r.art === "fest" ? { ...r, ueber: m[1] } : r.art === "leer" ? { art: "leer", wert: "", ueber: m[1] } : r;
}

function triggerVon(cv, id) {
  const eingebaut = EINGEBAUT[text(id)];
  if (eingebaut) return { name: eingebaut, typ: "eingebaut", bedingungen: "" };
  const t = liste(cv?.trigger).find((x) => text(x?.triggerId) === text(id));
  if (!t) return { name: "unbekannt " + text(id), typ: "unbekannt", bedingungen: "" };
  const bed = [...liste(t.filter), ...liste(t.customEventFilter), ...liste(t.autoEventFilter)]
    .map((f) => klein(f?.type) + ":" + liste(f?.parameter).map((p) => text(p?.value)).join("=")).sort().join("|");
  return { name: text(t.name), typ: klein(t.type), bedingungen: bed };
}
const ausloeser = (cv, tag) => liste(tag?.firingTriggerId).map((id) => triggerVon(cv, id));
const sperren = (cv, tag) => liste(tag?.blockingTriggerId).map((id) => triggerVon(cv, id));

const CONSENT_WORT = /consent|cmp|cookie|einwillig|zustimm|usercentrics|onetrust|cookiebot|borlabs|didomi|klaro|ccm19|iubenda/i;
/** Traegt ein Ausloeser oder eine Sperre erkennbar eine Einwilligung? Nur ein Hinweis: der Befund wird dann "nicht pruefbar". */
function triggerMitConsentHinweis(cv, tag) {
  return [...ausloeser(cv, tag), ...sperren(cv, tag)].filter((t) => t.typ !== "eingebaut" && CONSENT_WORT.test(t.name + " " + t.bedingungen)).map((t) => t.name);
}
/**
 * Ein Tag an einem Banner-Ereignis (z. B. cmpEvent) zaehlt in jeder Regel gleich: nicht pruefbar, kein Treffer. Ob das
 * Ereignis die Einwilligung abwartet oder auch bei Ablehnung feuert, zeigt der Container nicht (Daniel, 01.12.2026).
 */
const bannerEreignisGrund = (hinweis) => `Tag haengt an einem Banner-Ereignis (${hinweis.join(", ")}); ob es die Einwilligung abwartet, zeigt der Container nicht: live in drei Faellen messen (nicht klicken, ablehnen, annehmen)`;

/** Abdruck ohne Krypto-Bibliothek (FNV-1a, zweimal 32 Bit mit verschiedenem Start): 16 Hex-Zeichen, in Node und Browser gleich. */
function sha(s) {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c ^ (i & 0xff), 0x01000193);
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}
/**
 * Abdruck des Sachverhalts: Regel, Container-Art, Tag (Name und Typ), die fuer die Regel wichtigen Felder, alle Ausloeser
 * und Sperren mit ihren Bedingungen, die Einwilligungs-Einstellung. Aendert sich eines davon, ist es ein neuer
 * Sachverhalt, und eine Ausnahme fuer den alten greift nicht mehr (Auftrag B2).
 */
export function sachverhaltAbdruck(regel, art, cv, tag, felder) {
  return sha(JSON.stringify([regel, art, text(tag?.name), text(tag?.type), felder,
    ausloeser(cv, tag).map((t) => [t.name, t.typ, t.bedingungen]), sperren(cv, tag).map((t) => [t.name, t.typ, t.bedingungen]),
    consentStatus(tag), consentListe(tag)]));
}

function treffer(regel, art, cv, tag, grund, felder = {}) {
  return { container: art, tag_id: text(tag?.tagId) || null, tag: text(tag?.name), typ: text(tag?.type), grund, felder, abdruck: sachverhaltAbdruck(regel, art, cv, tag, felder) };
}
const unsicherEintrag = (art, tag, grund) => ({ container: art, tag_id: text(tag?.tagId) || null, tag: text(tag?.name), typ: text(tag?.type), grund });

/** Regelstand dieser Datei: Schluessel@Version, sortiert. Gleich gebaut wie agenten.container_regelstand() in der Datenbank. */
export const regelstand = () => CONTAINER_REGELN.map((r) => `${r.schluessel}@${r.version}`).sort().join(";");
const aktiveTags = (cv) => liste(cv?.tag).filter(aktiv);
const teile = (e) => [["web", kern(e?.web)], ["server", kern(e?.server)]].filter(([, cv]) => cv);

function abschluss(regel, { treffer: t = [], unsicher = [], ohne = "eingehalten", grund = null }) {
  const zustand = t.length ? "verletzt" : unsicher.length ? "nicht_pruefbar" : ohne;
  return { regel: regel.schluessel, version: regel.version, zustand, treffer: t, unsicher,
    grund: grund ?? (t.length ? `${t.length} Tag(s) verletzen die Regel` : unsicher.length ? `${unsicher.length} Tag(s) nicht entscheidbar: ${unsicher[0].grund}` : null) };
}
const nichtPruefbar = (regel, grund) => ({ regel: regel.schluessel, version: regel.version, zustand: "nicht_pruefbar", treffer: [], unsicher: [], grund });

// ───────────── Regel 1: Testcode live ─────────────
const TEST_SCHLUESSEL = new Set(["testid", "testeventcode", "testcode"]);
const SETTINGS_TABELLEN = ["configSettingsTable", "eventSettingsTable"];
/** Test-Kennungen in den Tags, die `welche` auswaehlt (aktive oder pausierte). zusatz haengt an jedem Treffer-Grund. */
function testcodeIn(e, regel, welche, zusatz) {
  const cvs = teile(e);
  if (!cvs.length) return nichtPruefbar(regel, "kein Container gelesen");
  const t = [], u = [];
  for (const [art, cv] of cvs) for (const tag of liste(cv?.tag).filter(welche)) {
    for (const p of liste(tag.parameter)) {
      if (!TEST_SCHLUESSEL.has(klein(p?.key))) continue;
      const r = aufloesen(cv, p.value);
      if (r.art === "fest" && klein(r.wert) !== "false") t.push(treffer(regel.schluessel, art, cv, tag, `Test-Kennung im Feld ${p.key} gesetzt${zusatz}`, { feld: p.key, zeichen: r.wert.length, ueber: r.ueber ?? null }));
      else if (r.art === "variabel") u.push(unsicherEintrag(art, tag, `Feld ${p.key} kommt aus einer Variable, die erst zur Laufzeit feststeht (${r.ueber})`));
    }
    for (const tab of SETTINGS_TABELLEN) for (const z of zeilen(param(tag, tab))) {
      if (klein(z.parameter) !== "debugmode") continue;
      const r = aufloesen(cv, z.parameterValue);
      if (r.art === "fest" && wahr(r.wert)) t.push(treffer(regel.schluessel, art, cv, tag, `debug_mode steht fest auf true${zusatz}`, { feld: "debug_mode", tabelle: tab }));
      else if (r.art === "variabel") u.push(unsicherEintrag(art, tag, `debug_mode kommt aus einer Variable (${r.ueber})`));
    }
  }
  return abschluss(regel, { treffer: t, unsicher: u });
}
const pruefeTestcode = (e, regel) => testcodeIn(e, regel, aktiv, "");
// Regel 8: dieselbe Suche in pausierten Tags. Ein Hinweis: das Tag sendet nicht, der Fehler kommt mit dem Einschalten zurueck.
const pruefeTestcodePausiert = (e, regel) => testcodeIn(e, regel, (tag) => !aktiv(tag), ". Das Tag ist pausiert. Vor dem Einschalten entfernen.");

// ───────────── Regel 2: Dritt-Tag ohne Einwilligungs-Einstellung ─────────────
const CMP_NAME = /consentmanager|cookiebot|usercentrics|onetrust|cookielaw|borlabs|cookiefirst|klaro|ccm19|iubenda|didomi|complianz|cookieyes|osano|termly|trustarc|cookieconsent/i;
const CONSENT_API = /['"]consent['"]\s*,\s*['"](default|update)['"]/i;
const PIXEL_CODE = /fbq\s*\(|ttq\.|uetq|pintrk\s*\(|snaptr\s*\(|twq\s*\(|_linkedin_partner_id|criteo_q|klaviyo|hj\s*\(|clarity\s*\(|googletagmanager\.com|google-analytics\.com|doubleclick\.net|<script[^>]+src=/i;
/**
 * Banner-Tag: ein Tag, das die Einwilligung selbst einholt oder setzt. Es braucht keine Einwilligungs-Einstellung.
 * Erkannt wird es eng (Daniel, 01.12.2026): es setzt den Consent-Zustand (Vorlagen-Tag mit Feld command oder cmType auf
 * default oder update), oder es laedt ein Banner (Vorlage, deren Name eine CMP nennt; oder Custom HTML, das eine CMP nennt
 * oder die Consent-Schnittstelle aufruft UND keinen Pixel-Code und kein fremdes Skript enthaelt). Der Ausloeser Consent
 * Initialization allein reicht NICHT: auf ihm kann jedes Tag liegen. Custom HTML, das eine CMP nennt und trotzdem einen
 * Pixel laedt, ist kein Banner-Tag.
 */
export function istBannerTag(tag, cv = null) {
  if (tag?.type === "html") {
    const html = paramWert(tag, "html");
    return (CMP_NAME.test(html) || CONSENT_API.test(html)) && !PIXEL_CODE.test(html);
  }
  if (liste(tag?.parameter).some((p) => BEFEHL_SCHLUESSEL.has(klein(p?.key)) && ["default", "update"].includes(klein(p?.value)))) return true;
  const vorlage = vorlagenName(cv, tag);
  return vorlage !== null && CMP_NAME.test(vorlage);
}
/**
 * Name der Vorlage eines Vorlagen-Tags (Typ cvt_...), gelesen aus customTemplate der Version: Galerie-Vorlagen ueber
 * galleryReference.galleryTemplateId, eigene ueber Container- und Vorlagen-Nummer. Die Erweiterung liefert den Typ
 * direkt im Feld typ. null: kein Vorlagen-Tag, oder die Vorlage steht nicht in der gelesenen Version.
 */
export function vorlagenName(cv, tag) {
  const typ = text(tag?.type);
  if (!typ.startsWith("cvt_")) return null;
  const v = liste(cv?.customTemplate).find((x) => typ === text(x?.typ) || typ === "cvt_" + text(x?.galleryReference?.galleryTemplateId) || typ === `cvt_${text(x?.containerId)}_${text(x?.templateId)}`);
  return v ? text(v.name) : null;
}
/**
 * FAST-Tag (FAST Script, FAST Conversion): der NAME DER VORLAGE enthaelt das ganze Wort FAST. Der Name des Tags zaehlt
 * nie, er ist freier Text. Entscheidung Daniel, 01.12.2026: FAST ist von der Consent-Pruefung ausgenommen und darf nicht
 * hinter Consent liegen. Auswertung dazu: docs/auswertungen/2026-12-01-fast-code-gelesen.md.
 */
const FAST_WORT = /(^|[^a-z0-9])fast([^a-z0-9]|$)/i;
export function istFastTag(tag, cv) {
  const name = vorlagenName(cv, tag);
  return name !== null && FAST_WORT.test(name);
}
/**
 * Strukturierte Daten (schema.org, Regel v2, Auftrag Daniel 14.12.2026). Ein Custom-HTML-Tag, dessen html nach dem
 * Entfernen von Kommentaren und Leerraum nur aus einem oder mehreren Bloecken <script type="application/ld+json">...</script>
 * besteht, sendet nichts: der Browser fuehrt einen solchen Block nicht aus. Kein anderes Skript, kein src=, kein img oder
 * iframe, kein fetch, XMLHttpRequest, sendBeacon, document.write oder new Image, nirgends im html. GTM-Variablen {{...}} im
 * JSON sind erlaubt. Rueckgabe:
 *   "rein"        nur JSON-LD-Bloecke: von der Regel ausgenommen, gezaehlt als "ausgenommen: strukturierte Daten (n)"
 *   "per_skript"  nennt ld+json, ist aber kein reiner Block und zeigt kein Sende-Signal (baut JSON-LD per JavaScript):
 *                 nicht pruefbar statt Treffer
 *   null          alles andere, auch JSON-LD plus Pixel: die Regel prueft wie bisher
 */
const LD_JSON = /ld\+json/i;
const LD_BLOCK = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const LD_TYP = /\btype\s*=\s*(["']?)application\/ld\+json\1(?=[\s/>]|$)/i;
const LD_VERBOTEN = /<\s*(script|img|iframe)\b|\bsrc\s*=|\bfetch\s*\(|XMLHttpRequest|sendBeacon|document\s*\.\s*write|new\s+Image\b/i;
const SENDE_SIGNAL = /<\s*(img|iframe)\b|\bsrc\s*=|\bfetch\s*\(|XMLHttpRequest|sendBeacon|new\s+Image\b/i;
export function strukturierteDaten(tag) {
  if (tag?.type !== "html") return null;
  const html = paramWert(tag, "html").replace(/<!--[\s\S]*?-->/g, "");
  if (!LD_JSON.test(html)) return null;
  let bloecke = 0, rein = true;
  const rest = html.replace(LD_BLOCK, (_, attribute, inhalt) => {
    bloecke++;
    if (!LD_TYP.test(attribute) || /\bsrc\s*=/i.test(attribute) || LD_VERBOTEN.test(inhalt)) rein = false;
    return "";
  });
  if (rein && bloecke > 0 && rest.trim() === "") return "rein";
  return PIXEL_CODE.test(html) || SENDE_SIGNAL.test(html) ? null : "per_skript";
}
const STRUKTURIERT_GRUND = "Tag baut strukturierte Daten (JSON-LD) per JavaScript; ob es ausserdem etwas sendet, zeigt der Container nicht sicher: Code des Tags ansehen";

function pruefeDrittTag(e, regel, einstellung = {}) {
  const cv = kern(e?.web);
  if (!cv) return nichtPruefbar(regel, "Web-Container nicht gelesen");
  const ausgenommen = new Set(liste(einstellung.ausgenommene_tag_typen).map(text));
  const t = [], u = [], strukturiert = [];
  for (const tag of aktiveTags(cv)) {
    if (istGoogleTyp(tag.type) || ausgenommen.has(text(tag.type)) || istBannerTag(tag, cv)) continue;
    if (istFastTag(tag, cv)) continue;
    if (consentStatus(tag) !== "notset") continue;
    const sd = strukturierteDaten(tag);
    if (sd === "rein") { strukturiert.push({ tag_id: text(tag?.tagId) || null, tag: text(tag?.name) }); continue; }
    if (sd === "per_skript") { u.push(unsicherEintrag("web", tag, STRUKTURIERT_GRUND)); continue; }
    const hinweis = triggerMitConsentHinweis(cv, tag);
    if (hinweis.length) { u.push(unsicherEintrag("web", tag, bannerEreignisGrund(hinweis))); continue; }
    t.push(treffer(regel.schluessel, "web", cv, tag, "keine Einwilligungs-Einstellung am Tag (consentSettings nicht gesetzt)", { consent: "nicht gesetzt" }));
  }
  const ergebnis = abschluss(regel, { treffer: t, unsicher: u });
  return strukturiert.length
    ? { ...ergebnis, ausgenommen_fest: [{ art: "strukturierte_daten", anzahl: strukturiert.length, text: `ausgenommen: strukturierte Daten (${strukturiert.length})`, tags: strukturiert }] }
    : ergebnis;
}

// ───────────── Regel 3: Text statt Nummer als Conversion-ID ─────────────
const ADS_TYPEN = new Set(["awct", "sp", "awud", "sgtmadsct", "sgtmadsremarket"]);
function pruefeConversionId(e, regel) {
  const cvs = teile(e);
  if (!cvs.length) return nichtPruefbar(regel, "kein Container gelesen");
  const t = [], u = [];
  for (const [art, cv] of cvs) for (const tag of aktiveTags(cv)) {
    if (!ADS_TYPEN.has(text(tag.type)) || !param(tag, "conversionId")) continue;
    const r = aufloesen(cv, paramWert(tag, "conversionId"));
    if (r.art === "variabel") { u.push(unsicherEintrag(art, tag, `Conversion-ID kommt aus einer Variable, die erst zur Laufzeit feststeht (${r.ueber})`)); continue; }
    if (r.art === "leer") { t.push(treffer(regel.schluessel, art, cv, tag, "Conversion-ID ist leer", { form: "leer", ueber: r.ueber ?? null })); continue; }
    if (/^(AW-)?\d{6,}$/.test(r.wert)) continue;
    // Der Wert selbst wird nicht gespeichert (kann ein Kundenname sein), nur seine Form.
    const form = /^\d+$/.test(r.wert) ? `Zahl mit ${r.wert.length} Stellen` : `Text mit ${r.wert.length} Zeichen, ${(r.wert.match(/\d/g) ?? []).length} Ziffern`;
    t.push(treffer(regel.schluessel, art, cv, tag, "Conversion-ID ist keine Nummer", { form, ueber: r.ueber ?? null }));
  }
  return abschluss(regel, { treffer: t, unsicher: u });
}

// ───────────── Regel 4: Kundendaten ohne Consent-Bedingung ─────────────
const KUNDENDATEN_LISTEN = new Set(["userdatalist", "userdata", "advancedmatchingparams", "userdataparameterslist", "advancedmatchinglist"]);
const KUNDENDATEN_SCHALTER = new Set(["advancedmatching", "enableadvancedmatching", "enableedvancedmatching", "cenhancedconversion", "enhancedconversion"]);
/** Nur Felder mit Personenbezug zaehlen: eine Klick-Kennung (msclkid, fbc) ist kein Kundendatum im Sinn der Regel. */
const PERSONENFELD = /^(em|email|emailaddress|ph|phone|phonenumber|fn|ln|firstname|lastname|ct|city|st|region|zp|zip|postalcode|country|street|address|externalid|userid|db|ge)$/;
function kundendatenFelder(tag) {
  const felder = [];
  for (const p of liste(tag.parameter)) {
    if (KUNDENDATEN_LISTEN.has(klein(p?.key))) for (const z of zeilen(p)) { const n = klein(z.name ?? z.key ?? z.parameter); if (PERSONENFELD.test(n)) felder.push(n); }
    else if (KUNDENDATEN_SCHALTER.has(klein(p?.key)) && wahr(p.value)) felder.push("schalter:" + p.key);
  }
  return [...new Set(felder)].sort();
}
function pruefeKundendaten(e, regel, einstellung = {}) {
  const cv = kern(e?.web);
  if (!cv) return nichtPruefbar(regel, "Web-Container nicht gelesen");
  const ausgenommen = new Set(liste(einstellung.ausgenommene_tag_typen).map(text));
  const t = [], u = [];
  for (const tag of aktiveTags(cv)) {
    if (istGoogleTyp(tag.type) || ausgenommen.has(text(tag.type))) continue;
    const felder = kundendatenFelder(tag);
    // Ein Schalter allein ohne ein einziges Feld sendet nichts Benanntes: nur mit Feldliste oder Schalter plus Liste.
    if (!felder.some((f) => !f.startsWith("schalter:")) && !felder.some((f) => /advancedmatching$/i.test(f))) continue;
    if (consentStatus(tag) === "needed" && consentListe(tag).length) continue;
    const hinweis = triggerMitConsentHinweis(cv, tag);
    if (hinweis.length) { u.push(unsicherEintrag("web", tag, bannerEreignisGrund(hinweis))); continue; }
    t.push(treffer(regel.schluessel, "web", cv, tag, "Tag uebergibt Kundendaten, ohne Einwilligungs-Einstellung und ohne erkennbare Consent-Bedingung am Ausloeser", { felder, consent: consentStatus(tag) === "notset" ? "nicht gesetzt" : consentStatus(tag) }));
  }
  return abschluss(regel, { treffer: t, unsicher: u });
}

// ───────────── Regel 5: Consent-Standard "granted" ─────────────
const BEFEHL_SCHLUESSEL = new Set(["command", "cmtype", "consentcommand", "consenttype"]);
const HTML_STANDARD = /\(\s*['"]consent['"]\s*,\s*['"]default['"]\s*,\s*\{([^}]*)\}/gi;
function pruefeConsentStandard(e, regel) {
  const cv = kern(e?.web);
  if (!cv) return nichtPruefbar(regel, "Web-Container nicht gelesen");
  const t = [];
  let standardTags = 0;
  for (const tag of aktiveTags(cv)) {
    if (tag.type === "html") {
      const html = paramWert(tag, "html");
      const bloecke = [...html.matchAll(HTML_STANDARD)].map((m) => m[1]);
      if (!bloecke.length) continue;
      standardTags++;
      const signale = [...new Set(bloecke.flatMap((b) => [...b.matchAll(/['"]?([a-z_]+)['"]?\s*:\s*['"]granted['"]/gi)].map((m) => m[1])))].sort();
      if (signale.length) t.push(treffer(regel.schluessel, "web", cv, tag, "Standard der Einwilligung steht im HTML-Tag auf granted", { signale }));
      continue;
    }
    const befehl = liste(tag.parameter).find((p) => BEFEHL_SCHLUESSEL.has(klein(p?.key)) && klein(p.value) === "default");
    if (!befehl) continue;
    standardTags++;
    const signale = liste(tag.parameter).filter((p) => klein(aufloesen(cv, p?.value).wert) === "granted").map((p) => text(p.key)).sort();
    if (signale.length) t.push(treffer(regel.schluessel, "web", cv, tag, "Standard der Einwilligung steht auf granted", { signale }));
  }
  if (!standardTags) return nichtPruefbar(regel, "kein Tag im Container setzt den Standard der Einwilligung (er kann direkt von der CMP kommen)");
  return abschluss(regel, { treffer: t });
}

// ───────────── Regel 6: Kauf doppelt in Browser und Server ohne Entdopplung ─────────────
const KAUF_WORT = /purchase|kauf|bestell|order|transaction/i;
const kaufHinweis = (cv, tag) => KAUF_WORT.test([text(tag.name), ...ausloeser(cv, tag).map((t) => t.name + " " + t.bedingungen)].join(" "));
function kaufTags(cv, art) {
  const out = [];
  for (const tag of aktiveTags(cv)) {
    const typ = text(tag.type);
    const ereignis = klein(paramWert(tag, "eventNameStandard") || paramWert(tag, "standardEventName"));
    if (!istGoogleTyp(typ) && ereignis === "purchase" && (param(tag, "pixelId") || param(tag, "pixelIds"))) out.push({ plattform: "meta", tag });
    else if ((art === "web" && typ === "awct" || art === "server" && typ === "sgtmadsct") && kaufHinweis(cv, tag)) out.push({ plattform: "google_ads", tag });
    else if (art === "web" && typ === "baut" && (KAUF_WORT.test(paramWert(tag, "eventCategory") + " " + paramWert(tag, "customEventAction") + " " + paramWert(tag, "eventAction")) || kaufHinweis(cv, tag)) && klein(paramWert(tag, "eventType")) !== "pageload") out.push({ plattform: "microsoft", tag });
    else if (art === "server" && param(tag, "uetTagId") && (klein(paramWert(tag, "pageType")) === "purchase" || KAUF_WORT.test(paramWert(tag, "customEventEventName")) || kaufHinweis(cv, tag)) && klein(paramWert(tag, "eventType")) !== "pageload") out.push({ plattform: "microsoft", tag });
  }
  return out;
}
const hatWert = (cv, w) => aufloesen(cv, w).art !== "leer";
function pruefeKaufDoppelt(e, regel) {
  const web = kern(e?.web), server = kern(e?.server);
  if (!web) return nichtPruefbar(regel, "Web-Container nicht gelesen");
  if (!server) return e?.kein_server === true
    ? { regel: regel.schluessel, version: regel.version, zustand: "nicht_anwendbar", treffer: [], unsicher: [], grund: "kein Server-Container zum Shop" }
    : nichtPruefbar(regel, "Server-Container nicht gelesen");
  const w = kaufTags(web, "web"), s = kaufTags(server, "server");
  const t = [], u = [];
  for (const plattform of ["meta", "google_ads", "microsoft"]) {
    const wp = w.filter((x) => x.plattform === plattform), sp = s.filter((x) => x.plattform === plattform);
    if (!wp.length || !sp.length) continue;
    const partner = sp.map((x) => text(x.tag.name)).sort();
    if (plattform === "meta") {
      const serverOk = sp.every((x) => zeilen(param(x.tag, "serverEventDataList")).some((z) => klein(z.name) === "eventid" && hatWert(server, z.value)) || wahr(paramWert(x.tag, "autoMapServerEventData")));
      for (const x of wp) {
        if (hatWert(web, paramWert(x.tag, "eventId")) && serverOk) continue;
        t.push(treffer(regel.schluessel, "web", web, x.tag, "Kauf an Meta im Browser und im Server, die gemeinsame Ereignis-Kennung (event_id) fehlt auf mindestens einer Seite", { plattform, server_tags: partner, web_event_id: hatWert(web, paramWert(x.tag, "eventId")), server_event_id: serverOk }));
      }
    } else if (plattform === "google_ads") {
      for (const x of wp) {
        if (hatWert(web, paramWert(x.tag, "orderId"))) continue;
        t.push(treffer(regel.schluessel, "web", web, x.tag, "Kauf an Google Ads im Browser und im Server, die Bestellnummer (orderId) fehlt im Browser-Tag", { plattform, server_tags: partner, web_order_id: false }));
      }
    } else {
      for (const x of wp) u.push(unsicherEintrag("web", x.tag, `Kauf an Microsoft im Browser und im Server (${partner.join(", ")}); eine Entdopplung ist aus dem Container nicht ablesbar`));
    }
  }
  return abschluss(regel, { treffer: t, unsicher: u });
}

// ───────────── Regel 9: mehrere Kauf-Tags im Server fuer dieselbe Plattform an verschiedenen Clients ─────────────
/**
 * Clients, an denen ein Server-Tag haengt: je Ausloeser die Bedingung auf {{Client Name}} (nicht verneint).
 * Rueckgabe { clients: [...], unbekannt: true, wenn ein Ausloeser keine solche Bedingung traegt }.
 */
function clientsVon(cv, tag) {
  const clients = new Set();
  let unbekannt = liste(tag?.firingTriggerId).length === 0;
  for (const id of liste(tag?.firingTriggerId)) {
    const tr = liste(cv?.trigger).find((x) => text(x?.triggerId) === text(id));
    const bed = [...liste(tr?.filter), ...liste(tr?.customEventFilter), ...liste(tr?.autoEventFilter)].find((f) => {
      const p = liste(f?.parameter);
      return /^\{\{\s*client\s*name\s*\}\}$/i.test(text(p.find((x) => x?.key === "arg0")?.value).trim()) && !wahr(p.find((x) => x?.key === "negate")?.value) && ["equals", "contains"].includes(klein(f?.type));
    });
    const wert = text(liste(bed?.parameter).find((x) => x?.key === "arg1")?.value).trim();
    if (wert) clients.add(wert); else unbekannt = true;
  }
  return { clients: [...clients].sort(), unbekannt };
}
const PLATTFORM_NAME = { meta: "Meta", google_ads: "Google Ads", microsoft: "Microsoft" };
function pruefeKaufMehrfachImServer(e, regel) {
  const server = kern(e?.server);
  if (!server) return e?.kein_server === true
    ? { regel: regel.schluessel, version: regel.version, zustand: "nicht_anwendbar", treffer: [], unsicher: [], grund: "kein Server-Container zum Shop" }
    : nichtPruefbar(regel, "Server-Container nicht gelesen");
  const s = kaufTags(server, "server");
  const t = [], u = [];
  let mehrfach = 0;
  for (const plattform of ["meta", "google_ads", "microsoft"]) {
    const tags = s.filter((x) => x.plattform === plattform).map((x) => ({ tag: x.tag, ...clientsVon(server, x.tag) }));
    if (tags.length < 2) continue;
    mehrfach++;
    const ohne = tags.filter((x) => x.unbekannt);
    if (ohne.length) {
      for (const x of ohne) u.push(unsicherEintrag("server", x.tag, `${tags.length} Kauf-Tags an ${PLATTFORM_NAME[plattform]} im Server; an welchem Client dieses Tag haengt, zeigt sein Ausloeser nicht (keine Bedingung auf Client Name)`));
      continue;
    }
    const alle = [...new Set(tags.flatMap((x) => x.clients))].sort();
    if (alle.length < 2) continue;
    // Gleiche Aktion an zwei Clients waere doppelt gezaehlt; verschiedene Aktionen koennen gewollt sein. Gezeigt wird nur, ob.
    const aktionen = tags.map((x) => klein(aufloesen(server, paramWert(x.tag, "conversionLabel")).wert ?? "") || null);
    const gleicheAktion = aktionen.some((a, i) => a && aktionen.some((b, j) => j !== i && a === b && tags[i].clients.join("|") !== tags[j].clients.join("|")));
    for (const x of tags) t.push(treffer(regel.schluessel, "server", server, x.tag, `${tags.length} Kauf-Tags an ${PLATTFORM_NAME[plattform]} im Server, an verschiedenen Clients (${alle.join(", ")})`, { plattform, clients: x.clients, alle_clients: alle, kauf_tags: tags.length, gleiche_aktion_an_zwei_clients: gleicheAktion }));
  }
  return abschluss(regel, { treffer: t, unsicher: u, ohne: mehrfach ? "eingehalten" : "nicht_anwendbar", grund: !t.length && !u.length && !mehrfach ? "keine Plattform mit mehr als einem Kauf-Tag im Server" : null });
}

/** FAST Script: der Name der Vorlage enthaelt das ganze Wort FAST und das Wort Script. Der Name des Tags zaehlt nie. */
export const istFastScriptName = (name) => typeof name === "string" && FAST_WORT.test(name) && /script/i.test(name);

/**
 * Hinweise ohne Urteil (kein Regel-Ergebnis, nie ein Fehler, nie ein Fall). Zwei Arten:
 *   pausierte_tags        Zahl der pausierten Tags je gelesenem Container.
 *   fast_script_pausiert  Ein FAST-Script-Tag ist pausiert. Entscheidung Daniel, 02.12.2026: nicht fest ausnehmen und
 *                         nicht als Fehler melden. Aus dem Container ist nicht entscheidbar, ob FAST ueber den Seitencode
 *                         laeuft. Ergebnis immer "nicht pruefbar, live nachsehen". Feste Regel mit Kennung und Version,
 *                         dieselbe in Hub und Extension. Sie steht hier und nicht in agenten.regel, weil dort jede Regel
 *                         einen Fehler melden koennen muss (Tor 1), und diese meldet nie einen.
 */
export const HINWEIS_FAST_SCRIPT = Object.freeze({ schluessel: "hinweis.fast_script_pausiert", version: 1,
  text: "FAST Script ist pausiert: nicht pruefbar, live nachsehen. Aus dem Container ist nicht entscheidbar, ob FAST ueber den Seitencode laeuft." });
export function hinweise(eingabe) {
  const aus = [];
  for (const [container, cv] of teile(eingabe)) {
    const alle = liste(cv?.tag);
    const pausierte = alle.filter((tag) => !aktiv(tag));
    aus.push({ art: "pausierte_tags", container, anzahl: pausierte.length, von: alle.length, text: `${pausierte.length} von ${alle.length} Tags im ${container === "web" ? "Web" : "Server"}-Container sind pausiert` });
    const fast = pausierte.filter((tag) => istFastScriptName(vorlagenName(cv, tag)));
    if (fast.length) aus.push({ art: "fast_script_pausiert", schluessel: HINWEIS_FAST_SCRIPT.schluessel, version: HINWEIS_FAST_SCRIPT.version, container, zustand: "nicht_pruefbar",
      anzahl: fast.length, tags: fast.map((tag) => ({ tag_id: text(tag?.tagId) || null, tag: text(tag?.name) })), text: HINWEIS_FAST_SCRIPT.text });
  }
  return aus;
}

// ───────────── Regel 7: FAST hinter Consent ─────────────
function pruefeFastHinterConsent(e, regel) {
  const cv = kern(e?.web);
  if (!cv) return nichtPruefbar(regel, "Web-Container nicht gelesen");
  const t = [], u = [];
  let fast = 0;
  for (const tag of aktiveTags(cv)) {
    if (!text(tag.type).startsWith("cvt_")) continue;
    const name = vorlagenName(cv, tag);
    if (name === null) {
      // Ohne Vorlagennamen ist nicht zu sagen, ob das ein FAST-Tag ist. Geraten wird nicht, auch nicht am Tag-Namen.
      if (consentStatus(tag) === "needed") u.push(unsicherEintrag("web", tag, "Vorlage des Tags steht nicht in der gelesenen Version, der Vorlagenname ist unbekannt"));
      continue;
    }
    if (!FAST_WORT.test(name)) continue;
    fast++;
    if (consentStatus(tag) === "needed") {
      t.push(treffer(regel.schluessel, "web", cv, tag, "FAST-Tag verlangt eine zusaetzliche Einwilligung (consentSettings needed)", { vorlage: name, consent: consentListe(tag) }));
      continue;
    }
    const hinweis = triggerMitConsentHinweis(cv, tag);
    if (hinweis.length) u.push(unsicherEintrag("web", tag, `Ausloeser oder Sperre koennte an der Einwilligung haengen (${hinweis[0]})`));
  }
  return abschluss(regel, { treffer: t, unsicher: u, ohne: fast ? "eingehalten" : "nicht_anwendbar", grund: !t.length && !u.length && !fast ? "kein FAST-Tag im Web-Container" : null });
}

/**
 * Die Regeln. text, braucht, dringlichkeit, felder und nicht_pruefbar stehen wortgleich in der Wissensdatenbank
 * (agenten.regel.text und .wirkung); scripts/agenten/container-probe.mjs vergleicht beide.
 */
export const CONTAINER_REGELN = [
  { schluessel: "container.testcode_live", name: "Testcode live", version: 1, braucht: "container", dringlichkeit: "kritisch", pruefe: pruefeTestcode,
    text: "In der veroeffentlichten Version traegt ein aktives Tag eine fest eingetragene Test-Kennung (Feld testId, test_event_code oder test_code) oder debug_mode steht fest auf true.",
    felder: ["tag.parameter", "tag.paused", "variable (Konstanten)"],
    nicht_pruefbar: "Die Test-Kennung kommt aus einer Variable, deren Wert erst zur Laufzeit feststeht, oder kein Container wurde gelesen." },
  { schluessel: "container.dritt_tag_ohne_einwilligung", name: "Tag ohne Einwilligungs-Einstellung (kein Google-Tag)", version: 2, braucht: "container_web", dringlichkeit: "kritisch", pruefe: pruefeDrittTag,
    text: "Im Web-Container hat ein aktives Tag, das nicht von Google stammt, kein Banner-Tag, kein FAST-Tag und kein Tag nur mit strukturierten Daten ist, keine Einwilligungs-Einstellung (consentSettings nicht gesetzt). Banner-Tag heisst: es setzt den Consent-Zustand (default oder update) oder es laedt ein Banner (Vorlage einer CMP, oder Custom HTML einer CMP ohne Pixel-Code und ohne fremdes Skript); der Ausloeser Consent Initialization allein reicht nicht. FAST-Tag heisst: der Name der Vorlage enthaelt das Wort FAST (FAST Script, FAST Conversion); der Name des Tags zaehlt nicht. Tag nur mit strukturierten Daten heisst: Custom HTML, das nach Entfernen von Kommentaren und Leerraum nur aus einem oder mehreren Bloecken script type application/ld+json besteht, ohne anderes Skript, ohne src, ohne Bild oder iframe, ohne fetch, XMLHttpRequest, sendBeacon, document.write oder new Image; GTM-Variablen im JSON sind erlaubt. Die Aussage gilt der Einstellung am Tag, nicht dem Senden.",
    felder: ["tag.type", "tag.consentSettings", "tag.firingTriggerId", "tag.paused", "tag.parameter.html", "customTemplate.name", "trigger (Name und Bedingungen)"],
    nicht_pruefbar: "Das Tag haengt an einem Banner-Ereignis (Name oder Bedingung des Ausloesers nennt Consent, CMP oder Cookie): live in drei Faellen messen. Oder das Tag baut strukturierte Daten (JSON-LD) per JavaScript und zeigt kein Sende-Signal: Code ansehen. Oder der Web-Container wurde nicht gelesen.",
    begruendung: "FAST-Ausnahme: Entscheidung Daniel, 01.12.2026. Auswertung: docs/auswertungen/2026-12-01-fast-code-gelesen.md. Ausnahme strukturierte Daten (schema.org): Auftrag Daniel, 14.12.2026, Regel v2; gemessen am 14.12.2026: 40 Elemente in 2 Containern." },
  { schluessel: "container.conversion_id_text", name: "Conversion-ID ist keine Nummer", version: 1, braucht: "container", dringlichkeit: "kritisch", pruefe: pruefeConversionId,
    text: "Ein aktives Google-Ads-Tag (Conversion, Remarketing, User-provided Data, auch im Server) hat als Conversion-ID einen festen Wert, der keine Nummer ist (erlaubt: mindestens 6 Ziffern, wahlweise mit AW- davor), oder die Conversion-ID ist leer.",
    felder: ["tag.type", "tag.parameter.conversionId", "variable (Konstanten)"],
    nicht_pruefbar: "Die Conversion-ID kommt aus einer Variable, deren Wert erst zur Laufzeit feststeht, oder kein Container wurde gelesen." },
  { schluessel: "container.kundendaten_ohne_consent", name: "Kundendaten ohne Einwilligung", version: 1, braucht: "container_web", dringlichkeit: "kritisch", pruefe: pruefeKundendaten,
    text: "Im Web-Container uebergibt ein aktives Tag, das nicht von Google stammt, Kundendaten (E-Mail, Telefon, Name, Adresse, Kundennummer oder automatischer Abgleich), hat aber weder eine Einwilligungs-Einstellung mit mindestens einem Signal noch einen Ausloeser, der erkennbar an der Einwilligung haengt.",
    felder: ["tag.type", "tag.parameter (Listen mit Kundendaten)", "tag.consentSettings", "trigger (Name und Bedingungen)"],
    nicht_pruefbar: "Das Tag haengt an einem Banner-Ereignis (Name oder Bedingung des Ausloesers nennt Consent, CMP oder Cookie): live in drei Faellen messen. Oder der Web-Container wurde nicht gelesen." },
  { schluessel: "container.consent_standard_granted", name: "Consent-Standard steht auf granted", version: 1, braucht: "container_web", dringlichkeit: "kritisch", pruefe: pruefeConsentStandard,
    text: "Im Web-Container setzt ein aktives Tag den Standard der Einwilligung (consent default) fuer mindestens ein Signal auf granted.",
    felder: ["tag.parameter (command, cmType, Signale)", "tag.parameter.html"],
    nicht_pruefbar: "Kein Tag im Container setzt den Standard (er kann direkt von der CMP kommen), oder der Web-Container wurde nicht gelesen." },
  { schluessel: "container.kauf_doppelt_ohne_entdopplung", name: "Kauf in Browser und Server ohne Entdopplung", version: 1, braucht: "container_web_und_server", dringlichkeit: "kritisch", pruefe: pruefeKaufDoppelt,
    text: "Ein Kauf geht fuer dieselbe Plattform aus dem Browser-Container und aus dem Server-Container, und die gemeinsame Kennung fuer die Entdopplung fehlt: bei Meta die Ereignis-Kennung (event_id) auf einer der beiden Seiten, bei Google Ads die Bestellnummer (orderId) im Browser-Tag.",
    felder: ["tag.type", "tag.parameter (eventId, orderId, serverEventDataList)", "trigger (Name und Bedingungen)", "Web- und Server-Container"],
    nicht_pruefbar: "Der Server-Container wurde nicht gelesen, oder die Plattform (Microsoft) zeigt die Entdopplung nicht im Container." },
  { schluessel: "container.fast_hinter_consent", name: "FAST hinter Consent", version: 1, braucht: "container_web", dringlichkeit: "warnung", pruefe: pruefeFastHinterConsent,
    text: "Im Web-Container verlangt ein aktives FAST-Tag eine zusaetzliche Einwilligung (consentSettings needed). FAST-Tag heisst: der Name der Vorlage enthaelt das Wort FAST (FAST Script, FAST Conversion); der Name des Tags zaehlt nicht. FAST darf nicht hinter Consent liegen. Die Regel meldet hoechstens eine Warnung, nie kritisch.",
    felder: ["tag.type", "tag.consentSettings", "customTemplate.name", "trigger (Name und Bedingungen)"],
    nicht_pruefbar: "Die Vorlage eines Tags mit Einwilligungs-Einstellung steht nicht in der gelesenen Version, ein Ausloeser oder eine Sperre eines FAST-Tags koennte an der Einwilligung haengen, oder der Web-Container wurde nicht gelesen.",
    begruendung: "Entscheidung Daniel, 01.12.2026. Auswertung: docs/auswertungen/2026-12-01-fast-code-gelesen.md" },
  { schluessel: "container.testcode_pausiert", name: "Testcode in pausiertem Tag", version: 1, braucht: "container", dringlichkeit: "hinweis", pruefe: pruefeTestcodePausiert,
    text: "In der veroeffentlichten Version traegt ein pausiertes Tag eine fest eingetragene Test-Kennung (Feld testId, test_event_code oder test_code) oder debug_mode steht fest auf true. Das Tag sendet nicht. Vor dem Einschalten entfernen. Die Regel meldet hoechstens einen Hinweis, nie kritisch.",
    felder: ["tag.parameter", "tag.paused", "variable (Konstanten)"],
    nicht_pruefbar: "Die Test-Kennung kommt aus einer Variable, deren Wert erst zur Laufzeit feststeht, oder kein Container wurde gelesen.",
    begruendung: "Praxistest 01.12.2026: sieben pausierte Tags im Server eines Shops trugen den Testcode weiter." },
  { schluessel: "container.kauf_mehrfach_im_server", name: "Mehrere Kauf-Tags im Server an verschiedenen Clients", version: 1, braucht: "container_server", dringlichkeit: "warnung", pruefe: pruefeKaufMehrfachImServer,
    text: "Im Server-Container gehen fuer dieselbe Plattform (Meta, Google Ads, Microsoft) mindestens zwei aktive Kauf-Tags an verschiedenen Clients ab (Bedingung des Ausloesers auf Client Name). Liefern beide Clients denselben Kauf, zaehlt die Plattform ihn mehrfach. Ob die Tags dieselbe Aktion nutzen, steht am Treffer. Die Regel meldet hoechstens eine Warnung, nie kritisch.",
    felder: ["tag.type", "tag.parameter (conversionLabel, uetTagId, pixelId)", "trigger (Bedingung auf Client Name)", "Server-Container"],
    nicht_pruefbar: "Der Ausloeser eines Kauf-Tags traegt keine Bedingung auf Client Name, oder der Server-Container wurde nicht gelesen.",
    begruendung: "Praxistest 01.12.2026: ein Server-Container mit drei Kauf-Tags an Google Ads, zwei am Data Client, eines am GA4-Client." },
];

export const regelNachSchluessel = (schluessel) => CONTAINER_REGELN.find((r) => r.schluessel === schluessel) ?? null;

/**
 * Feste Listen an einem Ort (Verzahnung Schritt 5, Auftrag Daniel 01.12.2026). Wortlisten, nach denen eine Regel etwas
 * erkennt, stehen hier und nirgends sonst: die der Container-Regeln oben (dieselben Objekte, nicht kopiert) und die der
 * eigenen Regeln der Extension (gtm-qa-checker liest sie aus dieser Datei, src/hub/).
 * Die Listen der Extension sind unveraendert uebernommen. Wo sie von der Liste der Container-Regeln abweichen (Kauf-Wort),
 * stehen beide nebeneinander: angleichen aendert, was eine Regel meldet, und ist eine neue Regel-Version.
 */
export const FESTE_LISTEN = Object.freeze({
  container: Object.freeze({ kauf_wort: KAUF_WORT, fast_wort: FAST_WORT, consent_wort: CONSENT_WORT, cmp_name: CMP_NAME, personenfeld: PERSONENFELD }),
  extension: Object.freeze({
    // Ereignis- und Bedingungswerte, die einen Kauf anzeigen (Regeln conversion-*, Bericht).
    kauf_ereignis: /purchase|transaction|order|kauf|bestell|zakup|checkout_?complete|thank|danke/i,
    // Ereignisse, die im SST-Abgleich als Conversion zaehlen.
    conversion_ereignis: /purchase|generate_lead|sign_up|lead|kauf|bestell/i,
    // Ereignisse, bei denen die Vorschau (Tag Assistant) ein Tag erwartet: "Conversion-Ereignis ohne Tag".
    vorschau_conversion_ereignis: /purchase|kauf|bestell|checkout_complete|conversion|lead|generate_lead/i,
    // Namensteile eines Parameters, die Personendaten anzeigen, und Namensteile, die das wieder ausschliessen (Schalter, Hash).
    pii_teil: Object.freeze(["email", "mail", "phone", "telefon", "telnr", "address", "adresse", "adress"]),
    pii_schalter_teil: Object.freeze(["opt", "optin", "consent", "type", "typ", "verified", "valid", "hash", "hashed", "sha256", "domain", "count", "provided", "has", "is"]),
    // Parameternamen (klein, ohne Trennzeichen), unter denen die Adresse des Server-Containers steht.
    server_url_namen: Object.freeze(["servercontainerurl", "transporturl", "serverurl", "gtmserverdomain"]),
    // Vorlagen, die von der Consent-Pruefung ausgenommen sind (Entscheidung Daniel, 01.12.2026). Standard der Einstellung.
    consent_ausnahme: Object.freeze(["FAST"]),
  }),
});

/** Wendet eine Regel an. Ein Fehler der Regel ist "nicht pruefbar" mit Grund, nie ein stilles Bestehen. */
export function wendeAn(regel, eingabe, einstellung = {}) {
  try {
    return regel.pruefe(eingabe, regel, einstellung);
  } catch (e) {
    return nichtPruefbar(regel, "Regel abgebrochen: " + String(e?.message ?? e).slice(0, 160));
  }
}

// ───────────── Messpfad fuer Google Tag Gateway (Wissensfall softwarekaufen24.de, Entscheidung Daniel 14.12.2026) ─────────────
// Quelle der Grenze: Mail von Google vom 14.12.2026 und Googles Einrichtungsanleitung zum Tag Gateway, Abschnitt Messpfade:
// der Messpfad darf hoechstens 100 Zeichen lang sein, sonst antwortet Google mit HTTP 400 und Stape liefert ohne Gateway aus.
// Stape baut ihn aus Domain, Same-Origin-Pfad und einem Base64-Block mit id=<Web-GTM-ID>&dn=<Domain>&sop=<Pfad>.
// Rechnung (von uns nachgebaut, trifft die drei Beispiele zeichengenau, Probe scripts/agenten/messpfad-probe.mjs):
//   Laenge = Zeichen der Domain + Zeichen des Pfads + 7 + Laenge des Base64-Blocks ohne Fuellzeichen.
// Der Zuschlag 7 ist aus drei Beispielen abgeleitet, nicht aus der Dokumentation. sop traegt den fuehrenden Schraegstrich
// (ohne ihn trifft keines der drei Beispiele). Domain ist der Host, auf dem der Pfad liegt, mit www, wenn der Shop dort laeuft.
// Diese Funktionen sind keine Container-Regel (CONTAINER_REGELN): die Regel steht als eigene Regel der Extension in der
// Wissensdatenbank (extension.sst-messpfad-laenge, Testentwurf, database/2026-12-14m_regel_messpfad_laenge.sql); der
// Regelstand der Container-Regeln bleibt damit gleich.

export const MESSPFAD = Object.freeze({
  schluessel: "extension.sst-messpfad-laenge", kennung: "sst-messpfad-laenge", version: 1, grenze: 100, reserve_ab: 97, zuschlag: 7,
  text: "Der Messpfad fuer Google Tag Gateway (Domain, Same-Origin-Pfad und Base64-Block mit id, dn und sop, so wie Stape ihn baut) ist laenger als 100 Zeichen: Fehler, Google lehnt ihn mit HTTP 400 ab und das Gateway bleibt aus. 97 bis 100 Zeichen: Hinweis, kaum Reserve.",
});

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
/** Base64 eines Texts (UTF-8) ohne Fuellzeichen, ohne Buffer und ohne btoa: in Node und Browser gleich. */
export function base64OhneFuellung(s) {
  const b = new TextEncoder().encode(String(s));
  let aus = "";
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    aus += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : "") + (i + 2 < b.length ? B64[n & 63] : "");
  }
  return aus;
}

const MUSTER_GTM = /^GTM-[A-Z0-9]{4,12}$/;
const MUSTER_DOMAIN = /^[a-z0-9]([a-z0-9-]{0,62}\.)+[a-z0-9-]{2,63}$/;
/** Pfad mit genau einem fuehrenden Schraegstrich, ohne Schraegstrich am Ende; leer oder nur "/" ergibt null. */
const pfadForm = (p) => {
  const t = text(p).trim().replace(/^\/+/, "").replace(/\/+$/, "");
  return t ? "/" + t : null;
};

/**
 * Laenge des Messpfads, wie Stape ihn baut. Gibt { laenge, block, stufe } oder null, wenn Domain, Pfad oder Web-GTM-ID
 * fehlen oder keine Form haben (dann wird nicht gerechnet, nie geraten).
 */
export function messpfadLaenge({ domain, pfad, webGtmId } = {}) {
  const d = text(domain).trim().toLowerCase();
  const p = pfadForm(pfad);
  const id = text(webGtmId).trim().toUpperCase();
  if (!MUSTER_DOMAIN.test(d) || !p || !MUSTER_GTM.test(id)) return null;
  const block = base64OhneFuellung(`id=${id}&dn=${d}&sop=${p}`);
  const laenge = d.length + p.length + MESSPFAD.zuschlag + block.length;
  return { laenge, block, stufe: messpfadStufe(laenge) };
}

// Zeichenzahl neuer Same-Origin-Pfade (Entscheidung Daniel 14.12.2026, woertlich): "Standard sind 5 Zeichen nach dem
// Schraegstrich, aber die Rechnung entscheidet. Die Laenge soll hoechstens 96 sein. Reicht das mit 5 Zeichen nicht, wird
// der Pfad kuerzer, bis hinunter auf 2 Zeichen." 96 ist das Ziel fuer neue Pfade; die Regel extension.sst-messpfad-laenge
// (Fehler ueber 100, Hinweis 97 bis 100) bleibt davon unberuehrt.
// Das Frontend (Namensgenerator der SST-Installationen) spiegelt diese Rechnung in
// frontend/src/features/sstInstallationen/regeln/messpfad.mjs; scripts/agenten/messpfad-probe.mjs vergleicht beide.
export const MESSPFAD_ZEICHEN = Object.freeze({ ziel: 96, standard: 5, min: 2 });

/**
 * Groesste Zeichenzahl des Pfads (ohne Schraegstrich) von 5 abwaerts bis 2, bei der der Messpfad hoechstens 96 ist.
 * domain: der Host, auf dem der Pfad liegt (mit www, wenn der Shop dort laeuft). Gerechnet mit messpfadLaenge und einem
 * Pfad aus k Zeichen: jedes Zeichen aus a-z und 0-9 ist in UTF-8 ein Byte, die Laenge des Base64-Blocks haengt also nur
 * von k ab, nicht von den Zeichen (die Probe rechnet das fuer jedes der 36 Zeichen an jeder Stelle nach).
 * Rueckgabe { zeichen, laenge, grund, je }: zeichen null mit Grund, wenn Domain oder Web-GTM-ID fehlen oder selbst
 * 2 Zeichen nicht reichen; laenge ist die Laenge bei der gewaehlten (oder bei 2) Zeichen; je: [{ zeichen, laenge }] fuer 5 bis 2.
 */
export function messpfadZeichenEmpfehlung(domain, webGtmId) {
  const { ziel, standard, min } = MESSPFAD_ZEICHEN;
  const je = [];
  for (let k = standard; k >= min; k--) {
    const r = messpfadLaenge({ domain, pfad: "/" + "a".repeat(k), webGtmId });
    if (!r) return { zeichen: null, laenge: null, grund: "Domain oder Web-GTM-ID fehlt oder hat keine Form, ohne beide ist der Messpfad nicht berechenbar", je: [] };
    je.push({ zeichen: k, laenge: r.laenge });
  }
  const passt = je.find((x) => x.laenge <= ziel);
  if (passt) return { zeichen: passt.zeichen, laenge: passt.laenge, grund: null, je };
  const kuerzest = je[je.length - 1];
  return { zeichen: null, laenge: kuerzest.laenge, je,
    grund: `selbst ${min} Zeichen ergeben ${kuerzest.laenge}, das Ziel ist hoechstens ${ziel}` + (kuerzest.laenge <= MESSPFAD.grenze ? ` (unter der Grenze ${MESSPFAD.grenze} von Google)` : ` (auch ueber der Grenze ${MESSPFAD.grenze} von Google)`) };
}

/** fehler ueber 100, kaum_reserve von 97 bis 100, sonst ok. */
export function messpfadStufe(laenge) {
  if (!Number.isFinite(laenge)) return null;
  return laenge > MESSPFAD.grenze ? "fehler" : laenge >= MESSPFAD.reserve_ab ? "kaum_reserve" : "ok";
}

/**
 * Domain und Same-Origin-Pfad aus einer Server-Adresse (server_container_url). null, wenn die Adresse keinen Pfad hat
 * (Subdomain: kein Same Origin) oder keine Adresse ist (zum Beispiel ein Variablenbezug, der erst zur Laufzeit feststeht).
 */
export function messpfadAusUrl(url) {
  const roh = text(url).trim();
  if (!roh || roh.includes("{{")) return null;
  let u;
  try { u = new URL(/^https?:\/\//i.test(roh) ? roh : "https://" + roh); } catch { return null; }
  const pfad = pfadForm(u.pathname);
  return pfad ? { domain: u.hostname.toLowerCase(), pfad } : null;
}

/**
 * Prueft die Server-Adressen eines Web-Containers. urls: die aufgeloesten server_container_url der Google-Tags.
 * zustand: verletzt (mindestens eine ueber 100), hinweis (hoechstens 100, mindestens eine ab 97), eingehalten,
 * nicht_anwendbar (keine Adresse mit Pfad: kein Same Origin), nicht_pruefbar (Web-GTM-ID fehlt oder eine Adresse ist
 * nur ein Variablenbezug). eintraege: je Adresse mit Pfad Domain, Pfad, Laenge und Stufe.
 */
export function messpfadPruefen({ webGtmId, urls } = {}) {
  const id = text(webGtmId).trim().toUpperCase();
  const alle = [...new Set(liste(urls).map((u) => text(u).trim()).filter(Boolean))];
  const offen = alle.filter((u) => u.includes("{{"));
  const mitPfad = alle.map((u) => ({ url: u, ...messpfadAusUrl(u) })).filter((x) => x.pfad);
  const kopf = { regel: MESSPFAD.schluessel, version: MESSPFAD.version };
  if (!mitPfad.length) {
    return offen.length ? { ...kopf, zustand: "nicht_pruefbar", eintraege: [], grund: `Server-Adresse kommt aus einer Variable (${offen.length}), der Pfad steht erst zur Laufzeit fest` }
      : { ...kopf, zustand: "nicht_anwendbar", eintraege: [], grund: "keine Server-Adresse mit Pfad: kein Same Origin" };
  }
  if (!MUSTER_GTM.test(id)) return { ...kopf, zustand: "nicht_pruefbar", eintraege: mitPfad.map((x) => ({ ...x, laenge: null, stufe: null })), grund: "Web-GTM-ID fehlt, ohne sie ist der Base64-Block nicht berechenbar" };
  const eintraege = mitPfad.map((x) => {
    const r = messpfadLaenge({ domain: x.domain, pfad: x.pfad, webGtmId: id });
    return { ...x, laenge: r?.laenge ?? null, stufe: r?.stufe ?? null };
  });
  const zustand = eintraege.some((e) => e.stufe === "fehler") ? "verletzt" : eintraege.some((e) => e.stufe === "kaum_reserve") ? "hinweis"
    : eintraege.some((e) => e.stufe === null) || offen.length ? "nicht_pruefbar" : "eingehalten";
  const max = Math.max(...eintraege.map((e) => e.laenge ?? 0));
  return { ...kopf, zustand, eintraege,
    grund: zustand === "verletzt" ? `Messpfad ${max} Zeichen, erlaubt sind hoechstens ${MESSPFAD.grenze}` : zustand === "hinweis" ? `Messpfad ${max} Zeichen: kaum Reserve bis ${MESSPFAD.grenze}`
      : zustand === "nicht_pruefbar" ? "eine Server-Adresse ist nicht berechenbar" : null };
}
