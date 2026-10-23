import { describe, expect, it } from "vitest";
import { anchorOnWall } from "./boxes";
import type { Level } from "./model";
import {
	fitOpenings,
	MIN_OPENING_WIDTH,
	openingSegment,
	openingsOnWall,
	placeOpening,
	wallSolidSpans,
} from "./openings";
import {
	createBox,
	createLevel,
	createOpening,
	createWall,
	removeWall,
	reshapeWall,
} from "./project";

/**
 * Ściana ukośna 3–4–5: żaden test geometrii nie może stać na samych poziomach
 * i pionach, bo takie przechodzą nawet przy pomylonych osiach.
 */
const diagonal = () => createWall({ x: 1, y: 2 }, { x: 4, y: 6 });

const levelWith = (...walls: ReturnType<typeof createWall>[]): Level => {
	const level = createLevel("Parter", 0);
	level.walls.push(...walls);
	return level;
};

describe("wstawianie otworu", () => {
	it("wyśrodkowuje otwór na rzucie kliknięcia", () => {
		const wall = diagonal();
		expect(placeOpening(wall, { x: 2.5, y: 4 }, 0.9)).toBeCloseTo(2.05, 9);
	});

	it("dosuwa otwór do końca ściany zamiast wypuścić go poza nią", () => {
		const wall = diagonal();
		expect(placeOpening(wall, { x: 1, y: 2 }, 0.9)).toBe(0);
		expect(placeOpening(wall, { x: 4, y: 6 }, 0.9)).toBeCloseTo(4.1, 9);
	});

	it("odmawia wstawienia otworu szerszego niż ściana", () => {
		expect(placeOpening(diagonal(), { x: 2.5, y: 4 }, 6)).toBeNull();
		expect(placeOpening(diagonal(), { x: 2.5, y: 4 }, 0)).toBeNull();
	});

	it("krawędzie otworu leżą na osi ściany", () => {
		const wall = diagonal();
		const o = createOpening(wall.id, "door", 2.05, 0.9);
		const seg = openingSegment(wall, o);
		expect(seg.a.x).toBeCloseTo(2.23, 9);
		expect(seg.a.y).toBeCloseTo(3.64, 9);
		expect(seg.b.x).toBeCloseTo(2.77, 9);
		expect(seg.b.y).toBeCloseTo(4.36, 9);
	});
});

