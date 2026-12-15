# Roadmapa po P7 (2026-08-29)

Kolejność: **B. drugi test na realnym rzucie → A. dług ponytail → C. rzeczy
dotąd poza produktem**.

> **Dlaczego test pierwszy.** Pierwotnie ustalone było A przed B. Zmienione
> 2026-08-29 na wniosek, że praca ma celować w dowody: pierwszy test na realnym
> rzucie dał 9 problemów w jeden wieczór i **żaden nie był na liście długu**.
> Test najpierw powie, które pozycje długu w ogóle bolą — a przy okazji dołoży
> listę P8, której dziś nie znamy. Koszt tej kolejności: dług siedzi w kodzie
> o tydzień dłużej, w tym A1, który potrafi cicho wyłączyć reguły audytu.
> Dlatego A1+A2 idą pierwsze zaraz po teście, niezależnie od tego, co test pokaże.

Kolejność wykonania: **B → A1+A2 → A3 → A4 → (P8 z testu, wpleciony wg wagi) → C**.

> **Stan na koniec 2026-09-01:** etap A zamknięty, lista P8 zamknięta (5–16),
> P9 z dokumentacji PDF zamknięta (17–20), C3 (widok 3D) dowieziony w pierwszej
> wersji wraz z symbolami normowymi i elementami budowlanymi. **Następna sesja
> zaczyna się od §D — od researchu bibliotek, nie od kodu.** Etap B (realny rzut
> z piętrem) nadal czeka na człowieka przy rzucie i to się nie zmieniło.

> **Dopisek 2026-09-01.** Przed etapem B poszło **przejście aplikacji
> w przeglądarce** — nie na realnym rzucie, tylko na projekcie zbudowanym od zera
> narzędziami aplikacji. Znalazło 4 blokady (w tym trzy przyciski eksportu
> nieklikalne i CSV rozdzielnicy przesunięty o kolumnę) i 9 uciążliwości; lista
> w `BRIEF.md` §6b, protokół powtórzenia w `docs/SCIEZKI-KRYTYCZNE.md`. Wniosek,
> który zmienia planowanie: **testy jednostkowe nie widzą warstwy, w której plik
> dociera do wykonawcy** — CSV z 11 nagłówkami na 12 wartości przechodził komplet
> testów, bo żaden nie porównywał nagłówka z wierszem.
A5 i A6 nie wchodzą — mają warunek wejścia, patrz niżej.

> **Dopisek 2026-09-01, druga tura.** Etap B dalej czeka na człowieka przy
> rzucie, więc poszła **cała lista P8 — zamknięta w komplecie (5–16)**, razem
> z poz. 14, która wymagała researchu normy, i dwiema pozycjami dołożonymi tego
> samego dnia z publicznych rzutów (15 — kłamliwy nagłówek DXF, 16 — gubione
> opisy pomieszczeń). Szczegóły i uzasadnienia: `BRIEF.md` §6b, konwencja
> rysunku ramki: `docs/NORMY.md` §1.1.
>
> **Co z tego wynika dla planowania.** Etap B miał odsłonić następną warstwę na
> realnym rzucie — i nadal ma. Ale jedna warstwa okazała się dostępna bez niego:
> **cudzy plik**. Rzuty publiczne (lista w `BRIEF.md` §6b) sprawdzają import,
> skalę i jednostki, czyli dokładnie to, czego własnoręcznie pisane DXF-y
> w testach nie mogły sprawdzić — bo w nich nagłówek zawsze zgadzał się z treścią.
> To NIE zastępuje etapu B: pobrany rzut nie powie nic o projektowaniu instalacji,
> tylko o wczytywaniu podkładu.
>
> **Druga runda tej samej ścieżki, tego samego dnia: PDF.** Pięć publicznych
> projektów budowlanych z BIP-ów dało **cztery** usterki (P9 poz. 17–20
> w `BRIEF.md` §6b), w tym dwie poważne: import brał zawsze stronę tytułową
> zamiast rzutu, a autokalibracja potrafiła zwrócić PEWNY wynik 300× za duży,
> z komunikatem brzmiącym jak sukces. Trzecia — skala podkładu 2,08× za duża —
> siedziała w kodzie od P5 i miała nad sobą komentarz twierdzący coś
> nieprawdziwego; test jej nie łapał, bo sprawdzał funkcję, a błąd był
> w wywołaniu.
>
> **Wynik tej ścieżki po jednym wieczorze:** 14 cudzych DXF-ów przepuszczonych
> przez parser dało **dwie** usterki (poz. 15 — kłamliwy nagłówek, poz. 16 —
> gubione opisy pomieszczeń, czyli ciche wyłączenie reguł stref wilgotnych) i
> potwierdziło, że bloki `INSERT` ze skalą i obrotem działają. Koszt: kilkanaście
> minut na pobranie i jeden skrypt wsadowy. Razem z rundą PDF: **6 usterek
> z dwóch wieczorów, wszystkie na cudzych plikach.**
>
> **Zalecenie na przyszłość:** każdy nowy format wejściowy zaczynać od cudzych
> plików, zanim napisze się własne testy — w plikach pisanych do testów wszystko
> zawsze się zgadza. Testy jednostkowe pilnują funkcji; cudzy plik pilnuje
> **założeń**, a to one się mylą.

> **Stan na 2026-09-01:** **cały etap A zrobiony, z A5 i A6 włącznie.** A1–A4
> poszły 2026-08-29 jako ścieżka zapasowa (etap B wymaga człowieka przy rzucie);
> A5 i A6 dołożone 2026-09-01 na wyraźną decyzję, mimo niespełnionego warunku
> wejścia — objekcja o koszcie została odnotowana i przegłosowana. W kodzie nie
> ma już ani jednego komentarza `ponytail:`. Etap B nadal pierwszy w kolejce na
> następną sesję z rzutem pod ręką.

Skróty w kolumnie **model**: patrz §4 na dole.

---

## B. Drugi test na realnym rzucie

