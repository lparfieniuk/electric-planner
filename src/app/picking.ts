/**
 * Trafianie klikiem w elementy rzutu — czysta logika wyjęta z `Canvas.tsx`,
 * jak `drawing.ts`. Kolejność jest tu całą treścią: osprzęt siedzi na ścianie,
 * a otwór w ścianie, więc gdyby ściana wygrywała, do puszki nie dałoby się
 * trafić nigdy.
 */
import { boxPoint } from "@/core/boxes";
import { dist, nearestEndpoint, nearestWall, projectOnSegment, snapPoint } from "@/core/geometry";
import type { Board, Level, Luminaire, Riser, Vec2, Wall } from "@/core/model";
import { openingSegment } from "@/core/openings";
import { onStair } from "@/core/stairs";
import { fixtureDist } from "@/core/zones";
import type { Selection } from "./store";

export function pick(
	level: Level,
	at: Vec2,
	radius: number,
	extra: { boards?: Board[]; risers?: Riser[] } = {},
): Selection {
	// W obrębie kategorii liczy się ODLEGŁOŚĆ, nie kolejność w liście. Dwie puszki
	// po dwóch stronach ściany dzieli jej grubość (12 cm) — obie mieszczą się
	// w promieniu trafienia i przy „pierwsza wygrywa" do drugiej nie dało się
	// kliknąć nigdy, choć audyt umiał ją zgłosić.
	const nearest = (hits: { sel: Selection; d: number }[]): Selection => {
		const inRange = hits.filter((h) => h.d <= radius).sort((a, b) => a.d - b.d);
		return inRange.length ? inRange[0].sel : null;
	};

	const box = nearest(
		level.boxes.flatMap((b) => {
			const p = boxPoint(b, level.walls);
			return p ? [{ sel: { kind: "box" as const, id: b.id }, d: dist(p, at) }] : [];
		}),
	);
	if (box) return box;

	const lum = nearest(
		(level.luminaires as Luminaire[]).map((l) => ({
			sel: { kind: "luminaire" as const, id: l.id },
			d: dist(l.at, at),
		})),
	);
	if (lum) return lum;

	// Rozdzielnica i pion są globalne, ale klikalne tam, gdzie się rysują.
	const global = nearest([
		...(extra.boards ?? [])
			.filter((b) => b.levelId === level.id)
			.map((b) => ({ sel: { kind: "board" as const, id: b.id }, d: dist(b.at, at) })),
		...(extra.risers ?? [])
			.filter((r) => r.levelIds.includes(level.id))
			.map((r) => ({ sel: { kind: "riser" as const, id: r.id }, d: dist(r.at, at) })),
	]);
	if (global) return global;

	// Wanna i brodzik są duże — łapią się kliknięciem w obrys, nie w środek.
	for (const fixture of level.wetFixtures) {
		if (fixtureDist(fixture, at) <= radius) return { kind: "wet", id: fixture.id };
	}

	for (const opening of level.openings) {
		const wall = level.walls.find((w) => w.id === opening.wallId);
		if (!wall) continue;
		const seg = openingSegment(wall, opening);
		if (dist(at, projectOnSegment(at, seg.a, seg.b).point) <= radius) {
			return { kind: "opening", id: opening.id };
		}
	}

	const wall = nearestWall(at, level.walls, radius);
	if (wall) return { kind: "wall", id: wall.id };

	// Schody na końcu: bieg leży wzdłuż ściany i zajmuje duży obszar, więc
	// gdyby był przed ścianą, ściany obok schodów nie dałoby się kliknąć.
	const stair = level.stairs.find((s) => onStair(at, s));
	return stair ? { kind: "stair", id: stair.id } : null;
}

/**
 * Koniec ściany pod kursorem — chwyt do skracania. Zwraca ścianę i to, który
 * z jej końców złapano; środek ściany daje `"move"` (przesunięcie całej).
 */
