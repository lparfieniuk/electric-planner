/**
 * Strefy w pomieszczeniu z wanną lub natryskiem — PN-HD 60364-7-701
 * (docs/NORMY.md §4). Port z poprzednika (`zoneAt` / `zonePlanAt`) z jego dwoma
 * detalami, których nie widać z samej normy: strefa urywa się na ścianie,
 * a rzut poziomy bez limitu wysokości jest osobną funkcją.
 *
 * WYMIARY: 2,25 m nad podłogą i 0,60 m w bok potwierdzone w DWÓCH źródłach
 * wtórnych (elektro.info, prasa branżowa), nie w oryginale normy — 🟡.
 */

import { segmentsCross } from "./geometry";
import type { Level, Vec2, WetFixture } from "./model";

/** Górna granica stref 1 i 2 nad podłogą [m]. */
export const ZONE_H = 2.25;

/** Zasięg strefy 2 poziomo, od płaszczyzny ograniczającej strefę 1 [m]. */
export const ZONE2_R = 0.6;

/**
 * Wysokość obrzeża, poniżej której punkt w obrysie leży WEWNĄTRZ wanny albo
 * brodzika, czyli w strefie 0 (tylko SELV ≤ 12 V AC).
 *
 * UWAGA: to NASZE założenie, nie wymiar z normy — model nie trzyma wysokości
 * obrzeża konkretnego wyrobu. Norma definiuje strefę 0 jako wnętrze wanny,
 * a nie „poniżej 60 cm". 🟡
 */
export const RIM_H: Record<WetFixture["kind"], number> = { bathtub: 0.6, shower: 0.15 };

/** Odległość pozioma punktu od OBRYSU wyrobu; 0 = w obrysie. */
export function fixtureDist(f: WetFixture, p: Vec2): number {
	const a = (-f.rot * Math.PI) / 180;
	const dx = p.x - f.at.x;
	const dy = p.y - f.at.y;
	const u = Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) - f.w / 2;
	const v = Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) - f.d / 2;
	return Math.hypot(Math.max(0, u), Math.max(0, v));
}

/**
 * Wyroby, których strefy sięgają danego punktu. Strefę ogranicza stała
 * przegroda: wanna za ścianą nie robi strefy w sąsiednim pokoju, choćby leżała
 * 20 cm dalej. Bez tego audyt zgłaszał gniazda w pomieszczeniu obok.
 *
 * Sprawdzamy widoczność (czy między wyrobem a punktem stoi ściana), a nie
 * przynależność do tego samego pomieszczenia: `detectRooms` na realnym,
 * zaimportowanym rzucie potrafi nie znaleźć ANI JEDNEGO pomieszczenia (szczelina
 * w obrysie rozspaja cykl), a wtedy ucinanie po pomieszczeniu milczy i strefy
 * przeciekają przez ściany.
 *
 * UWAGA: sam zapis „przegroda ogranicza strefę" jest przeniesiony z poprzednika
 * i NIE POTWIERDZONY w źródłach — a działa w stronę mniej bezpieczną (ucina
 * ostrzeżenia). Gdy okaże się fałszywy, trzeba go usunąć, nie poluzować.
 * Otworu w ścianie nie uwzględniamy: drzwi i tak nie są miejscem na osprzęt. 🟡
 */
function fixturesNear(level: Level, p: Vec2): WetFixture[] {
	if (!level.wetFixtures.length) return [];
	return level.wetFixtures.filter(
		(f) => !level.walls.some((w) => segmentsCross(f.at, p, w.a, w.b)),
	);
}

/** Numer strefy dla punktu na rzucie, bez granicy wysokości: 1, 2 albo `null`. */
export function zonePlanAt(level: Level, p: Vec2): 1 | 2 | null {
	let best: 1 | 2 | null = null;
	for (const f of fixturesNear(level, p)) {
		const d = fixtureDist(f, p);
		const z = d <= 0.001 ? 1 : d <= ZONE2_R ? 2 : null;
		if (z !== null && (best === null || z < best)) best = z;
	}
	return best;
}

/**
 * Numer strefy dla osprzętu na wysokości `h`: 0, 1, 2 albo `null` (poza).
 * Powyżej 2,25 m stref nie ma — dlatego oprawa w suficie wypada `null`
 * i trzeba ją sprawdzać przez `zonePlanAt`.
 */
export function zoneAt(level: Level, p: Vec2, h: number): 0 | 1 | 2 | null {
	if (h > ZONE_H) return null;
	let best: 0 | 1 | 2 | null = null;
	for (const f of fixturesNear(level, p)) {
		const d = fixtureDist(f, p);
		const z = d <= 0.001 ? (h <= RIM_H[f.kind] ? 0 : 1) : d <= ZONE2_R ? 2 : null;
		if (z !== null && (best === null || z < best)) best = z;
	}
	return best;
}
