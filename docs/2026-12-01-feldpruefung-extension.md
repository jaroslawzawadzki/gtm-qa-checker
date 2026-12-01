# Feldprüfung der Extension, 01.12.2026

Auftrag Daniel, 01.12.2026: Extension-Logik aktuell halten, systemisch statt Einzelfall.
Die Liste der Änderungen für Jaro (Polnisch, je Änderung ein Satz) steht in `docs/2026-12-01-zmiany-logiki-hub.md`,
Punkte 20 bis 27.

## 1. Ursache des Fehlalarms

Meldung: "Verweis auf nicht vorhandene Variable `{{Analytics Client ID}}`", kritisch, in einem veröffentlichten Container.

Zwei Stellen zusammen:

- `src/adapters/gtmApiAdapter.ts` hat eingebaute Variablen beim Einlesen weggeworfen ("noise").
- `src/qa/resolver.ts` hat danach gegen eine feste Liste von 52 Namen im Code verglichen. `Analytics Client ID` und
  `Analytics Session ID` standen nicht darin.

Jetzt: Der Adapter liest die eingeschalteten eingebauten Variablen aus den Container-Daten (internes Format und
Export-Format) und legt sie an der Momentaufnahme ab (`Snapshot.builtIns`). Die feste Liste ist entfernt. Einzige
Ausnahme ist `{{_event}}`: das ist Schreibweise in Auslöser-Bedingungen, keine Variable des Containers.

Ein Name, der nicht gefunden wird:

| Lage | Ergebnis |
|---|---|
| Liste der eingebauten Variablen nicht geladen | nicht prüfbar |
| Elemente des Containers nicht vollständig geladen | nicht prüfbar |
| veröffentlichte Version oder Import | nicht prüfbar (GTM veröffentlicht keinen Verweis auf eine Variable, die es nicht gibt; die Lücke ist in unseren Daten) |
| Arbeitsbereich, vollständig geladen | Warnung |

Nie kritisch.

## 2. Feldprüfung

Nur lesend, über die Tag Manager API, am 01.12.2026 zwischen 14:04 und 14:55 Uhr.
272 Container der Pilotliste angefragt, 266 gelesen (187 Web, 79 Server). 6 nicht lesbar: 5 ohne Zugriff oder nicht
gefunden, 1 ohne veröffentlichte Version.

Die Regeln liefen über den echten Adapter und Store der Extension, im Export-Format. Das ist der Weg "Export-Datei
importieren", nicht der Weg im Tag Manager selbst. Im Browser wurde nichts geprüft.

Vorher ist der Stand vor diesem Auftrag (Commit `b0bd6e3`), nachher der Stand danach.

| Regel | vorher | nachher |
|---|---|---|
| alles "kritisch" zusammen | 265 Befunde | 0 |
| `tag-missing-trigger` (Tags verweisen auf nicht vorhandene Trigger) | kritisch in 195 Containern, 1.001 Tags | 0 |
| `missing-reference` (Verweis auf nicht vorhandene Variable) | kritisch in 6 Containern, 10 Befunde | 2 Befunde, nicht prüfbar |
| `tag-no-trigger` (Tag ohne Trigger) | Warnung in 24 Containern, 26 Tags | Warnung in 3 Containern, 3 Tags |
| `data-type` (Wert ist keine Zahl) | 42 kritisch, 30 Warnung | 72 Warnung |
| `duplicate-destination` | 6 kritisch, 9 Warnung | 15 Warnung |
| `duplicate-tags` | 1 kritisch | 1 Warnung |
| `source-consistency` | 11 kritisch, 109 Warnung | 120 Warnung |
| Hinweise "nicht prüfbar" von fünf Hub-Regeln (darunter Web-Regel am Server-Container und umgekehrt) | 622 Hinweise | 96 Hinweise |
| `consent-exempt-blocked` (FAST hinter Consent) | 0 | 3 Container, 4 Tags |

Widersprüche "fehlt im veröffentlichten Container":

- **Trigger fehlt, 195 Container:** Das Export-Format führt die eingebauten Auslöser (All Pages, Consent
  Initialization, Initialization) nicht auf, die Tags verweisen aber darauf. Fehlalarm. Der Adapter ergänzt sie jetzt
  aus den Kennungen, die die Tags wirklich nutzen.
- **Variable fehlt, 10 Befunde:** 8 waren eingebaute Variablen, die der Container führt. Fehlalarm. 2 bleiben, in zwei
  Containern: Diese Namen stehen in den gelesenen Daten nicht, weder als eigene noch als eingebaute Variable. Ursache nicht geklärt. Sie stehen jetzt als "nicht prüfbar" da.
- **Tag ohne Trigger, 21 von 24 Containern:** Das Tag wird von einem anderen Tag als Setup- oder Cleanup-Tag
  gestartet. Fehlalarm.

