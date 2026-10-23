# Electric Planner — brief produktowy i architektoniczny

**Electric Planner** — aplikacja do projektowania
instalacji elektrycznych w budynkach mieszkalnych: rzut, osprzęt, obwody,
zestawienia, wydruk. Lokalna, bez konta, bez backendu.

Poprzednik i źródło lekcji: `docs/LEKCJE-POPRZEDNIKA.md`.

---

## 1. Po co to istnieje

Inwestor (albo elektryk) przed wykonaniem instalacji musi zdecydować **gdzie i co**
— i policzyć **ile**. Dziś robi to na wydruku rzutu ołówkiem albo w CAD-zie, który
nic nie wie o elektryce. Electric Planner siedzi pomiędzy: rysuje się w nim szybko jak w
edytorze, ale model rozumie łączniki, grupy sterowania, obwody i przewody, więc
potrafi **policzyć, sprawdzić i wydrukować**.

Sprawdzone na własnym domu (184 m², 102 punkty osprzętu, ~550 m kabla) — poprzednia
wersja realnie doprowadziła projekt do wykonania. To nie jest hipoteza.

### Dla kogo

1. **Inwestor prowadzący budowę** — chce rozmieścić gniazdka i wiedzieć, ile kabla kupić. Główny odbiorca.
2. **Elektryk wykonawca** — chce wydruk per kondygnacja i zestawienie materiału.
3. Docelowo (nie MVP): projektant do wstępnego szkicu przed formalnym projektem.

### Czym NIE jest

- Nie zastępuje projektu branżowego ani uprawnionego elektryka. Disclaimer w UI, nie tylko w README.
- Nie jest CAD-em ogólnego przeznaczenia.
- Nie jest programem do wizualizacji wnętrz (od tego jest Homestyler — my tylko importujemy z niego zrzut rzutu jako podkład).

---

## 2. Czego brakowało w poprzedniku (= zakres tego projektu)

| Brak | Konsekwencja | Rozwiązanie tutaj |
|---|---|---|
| **Jedna kondygnacja** | Poddasze/piętro/piwnica niemożliwe | `levels[]` jako oś modelu, od pierwszego commita |
| **Brak pojęcia pomieszczenia** | Audyt zgaduje pokój po najbliższym opisie | Wykrywanie pomieszczeń z grafu ścian (cykle) → realne poligony i powierzchnie |
| **Obwód = tekst** | Zero obliczeń, zero schematu rozdzielnicy | Obwód jako obiekt (zabezpieczenie, RCD, przekrój, punkty) |
| **Ikony = kolorowe kropki** | Wydruk nieczytelny dla elektryka | Symbole wg normy graficznej (do researchu) |
| **UI narastające doraźnie** | Panel właściwości budowany ręcznie w DOM, paleta narzędzi puchnie | Warstwy/kondygnacje + inspektor + paleta poleceń |
| **Jeden plik 2300 linii** | Testy przez wyciąganie funkcji regexem z HTML-a | Moduły, czysty rdzeń domenowy, normalne testy |

---

## 3. Model danych — szkic do zatwierdzenia

Sedno: **wszystko należy do kondygnacji, poza tym co ją przebija.**

```
Project
  meta          { name, address, createdAt, schemaVersion }
  levels[]      Level
  circuits[]    Circuit          // globalne — obwód biegnie przez kondygnacje
  risers[]      Riser            // piony: przebicia stropu, WLZ, komin instalacyjny
  boards[]      Board            // rozdzielnice (przypisane do levelId + pozycji)
  settings      { standardHeights, wallHeightDefault, … }

Level
  id, name          // „Parter", „Poddasze użytkowe", „Piwnica"
  elevation         // rzędna posadzki [m] — 0.0, 2.90, -2.60
  height            // wysokość w świetle
  ceilingType       // strop / skos / wiązary — wpływa na prowadzenie tras
  walls[] openings[] boxes[] luminaires[] furniture[] labels[] underlays[]

Box                 // PUSZKA, nie „urządzenie" — to była pomyłka poprzednika
  id, levelId
  anchor            { wallId, off, side } | { x, y }   // naścienna albo wolnostojąca
  h                 // wysokość montażu
  frame             // ramka: ile modułów, jak ułożonych
  mechanisms[]      Mechanism    // 1..N w jednej puszce
Mechanism
  kind              // gniazdo | łącznik | RTV | LAN | wypust | czujnik …
  variant           // pojedyncze/podwójne, zwykły/schodowy/krzyżowy, IP44 …
  circuitId         // dla odbiorów
  ctrlGroupId       // dla łączników i opraw
  label

Circuit
  id, name, kind    // gniazda | oświetlenie | dedykowany
  protection        // typ i wartość zabezpieczenia
  rcd               // czy za wyłącznikiem różnicowoprądowym
  cable             // przekrój i typ przewodu
  boardId
```

**Dlaczego puszka, a nie urządzenie:** w poprzedniku „gniazdo podwójne" było raz typem
(`g2`), raz dwoma osobnymi punktami 6 cm od siebie, raz jednym punktem z polem
`count`. Trzy reprezentacje tego samego — stąd połowa uwag w audycie. Jedna puszka
z listą mechanizmów usuwa tę klasę błędów u źródła.

**Piony (`risers`)** to jedyny element wiążący kondygnacje: przewód z rozdzielnicy w
piwnicy do gniazda na poddaszu przechodzi przez przebicie w stropie. Bez tego
trasowanie wielokondygnacyjne nie ma sensu, a doklejenie go później oznacza
przepisanie routingu.

### Migracja z poprzednika

Importer czyta zapis v4 (płaski) i wkłada wszystko do `levels[0]`. Konwersje:
`devices[]` → `boxes[]` (grupowanie po odległości < 6 cm w jedną puszkę,
`buttons[]` → `mechanisms[]`), `circuit: "GN-1"` → obiekt `Circuit`, `labels[]`
zostają jako opisy dopóki wykrywanie pomieszczeń ich nie zastąpi.
Importer piszemy **w sesji 2, na realnym pliku**, i weryfikujemy licznikami
(102 urządzenia, 23 lampy, 17 grup) — nie na syntetyku.

---

## 4. Stack — zdecydowany

Kryterium doboru jest nietypowe i świadome: **aplikacja będzie pisana z AI**, więc
wygrywają narzędzia, które modele znają najlepiej i o których jest najwięcej
aktualnej dokumentacji. Egzotyka kosztuje tu więcej niż daje.