Pierwszy test (185 m², 14 pomieszczeń, 51 puszek, 17 opraw, 9 obwodów,
865,6 m tras) dał 4 blokady naprawione w locie i 5 rzeczy ergonomicznych.
Wszystkie zamknięte w P7. Drugi test ma odsłonić następną warstwę.

**Zasada:** rzut architekta **nie trafia do repo** (`CLAUDE.md` §9). Podkład
zostaje na dysku, do repo idą tylko wnioski.

### Protokół

1. **Inny rzut niż poprzednio.** Ten sam wykryje te same rzeczy. Najlepiej
   z piętrem — kondygnacje i piony dostały najmniej realnego użycia.
2. **Timebox: jeden wieczór.** Projektujesz normalnie, nie testujesz aplikacji.
   Różnica jest istotna: szukanie błędów daje inne błędy niż praca.
3. **Log w trakcie** — jedna linia na potknięcie, do pliku poza repo
   (`~/worklogs/`): co robiłeś, co się stało, czego oczekiwałeś.
4. **Blokady naprawiamy w locie** (jak `6406862`, `c9cc978`), reszta ląduje
   na liście „P8" w `BRIEF.md` z miejscem w kodzie, objawem i propozycją.
5. **Na koniec:** audyt, eksport CSV i wydruk — te trzy wyjścia mają być
   sprawdzone na prawdziwych danych, nie na demie.

### Na co patrzeć szczególnie (bo dostało najmniej użycia)

| Obszar | Dlaczego podejrzany |
|---|---|
| Kondygnacje i piony | Cały test P7 był na parterze |
| Kalka z dołu | Nietestowane na realnym rzucie |
| Import z poprzednika | Testowany na danych, nie w robocie |
| Wydruk i CSV rozdzielnicy | Wyjście dla wykonawcy — koszt pomyłki najwyższy |
| Kolizje i strefy wilgotne | Reguły bezpieczeństwa, cichy tryb awarii |

**Model podczas testu:** **Opus.** Blokady wymagają diagnozy w minutę,
w kontekście całej domeny. To jedyna część roadmapy, gdzie tańszy model
kosztuje więcej, niż oszczędza.

---

## A. Dług ponytail — 6 świadomych uproszczeń

Każdy `ponytail:` w kodzie ma opisany sufit i drogę wyjścia. Kolejność niżej
jest wg **szkody, nie wg wygody pisania**. Numeracja `A1…A6` to kolejność
robienia, nie kolejność w kodzie.

### A1 — Ściany krzyżujące się na krzyż nie dzielą się na węźle ✅

`src/core/rooms.ts` (`splitAtNodes`) — **zrobione 2026-08-29**

- **Objaw:** dwie ściany przecinające się na krzyż (nie „T", tylko „+") nie
  dostają węzła w punkcie przecięcia. Obchodzenie grafu widzi jeden wielki
  obszar zamiast czterech pokoi.
- **Dlaczego boli:** pomieszczenie, którego nie ma, nie ma też reguł audytu.
  Strefy łazienkowe, „światło bez łącznika", limit gniazd — wszystko to milczy.
  Cicha utrata reguły jest gorsza niż błąd, bo wygląda jak zielony audyt.
- **Łagodzące:** `danglingWallEnds` (już w audycie, `audit.ts:354`) łapie
  końcówki wiszące w powietrzu. Przecięcia na krzyż — nie.
- **Do zrobienia:** przecięcie odcinek-odcinek, węzeł w punkcie przecięcia,
  podział obu ścian. Uwaga na tolerancję (`NODE_TOLERANCE = 0.02`) i na to,
  żeby nie mnożyć węzłów przy ścianach współliniowych.
- **Test:** rzut „+" z czterech ścian → `detectRooms` zwraca 4 pomieszczenia.
- **Model:** **Opus.** Geometria grafu, cichy tryb awarii, wpływ na audyt.
- **Szacunek:** pół sesji.
- **Jak zrobione:** `segmentIntersection()` w `core/geometry.ts` (zwraca punkt
  i parametry `t`/`u`); `segmentsCross` sprowadzone do niego, żeby nie było
  dwóch implementacji tej samej geometrii. `splitAtNodes` (dawne
  `splitAtTouchingEndpoints`) dokłada cięcie w punkcie przecięcia, gdy leży
  w środku OBU odcinków — odstęp od końców liczony w metrach, nie w parametrze,
  bo `NODE_TOLERANCE` jest w metrach. Trójniki odpadają same (przecięcie wypada
  na końcu jednej ze ścian, węzeł już tam jest), współliniowe też
  (`segmentIntersection` zwraca `null`) — stąd drugi test.
- **Zmierzone:** siatka 22 ścian dająca 100 pomieszczeń — `detectRooms` 1,7 ms.
  Realny rzut ma ~60 ścian, więc dodatkowe O(n²) nie ma znaczenia.

### A2 — Chwycony koniec ściany bez magnesu do cudzych narożników ✅

`src/app/picking.ts` (`draggedWall`) — **zrobione 2026-08-29**

- **Objaw:** rysowanie NOWEJ ściany ma magnes do narożników
  (`Canvas.tsx:825`, `MAGNET_RADIUS = 12` px). Przeciąganie końca ISTNIEJĄCEJ
  ściany ma tylko siatkę.
- **Dlaczego boli:** po każdej poprawce obrysu zostaje szczelina rzędu
  milimetrów. Szczelina = pomieszczenie się nie domyka = patrz A1.
- **Do zrobienia:** ten sam `nearestEndpoint`, ten sam promień, w ścieżce
  przeciągania. Wykluczyć własne końce przeciąganej ściany.
- **Test:** przeciągnięcie końca w pobliże cudzego narożnika ustawia go
  **dokładnie** w tym narożniku, nie na siatce.
- **Model:** **Sonnet.** Funkcja i stała już istnieją, to podpięcie w drugim
  miejscu z jednym wykluczeniem.
- **Szacunek:** godzina.
- **Jak zrobione:** `draggedWall` dostało opcjonalny `magnet: { walls, radius }`
  i `wallId` w chwycie; `Canvas.tsx` podaje `MAGNET_RADIUS / view.scale`, czyli
  ten sam promień co rysowanie nowej ściany. Własna ściana odfiltrowana — bez
  tego chwycony koniec „a" wskakiwałby na własny koniec „b" i degenerował ścianę
  do punktu (jest na to osobny test).