export function grabWall(
	level: Level,
	at: Vec2,
	radius: number,
): { wallId: string; mode: "a" | "b" | "move" } | null {
	for (const wall of level.walls) {
		if (dist(at, wall.a) <= radius) return { wallId: wall.id, mode: "a" };
		if (dist(at, wall.b) <= radius) return { wallId: wall.id, mode: "b" };
	}
	const wall = nearestWall(at, level.walls, radius);
	return wall ? { wallId: wall.id, mode: "move" } : null;
}

/**
 * Jedno kliknięcie narzędziem wyboru: co zaznaczyć i czy zaczynać ciągnięcie
 * ściany. Chwyt dostaje tylko trafienie w samą ścianę — puszka siedzi 6 cm od
 * jej osi, a otwór dokładnie na niej, więc bez tego warunku każde chwycenie
 * osprzętu ciągnęłoby ścianę pod nim.
 */
export function selectAt(
	level: Level,
	at: Vec2,
	radius: number,
	extra: { boards?: Board[]; risers?: Riser[] } = {},
): { picked: Selection; grab: ReturnType<typeof grabWall> } {
	const picked = pick(level, at, radius, extra);
	return {
		picked,
		grab: picked && picked.kind !== "wall" ? null : grabWall(level, at, radius),
	};
}

/**
 * Końce ciągniętej ściany. Chwycony koniec dociągamy do siatki, ale przy
 * przesuwaniu całej ściany po siatce idzie **przesunięcie**, nie każdy koniec
 * z osobna — inaczej ściana ukośna zmieniałaby długość w trakcie przenoszenia.
 *
 * `magnet` włącza to samo dociąganie do cudzych narożników, które ma rysowanie
 * nowej ściany. Bez niego po każdej poprawce obrysu zostaje szczelina rzędu
 * milimetrów, a szczelina scala dwa pomieszczenia w jedno i wycisza reguły
 * audytu. Własna ściana jest wykluczona — inaczej koniec skakałby na swój
 * drugi koniec i degenerował ścianę do punktu.
 */
export function draggedWall(
	drag: { wallId: string; mode: "a" | "b" | "move"; a: Vec2; b: Vec2; from: Vec2 },
	to: Vec2,
	step: number,
	magnet?: { walls: Wall[]; radius: number },
): { a: Vec2; b: Vec2 } {
	if (drag.mode === "move") {
		const d = snapPoint({ x: to.x - drag.from.x, y: to.y - drag.from.y }, step);
		return {
			a: { x: drag.a.x + d.x, y: drag.a.y + d.y },
			b: { x: drag.b.x + d.x, y: drag.b.y + d.y },
		};
	}
	const corner = magnet
		? nearestEndpoint(
				to,
				magnet.walls.filter((w) => w.id !== drag.wallId),
				magnet.radius,
			)
		: null;
	const end = corner ?? snapPoint(to, step);
	return drag.mode === "a" ? { a: end, b: drag.b } : { a: drag.a, b: end };
}

/**
 * Puszki i oprawy w prostokącie zaznaczenia. Prostokąt bierzemy „jak leci" —
 * ciągnięcie w każdą stronę ma działać tak samo, więc krawędzie normalizujemy.
 */
export function boxesInRect(
	level: Level,
	from: Vec2,
	to: Vec2,
): { kind: "box" | "luminaire"; id: string }[] {
	const x0 = Math.min(from.x, to.x);
	const x1 = Math.max(from.x, to.x);
	const y0 = Math.min(from.y, to.y);
	const y1 = Math.max(from.y, to.y);
	const inside = (p: Vec2 | null) => p !== null && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;

	const out: { kind: "box" | "luminaire"; id: string }[] = [];
	for (const box of level.boxes)
		if (inside(boxPoint(box, level.walls))) out.push({ kind: "box", id: box.id });
	for (const lum of level.luminaires)
		if (inside(lum.at)) out.push({ kind: "luminaire", id: lum.id });
	return out;
}
