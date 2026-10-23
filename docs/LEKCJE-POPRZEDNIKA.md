# Lekcje z poprzednika

Co zabrać, co zostawić, gdzie leży sprawdzony kod.
Źródło: `index.html` poprzednika (2279 linii, jeden plik, vanilla JS +
three.js r147 UMD, bez builda). Numery linii ze stanu 2026-08-10 — mogły się
przesunąć, szukaj po nazwie funkcji.

---

## A. Co zadziałało — przepisz, nie wymyślaj od nowa

| Rzecz | Gdzie w poprzedniku | Uwaga do przepisania |
|---|---|---|
| **Trasowanie A\*** po siatce 24 cm z premią za trzymanie się ścian | `buildGrid`, `astar`, `computeRoutes` | Rdzeń metrażu kabla. Rozszerzyć o piony między kondygnacjami. Waga `WWEIGHT/WNEAR` dobrana empirycznie — przenieść razem z wartościami. |
| **Topologia sterowania** schodowego i krzyżowego | `ctrlGroup`, `ctrlTopoWarn`, `computeRoutes` (role: feed/corr/switched/neutral) | Zweryfikowane z rzeczywistością: 2× ŁS na końcach + N× ŁK w środku, korespondencja YDYp 4×1,5. Logika poprawna, przepisać 1:1 z testami. |
| **Kalibracja podkładu** dwoma punktami + odległość rzeczywista | obsługa `tool==='calib'`, `S.underlays[]` | Działa, jest szybkie, użytkownik rozumie. Zmiana tylko taka, że obraz idzie do IndexedDB zamiast ścieżki na dysku. |
| **Klastrowanie osprzętu po odległości** (nie po siatce) | `clusterMap`, `CLU_R=0.35` | Siatka dzieliła jeden bank na dwie komórki i podpisy lądowały na sobie. Odległość rozwiązała to od ręki. |
| **Rozsuwanie ikon w banku** przy rysowaniu i przy trafianiu klikiem | `devScreen`, `pick` | Jeśli rozsuwasz ikony przy rysowaniu, MUSISZ użyć tej samej funkcji przy trafianiu — inaczej klik zawsze łapie pierwszy element. Kosztowało to osobny bug. |
| **Audyt instalacji** | `audit()` — czysta funkcja stanu, `showAudit()` osobno | Kształt dobry: rdzeń bez DOM, UI cienkie, każda uwaga wskazuje obiekt i ma przycisk „pokaż". Reguły do przeniesienia, patrz niżej. |
| **Undo przez snapshot JSON całego stanu** | `snapshot/undo/redo` | Prymitywne i całkowicie wystarczające przy tej wielkości stanu. Nie ulepszać, dopóki nie zacznie zwalniać. |
| **Autozapis do pliku** przez File System Access API | `idb`, `autosaveDisk`, `fileHandle` | Uchwyt do pliku w IndexedDB przeżywa restart przeglądarki. Świetny UX, przenieść. |
| **HUD i podpowiedź pod celownikiem w 3D** | `updAim`, `aimDesc` | Jedyna rzecz, która sprawiła, że spacer 3D stał się użyteczny, a nie tylko efektowny. |
| **Test bez frameworka, na czystych funkcjach** | `test/routing.test.mjs`, 66 asercji | Dyscyplina zostaje. Hack (wyciąganie funkcji regexem z HTML-a) znika razem z jednym plikiem. |

### Reguły audytu warte przeniesienia

Sprawdzone na realnym projekcie — każda z nich coś złapała:

- Ten sam osprzęt w jednym punkcie (dublet vs bank do zwinięcia w jedną puszkę).
- Osprzęt w świetle drzwi/okna; osprzęt bliżej niż 8 cm od ościeżnicy (puszka Ø60 nie wejdzie).
- Łączniki obok siebie sterujące różnymi grupami = jedna puszka wieloklawiszowa, nie błąd. **Ta reguła jest ważna** — bez niej audyt zalewa fałszywymi alarmami.
- Wysokość montażu odbiegająca od standardu, z progiem „poniżej 100 cm = celowo nisko" (przyłóżkowe).
- Osprzęt i oprawy bez grupy sterowania; grupa bez oprawy; oprawa bez łącznika.
- Zły dobór typów łączników w grupie (3× ŁS zamiast 2× ŁS + ŁK).
- Obwód z ponad 10 punktami gniazdowymi; obwód mieszający gniazda z oświetleniem.
- Pomieszczenie bez gniazda / bez punktu świetlnego.
- Gniazdo bez IP44 w pomieszczeniu wilgotnym.

