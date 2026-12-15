/** Fabryki i operacje na dokumencie projektu. Czyste funkcje, zero DOM. */
import { wallDir, wallLength } from "./geometry";
import {
	type Anchor,
	Board,
	Box,
	Level,
	Luminaire,
	Mechanism,
	Opening,
	Project,
	Riser,
	SCHEMA_VERSION,
	Stair,
	type Vec2,
	type Wall,
	WetFixture,
} from "./model";
import { fitOpenings, OPENING_DEFAULTS, openingsOnWall } from "./openings";

/**
 * `crypto.randomUUID` istnieje tylko w bezpiecznym kontekście — po wejściu na
 * dev-serwer po adresie IP w LAN-ie (telefon, tablet) go nie ma i aplikacja
 * wywalałaby się przy imporcie modułu.
 */
export const id = (prefix: string): string =>
	`${prefix}_${(crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)).slice(0, 8)}`;

/** `Level.parse` wypełnia puste listy i wartości domyślne — bez powielania ich tutaj. */
export function createLevel(name: string, elevation: number, height = 2.7): Level {
	return Level.parse({ id: id("lvl"), name, elevation, height });
}

export function createProject(name = "Nowy projekt"): Project {
	return Project.parse({
		schemaVersion: SCHEMA_VERSION,
		meta: { name, createdAt: new Date().toISOString() },
		levels: [createLevel("Parter", 0)],
	});
}

export function createWall(
	a: { x: number; y: number },
	b: { x: number; y: number },
	thickness = 0.12,
): Wall {
	return { id: id("w"), a, b, thickness, structural: false };
}

export function createOpening(
	wallId: string,
	kind: Opening["kind"],
	off: number,
	width: number,
): Opening {
	const d = OPENING_DEFAULTS[kind];
	return Opening.parse({ id: id("op"), wallId, kind, off, width, height: d.height, sill: d.sill });
}

export function createMechanism(kind: Mechanism["kind"]): Mechanism {
	return Mechanism.parse({ id: id("mch"), kind });
}

export function createBox(anchor: Anchor, h: number, mechanisms: Mechanism[] = []): Box {
	return Box.parse({
		id: id("box"),
		anchor,
		h,
		frameModules: Math.max(1, mechanisms.length),
		mechanisms,
	});
}

export function createLuminaire(at: Vec2, h: number | null = null): Luminaire {
	return Luminaire.parse({ id: id("lum"), at, h });
}

/** Domyślny obrys: wanna 1,70 × 0,75 m, brodzik 0,90 × 0,90 m (typowe wyroby). */
export const WET_FIXTURE_SIZE: Record<WetFixture["kind"], { w: number; d: number }> = {
	bathtub: { w: 1.7, d: 0.75 },
	shower: { w: 0.9, d: 0.9 },
};

export function createWetFixture(kind: WetFixture["kind"], at: Vec2): WetFixture {
	return WetFixture.parse({ id: id("wet"), kind, at, ...WET_FIXTURE_SIZE[kind] });
}

/** Bieg wznoszący się wzdłuż +x od punktu `at`; resztę ustawia inspektor. */
export function createStair(at: Vec2, rot = 0): Stair {
	return Stair.parse({ id: id("str"), at, rot });
}

export function createBoard(levelId: string, at: Vec2, name = "Rozdzielnica"): Board {
	return Board.parse({ id: id("brd"), levelId, name, at });
}

/** Pion domyślnie przebija tylko kondygnację, na której postawiono — resztę dorycza inspektor. */
export function createRiser(at: Vec2, levelId: string): Riser {
	return Riser.parse({ id: id("rsr"), at, levelIds: [levelId] });
}

/**
 * Rozdzielnica zasilająca daną kondygnację: własna, a jak jej nie ma —
 * pierwsza w dokumencie (obwody bez przypisania też tam trafiają).
 * Trasowanie i audyt MUSZĄ pytać o to samo, inaczej audyt orzeka o innej
 * rozdzielnicy niż ta, do której faktycznie policzono kabel.
 */
export function boardForLevel(p: Project, levelId: string): Board | undefined {
	return p.boards.find((b) => b.levelId === levelId) ?? p.boards[0];
}

/** Poniżej tego dwa punkty uznajemy za ten sam — milimetr na rzucie domu. */
const SAME_POINT = 1e-6;

