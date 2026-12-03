# Dokładne miejsce znaleziska, 2026-12-03

Dla Jaro. Branch `claude/befund-stelle` (na bazie `claude/hub-zaehlung`, PR #3). Bez nowej wersji i bez release:
nowa wersja dopiero po teście z Tobą. Rozszerzenie dalej tylko czyta, w GTM nic się nie klika i nic nie zapisuje.

## Co się zmienia dla użytkownika

Znalezisko nie wskazuje już tylko tagu, ale dokładne miejsce, w jednej linii:
`Tag › Sekcja › Pole = Wartość`, a pod spodem przyczyna (reguła albo zmienna), jeśli to ona jest źródłem.
Nazwa elementu i przyczyny to link do strony elementu w edytorze GTM (otwiera się dopiero po kliknięciu).

## Co zmieniłem i dlaczego (jedno zdanie na zmianę)

1. **Nowe pole `Finding.stellen`** (`src/qa/stellen.ts`, `src/qa/rules.ts`): element, sekcja, ścieżka pola, wartość
   i przyczyna, żeby nikt nie musiał szukać pola w tagu z trzydziestoma parametrami.
2. **Sekcja ze stałej tabeli** (`TABELLE` w `stellen.ts`, typ tagu + parametr): etykiety w GTM są tłumaczone, więc
   używamy własnych identyfikatorów z etykietą EN/DE/PL; nieznana kombinacja zostaje pusta, nic nie zgadujemy.
3. **Wartości tylko z kontenera** (`zeigeWert`): nazwy zmiennych `{{…}}` i stałe teksty z kontenera, nigdy wartości
   z podglądu ani z dataLayer odwiedzającego; e-mail, numer telefonu i hash są maskowane, kod testowy pokazuje tylko
   długość, kod (Custom HTML, JavaScript) nie jest pokazywany wcale.
4. **Reguły Huba biorą miejsce z `treffer.felder`** (`src/qa/hubRules.ts`): plik reguł Huba się nie zmienia, więc
   pokazujemy tylko to, co reguła Huba sama zapisuje; Conversion-ID tylko jako forma („Text mit 27 Zeichen”), tak jak
   zapisuje ją Hub, bo tekst może być nazwą klienta.
5. **`ga4-pii` i `data-tag-purchase`: jedno znalezisko na pole** (klucz `tagId|ścieżka`): przy danych klienta musi być
   możliwe „e-mail tak, telefon nie” (decyzja Daniela z 03.12.).
6. **Odcisk (abdruck) dalej obejmuje całą konfigurację elementu** (`linter.ts` bez zmian): zmiana gdziekolwiek w tagu
   to nowy stan faktyczny, także przy znalezisku dla jednego pola.
7. **Liczenie do Huba: na regułę według elementu, bez duplikatów** (`src/shared/hubSync.ts` `befundZaehlung`): tag
   z trzema polami PII liczy się raz; znalezisko bez elementów liczy się jako jedno.
8. **Stare lokalne wyjątki dla `ga4-pii` i `data-tag-purchase`** (klucz = samo ID tagu) już nic nie ukrywają: panel
   pokazuje je raz w ramce z przyciskiem „Rozumiem” (`qaTab.ts`), a w liście wyjątków mają znaczek „już nie działa”
   (`exceptionsView.ts`); nic nie jest kasowane. W Hubie nie było żadnych oznaczeń na te dwie reguły (zapytanie
   tylko do odczytu w bazie produkcyjnej, 03.12.: 0).

## Które reguły mają miejsce

- Z polem i wartością: `source-consistency`, `data-type`, `ga4-currency`, `missing-reference` (także warunek
  w regule), `ga4-pii`, `ga4-event-typo`, `ga4-event-format`, `consent-exempt-blocked`, `sst-url-mismatch`,
  `sst-url-expected`, `sst-http` (adres serwera w tagu albo w zmiennej ustawień Google tag), `data-tag-script`,
  `data-tag-path`, `data-tag-protocol`, `event-id-sources`.
- Z polem „brak”: `ga4-currency`, `conversion-no-transaction-id`, `data-tag-purchase`, `data-tag-event-id`.
- Z regułą jako przyczyną: `conversion-all-pages`, `conversion-no-transaction-id`, reguły Huba o zgodzie
  i o zakupie.
- Reguły Huba: `testcode_live` i `testcode_pausiert` (pole i długość, także `debug_mode`), `dritt_tag_ohne_einwilligung`, `conversion_id_text`,
  `kundendaten_ohne_consent`, `consent_standard_granted`, `kauf_doppelt_ohne_entdopplung`,
  `kauf_mehrfach_im_server`, `fast_hinter_consent`.
- Bez miejsca (miejscem jest sam element z listy): `tag-paused`, `tag-no-trigger`, `tag-missing-trigger`,
  `unused-*`, `naming-*`, `consent-overview`, `duplicate-*`, `sst-bypass`, `data-tag-user-data`, `not-checkable`.

## Otwarte

- Podświetlenie pola w edytorze GTM: najpierw pomiar na czterech typach tagów (GA4 event, Google tag, Ads
  conversion, tag serwerowy), wynik do Daniela, dopiero potem budowa. Jeszcze nie zbudowane.
- Link prowadzi do workspace, który jest otwarty. Przy oglądaniu opublikowanej wersji link prowadzi do tego samego
  elementu w workspace; wzorzec adresu dla widoku wersji nie jest sprawdzony.

## Testy

`npm test`: 70 testów. Nowe w `tests/stellen.test.mjs` (miejsca z reguł Huba i z własnych reguł, maskowanie,
podział na pola, stare wyjątki) i w `tests/hub-count.test.mjs` (liczenie bez duplikatów).
`npm run test:gegenproben`: 30 kontrprób, każda musi być czerwona; `node tests/run.mjs --mutation-<nazwa>` uruchamia
jedną. Kontrproba może teraz wskazać własny plik testów (pole `test` w `tests/mutationen.mjs`).