Weitere Zahlen je Regel (nachher): `duplicate-variables` 663 Befunde in 177 Containern, `naming-taxonomy` 555 Befunde in
bis zu 152 Containern, `unused-variables` 212 Container, `unused-triggers` 194, `tag-paused` 150, `consent-overview` 209,
`ga4-event-format` 183 Befunde in 31 Containern, `sst-bypass` 54 in 47, `data-tag-event-id` 22 Container,
`event-id-sources` 9, `ga4-pii` 7, `ga4-currency` 18 Befunde in 6, `conversion-no-transaction-id` 10 in 7,
`data-tag-script` 5, `data-tag-user-data` 6, `sst-url-mismatch` 4, `conversion-all-pages` 3, `ga4-event-typo` 1.
Hub-Regeln mit Treffer: Tag ohne Einwilligungs-Einstellung 128 Container (809 Tags), Consent-Standard granted 86,
Kundendaten ohne Einwilligung 29 (91 Tags), mehrere Kauf-Tags im Server 7 (21 Tags), Testcode live 4 (5 Tags),
Testcode in pausiertem Tag 1 (7 Tags), FAST hinter Consent 3 (4 Tags).

## 3. Regeln, die "kritisch" melden konnten

Keine Hub-Regel ist freigegeben. Darum steht hinter keinem "kritisch" eine freigegebene Regel, und alle werden Warnung.
Das macht eine Stelle im Code (`src/qa/linter.ts`, Liste `APPROVED_HUB_RULES` in `src/qa/hubRules.ts`, heute leer).

| Regel | Wann sie "kritisch" sagte | Worauf es sich stützt | jetzt |
|---|---|---|---|
| `missing-reference` | immer | fester Namensvergleich, siehe 1 | nicht prüfbar oder Warnung |
| `tag-missing-trigger` | immer | Trigger nicht in den geladenen Daten | nicht prüfbar oder Warnung |
| `source-consistency` | Brutto und Netto gemischt, oder Währungen gemischt | Schlüsselwörter in Variablennamen (einstellbar) | Warnung |
| `duplicate-tags` | zwei Tags mit gleichem Typ, Ziel und Auslöser | Vergleich der Parameter | Warnung |
| `duplicate-destination` | zwei Tags mit gleichem Ziel und Ereignis (außer Google-Tag) | Vergleich der Parameter | Warnung |
| `data-type` | Wert ist fester Text statt Zahl, oder Text mit Variable gemischt | Form des Werts | Warnung |
| Vorschau: Tag "failed" | Tag Assistant zeigt den Status "failed" | Text der Kachel im Tag Assistant | Warnung |
| Vorschau: KI-Antwort | wenn die KI "critical" antwortet | Antwort des Sprachmodells | Warnung |
| `sst-url-mismatch`, `sst-url-expected` | schon am Vormittag umgestellt | | Warnung |

## 4. Feste Listen im Code

"Erledigt" heißt: kommt jetzt aus dem Container oder aus der Regel-Datei des Hubs. "Offen" heißt: steht weiter im Code
der Extension. Dafür müsste der Hub die Liste erst bereitstellen (Änderung an der Regel-Datei im Hub), das war nicht
Teil dieses Auftrags.