---

## B. Co bolało — nie powtarzaj

### 1. Płaski model bez kondygnacji
Największy dług. `S.walls`, `S.devices`, `S.lamps` bez pojęcia poziomu. Dodanie
piętra oznacza przepisanie renderowania, trasowania, zestawień i zapisu — czyli
prawie wszystkiego. **Dlatego powstaje nowe repo, a nie refaktor.**

### 2. Brak pojęcia pomieszczenia
Ściany to luźne odcinki, pomieszczenia nie istnieją. Skutek: audyt przypisuje
osprzęt do pokoju **po najbliższym opisie tekstowym** — heurystyka, która działa
w prostokątnym domu i przestanie w każdym innym. Wykrywanie pomieszczeń z grafu
ścian odblokowuje: powierzchnie, reguły normowe per pomieszczenie, strefy
łazienkowe, sensowne zestawienia.

### 3. Trzy reprezentacje tego samego
„Gniazdo podwójne" bywało: typem `g2`, dwoma punktami `g1` 6 cm od siebie, albo
jednym punktem z `count: 2`. Każda liczyła się inaczej w zestawieniu i w trasach.
Model puszka + mechanizmy usuwa to z definicji.

### 4. Doklejanie zamiast projektowania
Łączniki wieloklawiszowe doszły później jako `d.buttons[]` z migracją starego
`d.ctrl` i akcesorem `swButtons()` z fallbackiem. Działa, ale każda funkcja
dotykająca łączników musi teraz pamiętać o obu formach. To samo z urządzeniami
wolnostojącymi (`wallId == null`) i z podkładami (`S.underlay` → `S.underlays[]`).
Trzy migracje w locie w jednym pliku. **Jeśli coś jest listą — zrób listę od razu.**

### 5. Obwód jako wolny tekst
`circuit: "GN-1"` w polu tekstowym. Nie da się z tego zrobić schematu rozdzielnicy,
doboru zabezpieczeń ani obliczeń. Zestawienie kabli grupuje po napisie, więc
literówka tworzy nowy obwód.

### 6. Ikony zamiast symboli
Kolorowe kropki z dwuliterowym kodem. Czytelne na ekranie dla autora, bezużyteczne
na wydruku dla elektryka.

### 7. Jeden plik
2279 linii bez modułów. Testy musiały wyciągać funkcje z HTML-a regexem
(`extract()` w `test/routing.test.mjs`) — to działa i jestem z tego dziwnie dumny,
ale to objaw, nie rozwiązanie.

### 8. Drobiazgi, które kosztowały osobne rundy debugowania
- `document.createElement('input')` bez `type` nie łapie się na `input[type=text]` w CSS → czarny tekst na ciemnym tle. Reguła: zawsze ustawiaj `type`.
- Meble w 3D bez przezroczystości zasłaniały osprzęt za blatem.
- Etykiety osprzętu w 3D bez możliwości wyłączenia = nieczytelny bałagan. Każda warstwa informacji potrzebuje przełącznika.
- `sips --cropOffset` liczy offset raz od rogu, raz od środka. Do kadrowania używać PIL.
- `file://` blokuje wczytywanie tekstur i podkładów — do testów w przeglądarce zawsze `python3 -m http.server`.

---

## C. Reguła nadrzędna

Poprzednik powstał „na już", w trakcie budowy, i tę robotę wykonał. Electric Planner powstaje
z inną umową: **model danych i rdzeń domenowy projektujemy raz, porządnie, zanim
powstanie UI.** Wszystko inne wolno robić po najkrótszej linii — tak jak dotąd.