- **Zostaje:** przesuwanie CAŁEJ ściany (`mode: "move"`) nadal bez magnesu —
  magnes na przesunięciu musiałby wybrać, który koniec przyciąga, a to zmienia
  długość ściany. Dołożyć, gdy uwierze.

> A1 i A2 to jedna historia: „obrys się nie domyka, audyt milknie". Robić razem,
> jednym testem końcowym na rzucie z poprawianym obrysem.

### A3 — Pion wybierany po linii prostej, nie po koszcie trasy ✅

`src/core/routing.ts` (`segToBoard`) — **zrobione 2026-08-29**

- **Objaw:** przy trasowaniu między kondygnacjami wybierany jest pion najbliższy
  w linii prostej. Siatka nie ma komórek zablokowanych, więc trasa **nigdy się
  nie zrywa** — bywa tylko dłuższa niż optymalna.
- **Dlaczego boli:** metraż idzie do wyceny. Nieregularny rzut (pion przez
  dziedziniec kontra pion przy korytarzu) może zawyżyć albo zaniżyć długość.
- **Do zrobienia:** policzyć `astar()` do każdego kandydata i wybrać po koszcie.
  Kandydatów jest kilka, nie kilkaset — cena do przełknięcia. Zmierzyć czas
  przed i po na rzucie 51-puszkowym z testu P7.
- **Test:** rzut w kształcie „U", pion bliżej w linii prostej i pion dalej ale
  po krótszej trasie → wybrany ten drugi.
- **Model:** **Opus.** Zmiana dotyka wydajności trasowania, która była mierzona
  w P5 — łatwo zepsuć bez zauważenia.
- **Szacunek:** pół sesji z pomiarem.
- **Jak zrobione:** `astar()` do każdego kandydata, wygrywa najmniejsza suma
  „trasa do pionu + trasa z pionu do rozdzielnicy". Druga połowa nie zależy od
  odbioru, więc siedzi w cache per pion (`farToBoard`) — bez tego koszt rósłby
  razy liczba puszek, nie razy liczba pionów. Pion, do którego `astar` nie
  dochodzi, dostaje koszt `Infinity` zamiast dawnego `?? 0`: inaczej zerwana
  trasa wyglądałaby na najtańszą i zaniżała metraż.
- **Zmierzone** (2 kondygnacje, 51 puszek, 9 obwodów, 3 piony, 20 przebiegów):
  **192 ms przed → 246 ms po**, czyli 9,6 → 12,3 ms na jedno przetrasowanie
  kondygnacji. +28% na operacji, która i tak mieści się w klatce.
