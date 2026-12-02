# Zmiany w logice QA (dopasowanie do Huba), 2026-12-01

Dla Jaro. Branch `claude/hub-regeln`, nic nie jest scommitowane ani wypchnięte. Rozszerzenie dalej tylko
czyta. Wiążący jest wynik Huba, podgląd w rozszerzeniu to tylko podgląd. Żadna reguła nie została przez
tę zmianę „zatwierdzona”: wszystkie reguły Huba mają status wersji testowej.

## Co zmieniłem i dlaczego (jedno zdanie na zmianę)

1. **Reguły Huba w rozszerzeniu** (`src/hub/`, `src/qa/hubRules.ts`): rozszerzenie uruchamia ten sam plik
   reguł co Hub (kopia bajt w bajt), żeby oba narzędzia dawały ten sam wynik dla tego samego kontenera.
2. **Trafienie reguły Huba to ostrzeżenie „podejrzenie”, nigdy „krytyczne”**: reguły nie są jeszcze
   ocenione przez człowieka, więc nie mogą wyglądać jak potwierdzony błąd.
3. **Reguł Huba nie da się lokalnie ukryć** (`suppress.ts`, `qaTab.ts`, brak przycisku „to nie błąd”):
   wyjątki do reguł Huba zatwierdza się w Hubie, inaczej oba narzędzia by się rozjechały.
4. **„Nie da się sprawdzić” zamiast zgadywania** (`linter.ts`, znalezisko `not-checkable`): tag bez
   załadowanych parametrów nie jest już oceniany, tylko wymieniony jako niesprawdzony, bo wcześniej
   pusty tag wyglądał jak tag bez błędów albo dawał fałszywe trafienia.
5. **`missing-reference` po ID zamiast po nazwie** (`rules.ts`): tag i zmienna o tej samej nazwie były
   mylone, teraz znalezisko trafia do elementu, który naprawdę zawiera zepsute odwołanie.
6. **Wyjątki dla jednego kontenera po ID** (`exceptions.ts` pole `entityIds`, `suppress.ts`): zmiana nazwy
   tagu nie gubi wyjątku, a inny tag o starej nazwie nie jest nim objęty; wyjątki „dla wszystkich
   kontenerów” i stare listy dalej działają po nazwie.
7. **Zwolnienie z kontroli zgód po ID typu tagu albo nazwie szablonu, nie po nazwie tagu** (`rules.ts`
   `isConsentExempt`): nazwa tagu to dowolny tekst i nic nie mówi o tym, co tag robi.
8. **FAST zostaje domyślnie zwolniony z kontroli zgód, a FAST za zgodą to ostrzeżenie** (`storage.ts`,
   `rules.ts` `consent-exempt-blocked`, było „info”): decyzja Daniela z 01.12., FAST nie wymaga zgody,
   a FAST schowany za zgodą jest błędem konfiguracji; dopasowanie po nazwie szablonu, nie po nazwie tagu.
9. **Tagi banera (CMP, `gtag('consent', ...)`) nie liczą się jako tag firmy trzeciej bez zgody**
   (`rules.ts`, funkcja `istBannerTag` z Huba): baner musi działać przed zgodą, to jego zadanie.
10. **Tagi Google bez dodatkowej zgody to nie błąd**: tagi Google same sprawdzają Consent Mode, więc
    brak dodatkowej zgody zostaje informacją (tak było u Ciebie, teraz jest na to test).
11. **GA4 PII po całych częściach nazwy** (`rules.ts` `isPiiParameterName`): `email_opt_in`, `has_email`
    czy `address_type` to flagi, nie dane osobowe, a stałe `true`/`false`/liczba też nie są zgłaszane.
12. **Teksty w ustawieniach** (`panel/i18n.ts`): opis pola zwolnień mówi teraz o ID typu i nazwie szablonu.
13. **`sst-url-mismatch` i `sst-url-expected` to ostrzeżenie zamiast „krytyczne”** (`sst.ts`): nie stoi za
    nimi zatwierdzona reguła Huba, a przy przejściu na same-origin dwa hosty są przez chwilę normalne.
14. **Zakup w `conversion-no-transaction-id` tylko z nazwy zdarzenia w tagu albo z warunków triggera**
    (`rules.ts`, `semantics.ts` `triggerConditionValues`): nazwa triggera to dowolny tekst, a gdy warunków
    nie da się odczytać, reguła mówi „nie da się sprawdzić” (info) zamiast zgadywać.
