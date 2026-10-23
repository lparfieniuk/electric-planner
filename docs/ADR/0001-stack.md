# ADR 0001 — Stack aplikacji

**Status:** przyjęty · **Data:** 2026-08-11

## Kontekst

Poprzednik to jeden plik HTML, 2300 linii vanilla JS bez builda. Działa,
ale testy musiały wyciągać funkcje z HTML-a regexem, a dodanie kondygnacji
oznaczałoby przepisanie wszystkiego. Nowe repo dobiera narzędzia pod jedno
nietypowe kryterium: **kod powstaje z AI**, więc wygrywa to, co modele znają
najlepiej i co ma najwięcej aktualnej dokumentacji.

## Decyzja

| Warstwa | Wybór | Wersja przy starcie |
|---|---|---|
| Menedżer pakietów | pnpm | 11.15 |
| Build | Vite | 8.2 |
| Język | TypeScript (kompilator natywny) | 7.0 |
| UI | React | 19.2 |
| Styl | Tailwind CSS v4 (`@tailwindcss/vite`) | 4.3 |
| Ikony | lucide-react | 1.31 |
| Stan | Zustand + Immer | 5.0 / 11.1 |
| Rzut 2D | Canvas 2D, imperatywnie | — |
| Format pliku | Zod | 4.4 |
| Testy | Vitest | 4.1 |
| Lint + format | Biome | 2.5 |

Uzasadnienia poszczególnych pozycji: `BRIEF.md` §4.

**Rdzeń domenowy** (`src/core/`) to czysty TS: zero React, zero DOM, zero canvasu.
UI (`src/app/`, `src/App.tsx`) jest cienki i wymienny.

## Konsekwencje

- **TypeScript 7** działa (`tsc -b` + Vite build przechodzą), ale jest świeży:
  usunięto w nim m.in. opcję `baseUrl` — aliasy trzymamy w `paths` względem
  `tsconfig`. Jeśli jakieś narzędzie przestanie nadążać, zejście na 5.x/6.x jest
  tanie i nie wymaga zmian w kodzie.
- **Biome zamiast ESLint + Prettier** — jedno narzędzie, `pnpm check` / `pnpm fix`.
  Wymaga włączenia `css.parser.tailwindDirectives`, inaczej nie parsuje `@theme`.
- **Bez shadcn/ui na starcie.** Wchodzi przy pierwszym komponencie, którego nie
  opłaca się pisać ręcznie (dialog, select, tooltip, popover). Przyciski i pola
  na jednej klasie Tailwinda nie potrzebują biblioteki.
- **Bez oxlint** — szablon Vite go dodaje, ale dublowałby Biome.
- Bez backendu, bez telemetrii, hosting statyczny. Plik projektu zostaje na dysku
  użytkownika.
- 3D (three.js + react-three-fiber) świadomie poza MVP.
