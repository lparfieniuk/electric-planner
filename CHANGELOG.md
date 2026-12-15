# Changelog

All notable changes to this project. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[Semantic Versioning](https://semver.org/).

## [0.1.0] — 2026-12-15

First public release.

### Added
- Floor plans per storey: walls, doors, windows, rooms detected from the wall graph, dimensions.
- Underlays: DXF as vectors, images and PDFs with two-point or automatic calibration.
- Boxes with mechanisms, circuits with breaker, phase, cable and RCD, lighting control groups, boards and risers.
- Cable routing (A*) with metres per circuit, voltage drop and phase balance.
- Audit with over 30 rules, including bathroom zones (PN-HD 60364-7-701) and a new check for boxes on the outer face of a wall.
- Vector print per storey, CSV bill of materials and board schedule, DXF and PNG export, lazy-loaded 3D view.
- Built-in demo: a two-storey house with a cable riser, an RCD per storey and circuits on three phases.

### Fixed
- Print: walls are grey on paper, so sockets and data outlets inside the wall thickness stay visible.
- Demo: boxes on three of the outer walls were mounted on the outer face of the wall.
- Room areas on the plan and on the print are measured between wall faces, like the inner dimensions; they were measured along wall axes.

[0.1.0]: https://github.com/lparfieniuk/electric-planner/releases/tag/v0.1.0