| Warstwa | Wybór | Uzasadnienie |
|---|---|---|
| Runtime / menedżer | Node LTS + **pnpm** | Standard, szybki, twarde drzewo zależności. |
| Build | **Vite** | Zero konfiguracji, natychmiastowy HMR. Poprzednik bez builda = brak importów, brak typów, testy przez regex. |
| Język | **TypeScript** (natywny kompilator z linii 7.x) | Model danych bez typów to proszenie się o powtórkę z trzech reprezentacji gniazda podwójnego. Jeśli któreś narzędzie nie nadąża za 7.x — zejdź na 5.x, to nie jest wzgórze do umierania. |
| UI | **React + TypeScript** | Nie Angular — decyzja Lukasza. React ma największy korpus wiedzy u modeli, więc vibe coding idzie najgładziej. |
| Komponenty / styl | **Tailwind CSS v4** + **shadcn/ui** (na Radix) + **lucide-react** | To jest odpowiedź na „lepsze UI/UX": gotowe, dostępne (a11y) prymitywy i spójny dark mode zamiast ręcznego budowania paneli w DOM jak w poprzedniku. shadcn kopiuje komponenty do repo — zostajesz właścicielem kodu, nie zakładnikiem biblioteki. **Stan 2026-10-22:** shadcn/ui i Radix nie zostały wdrożone — panele są na Tailwindzie i `lucide-react`. Dołożyć dopiero, gdy pojawi się prymityw, którego własny kod nie udźwignie (dialog z pułapką fokusu, combobox). |
| Stan | **Zustand** (+ **Immer** przy zagnieżdżonych zmianach) | Prosty store poza drzewem Reacta — canvas i panele czytają to samo źródło. Undo zostaje jak w poprzedniku: snapshot JSON całego dokumentu, bo działa i jest nudne. |
| Rzut 2D | **Canvas 2D**, imperatywnie, w jednym komponencie | Sprawdzone w poprzedniku: wydajne przy 300+ punktach z podkładem, pełna kontrola nad symbolami. React rysuje ramę wokół płótna, nie płótno. Gdyby trafienia/przeciąganie zaczęły boleć — `react-konva` jako plan B. |
| Walidacja i format pliku | **Zod** | Schemat pliku projektu w jednym miejscu, walidacja przy wczytaniu i wersjonowane migracje. Poprzednik migrował „w locie" w trzech miejscach naraz. |
| Zapis | File System Access API + **idb-keyval** | Jak w poprzedniku (uchwyt do pliku przeżywa restart), ale podkłady jako blob w IndexedDB — ścieżka do pliku u obcego użytkownika nie zadziała. |
| Testy | **Vitest** | Rdzeń domenowy pokryty tak jak `routing.test.mjs` (66 asercji) — dyscyplina zostaje, hack z regexem znika. |
| Lint + format | **Biome** | Jedno narzędzie zamiast ESLint + Prettier, natychmiastowe. |
| 3D | **three.js** + **@react-three/fiber**, **później** | Kod z poprzednika przenosi się prawie bez zmian. Nie w MVP. |
| Hosting | statyczny (Cloudflare Pages) | Zero backendu, zero kont, zero RODO. To jest przewaga, nie oszczędność. |

**Rdzeń domenowy** (geometria, pomieszczenia, obwody, trasowanie, audyt) to osobny
katalog czystego TS: **zero React, zero DOM, zero canvasu**. Jedyna warstwa, która
naprawdę wymaga ochrony — reszta jest wymienna.

**Wersje:** przed instalacją sprawdź aktualne w rejestrze albo w dokumentacji
(patrz zasada 5 w `CLAUDE.md`). Ekosystem rusza się szybciej, niż starzeje się ten
plik — nie przepisuj tu numerów.

### Dlaczego nie silnik gier (Unreal / Godot)

Pytanie padło, więc żeby nie wracało: Unreal nie ma eksportu do przeglądarki.
Zostaje albo aplikacja do pobrania na Windows, albo Pixel Streaming, czyli
renderowanie na serwerze z GPU per użytkownik — co kasuje trzy filary tego
projektu naraz: darmowy hosting, brak backendu i prywatność danych. Do tego praca
w Unrealu to C++ i Blueprinty, a Blueprinty są binarne — AI ich nie edytuje.

Jeśli kiedyś pojawi się potrzeba fotorealistycznego spaceru, właściwa droga to
**eksport modelu do glTF i otwarcie go w Twinmotion / Unrealu jako osobne
narzędzie prezentacyjne** — nie przepisywanie planera na silnik gier. Wartość
spaceru 3D w poprzedniku brała się z czytelności (HUD, opis pod celownikiem), nie z
grafiki.

**Twarda zasada:** brak backendu i brak telemetrii. Projekt domu to dane wrażliwe
(adres, rozkład pomieszczeń). Wszystko zostaje na dysku użytkownika.

---

## 5. Research do zrobienia PRZED kodem symboli

Lekcja z poprzednika ([[domain-research-first]]): trzy nieudane iteracje rzutu, bo
zabrakło wiedzy o czytaniu rysunku technicznego. Nie powtarzamy.

1. **Symbole graficzne instalacji elektrycznych** — obowiązująca norma i wygląd symboli: gniazdo pojedyncze/podwójne/z uziemieniem, łącznik jedno-/dwubiegunowy/schodowy/krzyżowy, oprawa, puszka, rozdzielnica, przewód w tynku/pod tynkiem/w podłodze. Do zweryfikowania numer normy i kształty — **nie zgadywać z pamięci**.
2. **Konwencje rysunku instalacji** — jak oznacza się liczbę żył i przekrój na trasie, jak numeruje obwody, jak rysuje się schemat jednokreskowy rozdzielnicy.
3. **Wymagania normowe do walidacji** — minimalna liczba gniazd/punktów na pomieszczenie, strefy w łazience, obowiązek RCD, dopuszczalna liczba punktów na obwodzie. To zasili audyt twardymi regułami zamiast heurystyk.
4. **Wysokości montażu** — potwierdzić zakresy; w poprzedniku przyjęliśmy 1.20 m dla łączników, przyłóżkowe 0.60 m.

Wynik researchu → `docs/NORMY.md` z odwołaniami do źródeł. Każde odwołanie z linkiem, żadnego „z pamięci".

---

## 6. Zakres MVP — ZAMKNIĘTY 2026-08-27

Kryterium było: da się zaprojektować dom parterowy z poddaszem użytkowym i oddać
elektrykowi wydruk, z którego zrobi instalację. Wszystkie dziesięć punktów jest
zrobionych.

| # | Zakres | Gdzie mieszka |
|---|---|---|
| 1 | Kondygnacje, rzędne, kopiowanie ścian, kalka | `store.ts`, `App.tsx` |
| 2 | Ściany, otwory, wykrywanie pomieszczeń | `core/rooms.ts`, `core/openings.ts` |
| 3 | Podkład + kalibracja (2 punkty, auto z wymiarów) | `core/underlay.ts`, `app/underlays.ts` |
| 4 | Puszki, mechanizmy, symbole PN-EN 60617-11 | `core/boxes.ts`, `app/symbols.ts` |
| 5 | Grupy sterowania | `core/circuits.ts`, `core/routing.ts` |
| 6 | Obwody, rozdzielnica, piony, bilans faz | `core/circuits.ts` |
| 7 | Trasowanie A* i metraż (z pionami) | `core/routing.ts` |
| 8 | Audyt na realnych pomieszczeniach | `core/audit.ts`, `core/zones.ts` |
| 9 | Eksport: wydruk, CSV zestawienia, CSV rozdzielnicy | `app/export.ts`, `core/inventory.ts` |
| 10 | Import z poprzednika (v4) | `core/legacy-import.ts` |

---

## 6a. Droga do produktu (po MVP)

MVP kończy się na „da się". Produkt zaczyna się tam, gdzie da się **zaufać**
temu, co aplikacja pokazuje, i **oddać to komuś innemu**. Kolejność jest wg
kosztu pomyłki, nie wg wygody pisania.

