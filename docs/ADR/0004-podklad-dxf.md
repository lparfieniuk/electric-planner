# ADR 0004 — Podkład z rzutu architekta: DXF przed rastrem

**Status:** przyjęty · **Data:** 2026-08-12
· Implementacja: `src/core/dxf.ts`, `src/core/underlay.ts`, `src/app/underlays.ts`

## Kontekst

Rzut architekta jest punktem wyjścia dla całego projektu instalacji — bez
podkładu ściany rysuje się z pamięci. W poprzedniku podkładem był **zrzut ekranu**,
kalibrowany dwoma kliknięciami w znany wymiar. Działało, ale skala brała się z
celności ręki, a przy każdym zoomie rastra rozmywały się krawędzie.

Rzuty w DXF wychodzą z każdego programu CAD i z Homestylera. To wektory
z jednostką zapisaną w nagłówku, więc kalibracja przestaje być potrzebna.

## Decyzja

1. **DXF idzie pierwszy**, przed obrazem i PDF-em: znosi cały krok kalibracji,
   który w rastrze jest źródłem błędu skali.
2. **Parser: pakiet `dxf`** (MIT, 5.3.1, `Helper#toPolylines`) — wybrany
   w `docs/RESEARCH-PLANNERY.md` §2. Alternatywa `dxf-viewer` renderuje przez
   three.js, czego nie potrzebujemy: polilinie rysujemy sami na Canvas 2D.
   Pakiet nie ma typów, więc deklarujemy używany fragment API w `src/dxf.d.ts`.
3. **Skala z nagłówka `$INSUNITS`** (kod grupy 70): 1 = cale, 2 = stopy, 4 = mm,
   5 = cm, 6 = m, 14 = dm — wg [DXF Reference][dxf-ref]. Rysunek bez tej zmiennej
   (albo z jednostką spoza rzutu budynku) trafia do heurystyki: zasięg powyżej
   300 jednostek to milimetry, poniżej — metry. `Underlay.scale` zostaje polem
   edytowalnym, bo plik potrafi kłamać.
4. **Oś Y odwracana przy imporcie.** DXF ma Y w górę, rzut w tej aplikacji — w dół
   (jak płótno). Bez odbicia podkład wchodzi lustrzanie i widać to dopiero po
   postawieniu drzwi po złej stronie ściany.
5. **Rysunek dosuwany lewym górnym rogiem do zera świata** (`origin = -min`).
   Rzuty bywają we współrzędnych geodezyjnych — bez dosunięcia import wygląda
   jak nieudany, bo podkład leży kilometr za widokiem.
6. **Geometria podkładu mieszka w IndexedDB** (`idb-keyval`), dokument trzyma sam
   `blobKey`. Plik `.elplan.json` zostaje mały i — co ważniejsze — nie wynosi
   rzutu architekta poza dysk użytkownika.
7. **Usunięcie podkładu nie kasuje danych z IndexedDB.** Cofnięcie ma przywrócić
   podkład razem z rysunkiem; osierocony wpis kosztuje mniej niż utracony plik.
8. **`Underlay.kind`** (`image` | `dxf`) rozróżnia raster od wektora. Jedna
   transformacja `underlayToWorld` obsługuje oba — dla obrazu `scale` to metry na
   piksel, dla DXF-a mnożnik już przeliczonych metrów.

## Konsekwencje

- Kalibracja dwoma punktami jest nadal potrzebna, ale tylko dla rastra (obraz,
  PDF) — i to jest następny krok, nie warunek działania podkładu.
- Podkład należy do kondygnacji (`Level.underlays`), bo poddasze ma inny rzut niż
  parter. Lista od początku: rzut bywa rozbity na arkusze.
- `dxf` doważa do paczki ~95 kB (24 kB po gzipie): 288 → 383 kB, 89 → 113 kB gzip.
  Akceptowalne; gdyby przeszkadzało, import da się wczytywać leniwie (`import()`
  przy kliknięciu).
- **Znane ograniczenie:** plik `.elplan.json` przeniesiony na inny komputer ma
  wpis podkładu, ale nie ma jego danych (IndexedDB zostaje na tamtej maszynie) —
  podkład po prostu się nie narysuje. Komunikat „brak danych podkładu, wgraj DXF
  ponownie" to zadanie na później; świadomie nie pakujemy rzutu do pliku projektu.
- Tekst, kreskowania i wymiary z DXF-a nie są rysowane — `toPolylines` zwraca samą
  geometrię. Do obrysowania ścian to wystarcza.

[dxf-ref]: https://images.autodesk.com/adsk/files/autocad_2012_pdf_dxf-reference_enu.pdf
