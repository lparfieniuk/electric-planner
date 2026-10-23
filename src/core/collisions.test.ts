import { describe, expect, it } from "vitest";
import {
	boxesOverOpenings,
	duplicateBoxes,
	frameHeightMismatch,
	opposingBoxes,
} from "./collisions";
import type { MechanismKind } from "./model";
import { createBox, createLevel, createMechanism, createOpening, createWall } from "./project";

/** Jedna ściana 6 m, grubość 0,12 m — wszystko wisi na niej. */
const levelWithWall = () => {
	const level = createLevel("Parter", 0);
	const wall = createWall({ x: 0, y: 0 }, { x: 6, y: 0 }, 0.12);
	level.walls.push(wall);
	return { level, wall };
};

const wallBox = (
	wallId: string,
	off: number,
	side: 1 | -1,
	h: number,
	kind: MechanismKind = "socket",
) => createBox({ kind: "wall", wallId, off, side }, h, [createMechanism(kind)]);

describe("zdublowany osprzęt", () => {
	it("dwie puszki z tym samym rodzajem 5 cm od siebie to duplikat", () => {
		const { level, wall } = levelWithWall();
		level.boxes.push(wallBox(wall.id, 2, 1, 0.3), wallBox(wall.id, 2.05, 1, 0.3));
		const dup = duplicateBoxes(level);
		expect(dup).toHaveLength(1);
		expect(dup[0].kind).toBe("socket");
		expect(dup[0].gap).toBeCloseTo(0.05, 9);
	});

	it("30 cm to już osobne gniazda, nie kopia", () => {
		const { level, wall } = levelWithWall();
		level.boxes.push(wallBox(wall.id, 2, 1, 0.3), wallBox(wall.id, 2.3, 1, 0.3));
		expect(duplicateBoxes(level)).toHaveLength(0);
	});

	it("różny rodzaj osprzętu obok siebie to nie duplikat", () => {
		const { level, wall } = levelWithWall();
		level.boxes.push(wallBox(wall.id, 2, 1, 0.3), wallBox(wall.id, 2.05, 1, 1.05, "switch"));
		expect(duplicateBoxes(level)).toHaveLength(0);
	});

	it("łączniki po dwóch stronach ściany przy drzwiach to układ, nie duplikat", () => {
		const { level, wall } = levelWithWall();
		level.boxes.push(
			wallBox(wall.id, 2, 1, 1.05, "switch"),
			wallBox(wall.id, 2, -1, 1.05, "switch"),
		);
		expect(duplicateBoxes(level)).toHaveLength(0);
	});
});

describe("puszki naprzeciw siebie w ścianie", () => {
	it("ta sama oś i wysokość po dwóch stronach — otwory spotkają się w murze", () => {
		const { level, wall } = levelWithWall();
		level.boxes.push(wallBox(wall.id, 2, 1, 0.3), wallBox(wall.id, 2.05, -1, 0.3));
		const pairs = opposingBoxes(level);
		expect(pairs).toHaveLength(1);
		expect(pairs[0].along).toBeCloseTo(0.05, 9);
	});

	it("przesunięcie o 30 cm wzdłuż ściany rozwiązuje kolizję", () => {
		const { level, wall } = levelWithWall();
		level.boxes.push(wallBox(wall.id, 2, 1, 0.3), wallBox(wall.id, 2.3, -1, 0.3));
		expect(opposingBoxes(level)).toHaveLength(0);
	});

	it("ta sama oś, ale inna wysokość — mijają się", () => {
		const { level, wall } = levelWithWall();
		level.boxes.push(wallBox(wall.id, 2, 1, 0.3), wallBox(wall.id, 2, -1, 1.05));
		expect(opposingBoxes(level)).toHaveLength(0);
	});
});

describe("osprzęt w pionie otworu", () => {
	it("puszka w świetle drzwi to błąd, nad nadprożem to ostrzeżenie", () => {
		const { level, wall } = levelWithWall();
		const door = createOpening(wall.id, "door", 1, 0.9); // sill 0, wysokość 2,0
		level.openings.push(door);
		level.boxes.push(wallBox(wall.id, 1.4, 1, 1.05)); // w świetle otworu
		level.boxes.push(wallBox(wall.id, 1.4, 1, door.sill + door.height + 0.15)); // nad nadprożem

		const hits = boxesOverOpenings(level);
		expect(hits.map((h) => h.kind).sort()).toEqual(["nad nadprożem", "w otworze"]);
		expect(hits.every((h) => !h.lightOnly)).toBe(true);
	});

	it("sam kinkiet nad oknem jest oznaczony osobno — zwykle wisi na podbitce", () => {
		const { level, wall } = levelWithWall();
		const win = createOpening(wall.id, "window", 1, 1.2);
		level.openings.push(win);
		level.boxes.push(wallBox(wall.id, 1.6, 1, win.sill + win.height + 0.4, "light"));
		const hits = boxesOverOpenings(level);
		expect(hits).toHaveLength(1);
		expect(hits[0].lightOnly).toBe(true);
	});

	it("puszka 5 cm od krawędzi drzwi: Ø60 nie wejdzie", () => {
		const { level, wall } = levelWithWall();
		const door = createOpening(wall.id, "door", 1, 0.9); // światło 1,00–1,90 m
		level.openings.push(door);
		level.boxes.push(wallBox(wall.id, 1.95, 1, 1.05));
		const hits = boxesOverOpenings(level);
		expect(hits).toHaveLength(1);
		expect(hits[0].kind).toBe("przy ościeżnicy");
		expect(hits[0].gap).toBeCloseTo(0.05, 9);
	});

	it("puszka 20 cm od otworu jest w porządku", () => {
		const { level, wall } = levelWithWall();
		level.openings.push(createOpening(wall.id, "door", 1, 0.9));
		level.boxes.push(wallBox(wall.id, 2.1, 1, 1.05));
		expect(boxesOverOpenings(level)).toHaveLength(0);
	});
});

describe("ramka na różnych wysokościach", () => {
	it("dwie puszki obok siebie krzywo o 7 cm to krzywa ramka", () => {
		const { level, wall } = levelWithWall();
		level.boxes.push(wallBox(wall.id, 2, 1, 1.05), wallBox(wall.id, 2.06, 1, 1.12));
		const out = frameHeightMismatch(level);
		expect(out).toHaveLength(1);
		expect(out[0].dh).toBeCloseTo(0.07, 9);
	});

	it("łącznik NAD gniazdem to nie krzywa ramka, tylko układ pionowy", () => {
		// Rzut jest widokiem z góry, więc obie puszki mają ten sam punkt. Bez
		// progu wysokości audyt zgłaszał tu „różnicę 75 cm" przy każdych drzwiach.
		const { level, wall } = levelWithWall();
		level.boxes.push(wallBox(wall.id, 2, 1, 1.05, "switch"), wallBox(wall.id, 2, 1, 0.3, "socket"));
		expect(frameHeightMismatch(level)).toHaveLength(0);
	});

	it("gniazdo 400 V nad łącznikiem też zostaje w spokoju", () => {
		// 1,40 − 1,05 = 0,35 m: najmniejszy CELOWY odstęp z settings.heights,
		// musi zostać po właściwej stronie progu
		const { level, wall } = levelWithWall();
		level.boxes.push(
			wallBox(wall.id, 2, 1, 1.05, "switch"),
			wallBox(wall.id, 2.06, 1, 1.4, "socket400"),
		);
		expect(frameHeightMismatch(level)).toHaveLength(0);
	});
});