15. **Hub zna teraz FAST tak samo jak rozszerzenie** (`src/hub/` po `hub:sync`, `hubRules.ts`, `linter.ts`):
    reguła Huba „tag firmy trzeciej bez zgody” pomija tagi FAST, a nowa reguła Huba `container.fast_hinter_consent`
    zgłasza FAST za zgodą jako ostrzeżenie (nigdy „krytyczne”); rozszerzenie przekazuje regułom Huba nazwy
    szablonów, bo FAST rozpoznaje się po nazwie szablonu, nie po nazwie tagu (decyzja Daniela z 01.12.).
16. **Uzasadnienie reguły z Huba w szczegółach znaleziska** (`hubRules.ts`): gdy reguła Huba ma zapisane
    uzasadnienie (np. decyzję z datą), rozszerzenie pokazuje je dosłownie.
17. **Stan Huba po teście praktycznym z 01.12.** (`src/hub/` po `hub:sync`, 9 reguł, 39 przykładów): dwie nowe
    reguły (kod testowy we wstrzymanym tagu, kilka tagów zakupu w kontenerze serwera na różnych klientach),
    a tag przy zdarzeniu banera (np. `cmpEvent`) daje „nie da się sprawdzić” zamiast trafienia.
18. **Węższy wyjątek dla tagów banera** (`rules.ts`, funkcja `istBannerTag` z Huba): tag jest tagiem banera tylko
    wtedy, gdy ustawia stan zgody albo ładuje baner; sam trigger Consent Initialization nie wystarcza, bo może
    na nim leżeć dowolny tag.
19. **Nazwa wyświetlana reguły z Huba** (`hubRules.ts`): tytuł znaleziska pokazuje nazwę z Huba zamiast klucza,
    np. „Tag ohne Einwilligungs-Einstellung (kein Google-Tag)”; klucz reguły zostaje bez zmian.
20. **Zmienne wbudowane z danych kontenera, nie ze stałej listy** (`gtmApiAdapter.ts`, `store.ts`, `resolver.ts`,
    `types.ts` pole `builtIns`): adapter wyrzucał zmienne wbudowane, a resolver porównywał z listą nazw w kodzie,
    więc `{{Analytics Client ID}}` w opublikowanym kontenerze dawało fałszywy alarm „krytyczne”.
21. **`missing-reference` nigdy nie jest „krytyczne”** (`rules.ts`): bez wczytanej listy zmiennych wbudowanych,
    przy niepełnych danych albo w opublikowanej wersji to „nie da się sprawdzić” (GTM nie publikuje odwołania do
    nieistniejącej zmiennej, więc brak jest w naszych danych); ostrzeżenie tylko w kompletnie wczytanym workspace.
22. **`tag-missing-trigger` według tej samej zasady** (`rules.ts`, `gtmApiAdapter.ts`): wbudowane triggery
    (ID od 2147479553) nie są „brakujące”, a format eksportu, który ich nie wymienia, dostaje je z ID użytych w tagach.
23. **Nic nie jest „krytyczne” bez reguły zatwierdzonej w Hubie** (`linter.ts`, `hubRules.ts` `APPROVED_HUB_RULES`,
    `preview.ts`): jedno miejsce obniża „krytyczne” do ostrzeżenia, dopóki lista zatwierdzonych reguł jest pusta;
    dotyczy też podglądu (tag „failed”, odpowiedź AI).
24. **Nazwy szablonów z pliku eksportu** (`gtmApiAdapter.ts`): import eksportu nie czytał `customTemplate`,
    więc FAST i inne szablony były w imporcie nierozpoznane.
25. **Tag bez triggera uruchamiany jako setup albo cleanup innego tagu** (`rules.ts`): `tag-no-trigger` go już
    nie zgłasza, bo taki tag się uruchamia.
26. **Reguły Huba dla kontenera web nic nie mówią przy kontenerze serwera** (`hubRules.ts`): zamiast „nie da się
    sprawdzić: nie wczytano kontenera web” nie ma znaleziska.
28. **Oznaczenia („to nie błąd”, kciuki) do bazy wiedzy w Hubie i z powrotem, za przełącznikiem, domyślnie wyłączone**
    (`shared/hubSync.ts`, `shared/hubSyncInstance.ts`, `qa/hubMarks.ts`, `qa/hubMarksService.ts`, `src/hub/markierungen.mjs`,
    ustawienie `hubSync`): oznaczenie trafia do Huba jako werdykt człowieka, a przy otwarciu kontenera rozszerzenie
    pobiera aktywne werdykty i wyjątki i ukrywa znalezisko z adnotacją kto, kiedy i dlaczego.
29. **Bez połączenia oznaczenie czeka w kolejce** (`hubSync.ts`): lokalnie działa jak dotąd, a po powrocie połączenia
    jest dosyłane dokładnie raz (identyfikator oznaczenia).