- **Test:** rzut „U" nie był potrzebny — przypadek dwukondygnacyjny sam
  rozstrzyga: pion 2,55 m od gniazda w linii prostej daje trasę 12,48 m, a pion
  4,72 m w linii prostej — 9,60 m, bo leży przy rozdzielnicy. Stary test
  („najbliższy pion") zapisywał regułę, nie intencję, więc został przepisany.

### A4 — LAN, RTV i wypusty dziedziczą wysokość gniazda ✅

`src/core/boxes.ts` (`defaultBoxHeight`) — **zrobione 2026-08-29**

- **Objaw:** `settings.heights` ma wpisy dla łącznika, gniazda i gniazda 400 V.
  LAN, RTV, czujnik i wypusty biorą wysokość gniazda. (Czujnik ma już wyjątek —
  idzie na wysokość łącznika.)
- **Dlaczego boli:** mało. To wartość domyślna, którą i tak zmienia się
  w inspektorze. Boli dopiero, gdy ktoś stawia dziesiątki punktów LAN.
- **Do zrobienia:** pola w `settings.heights` + `Settings` w Zod z `.default()`,
  żeby stare pliki się wczytywały.
- **Test:** `defaultBoxHeight("data", heights)` bierze własny wpis; plik zapisany
  przed zmianą nadal się parsuje.
- **Model:** **Sonnet.** Mechaniczne, wzorzec jest w pliku obok.
- **Szacunek:** godzina.
- **Jak zrobione:** `settings.heights` dostało klucze `data`, `tv`, `light`,
  `outlet`, `outlet400`; `defaultBoxHeight` zamieniło drabinkę ifów na odczyt.
  Domyślne wartości odtwarzają dotychczasowe zachowanie (0,3 m) — podniesienie
  domyślnej wysokości wypustu przesunęłoby granice stref w audycie, a na to
  trzeba źródła, nie intuicji (`CLAUDE.md` §7).
- **Czego NIE zrobiono i dlaczego:** czujnik **nie** dostał własnego pola.
  Idzie za łącznikiem, bo montuje się go na tej samej linii; własne pole
  zabrałoby tę zależność projektom, w których łącznik siedzi wyżej niż
  domyślnie — stary plik z `switch: 1.2` postawiłby czujnik na 1,05.
- **Test:** własny wpis `data` działa i nie rusza gniazda; plik z czterema
  starymi kluczami parsuje się bez migracji, a czujnik nadal siedzi na 1,2.

### A5 — Zgadywanie jednostek DXF tylko między mm a m ✅

`src/core/dxf.ts` (`guessUnit`) — **zrobione 2026-09-01**

- **Objaw:** rysunek bez `$INSUNITS` rozstrzygany progiem `GUESS_MM_ABOVE`.
  Centymetry albo cale wczytają się w złej skali.
- **Dlaczego boli:** prawie nie. W rzutach architektonicznych cm i cale
  praktycznie nie występują, a skalę podkładu poprawia się suwakiem.
- **Do zrobienia:** *(pierwotnie)* **na razie nic** — wejdzie do pracy dopiero,
  gdy trafi się plik, który się wyłoży. Zrobione mimo to, na decyzję z 2026-09-01.
- **Jak zrobione:** próg mm/m zastąpiony wyborem kandydata, przy którym rysunek
  wychodzi wielkości budynku (bok 2–300 m). Kolejność: mm, m, cm. Centymetry
  wchodzą dla rysunków 300–2000 jednostek — dokładnie tam, gdzie stary próg dawał
  metry, czyli budynek szerokości 1,2 km.
- **Czego NIE da się zgadnąć i dlaczego:** cal i stopa są **nierozstrzygalne po
  samym rozmiarze** — dom 12 m to 472 cale, a 472 cm to garaż; oba mieszczą się
  w rzucie budynku. Zamiast zgadywać za użytkownika, import **mówi wprost**, co
  przyjął i co jeszcze pasowało (`unitName`, `unitAlternatives` → komunikat przy
  imporcie). Dotąd zgadywanie było ciche, a podkład w złej skali wygląda
  normalnie do chwili, w której ktoś zmierzy ścianę.
- **Decymetr celowo poza wyborem:** przy tym przedziale zawsze wygrywa metr albo
  centymetr, więc gałąź byłaby nieosiągalna. Zostaje jako alternatywa
  w komunikacie.
- **Zostaje bez zmian:** `scale` w `Underlay` i suwak korekty — świat bywa
  krzywszy niż nagłówek pliku.
- **Model:** Opus.
- **Szacunek:** wyszło poniżej pół sesji.

### A6 — Wyspa w środku pokoju nie odejmuje się od powierzchni ✅

`src/core/rooms.ts` (`subtractIslands`) — **zrobione 2026-09-01**

- **Objaw:** wolnostojący obrys wewnątrz innego (szyb w hali) nie jest
  odejmowany. Pokój 6×6 z wyspą 2×2 pokaże 36 m², nie 32.
- **Dlaczego boli:** **kosmetyka** — ale mniejsza, niż mówił ten wpis.
  **Sprostowanie z 2026-09-01:** `room.area` idzie nie tylko do podpisu na rzucie
  (`Canvas.tsx:187`), ale też do **zestawienia powierzchni na wydruku**
  (`export.ts:96`). Wydruk dostaje wykonawca. Audytu nadal nie zasila.
- **Do zrobienia:** *(pierwotnie)* zagnieżdżanie obrysów plus odejmowanie pól,
  **rekomendacja: nie robić**, dopóki ktoś nie narysuje hali. Zrobione mimo to,
  na decyzję z 2026-09-01.
- **Jak zrobione:** dodatnie cykle obchodzenia grafu (obrysy zewnętrzne spójnych
  składowych) zamiast wylecieć, szukają pomieszczenia, w którym leżą, i odejmują
  się od jego powierzchni. Gospodarz musi być **większy** od wyspy — to odsiewa
  pomieszczenia leżące wewnątrz samej wyspy (szyb ze ścianami ma własne wnętrze),
  które geometrycznie też zawierają jej środek. Przy wyspie w wyspie wygrywa
  najmniejszy gospodarz, czyli najbliższy.
- **Dołożone przy okazji, bo to ta sama usterka:** podpis pokoju z wyspą lądował
  **na wyspie** — środek ciężkości hali 6×6 z szybem 2×2 to dokładnie (3,3),
  czyli wnętrze szybu. `labelPoint` szuka punktu najbliższego środkowi, który
  leży w pokoju i poza każdą wyspą (siatka 21×21 na prostokącie otaczającym).
  Sama liczba bez czytelnego podpisu naprawiałaby połowę problemu.
- **Test:** hala 6×6 z wyspą 2×2 → 32 m² i 4 m², podpis poza wyspą; hala 10×10
  z szybem 4×4 i słupem 1×1 w szybie → 84 / 15 / 1; dwa osobne budynki obok
  siebie → 16 i 16, bez fałszywego odejmowania.
- **Model:** Opus.
- **Szacunek:** pół sesji — wyszło mniej, bo `pointInPolygon` już był.

**Wynik etapu A:** *(pierwotnie)* realnie do zrobienia A1–A4; A5 i A6 świadomie
odłożone z warunkiem wejścia.

**Postęp:** A1 ✅ A2 ✅ A3 ✅ A4 ✅ (2026-08-29) · A5 ✅ A6 ✅ (2026-09-01).
**Etap A zamknięty w całości.** Zero komentarzy `ponytail:` w kodzie.

> **Co ta kolejność kosztowała.** A5 i A6 weszły przed etapem B, czyli przed
> testem, który miał powiedzieć, czy w ogóle bolą. A6 okazało się szersze niż
> wpis (dotyka wydruku, nie tylko etykiety), A5 węższe (cali i tak nie da się
> zgadnąć — da się tylko o nich powiedzieć). Obie zmiany są w rdzeniu i mają
> testy, więc koszt jest zamknięty; wniosek na przyszłość jest o wycenie wpisu
> długu, nie o samej pracy: **wpis, który mówi „sprawdzone: idzie tylko tu",
> warto sprawdzić drugi raz przed decyzją.**

---

## C. Rzeczy dotąd poza produktem

Każda ma **warunek wejścia**. Bez spełnionego warunku nie zaczynamy — to jest
cała różnica między roadmapą a listą życzeń.

### C1 — Schemat jednokreskowy rozdzielnicy

- **Co:** rysunek rozdzielnicy: szyna, RCD, wyłączniki, opisy obwodów.
- **Warunek wejścia:** wydruk i CSV rozdzielnicy przeszły drugi test (B) bez
  uwag. Schemat czyta te same dane — na krzywych danych narysuje krzywy schemat.
- **Dlaczego pierwszy z C:** dane już są w modelu (`Circuit`, `Rcd`, `Board`).
  To warstwa rysowania, nie nowa domena.
- **Model:** **Opus** na układ i reguły, **Sonnet** na kod rysujący po ustaleniu
  formatu.

### C2 — Obliczenia do projektu branżowego

- **Co:** spadki napięcia liczone, nie szacowane; dobór przekrojów; prądy zwarcia.
- **Warunek wejścia:** dostęp do **oryginałów norm** (`docs/OGRANICZENIA.md` §1).
  Dziś spadki są świadomie czerwoną lampką, nie liczbą (`docs/NORMY.md` §8.3).
- **Uwaga:** to jedyna pozycja, która zmienia charakter narzędzia — z „pomocnicze"
  na „liczy". Disclaimer w aplikacji musiałby się zmienić razem z nią.
- **Model:** **Opus**, bez wyjątków. Zła liczba tutaj to zły projekt instalacji.

### C3 — Widok 3D ✅ (pierwsza wersja, 2026-09-01)

- **Co:** three.js + react-three-fiber, podgląd kondygnacji w przestrzeni.
- **Warunek wejścia:** ktoś poprosi. Serio — 3D nie naprawia żadnego znanego
  problemu, a rdzeń domenowy jest bez DOM właśnie po to, żeby dało się je
  dołożyć później bez przepisywania.
- **Warunek spełniony 2026-09-01** i to nie „dla efektu": prośba brzmiała
  o **łatwość projektowania dla osoby, która nie zna się na instalacjach, ale
  swobodnie porusza się w 3D i wie, gdzie chce mieć gniazdka**. To zmieniło
  zakres z „podgląd" na „narzędzie do stawiania osprzętu".
- **Jak zrobione:** `core/model3d.ts` (rdzeń bez DOM, 13 testów) +
  `app/Scene3d.tsx` (widok). Podział pracy: rzut 2D rysuje geometrię, 3D stawia
  osprzęt. **Model nie zmienił się ani o jedno pole** — kotwica parametryczna
  z ADR 0005 sprawia, że klik w lico ściany daje wprost `{wallId, off, side}`
  i wysokość. Otwory przez podział ściany na filarki, nadproże i podokiennik,
  bez CSG i bez nowej zależności. Decyzje i to, czego NIE zrobiono:
  `docs/ADR/0011-widok-3d.md`.
- **Zmierzone:** bundle główny 504 kB, `three.js` w osobnym kawałku 888 kB
  pobieranym dopiero po kliknięciu „Widok 3D" (`React.lazy`, ta sama droga co
  `pdfjs-dist`).
