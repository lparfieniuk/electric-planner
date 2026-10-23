import { describe, expect, it } from "vitest";
import type { Underlay, Vec2 } from "./model";
import { calibrateUnderlay, underlayToWorld } from "./underlay";

const underlay = (over: Partial<Underlay> = {}): Underlay => ({
	id: "u1",
	name: "",
	kind: "image",
	blobKey: "b1",
	origin: { x: 0, y: 0 },
	scale: 1,
	rotation: 0,
	opacity: 0.5,
	visible: true,
	...over,
});

describe("transform podkładu", () => {
	it("piksel → świat z uwzględnieniem skali i obrotu", () => {
		const u = underlay({ scale: 2, rotation: Math.PI / 2 });
		const w = underlayToWorld(u, { x: 1, y: 0 });
		expect(w.x).toBeCloseTo(0, 9);
		expect(w.y).toBeCloseTo(2, 9);
	});
});

describe("kalibracja dwoma punktami", () => {
	it("skaluje wokół pierwszego kliknięcia — ten punkt zostaje na miejscu", () => {
		const u = underlay();
		const p0: Vec2 = { x: 1, y: 1 };
		const p1: Vec2 = { x: 3, y: 1 };
		const patch = calibrateUnderlay(u, p0, p1, 4)!;
		expect(patch.scale).toBe(2); // kliknięte 2 m, rzeczywiste 4 m
		expect(patch.origin.x).toBeCloseTo(-1, 9);
		expect(patch.origin.y).toBeCloseTo(-1, 9);

		// piksel spod p0 po kalibracji wyląduje dokładnie w p0
		const after = { ...u, ...patch };
		const pix0 = { x: (p0.x - u.origin.x) / u.scale, y: (p0.y - u.origin.y) / u.scale };
		const landed = underlayToWorld(after, pix0);
		expect(landed.x).toBeCloseTo(p0.x, 9);
		expect(landed.y).toBeCloseTo(p0.y, 9);
	});

	it("drugi punkt dosuwa się na rzeczywistą odległość", () => {
		const u = underlay();
		const p0 = { x: 1, y: 1 };
		const p1 = { x: 3, y: 1 };
		const patch = calibrateUnderlay(u, p0, p1, 4)!;
		const after = { ...u, ...patch };
		const pix1 = { x: (p1.x - u.origin.x) / u.scale, y: (p1.y - u.origin.y) / u.scale };
		const landed = underlayToWorld(after, pix1);
		expect(Math.hypot(landed.x - p0.x, landed.y - p0.y)).toBeCloseTo(4, 9);
	});

	it("odrzuca zero długości i bezsensowną rzeczywistą odległość", () => {
		const u = underlay();
		const p: Vec2 = { x: 1, y: 1 };
		expect(calibrateUnderlay(u, p, p, 4)).toBeNull();
		expect(calibrateUnderlay(u, p, { x: 3, y: 1 }, 0)).toBeNull();
		expect(calibrateUnderlay(u, p, { x: 3, y: 1 }, -2)).toBeNull();
	});

	it("kalibruje też podkład już przesunięty i wyskalowany", () => {
		const u = underlay({ origin: { x: -4.203, y: 17.448 }, scale: 0.009408 });
		const p0 = { x: 2, y: 10 };
		const p1 = { x: 12, y: 10 };
		const patch = calibrateUnderlay(u, p0, p1, 8.4)!;
		const after = { ...u, ...patch };
		const toWorld = (w: Vec2) =>
			underlayToWorld(after, {
				x: (w.x - u.origin.x) / u.scale,
				y: (w.y - u.origin.y) / u.scale,
			});
		const a = toWorld(p0);
		const b = toWorld(p1);
		expect(a.x).toBeCloseTo(p0.x, 6);
		expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(8.4, 6);
	});
});

import { estimateCmPerPt, type PdfTextItem, scaleFromCmPerPt } from "./underlay";

describe("auto-kalibracja z wymiarów PDF", () => {
	/** Łańcuch wymiarów przy skali 2 cm/pt — wartości różne, jak na prawdziwym rzucie. */
	const chain = (y: number, vals: number[]): PdfTextItem[] => {
		let x = 100;
		const items: PdfTextItem[] = [];
		for (const v of vals) {
			x += v / 4; // środek odcinka: pół długości w pt (2 cm/pt)
			items.push({ str: String(v), x, y });
			x += v / 4;
		}
		return items;
	};

	it("wyznacza skalę z zgodnych łańcuchów na obu osiach", () => {
		const items = [
			// po 5 poziomych i 5 pionowych łańcuchów — każda oś musi mieć ≥10 głosów,
			// a różne wartości zapobiegają fałszywym kolumnom współliniowych etykiet
			...[0, 1, 2, 3, 4].flatMap((r) =>
				chain(50 + r * 30, [180 + 15 * r, 260 + 10 * r, 420 - 5 * r]),
			),
			...[0, 1, 2, 3, 4].flatMap((r) =>
				chain(0, [190 + 12 * r, 270 + 8 * r, 410 - 6 * r]).map((it) => ({
					...it,
					x: it.y + 900 + r * 60,
					y: it.x,
				})),
			),
		];
		expect(estimateCmPerPt(items)).toBeCloseTo(2, 1);
	});

	it("odrzuca skalę, przy której arkusz nie ma rozmiaru rysunku budowlanego", () => {
		// zmierzone na publicznym „rzucie parteru — instalacja elektryczna": numery
		// obwodów dały komplet zgodnych głosów i pewny wynik 12 cm/pt, czyli arkusz
		// szerokości 316 m. Bez szerokości strony wynik nadal przechodzi — to jest
		// dokładnie ta informacja, której algorytmowi brakowało.
		const items = [
			...[0, 1, 2, 3, 4].flatMap((r) =>
				chain(50 + r * 30, [180 + 15 * r, 260 + 10 * r, 420 - 5 * r]),
			),
			...[0, 1, 2, 3, 4].flatMap((r) =>
				chain(0, [190 + 12 * r, 270 + 8 * r, 410 - 6 * r]).map((it) => ({
					...it,
					x: it.y + 900 + r * 60,
					y: it.x,
				})),
			),
		];
		expect(estimateCmPerPt(items)).toBeCloseTo(2, 1);
		// 1200 pt × 2 cm/pt = 24 m arkusza — normalny rysunek
		expect(estimateCmPerPt(items, 1200)).toBeCloseTo(2, 1);
		// ten sam wynik na arkuszu 20 000 pt to 400 m — odrzucamy
		expect(estimateCmPerPt(items, 20000)).toBeNull();
	});

	it("odrzuca chaos bez spójnych głosów", () => {
		const noise = Array.from({ length: 20 }, (_, i) => ({
			str: String(100 + i * 37),
			x: i * 13.7,
			y: i * 7.3,
		}));
		expect(estimateCmPerPt(noise)).toBeNull();
	});

	it("za mało danych to też null", () => {
		expect(
			estimateCmPerPt([
				{ str: "360", x: 0, y: 0 },
				{ str: "360", x: 180, y: 0 },
			]),
		).toBeNull();
	});

	it("konwersja cm/pt → m/piksel rastra", () => {
		// 2.82 cm/pt, render 150 DPI (2.083 px/pt) → ~1.354 mm/px
		const s = scaleFromCmPerPt(2.82, 2481, 1191);
		// 2.82 cm/pt ÷ 2.083 px/pt ≈ 13.5 mm na piksel rastra
		expect(s).toBeGreaterThan(0.013);
		expect(s).toBeLessThan(0.014);
	});
});
