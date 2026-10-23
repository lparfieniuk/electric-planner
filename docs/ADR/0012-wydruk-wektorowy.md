# ADR 0012 — Wydruk wektorowy: jeden kod rysujący, dwa konteksty

**Status:** przyjęty · **Data:** 2026-09-02
· Implementacja: `src/app/plan-render.ts` (rysowanie kondygnacji),
`src/app/palette.ts` (dwa zestawy kolorów), `src/app/export.ts` (wydruk),
`src/app/Canvas.tsx` (ekran)

## Kontekst

Wydruk kondygnacji osadzał `canvas.toDataURL("image/png")` — zrzut płótna
w rozdzielczości ekranu. Na A4 to jeszcze uchodzi, na A3 wychodzi rozmyte.
Rzut instalacji ma trafić do wykonawcy: symbol łącznika schodowego różni się od
krzyżowego jedną kreską, a nieczytelna kreska to pomyłka na budowie.

`docs/ROADMAP.md` §D zapisał to jako jedyną pozycję z listy D1–D6, która
naprawia coś **zepsutego**, a nie dokłada wygody.

Trzy drogi wchodziły w grę:

1. **Zrzut w wyższej rozdzielczości** — przerysować scenę na płótno 4× większe.
   Tanie (kilkanaście linii), ale to dalej bitmapa: zoom w PDF-ie rozmywa,
   a plik na A3 przy 300 dpi to kilkanaście megabajtów w `data:` URL.
2. **Drugi kod rysujący, prosto do SVG** — pełna kontrola, ale dwie
   implementacje tych samych symboli. `symbolTexture.ts` powstało właśnie po to,
   żeby `drawBox` był **jedyną** implementacją symboli (ADR 0011 pkt 5);
   drugi renderer cofnąłby tę decyzję.
3. **Podstawić pod istniejący kod rysujący kontekst, który zamiast malować
   składa SVG.**

## Decyzja

**Droga 3.** Biblioteka `svgcanvas` (2.6.0, MIT, zero zależności) podstawia
obiekt zgodny z `CanvasRenderingContext2D`, który buduje drzewo SVG. Wybór
i weryfikacja: `docs/RESEARCH-PLANNERY.md` §6 — sprawdzone w źródle
`context.js`, że pakiet implementuje **wszystkie** metody i pola, których używa
nasze rysowanie (27 pozycji, z `roundRect` i `setLineDash` włącznie).

Warunkiem było wyjęcie rysowania z `Canvas.tsx` do `plan-render.ts`:
`renderPlan(ctx, …)` woła się dwa razy — raz z płótnem na ekran, raz
z kontekstem `svgcanvas` na wydruk. Podglądy pod kursorem, zaznaczenie
i siatka zostają w komponencie: na papier nie idą.

Konsekwencje:

- **Symbole dalej mają jedną implementację.** Poprawka kształtu w `symbols.ts`
  wchodzi na ekran, do 3D i na wydruk naraz. To była główna stawka.
- **Wydruk skaluje się bez granicy.** A3, A2, zoom w przeglądarce PDF — kreska
  zostaje kreską.
- **Plik jest mały.** SVG kondygnacji to dziesiątki kilobajtów zamiast
  kilkunastu megabajtów bitmapy.
- **Podkładu architekta na wydruku NIE MA.** To rysunek pomocniczy do
  obrysowania, a nie treść projektu — wykonawca dostaje ściany, które
  użytkownik z niego przerysował. Technicznie da się go dołożyć (`drawImage`
  w SVG to osadzony `<image>`), ale wczytane pliki siedzą w stanie komponentu
  `Canvas`; wyciągnięcie ich wyżej to osobne zadanie, do zrobienia gdy ktoś
  tego zażąda.
- **Doszła zależność.** Pierwsza od czasu `pdfjs-dist`. Uzasadnienie i próg,
  przy którym byśmy ją wyrzucili: `docs/RESEARCH-PLANNERY.md` §6.
- **Typy piszemy sami** (`src/svgcanvas.d.ts`) — pakiet ich nie ma. Ten sam
  wzorzec co `src/dxf.d.ts`. Deklaracja mówi „to jest
  `CanvasRenderingContext2D`", czego kompilator nie zweryfikuje; weryfikuje to
  `plan-render.test.ts`. Testy są dwa i pilnują różnych rzeczy: nagrywarka
  wywołań sprawdza, że rysowanie nie sięga poza API kontekstu, a drugi buduje
  PRAWDZIWY `Context` na podstawionym dokumencie i sprawdza powstałe drzewo SVG
  — bez przeglądarki i bez `jsdom`. Bez tego drugiego deklaracja typów byłaby
  obietnicą, której nic nie weryfikuje. Przy okazji wyszło ograniczenie pakietu:
  rysowanie tekstu sięga po globalny `document`, mimo że konstruktor przyjmuje
  własny.
- **Papier ujawnił dwie usterki, których ekran nie pokazywał.** Podpis wymiaru
  był odsuwany o 8 px od OSI ściany, więc przy skali wydruku (~100 px/m) wpadał
  w mur — liczy się teraz od lica. A `svgcanvas` nie dodaje `viewBox`, więc SVG
  nie skalował się do szerokości strony: przeglądarka pokazywała lewy górny róg
  w skali 1:1 i ucinała resztę. Oba znalezione zrzutem ekranu z prawdziwego
  okna druku, nie testem — i tak to zostaje w procedurze.

## Czego świadomie nie ma

- **PDF-a nie generujemy sami.** `jspdf` + `svg2pdf.js` to własny silnik PDF
  i cztery zależności po to, żeby zrobić to, co okno druku przeglądarki robi
  z SVG za darmo. Wracamy do tego, gdyby wydruk potrzebował ramki, tabelki
  rysunkowej i podziału na arkusze — czyli gdy zrobi się z tego dokument, a nie
  wydruk pomocniczy.
- **Wyboru skali (1:50, 1:100) nie ma.** Rysunek dopasowuje się do arkusza.
  Skala normowa wymaga wymiarów arkusza i marginesów, czyli tego samego, co
  tabelka rysunkowa — jedno zadanie, nie dwa.
