import { describe, expect, it } from "vitest";
import type { Wall } from "@/core/model";
import { createOpening } from "@/core/project";
import { boxFacing, drawBox, drawOpening } from "./symbols";

/**
 * Płótna nie ma, więc podstawiamy kontekst, który tylko zapisuje wywołania.
 * Sprawdzamy dwie rzeczy, których oko na rzucie nie łapie: że symbole różnią
 * się od siebie i że każdy `save` ma swój `restore` — niezbilansowany stos
 * przewraca rysunek dopiero kilka elementów dalej.
 */
const recorder = () => {
	const calls: string[] = [];
	const ctx = new Proxy(
		{},
		{
			get: (_t, prop: string) => {
				return (..._args: unknown[]) => calls.push(prop);
			},
			set: () => true,
		},
	) as unknown as CanvasRenderingContext2D;
	return { ctx, calls };
};

const balanced = (calls: string[]) =>
	calls.filter((c) => c === "save").length === calls.filter((c) => c === "restore").length;

const a = { x: 0, y: 0 };
const b = { x: 90, y: 0 };

describe("symbole wg PN-EN 60617-11", () => {
	it("drzwi mają łuk otwierania, okno i przejście nie", () => {
		const door = recorder();
		drawOpening(door.ctx, createOpening("w1", "door", 0, 0.9), a, b, 12, false);
		expect(door.calls).toContain("arc");

		const passage = recorder();
		drawOpening(passage.ctx, createOpening("w1", "passage", 0, 0.9), a, b, 12, false);
		expect(passage.calls).not.toContain("arc");

		const window = recorder();
		drawOpening(window.ctx, createOpening("w1", "window", 0, 1.2), a, b, 12, false);
		expect(window.calls).not.toContain("arc");
		// parapet jest jedyną informacją, której nie widać z geometrii rzutu
		expect(window.calls).toContain("fillText");
	});

	it("każdy symbol oddaje stos przekształceń w stanie, w jakim go zastał", () => {
		for (const kind of ["door", "window", "passage"] as const) {
			const r = recorder();
			drawOpening(r.ctx, createOpening("w1", kind, 0, 0.9), a, b, 12, true);
			expect(balanced(r.calls)).toBe(true);
		}
		for (const kind of ["socket", "switch", "light", "data", "tv", "sensor", "outlet"] as const) {
			const r = recorder();
			drawBox(r.ctx, a, kind, 2, true);
			expect(balanced(r.calls)).toBe(true);
		}
		const empty = recorder();
		drawBox(empty.ctx, a, null, 0, false);
		expect(balanced(empty.calls)).toBe(true);
	});

	it("gniazdo i łącznik to różne rysunki — pomyłka byłaby widoczna dopiero na wydruku", () => {
		const socket = recorder();
		drawBox(socket.ctx, a, "socket", 1, false);
		const sw = recorder();
		drawBox(sw.ctx, a, "switch", 1, false);
		expect(socket.calls.join()).not.toBe(sw.calls.join());
	});

	it("łącznik schodowy i krzyżowy mają więcej kresek niż zwykły", () => {
		const plain = recorder();
		drawBox(plain.ctx, a, "switch", 1, false);
		const stair = recorder();
		drawBox(stair.ctx, a, "switch", 1, false, -Math.PI / 2, "staircase");
		const cross = recorder();
		drawBox(cross.ctx, a, "switch", 1, false, -Math.PI / 2, "cross");
		const lineOps = (calls: string[]) =>
			calls.slice(calls.indexOf("beginPath")).filter((c) => c === "moveTo").length;
		expect(lineOps(stair.calls)).toBeGreaterThan(lineOps(plain.calls));
		expect(lineOps(cross.calls)).toBeGreaterThan(lineOps(stair.calls));
	});

	it("kilka gniazd dostaje licznik przy symbolu, jedno nie", () => {
		const single = recorder();
		drawBox(single.ctx, a, "socket", 1, false);
		const multi = recorder();
		drawBox(multi.ctx, a, "socket", 3, false);
		expect(multi.calls).toContain("fillText");
		expect(single.calls).not.toContain("fillText");
	});

	it("stykiem ochronny to kreska przez średnicę — wariant z PE ma ją, zwykły nie", () => {
		const plain = recorder();
		drawBox(plain.ctx, a, "socket", 1, false, -Math.PI / 2, "");
		const pe = recorder();
		drawBox(pe.ctx, a, "socket", 1, false, -Math.PI / 2, "z uziemieniem");
		const lines = (calls: string[]) =>
			calls.slice(calls.indexOf("beginPath")).filter((c) => c === "moveTo").length;
		expect(lines(pe.calls)).toBeGreaterThan(lines(plain.calls));
	});

	it("podwójny łącznik z importu (jeden mechanizm) rysuje parę dźwigni", () => {
		const plain = recorder();
		drawBox(plain.ctx, a, "switch", 1, false, -Math.PI / 2, "");
		const dbl = recorder();
		drawBox(dbl.ctx, a, "switch", 1, false, -Math.PI / 2, "podwójny");
		const lines = (calls: string[]) =>
			calls.slice(calls.indexOf("beginPath")).filter((c) => c === "moveTo").length;
		expect(lines(dbl.calls)).toBeGreaterThan(lines(plain.calls));
	});

	it("kotwica naścienna kieruje trzonek gniazda do ściany, wolnostojąca domyślnie w górę", () => {
		const wall: Wall = {
			id: "w1",
			a: { x: 0, y: 0 },
			b: { x: 4, y: 0 },
			thickness: 0.25,
			structural: true,
		};
		// strona +1 to lico poniżej osi (normalna (0,1)) — trzonek ma iść W GÓRĘ do ściany
		expect(boxFacing({ kind: "wall", wallId: "w1", off: 2, side: 1 }, [wall])).toBeCloseTo(
			-Math.PI / 2,
		);
		expect(boxFacing({ kind: "wall", wallId: "w1", off: 2, side: -1 }, [wall])).toBeCloseTo(
			Math.PI / 2,
		);
		expect(boxFacing({ kind: "free", x: 1, y: 1 }, [])).toBe(-Math.PI / 2);
	});
});