| Datei | Liste | Regel | Risiko | Stand |
|---|---|---|---|---|
| `resolver.ts` | 52 Namen eingebauter Variablen | `missing-reference`, alle Quellen-Angaben | hoch: Fehlalarm bei jeder neuen eingebauten Variable | erledigt, aus dem Container |
| `gtmApiAdapter.ts` | Vorlagennamen fehlten im Export-Import | FAST, Banner, Data Tag | hoch: Vorlagen im Import unerkannt | erledigt, aus dem Container |
| `rules.ts` (Banner, FAST, Google-Typ) | eigene Erkennung | Consent-Regel | mittel | erledigt, aus der Hub-Datei (`istBannerTag`, `istFastTag`) |
| `gtmApiAdapter.ts` | 3 eingebaute Auslöser mit Typ, dazu der reservierte Nummernbereich | `tag-missing-trigger`, `conversion-all-pages` | niedrig: die drei Kennungen sind fest; unbekannte Kennungen im Bereich bleiben ohne Typ | offen, bewusst (das Export-Format liefert sie nicht) |
| `rules.ts` `PURCHASE_EVENT` | Wörter für "Kauf" in sechs Schreibweisen | `conversion-no-transaction-id`, Bericht | mittel: "order" trifft auch "reorder"; die Hub-Datei hat eine andere Wortliste | offen |
| `sst.ts` `CONVERSION_EVENTS` | Wörter für Conversion-Ereignisse | `data-tag-user-data`, `data-tag-purchase` | mittel, wie oben | offen |
| `rules.ts` `GA4_EVENTS` | 22 empfohlene GA4-Ereignisnamen | `ga4-event-typo` | niedrig: veraltet die Liste, fehlen Hinweise; Fehlalarm nur bei eigenem Namen nah an einem empfohlenen (1 Befund in 266 Containern) | offen |
| `rules.ts` `CONSENT_PLATFORM` | 9 Tag-Typen mit Plattform | `consent-overview` | niedrig: ein neuer Google-Typ fehlt in der Übersicht, kein Fehlalarm | offen |
| `rules.ts` `PII_PART`, `PII_FLAG_PART` | Namensteile für Personendaten | `ga4-pii` | mittel: Sprache (de, en), neue Feldnamen | offen |
| `semantics.ts` `SYNONYMS` | Feldnamen für Wert, Währung, Bestellnummer, E-Mail | fast alle Regeln zu Feldern | mittel: unbekannter Feldname wird nicht erkannt, die Regel schweigt | offen |
| `semantics.ts` `PAGE_TYPES`, `taxonomy.ts` `PAGE_EVENTS` | Auslöser-Typen für Seitenaufrufe | `conversion-all-pages`, Namensregel | niedrig | offen |
| `sst.ts` `SERVER_URL_NAMES`, Erkennung "Data Tag" | Feldnamen für die Server-Adresse, Vorlagenname | alle `sst-` und `data-tag-`Regeln | mittel: andere Server-Vorlage wird nicht erkannt | offen |
| `sst.ts`, `rules.ts`, `taxonomy.ts` | Tag-Typen als Text (`googtag`, `gaawe`, `awct`, `baut`), 26 Stellen | viele | niedrig: Google ändert Typ-Kennungen selten | offen |
| `taxonomy.ts` | Vorsilben der Namensregel | `naming-taxonomy` | keins für die Messung (Agentur-Regel, einstellbar an und aus) | bleibt |
| `preview.ts` | Wörter der Oberfläche des Tag Assistant (`fail`, `times`, `mal`, `razy`), Wortlisten für Personendaten | Vorschau-Hinweise | mittel: ändert Google den Text, schweigt die Prüfung | offen |
| `storage.ts` | Wörter für Brutto und Netto, FAST-Ausnahme | `source-consistency`, Consent | niedrig: einstellbar | bleibt |

## 5. Tests

`tests/field-findings.test.mjs`, neun Tests, alle durch den echten Adapter und Store. Jeder Fehlalarm hat ein Beispiel
und ein Gegenbeispiel. Einmal absichtlich rot: sechs Korrekturen in einem Lauf zurückgedreht, neun Tests rot
(acht neue und der Zähltest der Hub-Regeln), danach wiederhergestellt, 24 von 24 grün.
Der neunte neue Test ("Trigger fehlt wirklich") blieb dabei grün, seine Stelle war nicht zurückgedreht.

## 6. Vorschlag: Daumen-Bewertungen in die Wissensdatenbank (nicht gebaut)

Heute speichert die Extension eine Bewertung lokal (`Feedback`: richtig oder falsch, Grund, Container, Tag-Name,
Text des Befunds) und kann sie als JSON exportieren. Der Hub hat für Bewertungen schon alles:
`agenten.urteil` (Rolle Mensch, Ergebnis, Begründung, Regel) und die Funktion `agenten_befund_bewerten`.

Weg ohne neues Pflegefeld im Hub:

1. Die Extension schreibt nicht. Sie exportiert wie heute eine Datei.
2. Im Hub nimmt eine Seite die Datei an (Login mit Zugriff auf SST) und trägt je Bewertung ein Urteil ein:
   "richtig" wird `bestaetigt`, "falsch" wird `widerlegt`, der Grund wird die Begründung.
3. Zugeordnet wird über das, was der Hub schon hat: Container-Kennung und Regel-Schlüssel führen zum Fall.
   Gibt es keinen Fall, wird die Bewertung ein Beleg von Hand ohne Fall. Nichts wird überschrieben.

Was dafür fehlt, und zwar in der Extension, nicht im Hub: Eine Bewertung trägt heute den Tag-Namen und den Text des
Befunds. Für die Zuordnung braucht sie den Regel-Schlüssel mit Version, die Tag-Kennung und den Abdruck des
Sachverhalts, die die Hub-Regel am Treffer schon liefert. Bewertungen zu eigenen Regeln der Extension haben im Hub
keine Regel: sie wären dort nur Belege, bis es die Regel im Hub gibt.

## 7. Offen

- Die zwei verbliebenen "Variable nicht gefunden" sind nicht geklärt.
- Im Tag Manager selbst (internes Format) ist nichts geprüft: Dass die Antworten des Tag Managers die eingebauten
  Variablen so liefern, wie der Adapter sie jetzt liest, ist aus dem vorhandenen Code geschlossen, nicht gemessen.
- Die Hub-Regel "Kauf in Browser und Server" meldet in der Extension bei jedem Container "nicht prüfbar" (266 von 266),
  weil die Extension nur einen Container sieht.
- Die offenen Zeilen aus Abschnitt 4.
