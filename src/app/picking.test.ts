import { describe, expect, it } from "vitest";
import { anchorOnWall, boxPoint } from "@/core/boxes";
import type { Level } from "@/core/model";
import {
	createBox,
	createLevel,
	createMechanism,
	createOpening,
	createStair,
	createWall,
} from "@/core/project";
import { boxesInRect, draggedWall, grabWall, pick, selectAt } from "./picking";

/** Ściana ukośna 3–4–5 — trafianie w pion i poziom przechodzi zbyt łatwo. */
const wall = createWall({ x: 1, y: 2 }, { x: 4, y: 6 });

const level = (): Level => {
	const l = createLevel("Parter", 0);
	l.walls.push(wall);
	return l;
};

describe("trafianie klikiem", () => {
	it("puszka wygrywa ze ścianą, na której siedzi", () => {
		const l = level();
		const box = createBox(anchorOnWall(wall, { x: 2.5, y: 4 }), 0.3);
		l.boxes.push(box);
		expect(pick(l, { x: 2.5, y: 4 }, 0.2)).toEqual({ kind: "box", id: box.id });
	});

	it("otwór wygrywa ze ścianą, w której jest", () => {
		const l = level();
		const opening = createOpening(wall.id, "door", 2.05, 0.9);
		l.openings.push(opening);
		expect(pick(l, { x: 2.5, y: 4 }, 0.2)).toEqual({ kind: "opening", id: opening.id });
	});

	it("poza otworem trafia się w ścianę", () => {
		const l = level();
		l.openings.push(createOpening(wall.id, "door", 2.05, 0.9));
		expect(pick(l, { x: 1.6, y: 2.8 }, 0.2)).toEqual({ kind: "wall", id: wall.id });
	});

	it("schody łapią się w obrysie biegu, ale ściana obok wygrywa", () => {
		const l = level();
		// bieg wzdłuż +x od (5, 1): obrys x 5..8,9 × y 0,55..1,45
		const stair = createStair({ x: 5, y: 1 });
		l.stairs.push(stair);
		expect(pick(l, { x: 6, y: 1.2 }, 0.2)).toEqual({ kind: "stair", id: stair.id });
		expect(pick(l, { x: 6, y: 1.6 }, 0.1)).toBeNull();
		// ściana przechodzi przez obrys biegu — klik przy jej osi zaznacza ścianę
		const across = createWall({ x: 6, y: 0 }, { x: 6, y: 2 });
		l.walls.push(across);
		expect(pick(l, { x: 6.05, y: 1 }, 0.1)).toEqual({ kind: "wall", id: across.id });
	});

	it("klik w pustkę nie zaznacza niczego", () => {
		expect(pick(level(), { x: 20, y: 20 }, 0.2)).toBeNull();
	});

	it("z dwóch puszek w promieniu wygrywa bliższa, nie pierwsza z listy", () => {
		const l = level();
		// dwie puszki po dwóch stronach ściany — dzieli je jej grubość
		const dalsza = createBox(anchorOnWall(wall, { x: 2.5, y: 4 }), 0.3);
		const blizsza = createBox(anchorOnWall(wall, { x: 2.5, y: 4 }), 0.3);
		const anchor = dalsza.anchor as { kind: "wall"; wallId: string; off: number; side: 1 | -1 };
		// druga puszka po PRZECIWNEJ stronie tej samej ściany
		blizsza.anchor = { ...anchor, side: anchor.side === 1 ? -1 : 1 };
		l.boxes.push(dalsza, blizsza);
		const p = boxPoint(blizsza, l.walls);
		if (!p) throw new Error("puszka bez punktu");
		expect(pick(l, p, 0.2)).toEqual({ kind: "box", id: blizsza.id });
	});

	it("osierocona puszka nie łapie kliknięć", () => {
		const l = level();
		l.boxes.push(createBox({ kind: "wall", wallId: "brak", off: 1, side: 1 }, 0.3));
		expect(pick(l, { x: 20, y: 20 }, 0.2)).toBeNull();
	});

	it("otwór na nieistniejącej ścianie nie łapie kliknięć", () => {
		const l = level();
		l.openings.push(createOpening("brak", "door", 0, 0.9));
		expect(pick(l, { x: 20, y: 20 }, 0.2)).toBeNull();
	});
});

describe("chwytanie ściany", () => {
	it("koniec ściany daje chwyt za ten koniec, środek — za całą", () => {
		const l = level();
		expect(grabWall(l, { x: 1.05, y: 2.05 }, 0.2)).toEqual({ wallId: wall.id, mode: "a" });
		expect(grabWall(l, { x: 3.95, y: 5.95 }, 0.2)).toEqual({ wallId: wall.id, mode: "b" });
		expect(grabWall(l, { x: 2.5, y: 4 }, 0.2)).toEqual({ wallId: wall.id, mode: "move" });
	});

	it("poza ścianą nie ma czego chwycić", () => {
		expect(grabWall(level(), { x: 20, y: 20 }, 0.2)).toBeNull();
	});
});