**Stan 2026-08-29:** P1–P7 przerobione, repo wypchnięte jako prywatne. Plan
na dalej: `docs/ROADMAP.md` (dług ponytail → drugi test na realnym rzucie →
rzeczy dotąd poza produktem, z doborem modelu do zadania). Otwarte
zostają dwie rzeczy, obie poza kodem: weryfikacja wymiarów stref w ORYGINALE
PN-HD 60364-7-701 (norma płatna — drogi dostępu w `docs/OGRANICZENIA.md` §1)
i przełączenie repo na publiczne (§8). Lista niżej jest zrobiona — opisy
zostają jako zapis decyzji.

### P1 — Bezpieczeństwo: audyt bez dziur ✅ (poza weryfikacją norm u źródła)

Reguła, której nie ma, to reguła, której użytkownik nie sprawdzi ręcznie.

- Reguły 400 V: obwód trójfazowy zmieszany z jednofazowymi odbiornikami,
  obwód 400 V wielopunktowy.
- Topologia grup sterowania (`ctrlTopoWarn`): dwa punkty = dwa schodowe,
  trzy = dwa schodowe + krzyżowy. Pomyłka kosztuje przekucie ściany.
- Duplikaty osprzętu i kolizje: ten sam punkt dwa razy, puszki naprzeciw siebie
  w ścianie < 20 cm (zderzą się w środku), osprzęt nad otworem.
- Weryfikacja stref PN-HD 60364-7-701 u ŹRÓDŁA (`docs/NORMY.md` §4.1 — dziś dwa
  założenia własne i wymiary ze źródeł wtórnych).

**Gotowe, gdy:** każda reguła z `audit()` poprzednika ma odpowiednik albo
świadomy wpis „nie przenosimy, bo…", a `docs/NORMY.md` nie ma pozycji ❓.