- **Model:** **Sonnet.** Warstwa widoku, dobrze opisana w dokumentacji
  bibliotek, zero reguł domenowych. *W praktyce poszło Opusem, bo rdzeń 3D
  (odwracalność kotwicy, podział ścian) to jednak geometria, nie widok.*
- **Zostaje otwarte:** symbole osprzętu w 3D są kulkami; podkład nie jest
  pokazywany w przestrzeni; rysowania ścian w 3D świadomie nie ma.

### C4 — Mobile

- **Warunek wejścia:** ktoś realnie projektuje na tablecie na budowie.
  Rysowanie ścian palcem to inna aplikacja, nie responsywny CSS.
- **Model:** **Sonnet**, po decyzji projektowej podjętej z Opusem.

### C5 — Konta i współdzielenie

- **Warunek wejścia:** **żaden.** Łamie `CLAUDE.md` §4 (zero backendu, zero
  telemetrii, dane na dysku użytkownika). Wejście = zmiana założeń projektu,
  a nie kolejne zadanie. Zapisane, żeby nie wracało jako „a może by".

---

## D. Następna sesja — ustalone 2026-09-01

Kolejność jest **wiążąca**: research przed kodem. Powód jest ten sam co przy
normach (`CLAUDE.md` §5 i §7) — nie wymyślamy tego, co już istnieje i jest
utrzymywane.

### D0 — Research bibliotek, ZANIM cokolwiek napiszemy ⬅ **start sesji**

**Pytanie:** co z listy D1–D6 ma gotowe, żywe rozwiązanie, którego możemy użyć
zamiast pisać własne?

Kryteria wyboru — wszystkie muszą być spełnione, bo zależność jest kosztem
na zawsze:

| Kryterium | Próg |
|---|---|
| **Utrzymanie** | commity w ostatnich ~6 miesiącach, otwarte issues obsługiwane |
| **Licencja** | MIT/Apache/BSD — repo ma być gotowe do upublicznienia (`CLAUDE.md` §9) |
| **Zależności** | nie ciągnie za sobą drugiego frameworka; działa z React 19 i three 0.185 |
| **Rozmiar** | mieści się w logice „3D ładowane leniwie" (ADR 0011 pkt 6) |
| **Zakres** | robi JEDNĄ rzecz z naszej listy, nie „platformę do BIM" |

Kandydaci do sprawdzenia (lista wyjściowa, nie zamknięta):

- **`@react-three/drei`** — odrzucone w ADR 0011 dla samych `OrbitControls`, ale
  przy D1–D3 dochodzą `Html`, `Billboard`, `Line`, `Edges`, `GizmoHelper`.
  Jeśli bierzemy trzy–cztery rzeczy, rachunek się odwraca. **Sprawdzić najpierw.**
- **`three-mesh-bvh`** — szybkie trafianie promieniem, gdy punktów przybędzie.
- **Triangulacja poligonów** (`earcut`) — to jest brakujący klocek do posadzek
  pomieszczeń, które wycięliśmy (ADR 0011).
- **Gotowe plannery / edytory wnętrz na MIT** — sprawdzić, czy któryś rozwiązał
  już „chodzenie po wnętrzu" (D5). Ostrożnie: większość takich repo to
  demonstracje bez utrzymania. `docs/RESEARCH-PLANNERY.md` ma już jeden taki
  przegląd z sierpnia — **zacząć od jego aktualizacji**, nie od zera.

**Wynik researchu:** wpis w `docs/RESEARCH-PLANNERY.md` z werdyktem per pozycja
(bierzemy / piszemy sami / odkładamy) i uzasadnieniem. Dopiero potem kod.

**Model:** Opus na werdykty (decyzja o zależności jest architektoniczna),
Haiku na samo wyszukiwanie.

### D1–D6 — kolejność wykonania po researchu

Numeracja jest kolejnością robienia. D1 i D2 idą razem, bo dotykają tego samego
miejsca w kodzie.

