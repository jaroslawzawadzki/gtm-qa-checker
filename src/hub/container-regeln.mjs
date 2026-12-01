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
/** Feuert das Tag nur auf Consent Initialization? Erkannt an der Kennung des eingebauten Ausloesers oder am Typ eines eigenen (nie am Namen). */
const nurConsentInit = (tag, cv) => {
  const f = liste(tag?.firingTriggerId).map(text);
  const eigene = new Set(liste(cv?.trigger).filter((t) => klein(t?.type) === "consentinit").map((t) => text(t?.triggerId)));
  return f.length > 0 && f.every((id) => id === TRIGGER_CONSENT_INIT || eigene.has(id));
};

const CONSENT_WORT = /consent|cmp|cookie|einwillig|zustimm|usercentrics|onetrust|cookiebot|borlabs|didomi|klaro|ccm19|iubenda/i;
/** Traegt ein Ausloeser oder eine Sperre erkennbar eine Einwilligung? Nur ein Hinweis: der Befund wird dann "nicht pruefbar". */
function triggerMitConsentHinweis(cv, tag) {
  return [...ausloeser(cv, tag), ...sperren(cv, tag)].filter((t) => t.typ !== "eingebaut" && CONSENT_WORT.test(t.name + " " + t.bedingungen)).map((t) => t.name);
}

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
function pruefeTestcode(e, regel) {
  const cvs = teile(e);
  if (!cvs.length) return nichtPruefbar(regel, "kein Container gelesen");
  const t = [], u = [];
  for (const [art, cv] of cvs) for (const tag of aktiveTags(cv)) {
    for (const p of liste(tag.parameter)) {
      if (!TEST_SCHLUESSEL.has(klein(p?.key))) continue;
      const r = aufloesen(cv, p.value);
      if (r.art === "fest" && klein(r.wert) !== "false") t.push(treffer(regel.schluessel, art, cv, tag, `Test-Kennung im Feld ${p.key} gesetzt`, { feld: p.key, zeichen: r.wert.length, ueber: r.ueber ?? null }));
      else if (r.art === "variabel") u.push(unsicherEintrag(art, tag, `Feld ${p.key} kommt aus einer Variable, die erst zur Laufzeit feststeht (${r.ueber})`));
    }
    for (const tab of SETTINGS_TABELLEN) for (const z of zeilen(param(tag, tab))) {
      if (klein(z.parameter) !== "debugmode") continue;
      const r = aufloesen(cv, z.parameterValue);
      if (r.art === "fest" && wahr(r.wert)) t.push(treffer(regel.schluessel, art, cv, tag, "debug_mode steht fest auf true", { feld: "debug_mode", tabelle: tab }));
      else if (r.art === "variabel") u.push(unsicherEintrag(art, tag, `debug_mode kommt aus einer Variable (${r.ueber})`));
    }
  }
  return abschluss(regel, { treffer: t, unsicher: u });
}