Zrobione: 36 reguł audytu (wszystkie z poprzednika plus „obwód 400 V na jednej
fazie", którego on nie łapał). `NORMY.md` nie ma już ❓ — pozycje niepewne są
🟡 i wypisane w `docs/OGRANICZENIA.md`. Po drodze wyszły dwa błędy własne:
`off` otworu liczony raz jako środek, raz jako krawędź, oraz próg sklejania
ramki w imporcie rozbijający ramki wielomodułowe.

### P2 — Dokument, który da się oddać wykonawcy ✅

Dziś wydruk jest poglądowy. Elektryk potrzebuje dokumentu z metryką.

- `boardCfg`: obiekt, adres, inwestor, wykonawca, WLZ, zabezpieczenie
  przedlicznikowe, współczynnik jednoczesności (bez niego CSV nie ma
  „mocy obliczonej").
- Numer obwodu (`nr`) — kolejność na wydruku, nie kolejność klikania.
- RCD jako obiekt (`RCD1`/`RCD2`), nie `boolean` — dziś nie da się powiedzieć,
  które obwody wiszą na tej samej różnicówce.
- Zapas kabla (1,15) i zaokrąglenie do kręgu 50 m w zestawieniu materiałów.
- Eksport rzutu do PNG i DXF (DXF dziś tylko czytamy).

**Gotowe, gdy:** wydruk i CSV mają metrykę, numerację i zapas, a zestawienie
materiałów da się zanieść do hurtowni bez ręcznego przeliczania. — Zrobione
w schemacie v4 (ADR 0009) plus eksport DXF i PNG rzutu.

### P3 — Narzędzia, które skracają rysowanie ✅

- Miarka ✅, zaznaczenie ramką z edycją zbiorczą ✅ (wysokość, obwód, grupa,
  kasowanie hurtem).
- Automaty porządkujące ✅ (`core/tidy.ts`): wysokości łączników, wyrównanie
  ramek, uzupełnienie obwodu w ramce, numeracja obwodów.
- Ściągawka skrótów w aplikacji (klawisz `?`) ✅, kopiuj/wklej osprzętu
  (`Ctrl/Cmd + C` / `V`) ✅ — kopia na tej samej kondygnacji siada 30 cm obok,
  na innej trafia w to samo miejsce świata (puszka bez swojej ściany staje się
  wolnostojąca).

### P4 — Zaufanie do danych ✅

Zero backendu znaczy, że utrata pliku jest ostateczna.

- Autozapis do IndexedDB + historia dziesięciu migawek ✅ (ADR 0010).
- Czytelny komunikat przy pliku z NOWSZEJ wersji schematu ✅.
- Odzysk po awarii karty ✅ — stan wraca sam przy starcie.

### P5 — Skala i wydajność ✅ (zmierzone, nie zgadnięte)

**Zmierzone 2026-08-27** na realnym rzucie z poprzednika (102 puszki, 47 opraw,
25 ścian, jedna kondygnacja):

| Operacja | Czas |
|---|---|
| `routeLevel` (trasowanie A* kondygnacji) | 12 ms |
| `projectCircuitLengths` (wszystkie kondygnacje) | 11 ms |
| `auditLevel` (wszystkie reguły) | 2,5 ms |
| `detectRooms` | 0,2 ms |

Sztuczne zwielokrotnienie puszek: 102 → 27 ms, 306 → 35 ms, 510 → 35 ms.
Skalowanie nie jest problemem przy realnych wielkościach — **web worker byłby
optymalizacją bez dowodu.** Zrobione zamiast tego: pamięć podręczna wyniku
`projectCircuitLengths` per wersja dokumentu (`WeakMap`), bo panel liczył trasy
całego projektu raz na każdy rozwinięty obwód.

**Podkład PDF zmierzony 2026-08-28** na syntetycznym rzucie A0 (2384 × 3370 pt,
rasteryzacja 150 DPI):

| Rysunek | Całość `importPdf` | Najdłuższe zadanie wątku głównego |
|---|---|---|
| 20 tys. odcinków | 1,5 s | 164 ms |
| 100 tys. odcinków | 2,8 s | 96 ms |

Karta się nie zamraża — pdf.js parsuje w workerze, a rasteryzacja idzie
kawałkami. Problemem była cisza w interfejsie przez te trzy sekundy: przycisk
nic nie pokazywał, więc naturalnym odruchem jest kliknąć drugi raz. Zrobione:
stan „Wczytywanie podkładu…" i zablokowane przyciski na czas importu.
Pomiar syntetyczny — prawdziwe rzuty architekta nie trafiają do repo, więc
ciężar dobrany z zapasem (A0 to największy używany format).

Zostaje do zrobienia, gdy pojawi się dowód:
- ponowny pomiar po dołożeniu kondygnacji z prawdziwym poddaszem.

### P6 — Oddanie ludziom ✅ (repo prywatne; upublicznienie to decyzja Lukasza)

**Język: polski, świadomie.** Interfejs, komunikaty audytu i dokumentacja
zostają po polsku. Powód nie jest wygodą, tylko uczciwością: reguły opierają
się na polskich wydaniach norm (PN-HD, PN-EN, N SEP-E-002), na sieci 230/400 V
TN-S i na polskich konwencjach — oznaczeniach kabli (`YDYżo`), prefiksach
obwodów (`GN`/`OŚ`), wysokościach montażu. Same strefy łazienkowe są
europejskie (HD 60364-7-701 to dokument CENELEC), ale limity gniazd na obwodzie
czy dobór przekrojów już nie. Angielski interfejs bez przepisania reguł pod
inny kraj dawałby zielony audyt komuś, kogo przepisy mówią co innego —
w Wielkiej Brytanii obwód gniazd to ring final circuit z bezpiecznikiem
we wtyczce, w USA 120 V i NEC.

Kolejne języki mają sens dopiero razem z zestawem reguł dla danego kraju.
Do tego czasu jeden język to mniej miejsc, w których liczba może skłamać.

- README pod stan produktowy ✅, licencja ✅, `docs/OGRANICZENIA.md` ✅,
  zrzuty ekranu w README ✅.
- Repo na GitHubie (`lparfieniuk/electric-planner`), **prywatne**, wypchnięte
  2026-08-29. Historia sprawdzona: żaden commit nie zawierał rzutu architekta
  ani zdjęcia budowy — jedyne obrazy to zrzuty demo.
- Zostaje sama zmiana widoczności na publiczną wg §8 — decyzja Lukasza, nie
  zadanie techniczne.

### P7 — Ergonomia po teście na realnym rzucie (2026-08-28) ✅

Test polegał na zaprojektowaniu instalacji parteru domu 185 m² z rzutu
architekta (PDF jako podkład, 14 pomieszczeń, 51 puszek, 17 opraw, 9 obwodów,
865,6 m tras). Cztery blokady naprawiono od razu (commity `6406862`, `c9cc978`:
Shift na ścianie przesuwał ścianę zamiast otwierać ramkę; `pick()` brał pierwszy
element zamiast najbliższego; „Dopasuj" nie działało bez ścian; nic nie kończyło
zaznaczenia zbiorczego). Poniższe zostają — każde ma miejsce w kodzie, objaw
i propozycję.

**1. Edycja zbiorcza wrzuca oprawy na obwód gniazdowy** — `store.ts:629`
(`setMultiCircuit`). Ramka obejmuje gniazda, łączniki i oprawy; łączniki są
wyłączone z przypisania obwodu, oprawy nie. Zaznaczenie pokoju i wybranie
`GN-2` przenosi na obwód gniazd także sufitówki.
*Objaw w teście:* nie da się ramką zrobić „gniazda na GN, światło na OŚ" —
zostaje klikanie po jednym.
*Zrobione:* o przydziale decyduje RODZAJ wybranego obwodu (`circuitTakes`,
`circuits.ts`) — oświetleniowy bierze wypusty i oprawy, gniazdowy resztę,
dedykowany wszystko, łącznik nigdy. Żadnego filtru w panelu: ta sama ramka
i dwa wybory z listy dają „gniazda na GN, światło na OŚ".

**2. Zmiana rodzaju obwodu nie zmienia zabezpieczenia ani przekroju** —
`CircuitsPanel.tsx` (select „Rodzaj obwodu" → `updateCircuit({ kind })`).
`CIRCUIT_DEFAULTS` (`circuits.ts:12`) działa tylko przy tworzeniu.
*Objaw w teście:* obwody oświetleniowe zrobione z gniazdowych zostały z B16
i 2,5 mm² zamiast B10 i 1,5 mm² — i tak trafiły do CSV rozdzielnicy.
*Zrobione:* `retuneCircuitKind` (`circuits.ts`) podmienia `protection`
i `cableMm2`, ale tylko gdy miały wartość domyślną starego rodzaju — ręcznie
wpisane B25 zostaje B25.

**3. Nowy obwód potrafi dostać nazwę już zajętą** — `nextCircuitName`
(`circuits.ts:22`). Numer czyta się regexem `/-(\d+)$/` z KOŃCA nazwy, więc
nazwa opisowa („GN-1 pokoje") nie jest widziana jako numer 1 i kolejny obwód
znów dostaje „GN-1".
*Objaw w teście:* dwie pozycje „GN-1" w tabeli rozdzielnicy — na wydruku dla
wykonawcy to dwa różne obwody o tej samej nazwie.
*Zrobione:* numer czytany z dowolnego miejsca nazwy (`/-(\d+)/`) plus pas
i szelki — pętla omija nazwę, która i tak jest już zajęta.

**4. Nie widać, po której stronie ściany wyląduje osprzęt** — `Canvas.tsx`
(`place()` → `anchorOnWall`). Strona wynika ze znaku rzutu kliknięcia na
normalną i decyduje o przynależności do pomieszczenia, a więc o obwodzie,
grupie i regułach stref.
*Objaw w teście:* pięć łączników wpadło do pomieszczenia obok (0/11 miał dwa,
0/12 żaden) — wyszło dopiero z audytu „światło bez łącznika".
*Zrobione:* podgląd kursora podpisuje się nazwą pomieszczenia, po którego
stronie puszka usiądzie („Salon"), a poza obrysem — żółtym „poza
pomieszczeniem". Klawisza do odwracania strony nie ma: ruch myszy o piksel
przez lico ściany przełącza podpis i to wystarcza.

**5. `prompt()` i `alert()` w krytycznych miejscach** — `Canvas.tsx:904`
(nazwa pomieszczenia), `Canvas.tsx:976` (kalibracja), `App.tsx:266` (wynik
auto-kalibracji). Modalne okno przeglądarki blokuje kartę, nie da się go
skopiować ani cofnąć, a w automatyzacji zatrzymuje wszystko.
*Zrobione:* `src/app/Notices.tsx` — pasek komunikatu i okienko pytania nad
rzutem (`notify` / `askText` w store). W kodzie nie ma już ani jednego
`alert()` ani `prompt()`; wszystkie osiem komunikatów (import, kopie, podkład)
idzie przez pasek.

**Promień trafienia** zostaje 10 px (przy oddaleniu widoku ~0,25 m w świecie).
Klik dalej niż to nadal stawia puszkę wolnostojącą — ale teraz widać to przed
kliknięciem: podgląd pokazuje „poza pomieszczeniem" na żółto.

**Poza produktem (świadomie):** 3D, schemat jednokreskowy, obliczenia do
projektu branżowego, współdzielenie i konta, mobile. Spadki napięcia zostają
szacunkiem z zapasem — czerwoną lampką, nie obliczeniem (`docs/NORMY.md` §8.3).

---

## 6b. P8 — z przejścia aplikacji w przeglądarce (2026-09-01)

Pierwsze przejście „jak użytkownik" przez zbudowaną aplikację: rysowanie z
wpisanych długości, dwie kondygnacje, piony, obwód, RCD, audyt, oba CSV, wydruk,
zapis/odczyt, import DXF. Protokół i tanie sposoby powtórzenia:
`docs/SCIEZKI-KRYTYCZNE.md`.

**Naprawione od razu (blokady):**

1. **Trzy przyciski eksportu były nieklikalne.** `App.tsx:712` — rząd pięciu
   przycisków (`flex gap-1`, bez `flex-wrap`) miał 513 px treści na 200 px
   panelu. „PNG rzutu", „DXF rzutu" i „Drukuj kondygnację" wyjeżdżały poza panel
   na płótno, gdzie `elementFromPoint` zwracał `CANVAS` — klik w ich miejsce
   **stawiał puszkę na rzucie** zamiast drukować. Wydruku nie dało się uruchomić
   w ogóle. *Naprawa:* `flex-wrap` na pięciu rzędach przycisków panelu.
2. **CSV rozdzielnicy przesunięty o kolumnę.** `inventory.ts:158` — nagłówek miał
   11 nazw, wiersz 12 wartości (brakowało „Nazwy"). W arkuszu wykonawcy przekrój
   siedział pod „Metrami", metry pod „Do najdalszego", ΔU pod „Punktami". Plik
   wyglądał poprawnie. *Naprawa:* kolumna „Nazwa" + test parzystości nagłówka
   z wierszem — żaden test dotąd ich nie porównywał.
3. **Średnik w treści ostrzeżenia rozbijał wiersz.** `inventory.ts:203` — stały
   tekst „…w źródle; wskaźnik…" szedł do pliku z pominięciem `esc()`, więc
   ostrzeżenie o zgadniętym wzorze symetrii urywało się w połowie zdania.
4. **Dwa separatory dziesiętne w jednym pliku.** `inventory.ts:129` — zestawienie
   pisało metry jako „49.2", a dwie linijki niżej „1,15×". Polski Excel czyta
   „49.2" jako tekst i metry przestają się sumować.

**Zamknięte 2026-09-01 (druga tura, bez rzutu pod ręką):** 5–14, plus dołożone
tego samego dnia 15 i 16 z rzutów pobranych z sieci. Opisy niżej z dopiskiem
„*Zrobione:*". **Lista P8 jest zamknięta w całości.**

**Na listę (uciążliwości, nie blokady):**

5. **Puszka poza budynkiem wchodzi do metrażu bez słowa.** `core/routing.ts`
   (`buildGrid` z obrysu ścian, `astar` przycina współrzędne do siatki) — puszka
   postawiona omyłkowym klikiem 18 m od budynku dostała trasę 16,2 m przy 31,0 m
   całości. Ponad połowa zestawienia kabli z jednego przypadkowego kliknięcia,
   a audyt mówi tylko informacyjne „1 mechanizm bez obwodu". *Propozycja:* reguła
   audytu „punkt poza obrysem kondygnacji" na wzór `danglingWallEnds`.
   *Zrobione:* reguła `punkt poza obrysem kondygnacji` w `core/audit.ts` (6c).
   Próg to nie nowa stała, tylko `GRID_MARGIN` wyeksportowany z `routing.ts` —
   dokładnie granica, za którą `cellIdx` przycina współrzędne, czyli miejsce,
   w którym metraż przestaje być prawdziwy.
6. **Nowy pion przebija tylko bieżącą kondygnację.** Inspektor pionu — pion
   jednokondygnacyjny nie robi nic, a trasowanie po cichu spada na trasę
   zastępczą po bieżącym poziomie. *Propozycja:* domyślnie zaznaczyć kondygnację
   niżej (albo tę z rozdzielnicą), skoro pion bez drugiej kondygnacji nie ma
   sensu. *Zrobione:* `riserPartnerLevel` w `core/project.ts` — nowy pion łączy
   się z kondygnacją rozdzielnicy, a gdy rozdzielnica jest tutaj, z sąsiednią
   niżej (w ostateczności wyżej). Jedyna kondygnacja w dokumencie zostawia pion
   pojedynczy, bo nie ma z czym go łączyć.
7. **Klik w uwagę audytu zamyka cały panel.** `AuditPanel.tsx` — przejście 26
   uwag to 26 otwarć audytu. *Propozycja:* zostawić panel otwarty, zaznaczać
   uwagę na liście. *Zrobione:* audyt przestał być modalem — jest panelem przy
   prawej krawędzi bez przyciemnienia, więc klik w uwagę lokalizuje ją na rzucie
   i **nie zamyka listy**; klikana uwaga podświetla się na liście, Escape zamyka.
   Modal był tu przyczyną, nie `setOpen(false)`: okno na środku i tak zasłaniało
   rzut, o który chodzi.
8. **Cztery identyczne wiersze „pomieszczenie bez nazwy".** Ta sama treść, brak
   rozróżnienia, na realnym rzucie było ich 14. *Propozycja:* dopisać do uwagi
   powierzchnię i współrzędne środka — coś, co odróżnia wiersz od sąsiada.
   *Zrobione:* `roomTitle` w `core/audit.ts` — nazwa albo
   „pomieszczenie bez nazwy @ 3,2 ; 4,1 m". Punkt to `room.center`, czyli
   dokładnie tam, gdzie stoi podpis na rzucie. Powierzchni w tytule NIE ma
   celowo: wydruk (poz. 11) dopisuje ją każdemu pomieszczeniu, więc wychodziłaby
   dwa razy.
9. **„Kopiuj ściany z dołu" aktywne na najniższej kondygnacji.** `App.tsx` —
   przycisk klika się i nie robi nic, bez komunikatu. *Propozycja:* `disabled`
   + `title` z powodem. *Zrobione:* dokładnie to (`levelBelow` w `App.tsx`).
10. **Podpis pokoju z wyspą zderza się z wymiarem wyspy.** `core/rooms.ts`
    (`labelPoint`) — po A6 podpis 5,30 m² ląduje tuż przy wyspie, dokładnie tam,
    gdzie rysuje się jej „1000 mm". Liczba jest poprawna, ale nieczytelna.
    *Propozycja:* odsuwać podpis od krawędzi wyspy o wysokość tekstu.
    *Zrobione:* `LABEL_CLEARANCE = 0,35 m` w `labelPoint` — szukanie punktu
    z odstępem od LICA wyspy, nie tylko poza jej wnętrzem. Wartość jest
    oszacowaniem z wysokości napisu na rzucie, nie wymiarem z normy, więc przy
    ciasnym pasku wokół wyspy zostaje drugie podejście bez marginesu: podpis
    przy licu jest gorszy niż z odstępem, ale wciąż lepszy niż NA wyspie.
11. **Wydruk listuje pomieszczenia bez nazw.** `export.ts:96` — cztery pozycje
    „6,30 m²" jedna pod drugą. Ten sam problem co w audycie, w dokumencie, który
    dostaje wykonawca. *Zrobione:* ta sama `roomTitle` co w poz. 8 — jedna
    funkcja, dwa wywołania, bo to jedna usterka w dwóch wyjściach.
12. **Wiersz obwodu i różnicówki wystaje poza panel o 46 px.** `App.tsx` — rzędy
    z polami formularza (`Obwody`, `Różnicówki`) mają 246 px treści na 200 px
    miejsca, przez co ikona kosza siedzi dokładnie na krawędzi panelu. Nie
    naprawione razem z rzędami przycisków, bo to układ formularza, nie brakujący
    `flex-wrap` — wymaga decyzji, co zwęzić. *Sprawdzenie:* jednolinijkowiec
    z `docs/SCIEZKI-KRYTYCZNE.md` §2. *Zrobione:* zmierzone w przeglądarce —
    jedynym elementem, który faktycznie wyjeżdżał, był **wiersz różnicówki**
    (245 px na 213 px); rzędy obwodów mieściły się, a panel „Obwody" i cały
    `aside` pokazywały przepełnienie odziedziczone po nim. Decyzja: `flex-wrap`
    + `min-w-0` na nazwie, zamiast zwężania pól — zawinięcie kosza do drugiej
    linii kosztuje 20 px wysokości, a skrócenie pola nazwy do „RCD-…" kosztuje
    informację. Po zmianie jednolinijkowiec z §2 zwraca pusto.
13. **Osierocone podkłady w IndexedDB.** Po sesjach zostały klucze `img_*` bez
    odpowiadającego im podkładu w dokumencie. *Propozycja:* sprzątanie przy
    starcie albo licznik zajętości w panelu. *Zrobione:* przycisk „Sprzątnij
    nieużywane podkłady (N)" w panelu Podkład (`orphanBlobKeys` /
    `purgeBlobKeys`). **Nie** przy starcie i nie przy usuwaniu podkładu:
    usunięcie celowo zostawia dane, żeby cofnięcie miało co przywrócić, a klucz
    osierocony w tym dokumencie może należeć do innego projektu w tej samej
    przeglądarce. Kasowanie rysunku jest nieodwracalne, więc zostaje świadomym
    kliknięciem.

15. **Nagłówek DXF potrafi kłamać o jednostce — i import mu wierzył.**
    `core/dxf.ts` (`parseDxf`). Znalezione 2026-09-01 na **pierwszym cudzym
    pliku pobranym z sieci** (`floor-plan-apartment.dxf`,
    [dwgvieweronline.com/samples](https://dwgvieweronline.com/samples)):
    rysunek jest w metrach (mieszkanie 13,07 × 10,07), a `$INSUNITS` deklaruje
    4, czyli milimetry. Import brał deklarację bez sprawdzenia, więc podkład
    wchodził jako **13 × 10 mm** — na rzucie nie widać nic i wygląda to na pusty
    plik, nie na złą skalę.
    *Dlaczego A5 tego nie złapało:* A5 dołożyło zgadywanie **tylko dla plików
    bez nagłówka**. Nagłówek obecny = koniec dyskusji. Wpis A5 mówił „boli
    prawie nigdy, bo cm i cale w rzutach nie występują" — i to nadal prawda,
    tylko problemem okazała się inna rzecz: nie egzotyczna jednostka, ale
    **zwykła jednostka wpisana nieprawdziwie**.
    *Zrobione:* deklaracja z nagłówka jest teraz **weryfikowana rozmiarem**
    (`PLAUSIBLE_EXTENT`, ten sam co przy zgadywaniu). Gdy przy niej rysunek nie
    ma rozmiaru budynku, a zgadywanie samo trafia w budynek — wygrywa rozmiar,
    `unitSource` dostaje wartość `header-implausible`, a użytkownik komunikat
    „Nagłówek pliku deklaruje milimetry, ale przy tej jednostce rysunek nie ma
    rozmiaru budynku. Przyjęto metry z rozmiaru rysunku." Gdy zgadywanie też nie
    trafia (rysunek detalu), deklaracja zostaje — nie ma jej czym zastąpić.
    *Co ta zmiana kosztuje (świadomie):* rysunek **detalu** o boku ok. 1,5 m,
    poprawnie zadeklarowany w milimetrach, zostanie odczytany jako centymetry
    (15 m) — bo 1,5 m nie mieści się w `PLAUSIBLE_EXTENT`, a 15 m tak. Wcześniej
    wchodził w dobrej skali. Uznane za opłacalne: podkładem rzutu bywa rzut, nie
    detal, a zamiana jest **głośna** (komunikat) i odkręcalna suwakiem skali,
    podczas gdy stary błąd był cichy i dawał pusty ekran. Gdyby detale okazały
    się realnym przypadkiem — próg trzeba oprzeć na czymś innym niż sam rozmiar.
    *Wniosek szerszy niż ta poprawka:* **żaden test na własnym pliku tego nie
    znajdzie.** Wszystkie dotychczasowe DXF-y w testach pisaliśmy sami, więc
    nagłówek zawsze zgadzał się z treścią. Pierwszy plik z zewnątrz wywrócił to
    w minutę.

16. **Import DXF gubił opisy pomieszczeń — a od nich zależą reguły audytu.**
    `core/dxf.ts`. Znalezione 2026-09-01 przy masowym przepuszczeniu 14 cudzych
    DXF-ów przez parser. Rzut architekta trzyma nazwy pomieszczeń w encjach
    `TEXT`/`MTEXT` (w pobranym pliku: `KITCHEN`, `BATH`, `BEDROOM 1`… na
    warstwie `A-ANNO`). Import brał **tylko polilinie**, więc opisy nie wchodziły
    ani do modelu, ani nawet na podkład jako grafika — po imporcie rzut był niemy.
    *Dlaczego to nie kosmetyka:* `roomName` czyta nazwę z etykiety leżącej
    w poligonie, a na nazwie stoją reguły `WET` (strefy łazienkowe) i `OUTDOOR`
    (taras/garaż pomijane). Bez etykiet audyt **milczy** o łazience — ta sama
    klasa co A1: cicha utrata reguły wyglądająca na zielony audyt. Stąd też brały
    się 24 wiersze „pomieszczenie bez nazwy" z poz. 8: nie było skąd wziąć nazw
    poza ręcznym wpisaniem każdej.
    *Zrobione:* `DxfDrawing.texts` + przeniesienie opisów do `level.labels` przy
    imporcie, jedną operacją z podkładem (jedno cofnięcie — inaczej cofnięty
    podkład zostawiał etykiety). Łańcuchy wymiarowe odsiane: opis złożony
    z samych liczb („12000", „2,60 m") nie jest nazwą pomieszczenia. Import mówi,
    ile opisów przeniósł, bo to zmiana reguł audytu, nie kosmetyka.
    *Czego to NIE robi:* nie tłumaczy. `BATH` z angielskiego rzutu nie odpali
    reguły `WET`, bo jej regex jest polski (`[łl]az|pralni|wc`). Rozszerzanie go
    o obce języki to zgadywanie — nazwę i tak trzeba przejrzeć, komunikat o tym
    mówi wprost.

**Sprawdzone przy okazji i działa** (żeby nie testować drugi raz): bloki
`BLOCK`/`INSERT` z przesunięciem, skalą i obrotem rozwijają się poprawnie —
istotne, bo drzwi i okna na rzucie architekta to prawie zawsze bloki. `SPLINE`,
`ELLIPSE`, `ARC`, `POLYLINE`, `LWPOLYLINE`, `CIRCLE` dają polilinie. Plik
z samymi definicjami bloków, bez ani jednego `INSERT`, daje zero linii i jest
odrzucany — poprawnie, bo niewstawiony blok nie jest widoczny także w CAD-zie.

### P9 — z publicznej dokumentacji projektowej PDF (2026-09-01)

Pięć projektów budowlanych branży elektrycznej z BIP-ów (10–101 stron,
`docs/OGRANICZENIA.md` nie ma tu nic do rzeczy — to dokumenty publiczne).
Ścieżka PDF była dotąd testowana wyłącznie na własnych plikach.

17. **Import brał zawsze pierwszą stronę — czyli stronę tytułową.** ✅
    W pięciu projektach rzuty leżały na stronach **3, 5, 31, 35 i 37**; strona 1
    była za każdym razem kartą tytułową („PROJEKT BUDOWLANY"). Podkładem stawał
    się napis. Cała klasa realnych plików była nieużywalna, a testy tego nie
    widziały, bo własne PDF-y do testów mają jedną stronę.
    *Zrobione:* `importPdf(file, page)` + pole „s." obok przycisku PDF; komunikat
    mówi, którą stronę wczytano i z ilu.

18. **Autokalibracja dawała PEWNY, fałszywy wynik.** ✅ `core/underlay.ts`.
    Na stronie „Instalacja elektryczna — rzut parteru" (arkusz 2636 pt)
    `estimateCmPerPt` zebrał komplet zgodnych głosów z **numerów obwodów**
    i zwrócił 12,02 cm/pt — czyli arkusz szerokości **316 m**. Użytkownik
    dostawał komunikat „Podkład skalibrowany automatycznie", który brzmi jak
    sukces, i podkład 300× za duży. To dokładnie ta klasa błędu, którą projekt
    zwalcza: ciche zgadywanie wyglądające na wynik.
    *Zrobione:* trzecie sito — arkusz po przeliczeniu musi mieć rozmiar rysunku
    budowlanego (2–300 m). Ten sam próg i ta sama zasada co przy jednostkach DXF
    (poz. 15): **deklaracja jest metadaną, rozmiar jest faktem.**

19. **Skala podkładu PDF była 2,08× za duża.** ✅ `app/underlays.ts`.
    `scaleFromCmPerPt(cmPerPt, canvas.width, viewport.width)` dostawało jako
    „szerokość w punktach PDF" wartość `viewport` liczonego przy `scale =
    150/72`, czyli **szerokość w pikselach rastra**. `pxPerPt` wychodziło ≈ 1
    zamiast 2,083. Komentarz nad linią twierdził, że to punkty — i był
    nieprawdziwy. Test `scaleFromCmPerPt` przechodził, bo sprawdzał funkcję,
    a błąd był w wywołaniu.
    *Zrobione:* osobne `pageWidthPt = pdfPage.getViewport({ scale: 1 }).width`.
    Sprawdzone na rzucie szpitala (1:100, arkusz 1927 pt): skala 0,0118 m/px daje
    arkusz 47,4 m — przed poprawką wychodziło 98,8 m.

20. **Dwa komunikaty pod rząd — użytkownik widział tylko drugi.** ✅
    `notify` trzyma jeden komunikat (`store.ts`), więc drugie wywołanie
    nadpisuje pierwsze. Dotyczyło też importu DXF z tego samego dnia (poz. 16),
    gdzie komunikat o jednostce ginął pod komunikatem o etykietach.
    *Zrobione:* import składa wszystko w jedną wiadomość. Kolejka komunikatów
    po imporcie byłaby oknem dialogowym w przebraniu.

**Sprawdzone i działa:** autokalibracja z podpisów wymiarowych **działa na
prawdziwym rzucie architektonicznym** (szpital, 1:100, 83 etykiety wymiarowe →
2,46 cm/pt). Nie działa na rzutach branżowych — i **nie może**, bo wymiarowanie
jest na rzucie architektonicznym, a instalacyjny go nie powtarza. Dlatego brak
kalibracji nie jest już cichy: komunikat mówi, że rysunki instalacyjne zwykle
nie mają wymiarów, i że włączono narzędzie Kalibracja.

### Rzuty do testowania — skąd brać

Repo ich nie trzyma (`CLAUDE.md` §9). Do testów importu wystarczą publiczne
próbki, pobierane doraźnie poza repo:

| Źródło | Co daje | Uwagi |
|---|---|---|
| [dwgvieweronline.com/samples](https://dwgvieweronline.com/samples) | `floor-plan-apartment.dxf` (2 pokoje, drzwi, okna, meble, opisy), `sample-floor-plan.dxf` (mikroplik do parsera) | Pierwszy ma **kłamliwy `$INSUNITS`** — trzymać jako przypadek testowy poz. 15 |
| [freecadfloorplans.com](https://freecadfloorplans.com/two-storey-house-plans/) | rzuty domów dwukondygnacyjnych | głównie DWG — do DXF trzeba konwersji |
| [blocks.draftsperson.net](https://blocks.draftsperson.net/download-category/floor-plans/) | biblioteka rzutów i detali, bez rejestracji | DWG |
| [dxf-parser/test/data](https://github.com/gdsestimating/dxf-parser/tree/master/test/data) | 12 plików z prawdziwych CAD-ów: splajny, elipsy, łuki, bloki, dane rozszerzone | **najlepszy zwrot na parser** — nie są rzutami, ale pokrywają encje, których sami nie napiszemy |
| **BIP-y i platformy zakupowe** — dokumentacja przetargowa | pełne projekty budowlane PDF, po kilkadziesiąt stron, z rzutami architektonicznymi ORAZ branżowymi | **najlepszy zwrot na ścieżkę PDF** (dała P9). Szukać: „projekt wykonawczy instalacji elektrycznych pdf rzut parteru". Przykłady użyte: [Archiwum Opole](https://bip.powiatopolski.pl/download/attachment/30331/projekt-techniczny-instalacji-elektrycznych.pdf), [szpital SPKSO Warszawa](https://www.spkso.waw.pl/upload/20141127__SPKSO_Opis_Rysunki.pdf), [TBS Tczew](https://tbs.tczew.pl/wp-content/uploads/2017/06/PB-TTBS-Tczew-gen.-Bora-Komorowskiego-1-i-2.pdf) |

Etap B (praca na realnym rzucie z piętrem) tego **nie zastępuje** — pobrany
rzut sprawdza import i skalę, nie sprawdza projektowania instalacji.

### Ramki mieszane — sprawdzone 2026-09-01 na pytanie „czy to kiedykolwiek było testowane"

Nie było. Jedyny test ramki wielokrotnej (`legacy-import.test.ts`) używał trzech
**identycznych** łączników na tej samej wysokości. Typy mieszane
(łącznik + gniazdo) nie były sprawdzone nigdzie.

**Najpierw ustalenie zakresu:** polecenia „złóż zaznaczone punkty w jedną ramkę"
**nie ma**. Zaznaczenie zbiorcze umie tylko wysokość, obwód, grupę i usunięcie.
Ramka mieszana powstaje dwiema drogami: „Dodaj mechanizm" w inspektorze
(poprawne) albo grupowanie przy imporcie z poprzednika.

**Przyczyna źródłowa trzech usterek:** „jedna ramka" była rozstrzygana
**wyłącznie z punktu na rzucie**. Rzut jest widokiem z góry, więc łącznik na
1,05 m i gniazdo na 0,30 m **pod nim** mają identyczne współrzędne — układ
pionowy przy drzwiach był nie do odróżnienia od ramki podwójnej. Skutki:

- **`tidyFrameHeights` ściągało łącznik z 1,05 m na 0,30 m.** Jedno kliknięcie
  „Wyrównaj puszki w ramkach", bez pytania, bez śladu na rzucie — bo różnicy
  wysokości z góry nie widać. Łącznik lądował przy podłodze.
- **Audyt zgłaszał fałszywe „ramka na różnych wysokościach — 75 cm"** przy
  każdym łączniku nad gniazdem, czyli przy typowym układzie przy drzwiach.
- **Import z poprzednika scalał je w JEDNĄ puszkę** na wysokości tego urządzenia,
  które trafiło pierwsze — drugie po cichu jechało 75 cm w górę lub w dół.

*Naprawa:* wspólny predykat `sameFrame` w `core/collisions.ts` — ramka to
bliskość na rzucie **i** zbliżona wysokość (`FRAME_DH_MAX = 0,25 m`). Próg jest
oszacowaniem, nie liczbą z normy: mieści się pod najmniejszym celowym odstępem
z `settings.heights` (gniazdo 400 V 1,40 m nad łącznikiem 1,05 m = 0,35 m) i nad
realnym przekrzywieniem ramki, które idzie w centymetrach. Użyty w trzech
miejscach: `frameHeightMismatch`, `frameHeightFixes`, `addToCluster`.

**Zostaje na liście (wymaga decyzji o konwencji rysunku, nie linijki kodu):**

14. ✅ **Ramka mieszana rysowała się jako N sztuk PIERWSZEGO mechanizmu.**
    `Canvas.tsx:265` bierze `box.mechanisms[0]` i przekazuje
    `box.mechanisms.length` jako `count`, więc ramka „łącznik + gniazdo" wychodzi
    na rzucie jako **gniazdo z cyfrą 2** (albo łącznik z cyfrą 2 — zależnie od
    kolejności dodania). Wydruk dziedziczy błąd, bo osadza zrzut płótna.
    *Dlaczego to nie jest drobiazg:* cyfra przy symbolu to udokumentowana
    konwencja **dla N sztuk tego samego** (`docs/NORMY.md`, PN-EN 60617
    11-13-02 „gniazdo potrójne = symbol + cyfra liczby gniazd"). Kod stosuje ją
    do N **różnych** — to nie jest uproszczenie rysunku, tylko podanie
    nieprawdziwej informacji elektrykowi.
    *Research 2026-09-01 → `docs/NORMY.md` §1.1.* Odpowiedź okazała się prostsza
    niż pytanie: **taka ramka nie istnieje na rzucie instalacyjnym.** Rysunek
    pokazuje aparaty, nie ramki — ramka jest szczegółem montażowym jak puszka
    podtynkowa. Cyfra przy symbolu oznacza krotność JEDNEGO aparatu („gniazdo
    potrójne" = jedno gniazdo o trzech wtykach), a krotność łącznika nie jest
    cyfrą tylko osobnym symbolem (świecznikowy, schodowy, krzyżowy).
    Potwierdzone w podręczniku ArCADia-INSTALACJE ELEKTRYCZNE: gniazdo ma
    „liczbę wtyków", łącznik ma „rodzaj" i „liczbę biegunów", a **pojęcia ramki
    wielokrotnej ten program nie ma w ogóle** — każdy aparat wstawia się osobno.
    *Zrobione:* `symbolGroups` w `core/boxes.ts` grupuje mechanizmy po rodzaju
    i wariancie; `drawBoxes` rysuje jeden symbol na grupę, rozsunięte wzdłuż
    ściany o `FRAME_SPREAD = 15 px`. Cyfra zostaje tam, gdzie mechanizmy są
    identyczne — wtedy jest zgodna z 11-13-02. Odstęp jest w pikselach, bo symbol
    na rysunku technicznym jest poza skalą: przy 1:100 rzeczywisty rozstaw
    modułów (ok. 71 mm) byłby cieńszy od kreski.
    *Czego research NIE rozstrzygnął:* czy norma reguluje kompozycję rysunku
    (to domena PN-EN 61082-1, też nieobejrzanej) i jak daleko rozsuwać. Odstęp
    jest konwencją z czytelności, nie wymaganiem normy — oznaczony w kodzie.
    *Przy okazji ustalone i zapisane:* bazy IEC 60617 **nie da się przejrzeć
    za darmo** (CHF 710 pierwszy rok, `std.iec.ch` zwraca 403). Krążące
    twierdzenie, że „wersja angielska jest darmowa na stronie IEC", jest
    nieprawdziwe — sprawdzone, żeby nie szukać drugi raz.

**Sprawdzone i poprawne przy typach mieszanych:** `frameCircuitFixes` (grupuje
po rodzaju wewnątrz puszki, więc łącznik nie zabiera obwodu gniazdu), audyt
„ramka z rozdzielonymi obwodami" (pomija łączniki i wypusty świetlne — łącznik
w ramce z gniazdem siedzi na obwodzie oświetleniowym z definicji), „Dodaj
mechanizm" w inspektorze (`frameModules` rośnie razem z listą), zestawienie
materiału (`Ramka N-krotna` liczona z `frameModules`, niezależnie od rodzajów).

**Sprawdzone i działa** (żeby nie testować drugi raz tego samego): rysowanie
z wpisanych długości co do milimetra, A1 (krzyż → 4 pomieszczenia), A2 (koniec
ściany siada dokładnie w narożniku poza siatką), A3 (metraż przez pion), A5
(import DXF w cm rozpoznany, komunikat z alternatywami), A6 (6,30 → 5,30 m²
z wyspą 1,00 m²), audyt z lokalizowaniem uwagi, wydruk HTML, zapis/odczyt
`.elplan.json` (różni się tylko kolejnością kluczy po `Zod.parse`), autozapis
przeżywa odświeżenie, podkład DXF przeżywa odświeżenie.

---

## 7. Sesja 1 — plan

1. Research z sekcji 5 (punkty 1 i 2 minimum) → `docs/NORMY.md`.
2. Model danych: dopracuj szkic z sekcji 3, wypisz typy TS + schemat Zod, **zatwierdzenie u Lukasza przed kodem**.
3. Szkielet: Vite + React + TS + Tailwind + Biome + Vitest, rdzeń domenowy jako osobny katalog, jeden przechodzący test.
4. Pierwsza pionowa funkcja: kondygnacje + ściany + rzut 2D z podkładem. Nic więcej.
5. Stack spisz jako `docs/ADR/0001-stack.md` (kontekst → decyzja → konsekwencje), żeby kolejne sesje go nie otwierały na nowo.

Bez `git push` i bez publikacji dopóki nie ma czego pokazać.

---

## 8. Publikacja (kontekst, nie zadanie na teraz)

Kilka osób pytało o poprzednią wersję. Publikacja jest realna, ale dopiero gdy
aplikacja stanie na własnych nogach. Blokery, które trzeba mieć z tyłu głowy już
przy projektowaniu:

- Plan startowy nie może być domem Lukasza — od początku demo albo pusty projekt.
- Podkłady i zdjęcia użytkownika nigdy nie trafiają do repo (w poprzedniku rzuty architekta i zdjęcia budowy leżą w repo — dlatego tamto repo zostaje prywatne na zawsze).
- Disclaimer o braku zastępstwa dla projektu branżowego widoczny w aplikacji.
- Licencje zależności (three.js — MIT) w repo.