30. **Reguły Huba można oznaczyć, gdy przełącznik jest włączony** (`qaTab.ts`): oznaczenie reguły Huba idzie tylko
    do Huba, nie do lokalnej listy wyjątków; przy wyłączonym przełączniku jest jak wcześniej.
31. **Połączenie rozszerzenia z osobą w Hubie przez kod** (`hubSync.ts` `HubLink`, `hubSyncInstance.ts`, ustawienia
    `hubUrl` i `hubKey`, `panel.ts`): profil Chrome to zwykle wspólne konto Google, a werdykt musi mieć osobę, więc
    rozszerzenie pokazuje kod, osoba potwierdza go w Hubie we własnym profilu, a potem widać „połączono jako …”;
    jeden profil to jedna osoba, bez przełączania. Stronę potwierdzenia kodu w Hubie („Extension koppeln”) buduje
    PR w repo Huba; pól `hubUrl` i `hubKey` nikt już nie wpisuje ręcznie, patrz punkt 40.
32. **Fingerprint własnej reguły zawiera wartości, na których reguła się opiera** (`qa/facts.ts`, `linter.ts`):
    sam identyfikator tagu nie wystarczał, bo oznaczenie działałoby dalej po zmianie treści tagu.
33. **Lista zatwierdzonych reguł i stan reguł przychodzą z Huba** (`hubSync.ts` `approvedRules`, `linter.ts` opcje
    `approved` i `hubRegelstand`): ręczna lista `APPROVED_HUB_RULES` znika; przy różnicy stanu reguł pojawia się
    uwaga „stan reguł nieaktualny”.
34. **Wynik Huba w zakładce QA** (`qaTab.ts`): kontener, wersja, stan reguł i czas sprawdzenia w Hubie.
35. **Wspólny zestaw testowy z Hubem i GTM Auditorem** (`src/hub/pruefset-gemeinsam.json` po `hub:sync`,
    `tests/shared-set.test.mjs`): 12 pytań, przy każdym jeden znany prawdziwy błąd i jeden znany fałszywy alarm.
    Porównujemy tylko tam, gdzie narzędzia odpowiadają na to samo pytanie na tych samych danych; gdzie nie,
    w zestawie stoi powód. Odchylenie przy wstrzymanym FAST Script jest rozwiązane w punkcie 41.
36. **Stałe listy słów pochodzą z pliku reguł Huba** (`src/hub/container-regeln.mjs` `FESTE_LISTEN`, użyte w
    `rules.ts`, `sst.ts`, `preview.ts`, `storage.ts`): zdarzenia zakupu i konwersji, części nazw z danymi osobowymi,
    nazwy adresu kontenera serwerowego, domyślne zwolnienie ze sprawdzania zgód. Wartości takie same jak dotąd,
    jedno miejsce do utrzymania. Zmiana listy idzie najpierw do Huba, potem `hub:sync`.
37. **Triggery będące członkami grupy triggerów nie są już „nieużywane”** (`rules.ts`, `unused-triggers`):
    fałszywy alarm znaleziony przez wspólny zestaw; grupa musi sama wisieć na tagu.
38. **Ustawienia zespołu i zasady AI zespołu z Huba** (`shared/hubTeam.ts`, `hubSyncInstance.ts`, `qaService.ts`,
    `serviceWorker.ts`, `exceptionsView.ts`, `panel.ts`): za tym samym przełącznikiem `hubSync`. Gdzie Hub ma
    wartość zespołu, sprawdzanie działa z nią; własne dopiski zostają i mają etykietę „tylko u mnie” (listy są
    łączone, pola tekstowe i przełączniki biorą wartość zespołu). „Naucz też AI” zapisuje zasadę lokalnie jak
    dotąd i dodatkowo wysyła ją do Huba jako propozycję reguły; do zespołu trafia dopiero po zatwierdzeniu
    przez człowieka w Hubie. Bez połączenia propozycja czeka w kolejce.
39. **Kontener, którego Hub nie zna, można zgłosić do zasobu Huba** (`qaTab.ts`, `hubSync.ts` `proposeContainer`):
    przycisk przy komunikacie „Hub nie zna tego kontenera”. Wychodzi tylko publiczne ID i rodzaj (web albo
    serwer), pod nazwiskiem połączonej osoby. Bez kliknięcia nic się nie dzieje.
40. **Jeden tekst konfiguracyjny zamiast dwóch pól** (`hubSync.ts` `parseSetupText`, `panel.ts`): strona Huba
    „Extension koppeln” pokazuje tekst do skopiowania (adres Huba i klucz publiczny w jednym kawałku), w
    ustawieniach wkleja się go raz. Formularz pokazuje potem tylko host Huba, nigdy klucz. W kodzie nie ma
    ani adresu, ani klucza.
