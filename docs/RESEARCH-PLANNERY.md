# Co pożyczyć od istniejących planerów

Research: 2026-08-11. Pytanie wyjściowe: czy zamiast pisać modelowanie
pomieszczeń i podkładów od zera, da się wziąć coś gotowego.

**Wniosek w jednym zdaniu:** żadnej aplikacji nie klonujemy w całości — każda ma
model danych bez kondygnacji i bez elektryki, więc jej wciągnięcie znaczy
wciągnięcie jej długu. Bierzemy natomiast **trzy biblioteki** i **cztery wzorce
UX**, i to naprawdę skraca drogę.

---

## 1. Gotowe planery open source

Dane z GitHub API, 2026-08-11.

| Projekt | ★ | Licencja | Ostatni push | Stack | Werdykt |
|---|---|---|---|---|---|
| [cvdlab/react-planner](https://github.com/cvdlab/react-planner) | 1473 | MIT | 2024-04 | React 16, Redux, Immutable.js | Model `lines / holes / areas` wart podejrzenia. Kod — nie: port z React 16 + Immutable do React 19 + Zustand to przepisanie, nie integracja. |
| [furnishup/blueprint3d](https://github.com/furnishup/blueprint3d) | 1973 | MIT | 2021-01 | TypeScript, three.js | Martwe od 5 lat. Historycznie wzorzec „2D rysunek → 3D", ale nic, czego nie mamy w poprzedniku. |
| [ekymo/homeRoughEditor](https://github.com/ekymo/homeRoughEditor) | 393 | MIT | 2024-07 | vanilla JS, SVG | **Najbliżej naszego problemu**: magnetyzm ścian i wykrywanie pomieszczeń z odcinków. Warto przeczytać algorytm, licencja MIT na to pozwala. |
| [mehanix/arcada](https://github.com/mehanix/arcada) | 390 | Apache-2.0 | 2026-07 | React + Pixi.js + **Zustand** + TS | Najbliższy nasz stack i żywy. Wzorzec: jak trzymać ściany i pokoje w Zustandzie obok imperatywnego płótna. |
| [laanlabs/openPlan3D](https://github.com/laanlabs/openPlan3D) | 98 | MIT | 2026-07 | SvelteKit + three.js (+ iOS LiDAR) | Skanowanie pomieszczenia telefonem — ścieżka na później, gdyby kiedyś kusiło „jak IKEA Kreativ". |
| [RL-Z3D/open3dFloorplan-v1](https://github.com/RL-Z3D/open3dFloorplan-v1) | 0 | MIT | 2026-02 | SvelteKit + three.js | Auto-wykrywanie pomieszczeń, wklejanie obrazu referencyjnego. Zero gwiazdek — traktować jak przykład, nie zależność. |
| [Sweet Home 3D](https://www.sweethome3d.com/) | — | **GPL** | — | Java (+ WebGL online) | **Nie dotykać.** GPL wyklucza przeniesienie kodu do repo na MIT. Co najwyżej patrzeć na UI. |

**Zasada licencyjna:** repo jest MIT i ma zostać publiczne. Kod kopiujemy tylko
z MIT / Apache-2.0 (z zachowaniem noty), nigdy z GPL. Algorytm przeczytany i
napisany od nowa własnymi rękami to co innego niż wklejony plik — ale przy GPL
nawet tego unikamy.

---

## 2. Biblioteki, które realnie oszczędzają kod

| Potrzeba | Biblioteka | Wersja / licencja | Dlaczego |
|---|---|---|---|
| **Import DXF od architekta** | [`dxf`](https://www.npmjs.com/package/dxf) | 5.3.1, MIT, 2025-09 | Największa wygrana. Architekt wydaje DWG/DXF — z DXF-a dostajemy **wektory w metrach**: ściany, otwory, wymiary. Znika kalibracja i obrysowywanie na oko. `dxf-viewer` (1.0.48, MPL-2.0) renderuje przez three.js — nam niepotrzebne, my rysujemy polilinie na Canvas 2D sami. |
| **Podkład z PDF** | [`pdfjs-dist`](https://www.npmjs.com/package/pdfjs-dist) | 6.2.108, Apache-2.0, 2026-07 | Rzut w PDF to standard. Render strony do bitmapy w wybranej rozdzielczości = ostry podkład przy zoomie, zamiast zrzutu ekranu z Homestylera. |
| **Indeks przestrzenny** | [`rbush`](https://www.npmjs.com/package/rbush) | 4.0.1, MIT | Dopiero **gdy** trafianie klikiem zacznie zwalniać przy 300+ punktach. Dziś liniowe szukanie wystarcza — nie instalować na zapas. |

### Czego gotowego **nie ma**: wykrywanie pomieszczeń

Szukane: zamiana grafu ścian na poligony pomieszczeń (przechodzenie ścian
grafu planarnego / minimalna baza cykli). Stan faktyczny:

- Publikacje naukowe i implementacje w Boost (C++) — nie do użycia.
- Nowe prace idą w sieci neuronowe rozpoznające rzuty z obrazu — inny problem
  (my mamy ściany, nie piksele).
- [`planar-face-discovery`](https://www.npmjs.com/package/planar-face-discovery)
  (2.0.7, 2022) robi dokładnie to, ale ma licencję **CC-BY-4.0** — licencję dla
  treści, nie dla kodu. Przy publicznym repo to zbędna niejasność.

**Decyzja:** piszemy sami w `src/core/`, algorytmem „half-edge + najbardziej na
lewo skręcający" (~100 linii). To i tak serce audytu (powierzchnie, reguły per
pomieszczenie, strefy łazienkowe) — chcemy je mieć własne i pokryte testami.
Implementację w `homeRoughEditor` czytamy jako punkt odniesienia.

---

## 3. Planer kuchni IKEA — mechanika obejrzana na żywo

Źródło: <https://kitchen.planner.ikea.com/pl/pl/planner/>, obejrzane 2026-08-11.
To jest ten planer, o który chodziło: „fajnie można wymiary ustawiać i ściany
przesuwać". Co robi konkretnie:

1. **Start od gotowego kształtu, nie od pustego płótna.** Pierwsze okno to wybór
   z sześciu presetów: kwadrat, kwadrat z wycięciem, wielokąt — i te same w
   wariancie „otwartej przestrzeni" (jedna ściana kreskowana = brak ściany).
   Dopiero potem kształt się modyfikuje. **Do wzięcia wprost**: nowa kondygnacja
   zaczyna się od prostokąta z wpisanymi wymiarami, nie od pustki.
2. **Linia wymiarowa nad każdą ścianą, z wartością (`4000 mm`) — i to ona jest
   polem edycji.** To jest inwersja typowego rysowania: nie ciągniesz ściany, żeby
   odczytać wymiar, tylko **wpisujesz wymiar, a ściana się przesuwa**. Kąty
   narożników edytuje się tak samo. To jest sedno tego, co u nich działa dobrze.
3. **Powierzchnia liczona i wypisana w środku pomieszczenia** („Obszar 1, 16 m²"),
   podłoga wypełniona teksturą — od razu widać, że pomieszczenie jest domknięte.
4. **Wysokość sufitu jako jedno globalne pole** (2500 mm). U nas `Level.height` —
   już jest.
5. **Drzwi i okna wstawiane na ścianę**, rysowane z łukiem otwierania. U nas
   `Opening` z `off`/`width`/`sill` — już jest.
6. **Przełącznik widoku na dole** (rzut podłogi / 3D / spacer) zamiast osobnych
   trybów w menu.
7. **Wszystko w milimetrach.** To jest standard rysunku branżowego w Polsce.
   Do rozstrzygnięcia: model trzymamy w metrach (tak jest dziś), ale **UI powinno
   pokazywać i przyjmować milimetry** — elektryk czyta „4000", nie „4,00".

Czego u nich nie ma, a my potrzebujemy: wielu kondygnacji, podkładu z rzutu
architekta i czegokolwiek związanego z instalacją. To planer sprzedażowy kuchni —
świetny w wymiarowaniu pomieszczenia, ślepy na resztę.

---

## 4. Wzorce UX warte skopiowania

Zweryfikowane w opisach IKEA Kreativ / Home Planner, RoomSketcher i magicplan.

1. **Wpisywanie wymiaru zamiast rysowania na oko** — patrz §3 pkt 2. Dwa
   poziomy: minimalny to pole z długością podczas ciągnięcia ściany (wpisz
   `4200`, Enter), docelowy to stała linia wymiarowa przy każdej ścianie,
   klikalna i edytowalna jak u IKEA.
2. **Ścieżka „importuj → wyskaluj → obrysuj"** (RoomSketcher: wgraj PDF/JPG,
   ustaw skalę wskazując jedną ścianę o znanej długości, rysuj po podkładzie,
   przełącz widoczność podkładu). Kalibracja dwoma punktami z poprzednika to ta sama
   mechanika — brakuje tylko **przełącznika widoczności i krycia** podkładu.
   Model już to przewiduje (`Underlay.visible`, `opacity`).
3. **Pomieszczenie domyka się samo i podpisuje powierzchnią.** Każdy planer to
   ma i to jest oczekiwana informacja zwrotna — użytkownik widzi „12,4 m²"
   od razu, bez liczenia.
4. **Widok „dollhouse" / z lotu ptaka** — dopiero z 3D, poza MVP. Odnotowane,
   żeby nie wracało jako pomysł.

Czego świadomie **nie** bierzemy: katalogów mebli i wizualizacji wnętrz (od tego
jest Homestyler), skanowania telefonem (IKEA Kreativ, openPlan3D) — ciekawe, ale
nie przybliża do wydruku dla elektryka.

---

## 5. Co z tego wynika dla planu

Kolejność z `BRIEF.md` §6 zostaje, ale dwa punkty tanieją, a jeden rośnie:

- **Podkład (MVP p. 3)** — dorzucić import PDF (`pdfjs-dist`) i DXF (`dxf`) obok
  obrazu. DXF-a warto spróbować pierwszego: jeśli architekt dał DXF, kalibracja
  w ogóle nie jest potrzebna.
- **Wykrywanie pomieszczeń (MVP p. 2)** — piszemy sami, nie ma czego brać.
  Zaplanować jak zadanie algorytmiczne z testami, nie jako „dociągnięcie biblioteki".
- **Rysowanie ścian (MVP p. 2)** — dołożyć wpisywanie długości z klawiatury,
  a docelowo edytowalne linie wymiarowe przy ścianach (§3 pkt 2).
- **Nowa kondygnacja (MVP p. 1)** — zaczynać od prostokąta o zadanych wymiarach
  zamiast od pustego płótna (§3 pkt 1).
- **Jednostki w UI** — rozstrzygnąć milimetry vs metry przed pierwszym polem
  wymiarowym, bo potem to przepisywanie wszystkich pól (§3 pkt 7).

---

## 6. Research D0 — biblioteki pod D1–D6 (2026-09-01)

Pytanie z `docs/ROADMAP.md` §D0: co z listy D1–D6 ma gotowe, żywe rozwiązanie.
Dane z rejestru npm i GitHub API, 2026-09-01. Rozpakowane paczki czytane ze
źródeł, nie z README (`CLAUDE.md` §5).

### Werdykty

| Kandydat | Stan | Werdykt |
|---|---|---|
| [`@react-three/drei`](https://www.npmjs.com/package/@react-three/drei) | 10.7.8, MIT, 2026-08-05, `sideEffects: false`, peer `react ^19` / `three >=0.159` / `@react-three/fiber ^9` | **Nie bierzemy — drugi raz.** Wszystko, po co byśmy sięgnęli, mamy już na miejscu: `OrbitControls` ciągniemy z `three/examples/jsm` (`Scene3d.tsx:17`), etykiety umiemy zrobić sprite'em z płótna (`symbolTexture.ts`), a `Line`/`Edges` to przy naszej skali kilka `BoxGeometry`. Cena: 20 zależności w drzewie (`hls.js`, `@mediapipe/tasks-vision`, `troika-three-text`, `three-stdlib`) i 1,75 MB rozpakowane. Tree-shaking to ucina, ale ucina coś, czego i tak nie potrzebujemy. |
| [`three-mesh-bvh`](https://www.npmjs.com/package/three-mesh-bvh) | 0.9.14, MIT, 2026-08-01, zero zależności | **Odkładamy.** Uczciwy kandydat (zero zależności, żywy), ale rozwiązuje problem, którego nie mamy: raycast po kilkuset prostopadłościanach jest tani. Wracamy, gdy trafianie zacznie zwalniać — tak samo jak `rbush` w §2. |
| [`earcut`](https://www.npmjs.com/package/earcut) | 3.2.3, ISC, 2026-07-02 | **Nie instalujemy — jest już w `three`.** `three/src/extras/Earcut.js` + `ShapeUtils.triangulateShape` + `ShapeGeometry`/`Shape` z dziurami. Posadzki pomieszczeń wyciętych w ADR 0011 stawiamy na `Shape` z `room.polygon`, bez nowej zależności. |
| **Chodzenie po wnętrzu (D5)** | — | **Piszemy sami, z klocków, które są.** `three/examples/jsm/controls/PointerLockControls.js` leży w zainstalowanym `three`, a kolizje ze ścianami załatwia `pointInPolygon` z `core/rooms.ts` — kamera ma zostać w wielokącie pomieszczenia. Żaden z przejrzanych plannerów (niżej) nie ma gotowego przejścia z rzutu do widoku pierwszej osoby. |
| [`svgcanvas`](https://www.npmjs.com/package/svgcanvas) | 2.6.0, MIT, 2025-04-04, zero zależności | **Bierzemy — to jest odpowiedź na D6.** Podstawia obiekt zgodny z `CanvasRenderingContext2D`, który zamiast malować, składa SVG. Sprawdzone w źródle `context.js`: implementuje wszystkie 27 metod i pól, których używamy — z `roundRect` (wiersz 795) i `setLineDash` włącznie. `options.document` jest wstrzykiwalny, więc test bez przeglądarki jest możliwy. **Koszt:** paczka nie ma typów, trzeba dopisać `.d.ts` (mamy precedens — `src/dxf.d.ts`). |

Odrzucone bez rozpakowywania: `canvas2svg` (ostatnie wydanie 2015 — `svgcanvas`
jest jego utrzymywanym następcą), `jspdf` + `svg2pdf.js` (dokładają własny
silnik PDF i cztery zależności po to, żeby zrobić to, co okno druku przeglądarki
robi z SVG za darmo).

### Warunek wstępny D6

Wydruk wektorowy nie jest podmianą biblioteki, tylko wyjęciem rysowania z
`Canvas.tsx`. Dziś ciąg `drawGrid` → `drawWallDimensions` (`Canvas.tsx:519-531`)
siedzi w `useEffect`. Trzeba go wyjąć do `renderPlan(ctx, …)`, wołanego dwa
razy: z płótnem na ekran i z kontekstem `svgcanvas` na wydruk. Podglądy pod
kursorem i zaznaczenie zostają w komponencie — na papier nie idą.

### Odświeżenie §1 (GitHub API, 2026-09-01)

`react-planner` 2024-04 (104 otwartych issues), `homeRoughEditor` 2024-07,
`arcada` 2026-07, `openPlan3D` 2026-07, `open3dFloorplan-v1` 2026-02.
Względem sierpnia nic się nie zmieniło na tyle, żeby ruszyć werdykty z §1.
Nowego kandydata pod D1–D6 nie ma.

### Podsumowanie

Jedna nowa zależność (`svgcanvas`), reszta D1–D6 z tego, co już leży w
`node_modules`. Kontr-pozycja, żeby była zapisana: `drei` przy piątej–szóstej
własnej namiastce jego komponentu przestanie być droższy niż nasz kod —
decyzja jest do rewizji, nie na zawsze.
