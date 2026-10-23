# Project research — electric-planner (dev reference)

Snapshot: 2026-10-22, branch `main`, HEAD `bea32e9`. Re-verify versions before pinning.
Evidence tags: `observed` (read in repo/registry this session), `listed` (index/catalogue says so), `lead` (secondary source only, verify before relying).

## 1. Repo state

- Uncommitted at snapshot: `CLAUDE.md`, `docs/NORMY.md`, `docs/ROADMAP.md` (modified); `AGENTS.md`, `docs/RESEARCH-WYMIAROWANIE.md` (untracked). Commit or review before branch switch.
- Ahead of origin by 10 commits, behind 0.
- Source size (lines, `rg -c ''`): `src/app/Scene3d.tsx` 944 · `src/App.tsx` 918 · `src/app/store.ts` 870 · `src/app/Canvas.tsx` 863 · `src/app/Inspector.tsx` 680.
- Layout:
  - `src/core/` — pure domain TS, no DOM/React (geometry, rooms, openings, boxes, circuits, routing (A*), audit, zones, collisions, inventory, dxf, dxf-export, underlay, legacy-import, model3d, walk, tidy, units, project, model). Each has a `*.test.ts`.
  - `src/app/` — UI glue (Canvas 2D, Scene3d, panels, store, persistence, export, plan-render, palette, symbols).
  - `tools/sprawdz-zapis.ts` — save-check script (`pnpm sprawdz`).
  - `dist/`, `coverage/` — build/coverage output in tree (check `.gitignore` before committing).
- Tests: Vitest; ~25 `*.test.ts` files in `src/`.

## 2. Scripts (`package.json`, observed)

| Script | Command |
|---|---|
| dev | `vite` |
| build | `tsc -b && vite build` |
| test | `vitest run` |
| test:cov | `vitest run --coverage` |
| check | `biome check .` |
| fix | `biome check --write .` |
| sprawdz | `jiti tools/sprawdz-zapis.ts` |

Package manager: pnpm (`pnpm-lock.yaml`).

## 3. Dependency versions — pinned vs registry (npm, 2026-10-22)

| Package | Pinned in `package.json` | Latest on npm | Note |
|---|---|---|---|
| react / react-dom | ^19.2.8 | 19.3.1 | minor |
| vite | ^8.2.1 | 8.3.5 | minor |
| vitest | ^4.1.10 | 5.0.5 | **major** — read migration notes before bump |
| @vitest/coverage-v8 | 4.1.10 (exact) | — | must match vitest major |
| three | 0.185.1 (exact) | 0.186.1 | minor, pinned exact |
| @types/three | ^0.185.4 | — | keep in step with three |
| @react-three/fiber | 9.7.0 (exact) | 9.8.2 | |
| zustand | ^5.0.14 | 5.0.16 | |
| zod | ^4.4.3 | 4.6.7 | v4 API |
| immer | ^11.1.16 | 11.2.9 | |
| lucide-react | ^1.31.0 | 1.61.0 | |
| pdfjs-dist | ^6.2.108 | 6.4.299 | |
| @types/react | ^19.2.17 | 19.3.0 | |
| @biomejs/biome | ^2.5.7 | 2.6.2 | |
| typescript | ^7.0.2 | 7.0.2 | current |
| tailwindcss / @tailwindcss/vite | ^4.3.3 | 4.3.3 | current |
| dxf | 5.3.1 (exact) | — | not checked |
| svgcanvas | 2.6.0 (exact) | — | not checked |
| idb-keyval | ^6.3.0 | 6.3.0 | current |

Gaps:
- `BRIEF.md` §4 names **shadcn/ui + Radix + lucide**. `package.json` has no `radix-ui`/`shadcn` deps. Either not adopted yet or brief stale — decide and update one of them.
- `BRIEF.md` §4 names Cloudflare Pages hosting; no deploy config in repo.
- Exact pins (three, r3f, svgcanvas, dxf) will not auto-update; bump deliberately.

Policy (`CLAUDE.md` rule 6): newest stable, but a major must be supported by the rest of the toolchain. Vitest 5 is the only major gap above.

## 4. Architecture decisions (`docs/ADR/`)

| ADR | Topic |
|---|---|
| 0001 | Stack |
| 0002 | Document model |
| 0003 | Units: model in metres, UI in millimetres |
| 0004 | Underlay: DXF before raster |
| 0005 | Openings and fixtures: parametric anchor, temporary symbols |
| 0006 | Cable routing: A* port from predecessor |
| 0007 | Import of predecessor v4 JSON |
| 0008 | Wet zones PN-HD 60364-7-701 + only furniture in model |
| 0009 | Distribution board as document (schema v4) |
| 0010 | Autosave in browser (IndexedDB, 10 snapshots) |
| 0011 | 3D view: second view of same model |
| 0012 | Vector print: one drawing code, two contexts |

Core invariants (from `CLAUDE.md`, `BRIEF.md`):
- Domain core has no DOM/React/canvas.
- Levels (`levels[]`) are in the model from the start.
- No backend, no telemetry; data stays on user disk.
- Norms verified at source, recorded in `docs/NORMY.md` with links; no memory-based values.
- New logic gets one Vitest test on core.
- No private data in repo (no real floor plans, no photos).