/**
 * Zmiana geometrii ściany w jednym miejscu. Otwory i osprzęt są zakotwiczone
 * parametrycznie (`off` od punktu A), więc zachowanie zależy od tego, co się ze
 * ścianą stało:
 *
 * - **przesunięcie całej ściany** (oba końce o ten sam wektor) — `off` zostaje,
 *   czyli otwory i osprzęt jadą razem ze ścianą;
 * - **ruszony koniec** — punkt A przestaje być tam, gdzie był, więc `off`
 *   pomniejszamy o przesunięcie wzdłuż ściany. Bez tego drzwi 4 m od A przy
 *   skróceniu ściany od strony A znikałyby, choć fizycznie nadal są w ścianie.
 *
 * Na koniec to, co nie mieści się w nowej długości, jest przycinane albo
 * usuwane (`fitOpenings`), a kotwice osprzętu dociągane do końców.
 *
 * Mutuje `level` — jest wołane wewnątrz `produce` z immera.
 */
export function reshapeWall(level: Level, wallId: string, a: Vec2, b: Vec2): void {
	const wall = level.walls.find((w) => w.id === wallId);
	if (!wall) return;
	// Kliknięcie zaznaczające potrafi wysłać „zmianę" na te same współrzędne —
	// bez tego każde takie kliknięcie dopisywałoby wpis do historii cofania
	// (nowy obiekt punktu = immer widzi zmianę) i kasowało stos ponowienia.
	const da = { x: a.x - wall.a.x, y: a.y - wall.a.y };
	const db = { x: b.x - wall.b.x, y: b.y - wall.b.y };
	if (Math.hypot(da.x, da.y) < SAME_POINT && Math.hypot(db.x, db.y) < SAME_POINT) return;

	const dir = wallDir(wall);
	const rigid = Math.hypot(da.x - db.x, da.y - db.y) < SAME_POINT;
	const shift = rigid ? 0 : da.x * dir.x + da.y * dir.y;

	wall.a = { ...a };
	wall.b = { ...b };

	const length = wallLength(wall);
	const moved = openingsOnWall(level.openings, wallId).map((o) =>
		shift === 0 ? o : { ...o, off: o.off - shift },
	);
	const kept = new Map(fitOpenings(moved, length).map((o) => [o.id, o]));
	level.openings = level.openings.flatMap((o) =>
		o.wallId === wallId ? (kept.get(o.id) ? [kept.get(o.id) as Opening] : []) : [o],
	);

	for (const box of level.boxes) {
		if (box.anchor.kind === "wall" && box.anchor.wallId === wallId) {
			box.anchor.off = Math.min(Math.max(box.anchor.off - shift, 0), length);
		}
	}
}

/** Kasowanie ściany zabiera jej otwory i osprzęt — inaczej zostają sieroty w pliku. */
export function removeWall(level: Level, wallId: string): void {
	level.walls = level.walls.filter((w) => w.id !== wallId);
	level.openings = level.openings.filter((o) => o.wallId !== wallId);
	level.boxes = level.boxes.filter(
		(b) => !(b.anchor.kind === "wall" && b.anchor.wallId === wallId),
	);
}

export const levelById = (p: Project, levelId: string): Level | undefined =>
	p.levels.find((l) => l.id === levelId);

/** Kondygnacja bezpośrednio pod daną — źródło „kalki" i kopiowania ścian. */
/**
 * Druga kondygnacja dla nowo stawianego pionu. Pion przebijający JEDNĄ
 * kondygnację nie robi nic — trasowanie po cichu spada na trasę zastępczą po
 * bieżącym poziomie, więc metraż wychodzi jak bez pionu, a na rzucie pion
 * stoi. Domyślnie łączymy z kondygnacją rozdzielnicy (tam i tak biegnie
 * zasilanie), a jak rozdzielnica jest tutaj — z sąsiednią niżej, a w ostateczności
 * wyżej. Zwraca null, gdy kondygnacja jest jedyna: wtedy pion faktycznie nie ma
 * z czym się połączyć i decyzja należy do inspektora.
 */
export function riserPartnerLevel(p: Project, levelId: string): string | null {
	const board = boardForLevel(p, levelId);
	if (board && board.levelId !== levelId && p.levels.some((l) => l.id === board.levelId))
		return board.levelId;
	const lvl = levelById(p, levelId);
	if (!lvl) return null;
	const below = levelBelow(p, levelId);
	if (below) return below.id;
	const above = p.levels
		.filter((l) => l.elevation > lvl.elevation)
		.sort((a, b) => a.elevation - b.elevation)[0];
	return above?.id ?? null;
}

