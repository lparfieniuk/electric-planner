# ADR 0011 — Widok 3D: drugi widok tego samego modelu, nie druga aplikacja

**Status:** przyjęty · **Data:** 2026-09-01
· Implementacja: `src/core/model3d.ts` (rdzeń, bez DOM),
`src/app/Scene3d.tsx` (widok), przełącznik w `src/App.tsx`

## Kontekst

`BRIEF.md` §6a stawiał 3D poza MVP (pozycja C3 roadmapy) z warunkiem wejścia
„ktoś poprosi". Poprosił użytkownik, i z konkretnym uzasadnieniem: **osoba, która
nie zna się na instalacjach, ale swobodnie porusza się w widoku 3D i wie, gdzie
chce mieć gniazdka.** To nie jest prośba o efekt wizualny, tylko o inny sposób
wskazywania punktów.

Pytanie brzmiało więc nie „czy 3D", tylko **co dokładnie ma się dziać w 3D**,
żeby nie powstała druga aplikacja obok pierwszej.

## Decyzja

1. **Podział pracy między widokami jest rozłączny i wymuszony charakterem
   zadania.** Rzut 2D rysuje **geometrię** — ściany i otwory wymagają precyzji,
   wpisywanych długości, magnesów do narożników; w 3D robi się to gorzej, nie
   lepiej. Widok 3D stawia **osprzęt** — bo dopiero tam widać, że gniazdo jest
   na 0,30 m, łącznik na 1,05 m, a kinkiet nad łóżkiem.

2. **Model nie zmienia się ani o jedno pole.** Ściana ma `a`, `b`, `thickness`,
   kondygnacja `height`, otwór `off`/`width`/`height`/`sill`, puszka kotwicę
   `{wallId, off, side}` i `h`. To komplet danych do 3D. Kluczowa jest kotwica
   **parametryczna** z ADR 0005: klik w lico ściany daje dokładnie te trzy
   liczby, więc `pickToAnchor` to kilkanaście linii, a nie zgadywanie „do której
   ściany należy ten punkt". Gdyby osprzęt miał sztywne `x/y` — jak
   w poprzedniku — ta funkcja byłaby heurystyką z błędami.

3. **Geometria 3D siedzi w rdzeniu (`core/model3d.ts`), bez `three.js`.**
   Rdzeń zwraca prostopadłościany (środek, wymiary, obrót) i punkty osprzętu;
   widok robi z nich `boxGeometry` w jednej linii. Dzięki temu 3D ma **testy
   jednostkowe bez przeglądarki** (`model3d.test.ts`), w tym najważniejszy:
   pozycja policzona z kotwicy i kotwica policzona z pozycji muszą się zgadzać,
   inaczej postawiony punkt „ucieka" po pierwszym przerysowaniu.

4. **Otwory przez podział ściany, nie przez CSG.** Ściana z drzwiami to filarki
   po bokach plus nadproże, z oknem dodatkowo podokiennik — same
   prostopadłościany. Alternatywa (`three-bvh-csg`) to nowa zależność i liczenie
   siatek przy każdej zmianie rzutu, a obraz wychodzi ten sam: otwór w ścianie
   prostej jest prostokątny. Podział zostaje w rdzeniu, więc ma test.

5. **Bez `@react-three/drei`.** Jedyne, czego z niego chcieliśmy, to
   `OrbitControls` — a te są w samym `three` (`three/examples/jsm`). Podpięcie
   do R3F to dziesięć linii; zależność jest kosztem na zawsze.

6. **`three.js` ładuje się leniwie** (`React.lazy` + `Suspense`), tą samą drogą
   co `pdfjs-dist`. Zmierzone: bundle główny 504 kB, widok 3D osobne 888 kB
   pobierane dopiero po kliknięciu „Widok 3D". Kto nie otworzy 3D, nie płaci
   za nie transferem.

7. **Narzędzie znaczy w 3D to samo co na rzucie.** „Puszka" stawia, „Wybór"
   tylko zaznacza. Pierwsza wersja stawiała przy każdym kliknięciu w ścianę
   i sypała puszkami podczas obracania sceny — obrót kończy się tym samym
   zdarzeniem co klik.

## Konsekwencje

- 3D jest **funkcją modelu**, nie drugim jego zapisem. Nie ma synchronizacji
  między widokami, bo nie ma czego synchronizować: puszka postawiona w 3D jest
  na rzucie natychmiast, bo to ta sama puszka. Sprawdzone w przeglądarce.
