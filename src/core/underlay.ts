/** Transformacja podkładu → świat. Jedna dla rastra i dla DXF-a. */
import type { Underlay, Vec2 } from "./model";

/**
 * Podkład → świat: skala, obrót wokół własnego początku, przesunięcie.
 * Dla obrazu `p` jest w pikselach, dla DXF-a w metrach rysunku — różnicę
 * pochłania `scale`, więc rysowanie i trafianie mają jeden wzór.
 */
export function underlayToWorld(u: Underlay, p: Vec2): Vec2 {
	const cos = Math.cos(u.rotation);
	const sin = Math.sin(u.rotation);
	const x = p.x * u.scale;
	const y = p.y * u.scale;
	return {
		x: u.origin.x + x * cos - y * sin,
		y: u.origin.y + x * sin + y * cos,
	};
}

/**
 * Kalibracja dwoma punktami (algorytm z poprzednika): klik w dwa punkty podkładu,
 * rzeczywista odległość między nimi w metrach. Skalujemy wokół pierwszego
 * kliknięcia — ten punkt zostaje na miejscu, drugi dosuwa się na właściwą
 * odległość, a cały rysunek jedzie proporcjonalnie.
 *
 * Zwraca łatkę do `updateUnderlay`; `null`, gdy wejście bez sensu (odległość
 * klika zero albo rzeczywista nie dodatnia).
 */
export function calibrateUnderlay(
	u: Underlay,
	p0: Vec2,
	p1: Vec2,
	realMeters: number,
): { scale: number; origin: Vec2 } | null {
	const d = Math.hypot(p1.x - p0.x, p1.y - p0.y);
	if (!(d > 1e-9) || !(realMeters > 0)) return null;
	const f = realMeters / d;
	return {
		scale: u.scale * f,
		origin: {
			x: p0.x - (p0.x - u.origin.x) * f,
			y: p0.y - (p0.y - u.origin.y) * f,
		},
	};
}

// --- auto-kalibracja z wymiarów rysunku -------------------------------------

/** Liczbowy wymiar z rysunku technicznego: 3–5 cyfr, jednostką są centymetry. */
const DIM_LABEL = /^\d{3,5}$/;

export type PdfTextItem = { str: string; x: number; y: number };

/**
 * Arkusz rysunku po przeliczeniu skalą musi mieścić się w tym przedziale [m].
 * Ten sam próg co przy zgadywaniu jednostki DXF (`PLAUSIBLE_EXTENT` w `dxf.ts`)
 * i z tego samego powodu: nie chodzi o precyzję, tylko o odsianie wyniku, przy
 * którym rzut parteru wychodzi wielkości osiedla.
 */
const PLAUSIBLE_SHEET = { min: 2, max: 300 };

/**
 * Szacunek skali rysunku z samych podpisów wymiarowych: dwie etykiety leżące
 * na jednej linii (ta sama współrzędna prostopadła, ±2 pt) są środkami dwóch
 * sąsiednich odcinków wymiarowych, więc ich wzajemna odległość ≈ połowie sumy
 * wartości. Każda taka para głosuje na cm/pt.
 *
 * Pary między OSOBNYMI liniami wymiarowymi dają szum, dlatego kryterium jest
 * dwuetapowe: (1) mediana osi poziomej i pionowej muszą się zgadzać w granicach
 * 5% — dwa niezależne głosowania na tę samą fizyczną skalę; (2) każda oś musi
 * mieć sensowną liczbę głosów. Zwraca wspólną medianę albo `null`.
 *
 * `pageWidthPt` domyka to trzecim sitem — sprawdzeniem, czy przy tej skali
 * arkusz ma w ogóle rozmiar rysunku budowlanego. Bez niego algorytm potrafi
 * zebrać komplet zgodnych głosów z liczb, które wymiarami NIE są: zmierzone na
 * publicznym „rzucie parteru — instalacja elektryczna", gdzie 43 numery obwodów
 * dały pewny wynik 12 cm/pt, czyli arkusz szerokości 316 m. Wynik wyglądał jak
 * sukces i szedł do użytkownika jako „skalibrowano automatycznie".
 */
export function estimateCmPerPt(items: PdfTextItem[], pageWidthPt?: number): number | null {
	const dims = items.filter((it) => DIM_LABEL.test(it.str.trim()));
	const collect = (axis: "x" | "y"): number[] => {
		const other = axis === "x" ? "y" : "x";
		const groups: { key: number; items: PdfTextItem[] }[] = [];
		for (const it of dims) {
			const k = it[other];
			const g = groups.find((gr) => Math.abs(gr.key - k) < 2);
			if (g) g.items.push(it);
			else groups.push({ key: k, items: [it] });
		}
		const votes: number[] = [];
		for (const g of groups) {
			g.items.sort((a, b) => a[axis] - b[axis]);
			for (let i = 0; i < g.items.length - 1; i++) {
				const a = g.items[i];
				const b = g.items[i + 1];
				const mid = (Number(a.str) + Number(b.str)) / 2;
				const d = Math.abs(b[axis] - a[axis]);
				if (mid >= 20 && mid <= 3000 && d > 5 && d < 600) votes.push(mid / d);
			}
		}
		votes.sort((a, b) => a - b);
		return votes;
	};
	const vx = collect("x");
	const vy = collect("y");
	if (vx.length < 10 || vy.length < 10) return null;
	const mx = vx[Math.floor(vx.length / 2)];
	const my = vy[Math.floor(vy.length / 2)];
	if (Math.abs(mx - my) / Math.max(mx, my) > 0.05) return null;
	const cmPerPt = (mx + my) / 2;
	if (pageWidthPt !== undefined) {
		const sheetM = (pageWidthPt * cmPerPt) / 100;
		if (sheetM < PLAUSIBLE_SHEET.min || sheetM > PLAUSIBLE_SHEET.max) return null;
	}
	return cmPerPt;
}

/**
 * Skala podkładu [m/piksel rastra] z szacunku cm/pt: `pixelWidth`/`pdfPtWidth`
 * mówią, ile pikseli rastra przypada na punkt PDF.
 */
export const scaleFromCmPerPt = (
	cmPerPt: number,
	pixelWidth: number,
	pdfPtWidth: number,
): number => {
	const pxPerPt = pixelWidth / pdfPtWidth;
	return cmPerPt / 100 / pxPerPt;
};