describe("kreska ściany z otworami", () => {
	it("otwór w środku dzieli ścianę na dwa odcinki", () => {
		const wall = diagonal();
		const spans = wallSolidSpans(wall, [createOpening(wall.id, "door", 2.05, 0.9)]);
		expect(spans).toHaveLength(2);
		expect(Math.hypot(spans[0].b.x - spans[0].a.x, spans[0].b.y - spans[0].a.y)).toBeCloseTo(
			2.05,
			9,
		);
		expect(Math.hypot(spans[1].b.x - spans[1].a.x, spans[1].b.y - spans[1].a.y)).toBeCloseTo(
			2.05,
			9,
		);
	});

	it("wykończenie narożnika wychodzi poza oś, na obu końcach", () => {
		// ściana wzdłuż osi X: łatwiej sprawdzić współrzędne niż na skosie
		const wall = createWall({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.2);
		const spans = wallSolidSpans(wall, [], { a: 0.1, b: 0.15 });
		expect(spans).toHaveLength(1);
		expect(spans[0].a.x).toBeCloseTo(-0.1, 9);
		expect(spans[0].b.x).toBeCloseTo(4.15, 9);
	});

	it("otwór dobity do końca ściany zostawia sam narożnik", () => {
		const wall = createWall({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.2);
		// przejście od 3 m do końca ściany: bez wykończenia nie zostałoby nic
		const spans = wallSolidSpans(wall, [createOpening(wall.id, "passage", 3, 1)], {
			a: 0,
			b: 0.1,
		});
		expect(spans).toHaveLength(2);
		expect(spans[1].a.x).toBeCloseTo(4, 9);
		expect(spans[1].b.x).toBeCloseTo(4.1, 9);
	});

	it("bez wykończenia odcinki mieszczą się w długości ściany", () => {
		const wall = createWall({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.2);
		const spans = wallSolidSpans(wall, []);
		expect(spans[0].a.x).toBeCloseTo(0, 9);
		expect(spans[0].b.x).toBeCloseTo(4, 9);
	});

	it("otwór przy samym początku zostawia jeden odcinek", () => {
		const wall = diagonal();
		const spans = wallSolidSpans(wall, [createOpening(wall.id, "passage", 0, 1)]);
		expect(spans).toHaveLength(1);
		expect(spans[0].a.x).toBeCloseTo(1.6, 9);
	});

	it("otwory nachodzące na siebie dają jedną przerwę, nie odcinek ujemny", () => {
		const wall = diagonal();
		const spans = wallSolidSpans(wall, [
			createOpening(wall.id, "door", 1, 1),
			createOpening(wall.id, "window", 1.5, 1),
		]);
		expect(spans).toHaveLength(2);
		expect(spans[1].a.x).toBeCloseTo(1 + 0.6 * 2.5, 9);
	});

	it("otwory z innych ścian nie tną tej ściany", () => {
		const wall = diagonal();
		expect(wallSolidSpans(wall, [createOpening("w_inna", "door", 1, 1)])).toHaveLength(1);
	});
});

describe("dopasowanie otworów do długości ściany", () => {
	it("przycina otwór wystający poza koniec", () => {
		const o = createOpening("w1", "door", 2.05, 0.9);
		const [fitted] = fitOpenings([o], 2.5);
		expect(fitted.off).toBeCloseTo(2.05, 9);
		expect(fitted.width).toBeCloseTo(0.45, 9);
	});

	it("usuwa otwór, z którego zostałaby szczelina", () => {
		const o = createOpening("w1", "window", 2.05, 0.9);
		expect(fitOpenings([o], 2.05 + MIN_OPENING_WIDTH / 2)).toEqual([]);
	});

	it("nie rusza otworu, który się mieści", () => {
		const o = createOpening("w1", "door", 1, 0.9);
		expect(fitOpenings([o], 5)[0]).toBe(o);
	});
});

describe("edycja ściany z otworami", () => {
	it("przesunięcie ściany zabiera otwory ze sobą", () => {
		const wall = diagonal();
		const level = levelWith(wall);
		level.openings.push(createOpening(wall.id, "door", 2.05, 0.9));
		const before = openingSegment(wall, level.openings[0]);

		reshapeWall(level, wall.id, { x: 3, y: 1 }, { x: 6, y: 5 });

		const after = openingSegment(level.walls[0], level.openings[0]);
		expect(level.openings[0].off).toBeCloseTo(2.05, 9);
		expect(after.a.x - before.a.x).toBeCloseTo(2, 9);
		expect(after.a.y - before.a.y).toBeCloseTo(-1, 9);
	});

	it("skrócenie od strony punktu A zostawia otwór tam, gdzie stał w świecie", () => {
		const wall = diagonal(); // (1,2)→(4,6), 5 m
		const level = levelWith(wall);
		level.openings.push(createOpening(wall.id, "door", 4, 0.9));
		const before = openingSegment(wall, level.openings[0]);

		// koniec A dosunięty 2 m w stronę B — drzwi nadal fizycznie są w ścianie
		reshapeWall(level, wall.id, { x: 1 + 0.6 * 2, y: 2 + 0.8 * 2 }, wall.b);

		expect(level.openings).toHaveLength(1);
		expect(level.openings[0].off).toBeCloseTo(2, 9);
		const after = openingSegment(level.walls[0], level.openings[0]);
		expect(after.a.x).toBeCloseTo(before.a.x, 9);
		expect(after.a.y).toBeCloseTo(before.a.y, 9);
	});

	it("koniec A przesunięty za otwór usuwa go, bo ściany tam już nie ma", () => {
		const wall = diagonal();
		const level = levelWith(wall);
		level.openings.push(createOpening(wall.id, "door", 0.5, 0.9));

		reshapeWall(level, wall.id, { x: 1 + 0.6 * 2, y: 2 + 0.8 * 2 }, wall.b);

		expect(level.openings).toEqual([]);
	});

	it("skrócenie od strony A przesuwa osprzęt razem z układem odniesienia", () => {
		const wall = diagonal();
		const level = levelWith(wall);
		level.boxes.push(createBox(anchorOnWall(wall, { x: 3.4, y: 5.2 }), 0.3)); // off 4

		reshapeWall(level, wall.id, { x: 1 + 0.6 * 2, y: 2 + 0.8 * 2 }, wall.b);

		const anchor = level.boxes[0].anchor;
		expect(anchor.kind === "wall" && anchor.off).toBeCloseTo(2, 9);
	});

	it("zmiana na te same współrzędne nie rusza dokumentu", () => {
		const wall = diagonal();
		const level = levelWith(wall);
		const a = wall.a;
		reshapeWall(level, wall.id, { ...wall.a }, { ...wall.b });
		// ten sam obiekt punktu: gdyby podmienić, immer uznałby to za zmianę
		// i każde kliknięcie zaznaczające dopisywałoby wpis do historii
		expect(level.walls[0].a).toBe(a);
	});

	it("skrócenie ściany przycina otwór", () => {
		const wall = diagonal();
		const level = levelWith(wall);
		level.openings.push(createOpening(wall.id, "window", 2.05, 0.9));

		reshapeWall(level, wall.id, wall.a, { x: 2.5, y: 4 }); // 5 m → 2.5 m

		expect(level.openings[0].width).toBeCloseTo(0.45, 9);
	});

	it("skrócenie poniżej otworu usuwa go zamiast zostawiać szczelinę", () => {
		const wall = diagonal();
		const level = levelWith(wall);
		level.openings.push(createOpening(wall.id, "door", 2.05, 0.9));

		reshapeWall(level, wall.id, wall.a, { x: 1 + 0.6 * 2.1, y: 2 + 0.8 * 2.1 });

		expect(level.openings).toEqual([]);
	});

	it("otwory innych ścian przeżywają skrócenie sąsiadki", () => {
		const wall = diagonal();
		const other = createWall({ x: 0, y: 0 }, { x: 5, y: 0 });
		const level = levelWith(wall, other);
		level.openings.push(
			createOpening(wall.id, "door", 4, 0.9),
			createOpening(other.id, "window", 4, 0.9),
		);

		reshapeWall(level, wall.id, wall.a, { x: 2.5, y: 4 });

		expect(openingsOnWall(level.openings, wall.id)).toEqual([]);
		expect(openingsOnWall(level.openings, other.id)).toHaveLength(1);
	});

	it("skrócenie ściany dociąga osprzęt do jej końca", () => {
		const wall = diagonal();
		const level = levelWith(wall);
		level.boxes.push(createBox(anchorOnWall(wall, { x: 3.7, y: 5.6 }), 0.3));
		expect(level.boxes[0].anchor).toMatchObject({ kind: "wall" });

		reshapeWall(level, wall.id, wall.a, { x: 2.5, y: 4 });

		const anchor = level.boxes[0].anchor;
		expect(anchor.kind === "wall" && anchor.off).toBeCloseTo(2.5, 9);
	});

	it("nieznana ściana nie rusza dokumentu", () => {
		const level = levelWith(diagonal());
		reshapeWall(level, "brak", { x: 0, y: 0 }, { x: 1, y: 1 });
		expect(level.walls[0].a).toEqual({ x: 1, y: 2 });
	});

	it("kasowanie ściany zabiera jej otwory i osprzęt, cudzych nie rusza", () => {
		const wall = diagonal();
		const other = createWall({ x: 0, y: 0 }, { x: 5, y: 0 });
		const level = levelWith(wall, other);
		level.openings.push(
			createOpening(wall.id, "door", 1, 0.9),
			createOpening(other.id, "window", 1, 0.9),
		);
		level.boxes.push(
			createBox(anchorOnWall(wall, { x: 2.5, y: 4 }), 0.3),
			createBox(anchorOnWall(other, { x: 2.5, y: 0.1 }), 0.3),
			createBox({ kind: "free", x: 9, y: 9 }, 0.3),
		);

		removeWall(level, wall.id);

		expect(level.walls).toHaveLength(1);
		expect(level.openings).toHaveLength(1);
		expect(level.boxes).toHaveLength(2);
	});
});
