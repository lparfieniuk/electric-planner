<div align="center">

<img src="public/favicon.svg" alt="" width="72" height="72">

# Electric Planner

**Plan the electrical installation of a multi-storey house in the browser:**<br>
**floor plans, circuits, cable routing, a code audit and a printable sheet. No account, no server.**

[![CI](https://github.com/lparfieniuk/electric-planner/actions/workflows/ci.yml/badge.svg)](https://github.com/lparfieniuk/electric-planner/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)

[**Live demo**](https://lparfieniuk.github.io/electric-planner/) ·
[Polska wersja](README.pl.md) ·
[Architecture decisions](docs/ADR/) ·
[Known limitations](docs/OGRANICZENIA.md)

</div>

![Ground floor of the built-in demo house with routed cables, dimensions and bathroom zones](docs/screenshots/plan.png)

<sub>The built-in demo: a two-storey house with one distribution board and a cable riser (button **Przykład**). Every screenshot in this repo shows that demo, never a real house.</sub>

> [!NOTE]
> **The interface is in Polish on purpose:** the audit follows Polish editions of the standards (PN-HD, PN-EN, N SEP-E-002) and a 230/400 V grid, and a translated UI would suggest it fits other countries' rules. The code and this README are in English.

## Why it exists

The first version was a single HTML file in vanilla JavaScript. It took a real 184 m² house from an empty floor plan to a finished installation: 102 points, about 550 m of cable. It worked, and it showed where it stopped scaling: one storey only, circuits as free text, coloured dots instead of standard symbols, and a 2,300-line file tested by pulling functions out of the HTML with regexes.

Electric Planner is the rebuild: a typed domain model where storeys, circuits and boxes are first-class, a pure TypeScript core with a few hundred unit tests, and a thin React UI on top. The lessons that drove each decision are written down in [`docs/LEKCJE-POPRZEDNIKA.md`](docs/LEKCJE-POPRZEDNIKA.md).

## Features

**Drawing the building**
- Walls drawn as click chains with typed lengths in millimetres, a 10 cm grid and 45° snapping
- Doors, windows and passages anchored parametrically to walls
- Rooms detected automatically from the wall graph and labelled with their clear area, measured between the faces of the walls
- Any number of storeys; the storey below shows as tracing paper, and its walls can be copied up
- Straight stair flights drawn as on architectural plans (walking line, cut line, steps × rise / going), shown as a floor opening on the storey above and as steps in 3D
- Underlays: architect's DXF as vectors with the scale from the file header, images and PDFs calibrated by two points, PDFs also calibrated automatically from the dimensions on the drawing

**Designing the installation**
- Boxes on a wall or free-standing, each with a mounting height and several mechanisms: 230 V and 400 V sockets, switches, TV/data outlets, ceiling outlets
- Circuits with breaker, phase, cable cross-section and RCD; control groups for lighting; distribution boards and risers that connect storeys
- Cable routing with A* on a grid, with metres per circuit and per cable type
- Voltage drop per circuit and a one-click phase balance across L1/L2/L3
- Bathroom zones from PN-HD 60364-7-701, calculated from the bath or shower tray outline

**Checking it**
- An audit with over 30 rules: bathroom zones, 400 V circuits, stairway switching, collisions with openings, gaps in walls, rooms without a socket or a light, points per circuit
- Clicking a finding pans the plan to it and selects the element
- A clean-up panel that fixes in bulk what the audit reports: switch heights, boxes in one frame, missing circuits, numbering

**Handing it over**
- Vector print per storey with a title block and a scale bar
- Bill of materials as CSV (with cable slack and rounding to whole reels), board schedule as CSV with voltage drop, DXF and PNG export of the plan
- A 3D view of the same model, loaded lazily so it does not slow down the first paint

**Keeping your data**
- Autosave to the browser after one second of inactivity, with the last ten snapshots restorable
- Projects saved as `.elplan.json`, validated with Zod and migrated forward from older schema versions
- Import of files from the previous version of the app

## Screenshots

| | |
| :---: | :---: |
| ![Upper storey of the demo house with the ground floor shown underneath as tracing paper](docs/screenshots/upper-floor.png) | ![3D view of the demo house with fixtures on the inner faces of the walls, coloured by circuit](docs/screenshots/view-3d.png) |
| **Second storey.** The floor below shows through as tracing paper; a cable riser carries the circuits down to the board. | **3D view.** The same model in 3D, with fixtures at their mounting heights. |
| ![Audit panel listing findings for the current storey](docs/screenshots/audit.png) | ![Sidebar with phase balance per phase and cable lengths per circuit](docs/screenshots/circuits-and-routing.png) |
| **Audit.** Findings for the current storey; each one links to its place on the plan. | **Phases and cable lengths.** Load per phase after balancing, and routed metres per circuit. |

<p align="center">
  <img src="docs/screenshots/print.png" alt="Printable sheet with the plan, dimensions, scale bar and title block" width="80%"><br>
  <sub><b>Print.</b> A vector sheet at 1:50 with a title block, ready for the electrician.</sub>
</p>

## Engineering practices

- **494 tests in 30 files**, most of them on the domain core; the whole suite runs in under a second.
- **Architecture Decision Records** for every choice that was not obvious: units, the routing algorithm, the 3D view, vector print, dimensioning ([`docs/ADR/`](docs/ADR/)).
- **Measured, not guessed.** Routing a storey with 102 boxes takes 12 ms and the full audit 2.5 ms, so a web worker was not worth adding. A synthetic A0 PDF underlay with 100,000 segments imports in 2.8 s without freezing the tab.
- **Tested on other people's files.** 14 public DXF plans and 5 public PDF building designs went through the import and found 6 bugs that hand-written test fixtures could not.
- **Honest about limits.** Every value taken from a secondary source instead of the original standard is listed with its source.
- **AI-assisted, with written rules.** The code was written together with AI coding agents. The rules they follow are in [`CLAUDE.md`](CLAUDE.md) and [`AGENTS.md`](AGENTS.md).

## Getting started

Requirements: **Node.js 22.12+** and **pnpm 11**.

```bash
git clone https://github.com/lparfieniuk/electric-planner.git
cd electric-planner
pnpm install
pnpm dev
```

Open http://localhost:5173 and click **Przykład** to load the two-storey demo house.

| Command                   | What it does                                                          |
| ------------------------- | --------------------------------------------------------------------- |
| `pnpm dev`                | development server                                                    |
| `pnpm test`               | domain core tests (Vitest)                                            |
| `pnpm test:cov`           | tests with a coverage report in `coverage/`                           |
| `pnpm build`              | type check and production build                                       |
| `pnpm check` / `pnpm fix` | lint and format with Biome                                            |
| `pnpm sprawdz <file>`     | route, measure and audit a saved `.elplan.json` from the command line |

<details>
<summary><strong>Keyboard shortcuts</strong></summary>

| Key / gesture             | Action                                                                |
| ------------------------- | --------------------------------------------------------------------- |
| `V`                       | select tool (drag pans the view)                                      |
| `W`                       | draw walls, one click after another                                   |
| digits + `Enter`          | wall length in millimetres: point the direction, type `4200`, confirm |
| `D` / `O` / `P`           | door / window / passage                                               |
| `B` / `L`                 | box / luminaire                                                       |
| `Del`                     | delete the selection                                                  |
| `Esc`                     | cancel the current operation                                          |
| `Ctrl/Cmd + Z`, `+ Shift` | undo / redo                                                           |
| `Shift` + drag            | box selection and bulk edit                                           |
| `Ctrl/Cmd + C` / `V`      | copy and paste fixtures, on the same storey or another one            |
| mouse wheel               | zoom at the cursor                                                    |
| right mouse button        | pan in any tool                                                       |

The in-app **Skróty** panel lists the same shortcuts.

</details>

## Tech stack

| Layer           | Choice                                                             |
| --------------- | ------------------------------------------------------------------ |
| Language        | TypeScript 7 (native compiler), strict mode                        |
| UI              | React 19, Tailwind CSS 4, lucide-react icons                       |
| State           | Zustand 5 + Immer, with undo/redo                                  |
| 2D plan         | Canvas 2D, drawn imperatively from the model                       |
| 3D view         | three.js + React Three Fiber, lazy-loaded                          |
| File format     | Zod 4 schemas with versioned migrations                            |
| Underlays       | `dxf` parser, pdf.js in a web worker, IndexedDB for large geometry |
| Build           | Vite 8                                                             |
| Tests           | Vitest 5 with V8 coverage                                          |
| Lint and format | Biome 2                                                            |

The reasons behind each choice, and the alternatives that lost, are in [ADR 0001](docs/ADR/0001-stack.md).

## Architecture

```mermaid
flowchart LR
    subgraph core["src/core · pure TypeScript, no DOM"]
        model["model + Zod schema"]
        geo["geometry · rooms · openings"]
        elec["circuits · zones · routing (A*)"]
        audit["audit · tidy · inventory"]
        io["DXF import/export · legacy import"]
    end
    subgraph app["src/app · thin UI layer"]
        store["Zustand store<br/>undo / redo / autosave"]
        canvas["Canvas 2D plan"]
        three["3D view (lazy)"]
        exports["print · CSV · PNG"]
    end
    model --> geo --> elec --> audit
    core --> store
    store --> canvas
    store --> three
    store --> exports
```

The domain core is the only protected layer. Geometry, circuits, routing and the audit know nothing about React or the canvas, so all of them are tested in plain Node. The UI reads the model and draws it; swapping the renderer would not touch a single rule.

Rules that shaped the code from the first commit:
1. **No DOM in the domain core.** Everything that computes is testable without a browser.
2. **A storey is part of the model from day one.** Nothing assumes a single level.
3. **If there can be more than one, it is a list.** The previous version needed three migrations because single fields turned into lists.
4. **No backend, no telemetry.** A floor plan reveals a home's layout; it stays on the user's disk.
5. **Standards are verified at the source.** Values come with a link in [`docs/NORMY.md`](docs/NORMY.md), and what could not be verified is listed in [`docs/OGRANICZENIA.md`](docs/OGRANICZENIA.md).

```
src/
├── core/    domain model, geometry, routing, audit — pure TypeScript with tests next to each module
├── app/     Zustand store, Canvas renderer, 3D scene, panels, export
└── App.tsx  layout and toolbar
docs/
├── ADR/     13 architecture decision records
└── *.md     standards, limitations, research, roadmap
tools/       command-line checks that run the same core on a saved project
```

## Documentation

The design documents are in Polish, like the product.

| Document                                                   | Contents                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------------ |
| [`BRIEF.md`](BRIEF.md)                                     | product and architecture brief, scope, roadmap history       |
| [`docs/ADR/`](docs/ADR/)                                   | architecture decision records                                |
| [`docs/NORMY.md`](docs/NORMY.md)                           | standards, symbols and drawing conventions, with sources     |
| [`docs/OGRANICZENIA.md`](docs/OGRANICZENIA.md)             | what the app does not know, and where each number comes from |
| [`docs/LEKCJE-POPRZEDNIKA.md`](docs/LEKCJE-POPRZEDNIKA.md) | lessons from the previous version                            |
| [`docs/SCIEZKI-KRYTYCZNE.md`](docs/SCIEZKI-KRYTYCZNE.md)   | manual end-to-end test protocol                              |
| [`docs/ROADMAP.md`](docs/ROADMAP.md)                       | what is next                                                 |

## Disclaimer

Electric Planner is a planning aid. **It does not replace a design by a licensed electrical engineer**, and its audit is not a compliance certificate. The same notice is shown in the app and on every printout.

## Privacy

The app sends no data anywhere: there is no backend, no analytics and no account. Projects and underlays stay in your browser and in the files you save. Real floor plans and user projects never enter this repository; `.gitignore` blocks them.

## Contributing

Issues and pull requests are welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the setup and the few rules the code follows.

## License

[MIT](LICENSE) © Łukasz Parfieniuk
