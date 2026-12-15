# Contributing

Thanks for taking a look. Electric Planner is a small project with a few firm rules; reading them first saves a review round.

## Setup

Requirements: Node.js 22.12+ and pnpm 11.

```bash
pnpm install
pnpm dev        # http://localhost:5173
```

Before you open a pull request, run the same checks as CI:

```bash
pnpm check      # Biome lint + format (pnpm fix applies fixes)
pnpm test       # Vitest
pnpm build      # type check + production build
```

## Rules the code follows

The full list, in Polish, is in [`CLAUDE.md`](CLAUDE.md). The short version:
1. **No DOM in `src/core/`.** Geometry, circuits, routing and the audit are plain TypeScript that runs in Node. The UI in `src/app/` stays thin.
2. **Storeys exist from the start.** Nothing may assume a single level.
3. **If there can be more than one, make it a list.**
4. **No backend and no telemetry.** Do not add network calls.
5. **New logic comes with a test** in Vitest, next to the module. `src/core/routing.test.ts` is the reference.
6. **Standards are cited, never recalled.** A new rule or limit needs its source in [`docs/NORMY.md`](docs/NORMY.md); a value from a secondary source also goes into [`docs/OGRANICZENIA.md`](docs/OGRANICZENIA.md).
7. **Nothing private in the repo.** No real floor plans, site photos or saved projects of a real building. Use the built-in demo (`src/core/demo.ts`) for examples and screenshots.

Decisions that are not obvious get a short ADR in [`docs/ADR/`](docs/ADR/): context, decision, consequences.

## Language

Code, comments in new code, commit messages and pull requests: English is preferred. The UI and the audit messages are Polish on purpose, because the rules follow Polish standards; see the note in the [README](README.md).

## Commits

Small commits with a clear message in the imperative mood, for example `fix: keep wall snapping at 45° after undo`. Conventional Commit prefixes (`feat`, `fix`, `docs`, `chore`, `refactor`, `test`) are welcome.