describe("klik narzędziem wyboru", () => {
	it("chwyt dostaje tylko ściana — osprzęt na niej jej nie ciągnie", () => {
		const l = level();
		const box = createBox(anchorOnWall(wall, { x: 2.5, y: 4 }), 0.3);
		l.boxes.push(box);

		const onBox = selectAt(l, { x: 2.5, y: 4 }, 0.2);
		expect(onBox.picked).toEqual({ kind: "box", id: box.id });
		expect(onBox.grab).toBeNull();

		const onWall = selectAt(l, { x: 2, y: 3.33 }, 0.2);
		expect(onWall.picked).toEqual({ kind: "wall", id: wall.id });
		expect(onWall.grab).toEqual({ wallId: wall.id, mode: "move" });
	});

	it("otwór też blokuje chwyt za ścianę", () => {
		const l = level();
		const opening = createOpening(wall.id, "door", 2.05, 0.9);
		l.openings.push(opening);
		const at = selectAt(l, { x: 2.5, y: 4 }, 0.2);
		expect(at.picked).toEqual({ kind: "opening", id: opening.id });
		expect(at.grab).toBeNull();
	});

	it("klik w pustkę nie daje ani zaznaczenia, ani chwytu", () => {
		const at = selectAt(level(), { x: 20, y: 20 }, 0.2);
		expect(at.picked).toBeNull();
		expect(at.grab).toBeNull();
	});
});

describe("ciągnięcie ściany", () => {
	const drag = { wallId: wall.id, a: wall.a, b: wall.b, from: { x: 2.5, y: 4 } };

	it("przesunięcie całej ściany nie zmienia jej długości", () => {
		const moved = draggedWall({ ...drag, mode: "move" }, { x: 3.13, y: 3.07 }, 0.1);
		// przesunięcie (0.63, -0.93) dociągnięte do siatki 0.1 → (0.6, -0.9)
		expect(moved.a).toEqual({ x: 1.6, y: 1.1 });
		expect(moved.b).toEqual({ x: 4.6, y: 5.1 });
		expect(Math.hypot(moved.b.x - moved.a.x, moved.b.y - moved.a.y)).toBeCloseTo(5, 9);
	});

	it("chwycony koniec ląduje na siatce, drugi zostaje", () => {
		const a = draggedWall({ ...drag, mode: "a" }, { x: 1.23, y: 2.77 }, 0.1);
		expect(a).toEqual({ a: { x: 1.2, y: 2.8 }, b: wall.b });

		const b = draggedWall({ ...drag, mode: "b" }, { x: 1.23, y: 2.77 }, 0.1);
		expect(b).toEqual({ a: wall.a, b: { x: 1.2, y: 2.8 } });
	});

	it("chwycony koniec siada DOKŁADNIE w cudzym narożniku, nie na siatce", () => {
		const other = createWall({ x: 1.23, y: 2.77 }, { x: 8, y: 8 });
		const magnet = { walls: [wall, other], radius: 0.2 };
		// bez magnesu: (1.2, 2.8) — szczelina 4 cm, obrys się nie domyka
		const a = draggedWall({ ...drag, mode: "a" }, { x: 1.21, y: 2.75 }, 0.1, magnet);
		expect(a.a).toEqual({ x: 1.23, y: 2.77 });
	});

	it("magnes ignoruje własne końce — ściana nie zapada się w punkt", () => {
		const magnet = { walls: [wall], radius: 1 };
		// kursor tuż przy WŁASNYM końcu b (4, 6); bez wykluczenia wpadłby na niego
		const a = draggedWall({ ...drag, mode: "a" }, { x: 3.94, y: 5.96 }, 0.1, magnet);
		expect(a.a).toEqual({ x: 3.9, y: 6 });
	});
});

describe("zaznaczenie ramką", () => {
	const withPoints = (): Level => {
		const l = createLevel("Parter", 0);
		l.boxes.push(
			createBox({ kind: "free", x: 1, y: 1 }, 0.3, [createMechanism("socket")]),
			createBox({ kind: "free", x: 5, y: 5 }, 0.3, [createMechanism("socket")]),
		);
		l.luminaires.push({
			id: "l1",
			at: { x: 2, y: 2 },
			h: null,
			kind: "ceiling",
			ctrlGroupId: null,
			circuitId: null,
			label: "",
		});
		return l;
	};

	it("bierze puszki i oprawy w prostokącie, resztę zostawia", () => {
		const l = withPoints();
		const hit = boxesInRect(l, { x: 0, y: 0 }, { x: 3, y: 3 });
		expect(hit).toHaveLength(2);
		expect(hit.filter((h) => h.kind === "luminaire")).toHaveLength(1);
	});

	it("ciągnięcie w każdą stronę daje ten sam wynik", () => {
		const l = withPoints();
		const a = boxesInRect(l, { x: 0, y: 0 }, { x: 3, y: 3 });
		const b = boxesInRect(l, { x: 3, y: 3 }, { x: 0, y: 0 });
		expect(b.map((x) => x.id)).toEqual(a.map((x) => x.id));
	});
});