export function levelBelow(p: Project, levelId: string): Level | undefined {
	const lvl = levelById(p, levelId);
	if (!lvl) return undefined;
	return p.levels
		.filter((l) => l.elevation < lvl.elevation)
		.sort((a, b) => b.elevation - a.elevation)[0];
}

/**
 * Wczytanie pliku projektu: walidacja i wersjonowanie w jednym miejscu.
 *
 * Migracje:
 * - v1 → v2: obwody dostają `kW` i `phase`,
 * - v2 → v3: kondygnacje dostają `wetFixtures` (wanny i brodziki do stref),
 * - v3 → v4: `rcd: boolean` znika na rzecz listy `rcds` i `circuit.rcdId`;
 *   dochodzi metryka dokumentu i numer obwodu,
 * - v4 → v5: kondygnacje dostają `stairs`. Addytywna — ale numer i tak rośnie,
 *   bo starsza aplikacja po cichu wycięłaby schody z pliku, a tak odmówi
 *   otwarcia z komunikatem „zaktualizuj".
 *
 * Pierwsze dwie były czysto addytywne. Trzecia PRZEPISUJE dane: obwody
 * z `rcd: true` dostają jedną wspólną różnicówkę „RCD1" 30 mA typ A — tak
 * wyglądał stan faktyczny, bo starszy format nie umiał rozróżnić dwóch.
 */
/** v1–v3 → v4: `rcd: boolean` na wspólną różnicówkę, reszta pól z domyślnych. */
function migrateToV4(data: Record<string, unknown>): Record<string, unknown> {
	const circuits = Array.isArray(data.circuits) ? (data.circuits as Record<string, unknown>[]) : [];
	const anyRcd = circuits.some((c) => c.rcd === true);
	const rcd = { id: id("rcd"), name: "RCD1", rating: 30, type: "A" as const };
	return {
		...data,
		schemaVersion: SCHEMA_VERSION,
		rcds: anyRcd ? [rcd] : [],
		circuits: circuits.map(({ rcd: had, ...rest }, i) => ({
			...rest,
			nr: typeof rest.nr === "number" ? rest.nr : i + 1,
			rcdId: had === true ? rcd.id : null,
		})),
	};
}

/**
 * Walidacja z komunikatem dla człowieka: pierwsze naruszenie jako ścieżka pola
 * i opis, zamiast surowej listy błędów Zod w JSON-ie.
 */
function validated(data: unknown): Project {
	const result = Project.safeParse(data);
	if (result.success) return result.data;
	const issue = result.error.issues[0];
	const where = issue.path.join(".") || "plik";
	throw new Error(
		`Plik ma niepoprawne dane w polu ${where} (${issue.message}) i nie da się go wczytać bez utraty informacji.`,
	);
}

export function parseProject(data: unknown): Project {
	const raw = data as { schemaVersion?: number };
	if (raw?.schemaVersion === 1 || raw?.schemaVersion === 2 || raw?.schemaVersion === 3)
		return validated(migrateToV4(data as Record<string, unknown>));
	if (typeof raw?.schemaVersion === "number" && raw.schemaVersion > SCHEMA_VERSION) {
		// plik z NOWSZEJ wersji aplikacji: nie zgadujemy, czego nie znamy —
		// otwarcie go „na siłę" wycięłoby pola, o których ta wersja nie wie
		throw new Error(
			`Plik zapisano nowszą wersją aplikacji (format ${raw.schemaVersion}, ta wersja obsługuje ${SCHEMA_VERSION}). Zaktualizuj Electric Planner — otwarcie tutaj skasowałoby dane, których ta wersja nie zna.`,
		);
	}
	// v4 → v5 bez przepisywania danych: `.default([])` dopisuje puste `stairs`
	if (raw?.schemaVersion === 4)
		return validated({ ...(data as object), schemaVersion: SCHEMA_VERSION });
	if (raw?.schemaVersion !== SCHEMA_VERSION) {
		throw new Error(
			`Nieobsługiwana wersja pliku: ${raw?.schemaVersion} (obsługiwana: ${SCHEMA_VERSION}). Plik jest uszkodzony albo to nie jest zapis Electric Plannera.`,
		);
	}
	return validated(data);
}