- Eksport PNG i wydruk są **wyłączone w widoku 3D** (`disabled` z powodem
  w `title`): powstają ze zrzutu płótna rzutu, a w 3D w DOM jest płótno sceny.
  Cichy eksport zrzutu sceny zamiast rzutu byłby gorszy niż wyłączony przycisk.
- Rysowanie ścian w 3D **nie wchodzi** i nie jest to przeoczenie. Bariera „laik
  musi narysować budynek" nie znika przez 3D — zbija ją import podkładu
  (DXF/PDF) i obrys po nim, czyli inna ścieżka.
- Podkład (DXF, raster) **nie jest pokazywany w 3D**. Do stawiania osprzętu
  potrzebne są ściany, nie podkład; dorobić, gdy zaboli.
- three.js loguje przy starcie `THREE.Clock: This module has been deprecated`.
  Ostrzeżenie pochodzi z R3F 9.7.0, nie z naszego kodu — zniknie z aktualizacją
  biblioteki.

## Uzupełnienie z 2026-09-01: symbole normowe i elementy budowlane

Pierwsza wersja rysowała osprzęt kulkami, a otwory były samą dziurą w ścianie.
Oba braki zamknięte tego samego dnia:

8. **Symbol normowy w 3D to symbol Z RZUTU naklejony na ścianę**, a nie nowy
   znak przestrzenny. PN-EN 60617-11 opisuje rysunek architektoniczny; symbolu
   „gniazda w 3D" ta norma nie zna i żadna inna też nie, więc narysowanie
   przestrzennego gniazdka byłoby wymyśleniem konwencji i podaniem jej
   elektrykowi jako normowej (`CLAUDE.md` §7). Technicznie: `drawBox`
   z `symbols.ts` rysuje do offscreen canvas, z tego powstaje `CanvasTexture`
   (`app/symbolTexture.ts`, z keszem po `kind|variant|count`). Skutek uboczny
   jest tu najważniejszy — **`drawBox` zostaje jedyną implementacją symboli**,
   więc poprawka kształtu (a mamy ich jeszcze kilka, część pozycji jest 🟡)
   wchodzi do obu widoków naraz.
9. **Przełącznik „symbole normowe / punkty"** w panelu sceny. Punkty zostają,
   bo z odległości całego budynku czytelniejsza jest kropka niż znak; wybór jest
   stanem widoku, nie polem dokumentu — preferencja rysowania nie ma czego
   szukać w pliku projektu.
10. **Elementy budowlane otworów** (`openingParts` w rdzeniu): ościeżnica,
    skrzydło drzwi uchylone o 90°, szyba, parapet. Kierunku otwierania drzwi
    **nie ma w modelu** — tak samo jak na rzucie (`drawOpening`), więc skrzydło
    stoi zawsze po tej samej stronie. Dwa widoki mają kłamać tak samo albo wcale.
11. **Cienie, światło nieba i krawędzie brył.** Bez cieni bryły są płaskie i nie
    widać, która ściana jest bliżej; bez krawędzi jasne ściany zlewają się
    w jedną plamę.

**Czego NIE ma i dlaczego — posadzki pomieszczeń.** Próbowaliśmy pokazać
poligony z `detectRooms` jako posadzki (wartość byłaby realna: widać, gdzie
aplikacja WIDZI pomieszczenie). Kształt kładziony obrotem wokół osi X ma
normalną skierowaną w dół, więc posadzka renderowała się czarna albo wcale;
po odwróceniu osi jedno pomieszczenie wchodziło, drugie nie. Po trzech
podejściach wycięte — to dodatek, nie rdzeń widoku, a diagnostyka kosztowała
więcej, niż warta była funkcja. Wrócić z gotowym triangulatorem albo wcale.

## Czego ta decyzja NIE rozstrzyga

Rozmiar tabliczki z symbolem (35 cm) i jej odstęp przy ramce wielokrotnej są
dobrane **z czytelności**, nie z normy — tak samo jak `FRAME_SPREAD` na rzucie
(`docs/NORMY.md` §1.1). Symbol na rysunku technicznym jest poza skalą i tutaj
też: 35 cm to nie wymiar gniazdka, tylko rozmiar, przy którym znak jest czytelny
z drugiego końca pokoju.
