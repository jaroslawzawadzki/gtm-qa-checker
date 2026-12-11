# GTM QA Checker 0.5.0: instalacja i połączenie z Tracking Hub

Jedna strona. Robisz to raz w każdym profilu Chrome. Zajmuje około pięciu minut.

## 1. Instalacja

1. Rozpakuj `gtm-qa-checker-0.5.0.zip` do folderu, który zostaje na swoim miejscu, na przykład `C:\Tools\gtm-qa-checker`. Plik `manifest.json` musi leżeć bezpośrednio w tym folderze.
2. Otwórz `chrome://extensions` i włącz "Tryb dewelopera" (prawy górny róg).
3. Kliknij "Załaduj rozpakowane" i wskaż ten folder.
4. Otwórz albo odśwież tagmanager.google.com. W prawym dolnym rogu pojawi się fioletowy przycisk "QA".

Masz już starszą wersję? Rozpakuj nowy ZIP do tego samego folderu (zastąp wszystkie pliki), w `chrome://extensions` kliknij strzałkę odświeżania przy "GTM QA Checker", potem odśwież kartę GTM. Ustawienia i wyjątki zostają.

## 2. Wklej tekst konfiguracyjny

1. We własnym profilu Chrome, zalogowany własnym kontem, otwórz Tracking Hub i przejdź na stronę "Extension koppeln" (po angielsku "Link the extension", adres kończy się na `/extension-koppeln`).
2. Kliknij "Einrichtungs-Text kopieren" (po angielsku "Copy setup text"). Tekst jest taki sam dla wszystkich i zawiera adres Huba oraz jego klucz publiczny. Niczego nie wpisujesz ręcznie.
3. W profilu, w którym działa rozszerzenie: przycisk QA, zakładka "Ustawienia", pole "Tracking Hub: tekst konfiguracyjny". Wklej tam tekst.
4. Rozszerzenie pokaże "Skonfigurowano dla" i nazwę hosta Huba.

## 3. Połączenie

1. W "Ustawieniach" włącz przełącznik "Tracking Hub: wysyłaj oznaczenia »to nie błąd« i kciuki do bazy wiedzy zespołu i pobieraj oznaczenia zespołu".
2. Kliknij "Połącz z Tracking Hub". Rozszerzenie pokaże kod z 8 znaków. Kod jest ważny 10 minut.
3. Na stronie Huba "Extension koppeln" wpisz kod w polu "Code aus der Extension" i kliknij "Kopplung bestätigen". Przed potwierdzeniem strona pokazuje, jako kto łączysz ("Du koppelst als" i twój adres).
4. Wróć do rozszerzenia.

Warto wiedzieć:

- Każdy profil Chrome łączy się osobno. Jeśli pracujesz w kilku profilach (na przykład reports@ i drugi wspólny), połącz każdy z nich raz. Wszystkie działają pod twoim nazwiskiem.
- Konto Google profilu nie ma znaczenia. Liczy się to, kto potwierdza kod w Hubie.
- Wspólne konto (reports@) nie może potwierdzić kodu w Hubie. Potwierdzasz własnym loginem do Huba.
- Żeby odłączyć profil: strona Huba "Extension koppeln", lista "Meine Kopplungen", rozłącz ten wiersz.

## 4. Po czym poznać, że działa

- "Ustawienia" pokazują "Tracking Hub: połączono jako" i twój adres.
- Na stronie Huba połączenie widać na liście "Meine Kopplungen", a pole "Abgeholt" jest wypełnione.
- Otwórz kontener, zakładka "QA", uruchom sprawdzanie. Pod wynikiem jest wiersz zaczynający się od "Tracking Hub:".
- Oznacz znalezisko jako "To nie błąd" i podaj powód. Rozszerzenie odpowie "Wysłano do Tracking Hub." Połączona osoba z zespołu widzi to znalezisko ukryte, z twoim nazwiskiem, datą i powodem.
- Jeśli pojawi się "Jeszcze nie wysłano do Tracking Hub", oznaczenie czeka w kolejce i zostanie dosłane później. Nic nie ginie.

## Zasady na czas testów

- Oznaczenia testowe zaczynają powód od `TEST`.
- Przy włączonym Hubie oznaczenie obowiązuje cały zespół. Zawsze podaj powód.
- Rozszerzenie w Tag Managerze tylko czyta. Nigdy nie zapisuje i nie publikuje.

## Co rozszerzenie zapisuje i wysyła

- Ustawienia i wyjątki zostają lokalnie w profilu Chrome (chrome.storage.local). We wtyczce nie ma już klucza API do
  AI: AI (podsumowanie, sprawdzanie w Podglądzie) działa przez Tracking Hub z hasłem urządzenia z połączenia. Zanim
  dane tam trafią, usuwane są e-maile, numery telefonów, kod, pola z sekretami i danymi osobowymi oraz parametry adresów
  URL. Hub decyduje, czy AI jest włączone i ile zapytań dziennie ma jedna osoba.
- Hasło urządzenia z połączenia z Hubem zostaje zapisane w profilu na stałe, aż połączenie zostanie odłączone w Hubie (strona "Extension koppeln", lista "Meine Kopplungen"). Dlatego każdy profil łączy się tylko raz.
- Do Huba idzie coś tylko przy włączonym przełączniku Tracking Hub:
  - oznaczenia "To nie błąd" i kciuki, z powodem,
  - po pełnym uruchomieniu QA (nie przy "tylko zmienione") dla każdej reguły tylko liczba znalezisk z identyfikatorem kontenera (GTM-...), wersją reguł i wersją rozszerzenia. Bez nazw tagów, bez wartości, bez powodów.
- Przy wyłączonym przełączniku nic nie jest wysyłane ani pobierane.

## Problemy

- "To nie jest tekst konfiguracyjny z Tracking Hub": skopiuj go ponownie ze strony Huba.
- "Połączenie się nie udało": zacznij od nowa przyciskiem "Połącz z Tracking Hub". Stary kod jest nieważny.
- Hub nie zna kodu albo kod wygasł: poproś rozszerzenie o nowy kod.
- Wszystko inne: zgłoś Danielowi albo Jaro, podając kontener, co kliknąłeś i jaki komunikat widziałeś. [?] Kanał do zgłaszania błędów nie jest jeszcze ustalony.