1. **Podgląd „duch" przed kliknięciem.** ✅ **zrobione 2026-09-02**
   Półprzezroczysty symbol podąża za kursorem po ścianie, z podpisem wysokości.
   Widać, GDZIE dokładnie stanie punkt, zanim się kliknie.
   **Jak zrobione:** `wallFacePose()` w `core/model3d.ts` wyjęte z
   `fixturePoints3d` — duch i postawiona puszka liczą pozycję TĄ SAMĄ funkcją,
   a klik bierze pozycję wprost ze stanu ducha (`Scene3d.tsx`, `place`). Duch,
   który obiecuje inne miejsce, niż dostanie użytkownik, jest gorszy niż brak
   ducha, więc jest na to test równości poz. Podpis: tekstura z płótna
   (`labelTexture` w `symbolTexture.ts`), bez `troika-three-text` i bez `drei` —
   uzasadnienie w `docs/RESEARCH-PLANNERY.md` §6.
2. **Prowadnice wysokości.** ✅ **zrobione 2026-09-02**
   Poziome paski 0,30 / 1,05 / 1,40 m na ścianie pod kursorem, podpisane,
   z podświetleniem tej, na której stoi duch. Wartości idą z
   `settings.heights`, nie z literałów; dwa rodzaje na tej samej wysokości dają
   jedną prowadnicę. `heightGuides()` w rdzeniu, widok tylko rysuje.
   **Zmierzone:** przy plakietce 0,11 m napis z domyślnej odległości kamery miał
   kilka pikseli i był nieczytelny — jest 0,18 m.
3. **Kolor wg obwodu.** ✅ **zrobione 2026-09-02**
   Przełącznik „Kolor: rodzaj / obwód". Kolorujemy **podkładkę pod symbolem**,
   nie sam symbol: symbol jest bursztynowy, więc przemnożenie go przez kolor
   obwodu dałoby błoto. Paleta była już w `circuits.ts` (`circuitColor`) — nowego
   nie dokładaliśmy. Punkt bez obwodu nie dostaje podkładki: brak koloru czyta
   się jako „nieprzypisany" i to jest właściwa informacja.
   **Zostaje:** ramka na dwóch obwodach bierze kolor pierwszego (`ponytail:`
   w `Scene3d.tsx`). Kolor na aparat wymaga grupowania symboli po obwodzie,
   co zmienia też rzut 2D.