## 5. Domain research

### 5.1 Repo docs map

| File | Content |
|---|---|
| `BRIEF.md` | product brief, data model sketch, stack rationale, MVP and post-MVP (P1–P9) history |
| `docs/NORMY.md` | norm/convention base with sources and open items (§1–§9) |
| `docs/OGRANICZENIA.md` | what the app does not know; norms from secondary sources; access to originals |
| `docs/ROADMAP.md` | next work plan |
| `docs/SCIEZKI-KRYTYCZNE.md` | manual critical-path test protocol |
| `docs/RESEARCH-PLANNERY.md` | research on existing planners |
| `docs/RESEARCH-WYMIAROWANIE.md` | dimensioning research (uncommitted) |
| `docs/LEKCJE-POPRZEDNIKA.md` | lessons from predecessor project |

### 5.2 Open norm items — verified this session

- **PN-HD 60364-7-701 has a 2025 edition.** Catalogue title: `SIST HD 60364-7-701:2025 — Electrical Safety for Baths and …` (standards.iteh.ai). Tag: `listed`. `NORMY.md` §4 and `src/core/zones.ts` should state which edition they reflect. Action: check edition in `NORMY.md` §4.1 against 2025 text (paid original; access via `OGRANICZENIA.md` §1).
- **Zone geometry, secondary sources only (tag `lead`):**
  - Zone 1 bounded by vertical surface around bath/shower basin.
  - Zone 1 extended to 1.20 m radius for showers without basin.
  - Zone 2 = 0.6 m beyond zone 1 border.
  - Zone heights limited by highest shower outlet or 2.25 m, whichever higher.
  - Source: IET Electrical section-701 article (UK, BS 7671) and electrical-installation.org (IEC 60364-7-701 wiki). These are UK/IEC wording, **not** the PN text. Do not copy values into `zones.ts` without the PN/HD original.
- **UK variant (lead, do not transfer):** 230 V socket allowed in bathroom only ≥3 m horizontally from zone 1 (BS 7671 reg 701.512.3). PN position unknown — verify in original.
- **IEC 60617 symbol database:**
  - ~1900 symbols, identifiers `S00xxx` (e.g. `S00457` socket outlet general, `S00460` socket with protective contact, `S00466` on/off switch, `S00471` two-way single-pole switch, `S00473` dimmer, `S00475` push-button, `S00481` lighting outlet position). Tag: `listed` (IEC webstore preview).
  - Full database paid (CHF 710 first year, per `NORMY.md` §1.1). Free mirrors are unreliable; do not cite them as norm text.
  - Symbol IDs are usable as cross-references in `NORMY.md` (`S00xxx`) without the paid text if we cite only the ID and name, marked `listed`.
- **Ramka / cyfra przy symbolu:** already settled in `NORMY.md` §1.1 (count digit = multiplicity of one apparatus, not frame composition). No change.

### 5.3 Items still unverified (no source found this session)

- PN-EN 60617 symbol shapes for: luminaire, junction box, distribution board, cable in wall/floor. Needs IEC/PN copy or a verified free reproduction. Do not draw from memory.
- Mounting heights (BRIEF §5.4: switches 1.20 m, bedside 0.60 m) — no source yet.
- Minimum socket counts per room, circuit point limits — `NORMY.md` §5/§7 open.

## 6. Development guidance (derived)

- Before a norm-based change: update `docs/NORMY.md` with source link, then code, then test.
- Before a dependency bump: check changelog, run `pnpm test`, `pnpm build`, `pnpm check`.
- Vitest 5 bump: separate branch; coverage plugin must move with it.
- Browser verification: serve over HTTP (`file://` blocks resources — `CLAUDE.md`).
- Print/plan verification: `getBBox()` lies under transforms (see memory note in project).

## 7. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Norm text from secondary source treated as PN | wrong audit rules, false green audit | `OGRANICZENIA.md` §1 flag; tag `lead` |
| PN-HD 60364-7-701 edition drift (2025) | zone rules out of date | confirm edition in `NORMY.md` §4 |
| Vitest major lag | toolchain drift | plan bump separately |
| Uncommitted doc changes | loss on branch switch | commit or stash |
| `dist/` and `coverage/` in tree | repo noise, possible private artefacts | confirm `.gitignore` covers them |
| Repo private; BRIEF §8 publication | private data leak if public | keep plans/photos out (`CLAUDE.md` rule 9) |

## 8. Sources

- npm registry: `npm view <pkg> version` (2026-10-22).
- Repo files as listed in §1–§5.
- SIST HD 60364-7-701:2025 catalogue entry — https://standards.iteh.ai/catalog/standards/sist/4a146cf5-330b-4de1-a832-9e62e683f408/sist-hd-60364-7-701-2025
- IEC 60617 database preview — https://webstore.iec.ch/en/iec_catalog/product/preview/?id=L3B1Yi9wZGYvcHJldmlldy9pbmZvX2llYzYwNjE3e2VkMS4wfWIucGRm
- Electrical Installation Guide, bathroom — https://www.electrical-installation.org/enwiki/Bathroom_electrical_installation
- IET, section 701 — https://electrical.theiet.org/media/1450/section-701.pdf
