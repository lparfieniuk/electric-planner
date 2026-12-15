/**
 * Geometria biegu schodowego — rzut, linia cięcia i bryła do widoku 3D.
 *
 * Zapis na rzucie wg PN-B-01025:2004 (docs/NORMY.md §10): oś biegu z kółkiem
 * w miejscu, gdzie zaczyna się wznoszenie, i grotem w stronę wznoszenia; przy
 * osi opis „liczba stopni × wysokość / głębokość" w milimetrach. Na
 * kondygnacji, z której bieg wychodzi, rysuje się go do płaszczyzny cięcia
 * rzutu; na kondygnacji wyżej widać go w całości przez otwór w stropie.
 */

import type { Level, Project, Stair, Vec2 } from "./model";
import { levelBelow } from "./project";

/**
 * Wysokość płaszczyzny cięcia rzutu nad posadzką [m]. Przyjęta, nie normowa:
 * PN-B-01025 mówi tylko, że rzut to przekrój poziomy, a programy CAD (np.
 * ArchiCAD) ustawiają ją per widok. 1,0 m przecina okna i drzwi, czyli to, co
 * na rzucie ma być widać przecięte.
 */
export const PLAN_CUT_HEIGHT = 1.0;

/** Wektory biegu: `u` — w stronę wznoszenia, `v` — w poprzek (lewa normalna). */
export function stairAxes(stair: Stair): { u: Vec2; v: Vec2 } {
	const r = (stair.rot * Math.PI) / 180;
	const u = { x: Math.cos(r), y: Math.sin(r) };
	return { u, v: { x: -u.y, y: u.x } };
}

/**
 * Długość biegu w rzucie [m]. Stopni w rzucie jest o jeden mniej niż podniesień:
 * ostatnie podniesienie wchodzi już na posadzkę kondygnacji wyżej.
 */
export const stairLength = (stair: Stair): number => (stair.steps - 1) * stair.going;

/** Punkt biegu: `along` od pierwszego stopnia, `across` od osi [m]. */
export function stairPoint(stair: Stair, along: number, across = 0): Vec2 {
	const { u, v } = stairAxes(stair);
	return {
		x: stair.at.x + u.x * along + v.x * across,
		y: stair.at.y + u.y * along + v.y * across,
	};
}

/** Obrys biegu: początek-lewo, koniec-lewo, koniec-prawo, początek-prawo. */
export function stairOutline(stair: Stair): Vec2[] {
	const L = stairLength(stair);
	const h = stair.width / 2;
	return [
		stairPoint(stair, 0, h),
		stairPoint(stair, L, h),
		stairPoint(stair, L, -h),
		stairPoint(stair, 0, -h),
	];
}

/** Czy punkt leży na biegu (z zapasem `margin` na każdą stronę). */
export function onStair(p: Vec2, stair: Stair, margin = 0): boolean {
	const { u, v } = stairAxes(stair);
	const d = { x: p.x - stair.at.x, y: p.y - stair.at.y };
	const along = d.x * u.x + d.y * u.y;
	const across = d.x * v.x + d.y * v.y;
	return (
		along >= -margin &&
		along <= stairLength(stair) + margin &&
		Math.abs(across) <= stair.width / 2 + margin
	);
}

/** Najbliższa kondygnacja powyżej — tam prowadzą schody. */
export function levelAbove(project: Project, levelId: string): Level | undefined {
	const lvl = project.levels.find((l) => l.id === levelId);
	if (!lvl) return undefined;
	return project.levels
		.filter((l) => l.elevation > lvl.elevation)
		.sort((a, b) => a.elevation - b.elevation)[0];
}

/**
 * Wysokość jednego podniesienia [m] — różnica rzędnych przez liczbę stopni.
 * `null`, gdy wyżej nie ma kondygnacji: schody prowadzą donikąd i nie ma z czego
 * tej wysokości policzyć.
 */
export function stairRise(project: Project, levelId: string, stair: Stair): number | null {
	const lvl = project.levels.find((l) => l.id === levelId);
	const above = levelAbove(project, levelId);
	if (!lvl || !above) return null;
	return (above.elevation - lvl.elevation) / stair.steps;
}

/**
 * Gdzie wzdłuż biegu przechodzi płaszczyzna cięcia rzutu [m od pierwszego
 * stopnia]. Widać stopnie, których górna powierzchnia leży nie wyżej niż cięcie
 * — stopień `k` ma ją na `k × rise`.
 */
export function stairCutAlong(stair: Stair, rise: number, cut = PLAN_CUT_HEIGHT): number {
	const visible = Math.floor(cut / rise + 1e-9);
	return Math.min(Math.max(visible, 0), stair.steps - 1) * stair.going;
}

/** Opis przy osi biegu: „16 × 188 / 260" (mm), jak w PN-B-01025. */
export function stairCaption(stair: Stair, rise: number | null): string {
	const going = Math.round(stair.going * 1000);
	if (rise === null) return `${stair.steps} × ? / ${going}`;
	return `${stair.steps} × ${Math.round(rise * 1000)} / ${going}`;
}

/**
 * Schody widoczne na kondygnacji, ale do niej nienależące — biegi z kondygnacji
 * niżej, które wychodzą na tę. Na jej rzucie to otwór w stropie z całym biegiem.
 */
export function stairsArriving(project: Project, levelId: string): Stair[] {
	const below = levelBelow(project, levelId);
	return below?.stairs ?? [];
}

/**
 * Bryła do widoku 3D: jeden pełny blok na stopień, od posadzki do jego górnej
 * powierzchni — schody masywne, bez policzków. `center` w rzucie, `height` to
 * górna powierzchnia stopnia nad posadzką [m].
 */
export function stairBlocks(
	stair: Stair,
	rise: number,
): { center: Vec2; height: number; rotRad: number; length: number; width: number }[] {
	const out = [];
	for (let k = 1; k < stair.steps; k++)
		out.push({
			center: stairPoint(stair, (k - 0.5) * stair.going),
			height: k * rise,
			rotRad: (stair.rot * Math.PI) / 180,
			length: stair.going,
			width: stair.width,
		});
	return out;
}

/** Bieg do narysowania na rzucie: z wysokością stopnia (do opisu i cięcia). */
export type PlacedStair = { stair: Stair; rise: number | null };

/**
 * Wszystko, co rzut kondygnacji pokazuje ze schodów: biegi, które z niej
 * wychodzą (cięte płaszczyzną rzutu), i biegi z dołu, które na nią wchodzą
 * (widoczne w całości przez otwór w stropie).
 */
export function stairsOnPlan(
	project: Project,
	levelId: string,
): { own: PlacedStair[]; arriving: PlacedStair[] } {
	const level = project.levels.find((l) => l.id === levelId);
	const below = levelBelow(project, levelId);
	return {
		own: (level?.stairs ?? []).map((stair) => ({
			stair,
			rise: stairRise(project, levelId, stair),
		})),
		arriving: (below?.stairs ?? []).map((stair) => ({
			stair,
			rise: stairRise(project, below?.id ?? "", stair),
		})),
	};
}