// ───────────── Regel 2: Dritt-Tag ohne Einwilligungs-Einstellung ─────────────
const CMP_NAME = /consentmanager|cookiebot|usercentrics|onetrust|cookielaw|borlabs|cookiefirst|klaro|ccm19|iubenda|didomi|complianz|cookieyes|osano|termly|trustarc|cookieconsent/i;
const CONSENT_API = /['"]consent['"]\s*,\s*['"](default|update)['"]/i;
const PIXEL_CODE = /fbq\s*\(|ttq\.|uetq|pintrk\s*\(|snaptr\s*\(|twq\s*\(|_linkedin_partner_id|criteo_q|klaviyo|hj\s*\(|clarity\s*\(|googletagmanager\.com|google-analytics\.com|doubleclick\.net|<script[^>]+src=/i;
/**
 * Banner-Tag: ein Tag, das die Einwilligung selbst einholt oder setzt. Es braucht keine Einwilligungs-Einstellung.
 * Erkannt wird es eng: es feuert nur auf Consent Initialization; oder es ist ein Vorlagen-Tag, das den Consent-Zustand
 * setzt (Feld command oder cmType mit default oder update); oder es ist Custom HTML, das eine CMP nennt oder die
 * Consent-Schnittstelle aufruft UND keinen Pixel-Code und kein fremdes Skript enthaelt. Custom HTML, das eine CMP nennt
 * und trotzdem einen Pixel laedt, bleibt ein Dritt-Tag.
 */
export function istBannerTag(tag, cv = null) {
  if (nurConsentInit(tag, cv)) return true;
  if (tag?.type === "html") {
    const html = paramWert(tag, "html");
    return (CMP_NAME.test(html) || CONSENT_API.test(html)) && !PIXEL_CODE.test(html);
  }
  return liste(tag?.parameter).some((p) => BEFEHL_SCHLUESSEL.has(klein(p?.key)) && ["default", "update"].includes(klein(p?.value)));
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
function pruefeDrittTag(e, regel, einstellung = {}) {
  const cv = kern(e?.web);
  if (!cv) return nichtPruefbar(regel, "Web-Container nicht gelesen");
  const ausgenommen = new Set(liste(einstellung.ausgenommene_tag_typen).map(text));
  const t = [];
  for (const tag of aktiveTags(cv)) {
    if (istGoogleTyp(tag.type) || ausgenommen.has(text(tag.type)) || istBannerTag(tag, cv)) continue;
    if (istFastTag(tag, cv)) continue;
    if (consentStatus(tag) !== "notset") continue;
    t.push(treffer(regel.schluessel, "web", cv, tag, "keine Einwilligungs-Einstellung am Tag (consentSettings nicht gesetzt)", { consent: "nicht gesetzt" }));
  }
  return abschluss(regel, { treffer: t });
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
    if (hinweis.length) { u.push(unsicherEintrag("web", tag, `Ausloeser oder Sperre koennte die Einwilligung tragen (${hinweis.join(", ")}); am Tag selbst steht keine`)); continue; }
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
  { schluessel: "container.testcode_live", version: 1, braucht: "container", dringlichkeit: "kritisch", pruefe: pruefeTestcode,
    text: "In der veroeffentlichten Version traegt ein aktives Tag eine fest eingetragene Test-Kennung (Feld testId, test_event_code oder test_code) oder debug_mode steht fest auf true.",
    felder: ["tag.parameter", "tag.paused", "variable (Konstanten)"],
    nicht_pruefbar: "Die Test-Kennung kommt aus einer Variable, deren Wert erst zur Laufzeit feststeht, oder kein Container wurde gelesen." },
  { schluessel: "container.dritt_tag_ohne_einwilligung", version: 1, braucht: "container_web", dringlichkeit: "kritisch", pruefe: pruefeDrittTag,
    text: "Im Web-Container hat ein aktives Tag, das nicht von Google stammt, kein Banner-Tag und kein FAST-Tag ist, keine Einwilligungs-Einstellung (consentSettings nicht gesetzt). Banner-Tag heisst: es feuert nur auf Consent Initialization, es setzt den Consent-Zustand (default oder update), oder es ist Custom HTML einer CMP ohne Pixel-Code und ohne fremdes Skript. FAST-Tag heisst: der Name der Vorlage enthaelt das Wort FAST (FAST Script, FAST Conversion); der Name des Tags zaehlt nicht. Die Aussage gilt der Einstellung am Tag, nicht dem Senden.",
    felder: ["tag.type", "tag.consentSettings", "tag.firingTriggerId", "tag.paused", "tag.parameter.html", "customTemplate.name"],
    nicht_pruefbar: "Der Web-Container wurde nicht gelesen.",
    begruendung: "FAST-Ausnahme: Entscheidung Daniel, 01.12.2026. Auswertung: docs/auswertungen/2026-12-01-fast-code-gelesen.md" },
  { schluessel: "container.conversion_id_text", version: 1, braucht: "container", dringlichkeit: "kritisch", pruefe: pruefeConversionId,
    text: "Ein aktives Google-Ads-Tag (Conversion, Remarketing, User-provided Data, auch im Server) hat als Conversion-ID einen festen Wert, der keine Nummer ist (erlaubt: mindestens 6 Ziffern, wahlweise mit AW- davor), oder die Conversion-ID ist leer.",
    felder: ["tag.type", "tag.parameter.conversionId", "variable (Konstanten)"],
    nicht_pruefbar: "Die Conversion-ID kommt aus einer Variable, deren Wert erst zur Laufzeit feststeht, oder kein Container wurde gelesen." },
  { schluessel: "container.kundendaten_ohne_consent", version: 1, braucht: "container_web", dringlichkeit: "kritisch", pruefe: pruefeKundendaten,
    text: "Im Web-Container uebergibt ein aktives Tag, das nicht von Google stammt, Kundendaten (E-Mail, Telefon, Name, Adresse, Kundennummer oder automatischer Abgleich), hat aber weder eine Einwilligungs-Einstellung mit mindestens einem Signal noch einen Ausloeser, der erkennbar an der Einwilligung haengt.",
    felder: ["tag.type", "tag.parameter (Listen mit Kundendaten)", "tag.consentSettings", "trigger (Name und Bedingungen)"],
    nicht_pruefbar: "Ein Ausloeser oder eine Sperre koennte die Einwilligung tragen (Name oder Bedingung nennt Consent, CMP oder Cookie), oder der Web-Container wurde nicht gelesen." },
  { schluessel: "container.consent_standard_granted", version: 1, braucht: "container_web", dringlichkeit: "kritisch", pruefe: pruefeConsentStandard,
    text: "Im Web-Container setzt ein aktives Tag den Standard der Einwilligung (consent default) fuer mindestens ein Signal auf granted.",
    felder: ["tag.parameter (command, cmType, Signale)", "tag.parameter.html"],
    nicht_pruefbar: "Kein Tag im Container setzt den Standard (er kann direkt von der CMP kommen), oder der Web-Container wurde nicht gelesen." },
  { schluessel: "container.kauf_doppelt_ohne_entdopplung", version: 1, braucht: "container_web_und_server", dringlichkeit: "kritisch", pruefe: pruefeKaufDoppelt,
    text: "Ein Kauf geht fuer dieselbe Plattform aus dem Browser-Container und aus dem Server-Container, und die gemeinsame Kennung fuer die Entdopplung fehlt: bei Meta die Ereignis-Kennung (event_id) auf einer der beiden Seiten, bei Google Ads die Bestellnummer (orderId) im Browser-Tag.",
    felder: ["tag.type", "tag.parameter (eventId, orderId, serverEventDataList)", "trigger (Name und Bedingungen)", "Web- und Server-Container"],
    nicht_pruefbar: "Der Server-Container wurde nicht gelesen, oder die Plattform (Microsoft) zeigt die Entdopplung nicht im Container." },
  { schluessel: "container.fast_hinter_consent", version: 1, braucht: "container_web", dringlichkeit: "warnung", pruefe: pruefeFastHinterConsent,
    text: "Im Web-Container verlangt ein aktives FAST-Tag eine zusaetzliche Einwilligung (consentSettings needed). FAST-Tag heisst: der Name der Vorlage enthaelt das Wort FAST (FAST Script, FAST Conversion); der Name des Tags zaehlt nicht. FAST darf nicht hinter Consent liegen. Die Regel meldet hoechstens eine Warnung, nie kritisch.",
    felder: ["tag.type", "tag.consentSettings", "customTemplate.name", "trigger (Name und Bedingungen)"],
    nicht_pruefbar: "Die Vorlage eines Tags mit Einwilligungs-Einstellung steht nicht in der gelesenen Version, ein Ausloeser oder eine Sperre eines FAST-Tags koennte an der Einwilligung haengen, oder der Web-Container wurde nicht gelesen.",
    begruendung: "Entscheidung Daniel, 01.12.2026. Auswertung: docs/auswertungen/2026-12-01-fast-code-gelesen.md" },
];

export const regelNachSchluessel = (schluessel) => CONTAINER_REGELN.find((r) => r.schluessel === schluessel) ?? null;

/** Wendet eine Regel an. Ein Fehler der Regel ist "nicht pruefbar" mit Grund, nie ein stilles Bestehen. */
export function wendeAn(regel, eingabe, einstellung = {}) {
  try {
    return regel.pruefe(eingabe, regel, einstellung);
  } catch (e) {
    return nichtPruefbar(regel, "Regel abgebrochen: " + String(e?.message ?? e).slice(0, 160));
  }
}
