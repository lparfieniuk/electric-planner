import { describe, expect, it } from "vitest";
import type { Level } from "./model";
import { createLevel, createWall, createWetFixture } from "./project";
import { fixtureDist, RIM_H, ZONE_H, ZONE2_R, zoneAt, zonePlanAt } from "./zones";

/** Dwa pokoje 3×3 rozdzielone ścianą w x = 3 — do sprawdzenia ucięcia strefy. */
const twoRooms = (): Level => {
	const l = createLevel("Parter", 0);
	l.walls.push(
		createWall({ x: 0, y: 0 }, { x: 6, y: 0 }, 0.2),
		createWall({ x: 6, y: 0 }, { x: 6, y: 3 }, 0.2),
		createWall({ x: 6, y: 3 }, { x: 0, y: 3 }, 0.2),
		createWall({ x: 0, y: 3 }, { x: 0, y: 0 }, 0.2),
		createWall({ x: 3, y: 0 }, { x: 3, y: 3 }, 0.2),
	);
	return l;
};

describe("odległość od obrysu", () => {
	it("0 w obrysie, a obrót liczy się wokół środka", () => {
		const f = createWetFixture("bathtub", { x: 2, y: 1.5 }); // 1,70 × 0,75
		expect(fixtureDist(f, { x: 2, y: 1.5 })).toBe(0);
		// 0,85 m w bok wzdłuż długiego boku to jeszcze krawędź, 1,05 m to 0,20 m poza
		expect(fixtureDist(f, { x: 2.85, y: 1.5 })).toBeCloseTo(0, 9);
		expect(fixtureDist(f, { x: 3.05, y: 1.5 })).toBeCloseTo(0.2, 9);
		// po obrocie o 90° długi bok idzie wzdłuż Y — ten sam punkt leży już daleko
		f.rot = 90;
		expect(fixtureDist(f, { x: 3.05, y: 1.5 })).toBeCloseTo(1.05 - 0.375, 9);
	});
});

describe("strefy PN-HD 60364-7-701", () => {
	it("0 wewnątrz wanny poniżej obrzeża, 1 nad nią, 2 do 0,60 m, potem nic", () => {
		const l = twoRooms();
		l.wetFixtures.push(createWetFixture("bathtub", { x: 1.5, y: 1.5 }));
		const inside = { x: 1.5, y: 1.5 };
		expect(zoneAt(l, inside, RIM_H.bathtub - 0.01)).toBe(0);
		expect(zoneAt(l, inside, RIM_H.bathtub + 0.01)).toBe(1);
		// 0,375 m to połowa głębokości; 0,5 m dalej wpada w strefę 2, 0,7 m już nie
		expect(zoneAt(l, { x: 1.5, y: 1.5 + 0.375 + 0.5 }, 1.1)).toBe(2);
		// liczby wpisane wprost: test ma pilnować 0,60 m z normy, a nie powtarzać
		// stałą z kodu — podstawienie ZONE2_R przepuściłoby zmianę zasięgu
		expect(zoneAt(l, { x: 1.5, y: 1.5 + 0.375 + 0.59 }, 1.1)).toBe(2);
		expect(zoneAt(l, { x: 1.5, y: 1.5 + 0.375 + 0.61 }, 1.1)).toBeNull();
		expect(ZONE2_R).toBe(0.6);
		expect(ZONE_H).toBe(2.25);
	});

	it("powyżej 2,25 m stref nie ma, ale rzut poziomy zostaje", () => {
		const l = twoRooms();
		l.wetFixtures.push(createWetFixture("shower", { x: 1.5, y: 1.5 }));
		const over = { x: 1.5, y: 1.5 };
		expect(zoneAt(l, over, ZONE_H + 0.55)).toBeNull();
		// oprawa w suficie na 2,80 m nadal wisi NAD brodzikiem — to widzi zonePlanAt
		expect(zonePlanAt(l, over)).toBe(1);
	});

	it("strefa urywa się na ścianie — wanna zza ściany nie robi strefy obok", () => {
		const l = twoRooms();
		// wanna tuż przy ścianie działowej, w lewym pokoju
		l.wetFixtures.push(createWetFixture("shower", { x: 2.4, y: 1.5 }));
		// punkt 0,35 m dalej: geometrycznie w zasięgu 0,60 m, ale za ścianą
		const behind = { x: 3.35, y: 1.5 };
		expect(fixtureDist(l.wetFixtures[0], behind)).toBeLessThan(0.6);
		expect(zoneAt(l, behind, 1.1)).toBeNull();
		// ten sam odstęp po TEJ SAMEJ stronie ściany strefę daje
		expect(zoneAt(l, { x: 1.45, y: 1.5 }, 1.1)).toBe(2);
	});
});
