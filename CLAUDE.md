# Electric Planner — zasady projektu

## Project context

- Electrical-installation planner for multi-storey buildings: floor plans, circuits, routing, audit, printouts. Runs fully in the browser, no server.
- Product brief: `BRIEF.md`. Rules below are the source of truth.

Aplikacja do projektowania instalacji elektrycznych w budynkach
wielokondygnacyjnych. Kontekst: `BRIEF.md`. Lekcje z poprzednika:
`docs/LEKCJE-POPRZEDNIKA.md`.

## Twarde zasady

1. **Rdzeń domenowy bez DOM.** Geometria, obwody, trasowanie, audyt — czysty TS,
   testowalny bez przeglądarki. UI jest cienki i wymienny.
2. **Kondygnacja jest w modelu od początku.** Nic nie zakłada jednego poziomu.
3. **Jeśli czegoś może być więcej niż jedno — od razu lista.** Poprzednik ma trzy
   migracje w locie, bo pola pojedyncze stawały się listami.
4. **Zero backendu, zero telemetrii.** Dane zostają na dysku użytkownika.
5. **Nie zgaduj — sprawdź w dokumentacji.** API biblioteki, flaga CLI, składnia
   konfiguracji, zachowanie frameworka: jeśli nie masz pewności, sięgnij po
   **aktualną dokumentację** (MCP `context7`, oficjalne docs, rejestr npm), zanim
   napiszesz linijkę. Wymyślona nazwa metody wygląda identycznie jak prawdziwa i
   kosztuje rundę debugowania. Nie masz jak zweryfikować — powiedz to wprost
   zamiast wypełniać lukę czymś prawdopodobnym.
6. **Najnowsze stabilne wersje.** Sprawdzaj aktualne wydania przed instalacją i nie
   sugeruj się przykładami sprzed lat, które modele mają wyuczone najgłębiej
   (klasowe komponenty Reacta, `webpack`, ESLint + Prettier zamiast Biome,
   CommonJS). Wybieramy to, co jest dobre **dziś** — z jednym wyjątkiem: świeżość
   nie może wygrywać z działaniem. Wersja major wydana wczoraj, której nie wspiera
   reszta narzędzi, to nie jest „najnowsze i najlepsze".
7. **Domena przed kodem.** Normy, symbole i konwencje rysunku branżowego —
   zweryfikowane u źródła i zapisane w `docs/NORMY.md` z linkami. Nigdy z pamięci.
8. **Nowa logika = jeden test.** Vitest, na rdzeniu. Wzór dyscypliny:
   `src/core/routing.test.ts`.
9. **Nic prywatnego w repo.** Rzuty architekta, zdjęcia budowy, projekt konkretnego
   domu — nigdy. Repo ma być gotowe do upublicznienia w każdej chwili.

## Stack

React + TypeScript + Vite, Tailwind v4 + shadcn/ui, Zustand, Canvas 2D na rzut,
Zod na format pliku, Vitest, Biome. Trzy-D (three.js + react-three-fiber) jako
drugi widok tego samego modelu — rzut 2D rysuje geometrię, 3D stawia osprzęt
(`docs/ADR/0011-widok-3d.md`); ładowany leniwie, żeby nie obciążał startu.
Uzasadnienia i alternatywy: `BRIEF.md` §4. Dobór podporządkowany temu, że kod
powstaje z AI — wygrywa to, co modele znają najlepiej.

## Decyzje architektoniczne

Zapisujemy w `docs/ADR/` (numerowane, krótkie: kontekst → decyzja → konsekwencje).

## Weryfikacja w przeglądarce

`file://` blokuje wczytywanie zasobów. Zawsze przez serwer HTTP.
