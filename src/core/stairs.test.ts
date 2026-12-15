import { describe, expect, it } from "vitest";
import { createLevel, createProject, createStair } from "./project";
import {
	levelAbove,
	onStair,
	stairBlocks,
	stairCaption,
	stairCutAlong,
	stairLength,
	stairOutline,
	stairRise,
	stairsArriving,
} from "./stairs";

/** Parter 0,00 i piętro +3,00 — wysokość kondygnacji z dema. */
function twoLevels() {
	const p = createProject();
	const ground = p.levels[0];
	const upper = createLevel("Piętro", 3.0);
	p.levels.push(upper);
	return { p, ground, upper };
}

describe("schody", () => {
	it("bieg ma o jeden stopień mniej w rzucie niż podniesień", () => {
		const s = { ...createStair({ x: 0, y: 0 }), steps: 16, going: 0.25 };
		// 15 stopni × 25 cm — szesnaste podniesienie wchodzi na posadzkę piętra
		expect(stairLength(s)).toBeCloseTo(3.75);
	});

	it("obrys i trafienie idą za obrotem biegu", () => {
		const s = { ...createStair({ x: 1, y: 1 }, 90), steps: 5, going: 0.25, width: 1 };
		// rot 90° = wznosi się w stronę +y: bieg zajmuje x 0,5..1,5 i y 1..2
		const xs = stairOutline(s).map((p) => p.x);
		const ys = stairOutline(s).map((p) => p.y);
		expect(Math.min(...xs)).toBeCloseTo(0.5);
		expect(Math.max(...xs)).toBeCloseTo(1.5);
		expect(Math.min(...ys)).toBeCloseTo(1);
		expect(Math.max(...ys)).toBeCloseTo(2);
		expect(onStair({ x: 1.2, y: 1.9 }, s)).toBe(true);
		expect(onStair({ x: 1.2, y: 2.1 }, s)).toBe(false);
		expect(onStair({ x: 1.2, y: 2.1 }, s, 0.2)).toBe(true);
	});

	it("wysokość stopnia to różnica rzędnych przez liczbę podniesień", () => {
		const { p, ground, upper } = twoLevels();
		const s = { ...createStair({ x: 0, y: 0 }), steps: 16 };
		expect(levelAbove(p, ground.id)?.id).toBe(upper.id);
		expect(stairRise(p, ground.id, s)).toBeCloseTo(0.1875);
		// z najwyższej kondygnacji schody prowadzą donikąd
		expect(stairRise(p, upper.id, s)).toBeNull();
		expect(stairCaption(s, 0.1875)).toBe("16 × 188 / 260");
		expect(stairCaption(s, null)).toBe("16 × ? / 260");
	});

	it("rzut tnie bieg na stopniu, którego górna powierzchnia przekracza 1 m", () => {
		const s = { ...createStair({ x: 0, y: 0 }), steps: 16, going: 0.25 };
		// stopnie po 18,75 cm: piąty ma górę na 0,9375 m, szósty na 1,125 m
		expect(stairCutAlong(s, 0.1875)).toBeCloseTo(5 * 0.25);
		// cięcie nad całym biegiem nie wychodzi poza jego koniec
		expect(stairCutAlong(s, 0.01)).toBeCloseTo(stairLength(s));
	});

	it("piętro widzi schody z kondygnacji niżej; parter nie widzi swoich jako przychodzących", () => {
		const { p, ground, upper } = twoLevels();
		const s = createStair({ x: 1, y: 1 });
		ground.stairs.push(s);
		expect(stairsArriving(p, upper.id).map((x) => x.id)).toEqual([s.id]);
		expect(stairsArriving(p, ground.id)).toEqual([]);
	});

	it("bryła 3D: stopień k ma górę na k × podniesienie, ostatni tuż pod posadzką piętra", () => {
		const s = { ...createStair({ x: 0, y: 0 }), steps: 16, going: 0.25 };
		const blocks = stairBlocks(s, 0.1875);
		expect(blocks).toHaveLength(15);
		expect(blocks[0].height).toBeCloseTo(0.1875);
		expect(blocks[14].height).toBeCloseTo(3.0 - 0.1875);
		expect(blocks[14].center.x).toBeCloseTo(3.75 - 0.125);
	});
});
