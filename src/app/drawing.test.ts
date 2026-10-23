import { describe, expect, it } from "vitest";
import { OPENING_DEFAULTS } from "@/core/openings";
import { endpointFor, openingWidth } from "./drawing";

const from = { x: 0, y: 0 };
const right = { x: 1, y: 0 };

describe("wymiar wpisywany z klawiatury", () => {
	it("pusty wpis zostawia punkt spod kursora", () => {
		expect(endpointFor(from, { x: 1.234, y: 0.5 }, "", right)).toEqual({ x: 1.234, y: 0.5 });
	});

	it("błędny wpis też zostawia kursor — nigdy NaN", () => {
		for (const typed of ["abc", "12 stóp", "-", "0"]) {
			const end = endpointFor(from, { x: 2, y: 0 }, typed, right);
			expect(end).toEqual({ x: 2, y: 0 });
		}
	});

	it("ujemna długość nie odwraca ściany", () => {
		expect(endpointFor(from, { x: 2, y: 0 }, "-3000", right)).toEqual({ x: 2, y: 0 });
	});

	it("wpisane milimetry wygrywają z odległością kursora", () => {
		const end = endpointFor(from, { x: 0.4, y: 0 }, "4200", right);
		expect(end.x).toBeCloseTo(4.2, 9);
		expect(end.y).toBeCloseTo(0, 9);
	});

	it("dociąga kierunek do wielokrotności 45°", () => {
		// kursor pod 30° — ściana ma wyjść pod 45°, nie pod 30°
		const end = endpointFor(from, { x: Math.cos(0.52), y: Math.sin(0.52) }, "1000", right);
		expect(end.x).toBeCloseTo(Math.SQRT1_2, 6);
		expect(end.y).toBeCloseTo(Math.SQRT1_2, 6);
	});

	it("kursor pod 10° prostuje się do poziomu", () => {
		const end = endpointFor(from, { x: 1, y: 0.17 }, "3000", right);
		expect(end.x).toBeCloseTo(3, 6);
		expect(end.y).toBeCloseTo(0, 6);
	});

	it("bez ruchu myszy ciągnie w kierunku poprzedniej ściany", () => {
		const end = endpointFor(from, { ...from }, "2500", { x: 0, y: -1 });
		expect(end.x).toBeCloseTo(0, 6);
		expect(end.y).toBeCloseTo(-2.5, 6);
	});

	it("przyjmuje jednostki inne niż milimetry", () => {
		expect(endpointFor(from, { x: 1, y: 0 }, "4,2 m", right).x).toBeCloseTo(4.2, 9);
		expect(endpointFor(from, { x: 1, y: 0 }, "420 cm", right).x).toBeCloseTo(4.2, 9);
	});
});

describe("szerokość wstawianego otworu", () => {
	it("bierze wpisaną wartość, także w innej jednostce", () => {
		expect(openingWidth("door", "800")).toBeCloseTo(0.8, 9);
		expect(openingWidth("window", "1,5 m")).toBeCloseTo(1.5, 9);
	});

	it("bez wpisu i przy śmieciach schodzi na wymiar typowy dla rodzaju", () => {
		expect(openingWidth("door", "")).toBe(OPENING_DEFAULTS.door.width);
		expect(openingWidth("window", "abc")).toBe(OPENING_DEFAULTS.window.width);
		expect(openingWidth("passage", "0")).toBe(OPENING_DEFAULTS.passage.width);
	});
});