41. **Wstrzymany FAST Script: „nie da się sprawdzić, zobacz na żywo”, nigdy błąd** (decyzja Daniela, 02.12.2026;
    `src/hub/container-regeln.mjs` `hinweise()` po `hub:sync`, `hubRules.ts`, `rules.ts`): z samego kontenera nie
    da się stwierdzić, czy FAST działa przez kod strony, więc nie ma stałego wyjątku i nie ma błędu. Ta sama stała
    uwaga w Hubie i w rozszerzeniu (`hub:hinweis.fast_script_pausiert`, info). `tag-paused` nie wymienia już tego
    tagu; inne wstrzymane tagi zostają na liście.
42. **Zasady AI nigdy nie ukrywają znaleziska i nigdy nie robią z niego „krytycznego”** (decyzja Daniela,
    02.12.2026; `hubSync.ts` `approvedRules`): „krytyczne” mogą pokazać tylko reguły kontenera zatwierdzone w
    Hubie, nigdy zasada AI (`extension.ki.*`). Zasady AI idą wyłącznie do promptu w service workerze; linter ich
    nie czyta. W Hubie zatwierdzają je Daniel albo Jaro, osobną prostą ścieżką, z osobą i datą, z możliwością
    cofnięcia.
43. **Wersja 0.5.0 i instrukcja dla zespołu** (`public/manifest.json`, `package.json`, `docs/INSTALL-TEAM.en.md`,
    `docs/INSTALL-TEAM.pl.md`): numer wersji podniesiony z 0.4.0 na 0.5.0, bo zespół dostaje paczkę do testów
    (ZIP i folder, bez release na GitHubie). Instrukcja na jedną stronę, po angielsku i po polsku: instalacja,
    wklejenie tekstu konfiguracyjnego, połączenie kodem, po czym poznać, że działa. Każdy profil Chrome łączy
    się osobno, wspólne konto nie potwierdza kodu, oznaczenia testowe zaczynają powód od `TEST`.
27. **Testy** (`tests/`, `npm test`): 51 testów (w tym `tests/shared-set.test.mjs` i `tests/hub-team.test.mjs`
    do punktów 35 do 42, każdy raz celowo czerwony). Wcześniejsze (w tym `tests/hub-marks.test.mjs`: przebieg użytkownik A, użytkownik B,
    bez połączenia, przełącznik wyłączony); `tests/field-findings.test.mjs` idzie przez prawdziwy adapter i store,
    a każdy fałszywy alarm z kontroli terenowej ma przykład i kontrprzykład. Testy do punktów 8, 13, 14, 15, 18
    i 20 do 26 były raz celowo czerwone (zmiana cofnięta, test czerwony, przywrócona).

## Jak oba narzędzia zostają na tym samym stanie

- Źródłem jest Hub: `backend-n8n/agenten/container-regeln.mjs`, `markierungen.mjs`, `fixtures/container-beispiele.json`
  i `fixtures/pruefset-gemeinsam.json`.
- `npm run hub:sync -- <ścieżka do checkoutu Huba>` kopiuje te pliki do `src/hub/` i zapisuje
  `src/hub/STAND.json` (commit Huba, stan reguł, sumy SHA-256).
- `npm test` najpierw sprawdza sumy (`hub-sync.mjs --check`): ręczna zmiana kopii psuje test.
- Test uruchamia wszystkie przykłady Huba (39) na kopii i porównuje wynik z oczekiwanym.
- Stan reguł (np. `container.testcode_live@1;...`) jest w `STAND.json` i w kodzie, test sprawdza zgodność.
- Plików w `src/hub/` nie edytujemy ręcznie. Zmiana reguły idzie najpierw do Huba, potem `hub:sync`.

## Czego nie zmieniałem

- Domyślna reguła AI nr 2 (`exceptions.ts`: „FAST nie wymaga zgody”) zostaje, zgodnie z punktem 8.
- Gdy nazwy szablonów nie są wczytane, reguła Huba dla FAST mówi „nie da się sprawdzić” i nie zgaduje po nazwie tagu.
- Reguła zakupu z Huba (deduplikacja) lokalnie zawsze daje „nie da się sprawdzić”, bo rozszerzenie widzi
  tylko jeden kontener naraz.
- Wersja w `manifest.json` i `package.json` to teraz 0.5.0 (punkt 43). Bez release na GitHubie, bez merge.

Propozycje reguł z rozszerzenia dla Huba (z przykładem dobrze/źle) leżą w repo Huba:
`docs/vorschlaege/2026-12-01-regelvorschlaege-aus-der-extension.md`.