4. **Audyt widoczny w scenie.** ✅ **zrobione 2026-09-02**
   Czerwona kulka nad punktem, o którym audyt ma coś do powiedzenia; klik
   zaznacza, a treść uwag pokazuje się w panelu sceny. Znacznik, nie
   przekolorowanie symbolu — kolor jest już zajęty przez obwód, a dwie
   informacje na jednym kanale znaczą, że jedna zniknie. W scenie lądują tylko
   uwagi rangi `err`/`warn` z adresem (`sel`). Odpadają dwie grupy, obie
   świadomie: reguły obwodowe i grupowe (bez `sel` — mówią o całej liście, nie
   o jednym gniazdku) oraz podpowiedzi rangi `info` („wolny klawisz", „ramka na
   różnych wysokościach") — scena najeżona znacznikami przestaje być sygnałem.
   Wszystkie odsiane zostają w panelu audytu, żadna nie ginie.
5. **Widok z wnętrza pokoju.** ✅ **zrobione 2026-09-02**
   Przełącznik „Widok: z zewnątrz / z wnętrza". Kamera na 1,60 m, mysz rozgląda
   (`PointerLockControls` z `three/examples` — research D0 miał rację, nic nowego
   nie było trzeba), WSAD chodzi, Shift przyspiesza.
   **Reguła „przez mur nie przejdziesz" siedzi w rdzeniu** (`core/walk.ts`),
   nie w scenie — dzięki temu jest pod testem, a nie tylko pod chodzeniem.
   Wolna przestrzeń to pomieszczenia z `detectRooms` PLUS prześwity otworów:
   wielokąt pomieszczenia biegnie po OSIACH ścian, więc drzwi leżą dokładnie na
   jego krawędzi i bez prześwitów nie dałoby się wyjść z pokoju. Okno prześwitem
   nie jest.
   **Dwie rzeczy wyszły z testu, nie z chodzenia:** krok dłuższy niż promień
   sylwetki przeskakiwał przez ścianę (sprawdzany był sam CEL, a po drugiej
   stronie muru stanąć można) — stąd podział na podkroki z przerwaniem na
   pierwszym zablokowanym; oraz ruch pod kątem do ściany blokował się całkowicie
   — stąd ślizganie po jednej osi.
   **Dwie z patrzenia, nie z testu:** kamera celowała w najbliższą ścianę i miała
   mur w nosie (teraz patrzy w najdalszy narożnik pokoju, czyli wzdłuż
   najdłuższej linii widoku), a powrót do orbity zostawiał kamerę w środku
   budynku.
   **Jedna z review, i najgorsza z całej czwórki:** promień sylwetki był
   w widoku (0,45), a prześwit drzwi miał własną stałą 0,3 — między jedną strefą
   a drugą zostawał martwy pas 9 cm, węższy niż krok jednej klatki. Idący prosto
   na drzwi zatrzymywał się przed nimi NA ZAWSZE, czyli funkcja nie robiła tego
   jednego, po co powstała. Test tego nie łapał, bo miał własne 0,3 — inne liczby
   niż produkcja znaczą inny program. Teraz `BODY_RADIUS` jest w rdzeniu, test go
   importuje, a prześwit liczy się tym samym odstępem, więc strefy się zachodzą
   zamiast stykać. Doszedł test marszu klatka po klatce.
   **Zostaje:** wyspy (szyb, słup) nie są wyłączone z chodzenia — `Room` nie
   trzyma dziur, trzyma je tylko `labelPoint` (`ponytail:` w `walk.ts`).
6. **Wektorowy wydruk.** ✅ **zrobione 2026-09-02**
   Rysowanie wyjęte z `Canvas.tsx` do `plan-render.ts` i wołane dwa razy: raz
   z płótnem na ekran, raz z kontekstem `svgcanvas` na wydruk. Symbole mają
   dalej JEDNĄ implementację — to była główna stawka (ADR 0012).
   **Rozmycie okazało się drugą usterką, nie pierwszą.** Płótno nie maluje tła
   (`clearRect`), więc na papier szły jasnoszare ściany na bieli i wypełnienia
   pomieszczeń o kryciu 7% — rysunku praktycznie nie było widać. Stąd paleta
   wydruku (`palette.ts`): czarna kreska na białym, bez siatki, symbol czarny,
   bo na rysunku branżowym kolor nie niesie znaczenia.
   _Poprawka 2026-12-15:_ mur na papierze jest szary (`#7a8291`), nie czarny —
   gniazda i LAN leżą w grubości ściany i czarne na czarnym znikały z wydruku.
   Kontrast pilnowany w `palette.test.ts`.
   _2026-12-15, przykład:_ dom z piętrem (pion P1, obwody piętra na L2/L3).
   Przy okazji wyszło, że w starym przykładzie pięć puszek wisiało na
   ZEWNĘTRZNYM licu murów (zły znak `side`) i trasy biegły wokół budynku —
   audyt tego nie widział. Doszła reguła „puszka po zewnętrznej stronie muru".
   **Papier ujawnił jeszcze dwie rzeczy, których ekran nie pokazywał:** podpis
   wymiaru odsuwany o 8 px od OSI ściany wpadał przy skali wydruku w mur (liczy
   się teraz od lica — poprawka działa też na ekranie przy dużym zbliżeniu),
   a `svgcanvas` nie dodaje `viewBox`, więc SVG nie skalował się do strony.
   **Czego nie ma:** podkładu architekta na wydruku (rysunek pomocniczy, nie
   treść projektu) i wyboru skali normowej 1:50/1:100 — to jedno zadanie razem
   z tabelką rysunkową, nie dwa.

### D7 — Wykończenie narożników ścian ✅ **zrobione 2026-09-02**

Zgłoszone przez użytkownika w trakcie sesji, poza pierwotną listą.

- **Objaw:** model trzyma ściany **osiami**, więc dwie ściany schodzące się
  w narożniku kończą się w jednym punkcie. Kwadrat pół grubości na pół grubości
  po zewnętrznej stronie narożnika nie należy do żadnej z nich: na rzucie widać
  wcięcie, w 3D — schodek.
- **Dlaczego to nie jest kosmetyka:** człowiek mierzy ścianę do jej KOŃCA, nie
  do osi ściany sąsiedniej, i tak samo ją buduje. Rysunek, który pokazuje
  inaczej, uczy złego nawyku przy wymiarowaniu.
- **Jak zrobione:** `wallJoinExtensions(wall, walls)` w `core/geometry.ts` liczy
  przedłużenie na każdym końcu: `t_sąsiada / 2 / |sin kąta|`, ograniczone do
  4 grubości własnej ściany (bez tego dwie ściany pod 5° wypuszczają kolec).
  Konsumenci: `wallSolids` (3D) i `wallSolidSpans` (rzut, przez `Canvas.tsx`) —
  jedna reguła, dwa widoki, więc nie mogą się rozjechać. Styku „T" nie ruszamy:
  ściana dobita do osi drugiej jest już zakryta jej połową grubości.
- **Czego to NIE zmienia:** długości ściany w modelu ani wymiaru na rzucie.
  To jest wykończenie rysunku, nie inna ściana.
- **Otwarte — aktualizacja 2026-09-21:** użytkownik wybrał wymiarowanie zgodne
  z dokumentacją techniczną, nie arbitralną konwencję. Research zapisany w
  `RESEARCH-WYMIAROWANIE.md`: źródła rozróżniają osie i lica, ale dostępne
  podglądy nie rozstrzygają szczegółowych reguł PN-B-01029:2000.
  Implementacja nadal pokazuje długość osi (`drawWallDimensions`), nie wymiar
  w świetle ani gabaryt. Nie jest to zadanie zamknięte przez D7.
- **Następny krok — zmieniony 2026-10-22:** oryginałów PN/ISO w tej chwili nie
  będzie („ile wiemy, tyle wiemy"). Wymiarowanie idzie jako **jawna konwencja
  produktu**, nie deklaracja zgodności — patrz §E1.

---

> **Uwaga zapisana, żeby nie zginęła:** D1–D5 to wygoda, nie poprawność. Jedyną
> pozycją naprawiającą realną wadę jest D6 (wydruk). Jeśli sesja skończy się
> wcześniej, niż zakłada lista, D6 nie powinien być tym, co wypadło.

---

## E. Reszta prac — ustalone 2026-10-22

Założenie: oryginałów norm (PN-B-01029, HD 60364-7-701:2025, IEC 60617) teraz nie
ma. Co da się oprzeć na zweryfikowanych pojęciach i praktyce CAD — robimy jako
jawną konwencję produktu. Co wymaga oryginału — czeka, bez zgadywania.

Kolejność: **E1 → E2 → E3 → E4**. Etap B w dowolnym momencie, gdy jest rzut
i wieczór.

### E1 — Wymiarowanie: dwa łańcuchy ✅ **zrobione 2026-10-22**

**Jak zrobione:** `core/dimensions.ts` (`roomClearDimensions`, `outerExtent`,
9 testów) + `drawDimensionChains` w `plan-render.ts`. Decyzja i to, czego nie
ma (łańcuch otworów, wymiary wysokościowe): `docs/ADR/0013-wymiarowanie.md`.

- **Zewnętrzny:** gabaryt kondygnacji po licach zewnętrznych.
- **Wewnętrzny:** per pomieszczenie, w świetle muru surowego (wielokąt
  pomieszczenia odsunięty o połowy grubości ścian).
- Wymiar po osi znika z wydruku; na ekranie zostaje przy zaznaczonej ścianie,
  bo edycja długości dalej działa po osi (tak trzyma model).
- Jedna geometria w rdzeniu, dwa konsumenci (ekran, SVG). Bez zmiany schematu
  pliku. Bez tynku — model nie ma warstw wykończenia.
- Opis na rysunku mówi, co mierzy. Żadnej etykiety „zgodne z PN".
- Testy: narożnik L, styk T, różne grubości, otwór, kąt ≠ 90°.
- ADR 0013.

### E2 — Wydruk do oddania: skala + tabelka ✅ **zrobione 2026-10-22**

**Jak zrobione:** bez nowego UI. `sheetLayout` wybiera pierwszą skalę
z 1:50 / 1:100 / 1:200, w której kondygnacja mieści się na polu A3 nad tabelką;
inaczej „bez skali" z jawnym opisem. SVG ma rozmiar w mm (396×273), więc 1:50
na ekranie jest 1:50 na papierze. Rzut drukuje się sam na pierwszej stronie,
lista pomieszczeń i obwodów — od następnej. Tabelka (`drawTitleBlock`): projekt,
kondygnacja z rzędną, skala, data, baza wymiarów, disclaimer, podziałka 5 m —
ta ostatnia zostaje prawdziwa, nawet gdy ktoś wydrukuje „dopasuj do strony".
**Czego nie ma:** ręcznego wyboru skali i formatu A4 — wejście: prośba
użytkownika.

Skala 1:50 / 1:100 i tabelka rysunkowa (projekt, kondygnacja, skala, data, baza
wymiarów, disclaimer) — jedno zadanie, zapowiedziane w D6.

### E3 — Dług `ponytail:`

| Miejsce | Decyzja |
|---|---|
| `core/walk.ts` — wyspy nie blokują chodzenia | ✅ 2026-10-22: `Room.holes[]` z `subtractIslands`, `canStand` trzyma odstęp od wysp jak od ścian |
| `app/Scene3d.tsx` — ramka na dwóch obwodach w kolorze pierwszego | odłożone do etapu B |
| `app/palette.ts` — stan modułowy palety | zostaje, świadomy |

### E4 — Zależności (osobna gałąź) ✅ **zrobione 2026-10-22**

Bumpy minor razem (`5acf101`), Vitest 5 osobno po migration notes (`ec1851d`).
Dwie rzeczy wyszły przy okazji: Biome 2.6 brał heurystykę A* `H` za komponent
React (nazwa zmieniona), three 0.186 usunęło `PCFSoftShadowMap`, domyślny dla
`shadows` w r3f (teraz jawnie `"percentage"`). **Zostaje:** ostrzeżenie
`THREE.Clock` w konsoli — z wnętrza r3f, zniknie z jego aktualizacją.
`@types/node` zostaje na 24, bo runtime to Node 22.

### Czeka na człowieka lub oryginał

B (realny rzut z piętrem) → C1 (schemat jednokreskowy). C2 (obliczenia) i lista
❓ w `NORMY.md` (symbole IEC 60617, strefy przy ościeżach, wysokości montażu,
liczby gniazd) — po dostępie do oryginałów, jednym przebiegiem.

---

## 4. Jaki model do jakiego zadania

### Jak to działa naprawdę

- **Sesja główna:** `~/.claude/settings.json` ma `"model": "opus"`. Przełącznik
  na czas sesji: `/model`.
- **Subagenty NIE schodzą na tańszy model same z siebie.** Domyślnie
  **dziedziczą model rodzica** — czyli Opusa. Tańszy model bierze się tylko
  wtedy, gdy:
  1. wywołanie podaje go wprost (`Agent(model: "haiku" | "sonnet")`), albo
  2. definicja agenta ma `model:` we frontmatterze.
- **Co jest już ustawione:** `cavecrew-investigator` i `cavecrew-reviewer` mają
  `model: haiku`. `agent-creator` ma `sonnet`. Reszta — dziedziczy.
- **Fast mode (`/fast`)** to Opus z szybszym wyjściem, nie tańszy model.
- Reguła 003 z `~/.claude/CLAUDE.md` mówi to samo od strony kosztu:
  Tier 2 = `haiku`, Tier 3 = `sonnet`, a przy ≤2 plikach — bez subagenta w ogóle.

### Podział na tym projekcie

| Rodzaj zadania | Model | Dlaczego |
|---|---|---|
| Reguły audytu, strefy, normy, dobór zabezpieczeń | **Opus** | Zła reguła = zielony audyt na niebezpiecznej instalacji |
| Geometria i grafy (A1, A3, wykrywanie pomieszczeń, A*) | **Opus** | Ciche tryby awarii, subtelne warunki brzegowe |
| Decyzje architektoniczne, ADR-y, ta roadmapa | **Opus** | Kosztują najwięcej, gdy są złe |
| Sesja przy realnym rzucie (etap B) | **Opus** | Diagnoza blokady w minutę, w kontekście całej domeny |
| Edycja mechaniczna wg gotowej specyfikacji (A2, A4) | **Sonnet** | Wzorzec jest w pliku obok, wystarczy go powtórzyć |
| Kod rysujący po ustalonym formacie (C1, C3) | **Sonnet** | Warstwa widoku, brak reguł domenowych |
| Testy pisane do istniejącej specyfikacji | **Sonnet** | Kształt testu wynika z kodu, który już stoi |
| README, BRIEF, komentarze, tłumaczenia komunikatów | **Sonnet** | Tekst, nie decyzja |
| „Gdzie jest X", „co woła Y", mapa katalogu | **Haiku** (`cavecrew-investigator`) | Wyszukiwanie, zero osądu |
| Przegląd diffa poza rdzeniem domenowym | **Haiku** (`cavecrew-reviewer`) | Wzorce, nie semantyka norm |
| Przegląd diffa w `core/audit.ts`, `core/zones.ts`, `core/circuits.ts` | **Opus** | Tu recenzja musi rozumieć normę, nie tylko kod |

### Praktyczna zasada na sesję

1. Sesja czysto dokumentacyjna albo mechaniczna → `/model sonnet` na start.
   Nic w etapie A2/A4 ani w C3 nie potrzebuje Opusa.
2. Sesja dotykająca `core/audit.ts`, `core/zones.ts`, `core/circuits.ts`,
   `core/rooms.ts` lub `core/routing.ts` → Opus.
3. Szukanie w kodzie zawsze przez `cavecrew-investigator` (Haiku) zamiast
   czytania plików w głównej sesji — tańsze **i** zostawia więcej kontekstu.
4. Nigdy nie wołać subagenta przy ≤2 plikach. Rozgrzanie zimnego kontekstu
   kosztuje więcej niż sama edycja.
