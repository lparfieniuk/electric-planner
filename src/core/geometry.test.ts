import { describe, expect, it } from "vitest";
import {
	boundsOf,
	dist,
	distToWall,
	fitView,
	nearestEndpoint,
	nearestWall,
	orthoSnap,
	pointAlong,
	projectOnSegment,
	snap,
	snapPoint,
	wallAngle,
	wallDir,
	wallJoinExtensions,
	wallLength,
	wallNormal,
} from "./geometry";
import type { Vec2, Wall } from "./model";
import { createWall } from "./project";

const wall = (ax: number, ay: number, bx: number, by: number) =>
	createWall({ x: ax, y: ay }, { x: bx, y: by });

describe("odległość i długość", () => {
	it("dist liczy przeciwprostokątną", () => {
		expect(dist({ x: 0, y: 0 }, { x: 3, y: 4 })).toBeCloseTo(5, 9);
	});

	it("dist punktu od samego siebie to zero", () => {
		expect(dist({ x: 2.5, y: -1 }, { x: 2.5, y: -1 })).toBe(0);
	});

	it("wallLength to odległość końców ściany", () => {
		expect(wallLength(wall(1, 1, 4, 5))).toBeCloseTo(5, 9);
	});
});

describe("dociąganie do siatki", () => {
	it("zaokrągla do najbliższego oczka", () => {
		expect(snap(1.24, 0.1)).toBeCloseTo(1.2, 9);
		expect(snap(1.26, 0.1)).toBeCloseTo(1.3, 9);
	});

	it("nie zostawia artefaktu zmiennoprzecinkowego — te liczby idą do pliku projektu", () => {
		// round(1.2/0.1)*0.1 daje 1.2000000000000002 bez zaokrąglenia do mikrometra.
		expect(snap(1.2, 0.1)).toBe(1.2);
		expect(snap(0.3, 0.1)).toBe(0.3);
	});

	it("krok niedodatni przepuszcza wartość bez zmian", () => {
		expect(snap(1.234567, 0)).toBe(1.234567);
		expect(snap(1.234567, -0.1)).toBe(1.234567);
	});

	it("snapPoint dociąga obie osie", () => {
		expect(snapPoint({ x: 1.24, y: 2.29 }, 0.1)).toEqual({ x: 1.2, y: 2.3 });
	});
});

describe("kierunek i normalna ściany", () => {
	it("wallAngle mierzy kąt od osi X", () => {
		expect(wallAngle(wall(0, 0, 1, 0))).toBeCloseTo(0, 9);
		expect(wallAngle(wall(0, 0, 0, 1))).toBeCloseTo(Math.PI / 2, 9);
	});

	it("wallDir jest jednostkowy", () => {
		const d = wallDir(wall(0, 0, 3, 4));
		expect(d.x).toBeCloseTo(0.6, 9);
		expect(d.y).toBeCloseTo(0.8, 9);
		expect(Math.hypot(d.x, d.y)).toBeCloseTo(1, 9);
	});

	it("ściana zerowej długości daje oś X, nigdy NaN", () => {
		const d = wallDir(wall(2, 2, 2, 2));
		expect(d).toEqual({ x: 1, y: 0 });
		expect(Number.isNaN(d.x) || Number.isNaN(d.y)).toBe(false);
	});

	it("wallNormal to kierunek obrócony o +90°", () => {
		const n = wallNormal(wall(0, 0, 1, 0));
		expect(n.x).toBeCloseTo(0, 9);
		expect(n.y).toBeCloseTo(1, 9);
	});

	it("normalna jest prostopadła do kierunku", () => {
		const w = wall(1, 2, 5, -3);
		const d = wallDir(w);
		const n = wallNormal(w);
		expect(d.x * n.x + d.y * n.y).toBeCloseTo(0, 9);
	});
});

describe("punkt na osi ściany", () => {
	it("pointAlong odmierza od punktu A", () => {
		expect(pointAlong(wall(0, 0, 10, 0), 2.5)).toEqual({ x: 2.5, y: 0 });
	});

	it("offset zerowy zwraca punkt A", () => {
		const p = pointAlong(wall(1, 1, 4, 5), 0);
		expect(p.x).toBeCloseTo(1, 9);
		expect(p.y).toBeCloseTo(1, 9);
	});

	it("offset ujemny wychodzi poza ścianę — funkcja nie przycina", () => {
		expect(pointAlong(wall(0, 0, 10, 0), -3)).toEqual({ x: -3, y: 0 });
	});
});

describe("rzut punktu na odcinek", () => {
	it("rzut prostopadły trafia w środek i daje t=0.5", () => {
		const r = projectOnSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 });
		expect(r.point).toEqual({ x: 5, y: 0 });
		expect(r.t).toBeCloseTo(0.5, 9);
	});

	it("punkt przed początkiem przycina się do t=0", () => {
		const r = projectOnSegment({ x: -7, y: 2 }, { x: 0, y: 0 }, { x: 10, y: 0 });
		expect(r.t).toBe(0);
		expect(r.point).toEqual({ x: 0, y: 0 });
	});

	it("punkt za końcem przycina się do t=1", () => {
		const r = projectOnSegment({ x: 99, y: 2 }, { x: 0, y: 0 }, { x: 10, y: 0 });
		expect(r.t).toBe(1);
		expect(r.point).toEqual({ x: 10, y: 0 });
	});

	it("odcinek zerowej długości zwraca kopię A, nie NaN", () => {
		const a = { x: 4, y: 4 };
		const r = projectOnSegment({ x: 9, y: 1 }, a, { x: 4, y: 4 });
		expect(r).toEqual({ point: { x: 4, y: 4 }, t: 0 });
		expect(r.point).not.toBe(a); // kopia, nie ta sama referencja
	});

	it("distToWall to odległość od rzutu, nie od końca", () => {
		expect(distToWall({ x: 5, y: 3 }, wall(0, 0, 10, 0))).toBeCloseTo(3, 9);
	});
});

describe("trafianie klikiem w ścianę", () => {
	const walls = [wall(0, 0, 10, 0), wall(0, 5, 10, 5)];

	it("wybiera ścianę bliższą punktowi", () => {
		expect(nearestWall({ x: 5, y: 1 }, walls, 3)).toBe(walls[0]);
		expect(nearestWall({ x: 5, y: 4 }, walls, 3)).toBe(walls[1]);
	});

	it("poza promieniem zwraca null", () => {
		expect(nearestWall({ x: 5, y: 2.5 }, walls, 1)).toBeNull();
	});

	it("pusta lista ścian zwraca null", () => {
		expect(nearestWall({ x: 0, y: 0 }, [], 5)).toBeNull();
	});

	it("promień jest domknięty — odległość równa maxDist jeszcze trafia", () => {
		expect(nearestWall({ x: 5, y: 2 }, [walls[0]], 2)).toBe(walls[0]);
	});
});

describe("magnetyzm do narożników", () => {
	const walls = [wall(0, 0, 4, 0), wall(4, 0, 4, 3)];

	it("dociąga do najbliższego końca ściany", () => {
		expect(nearestEndpoint({ x: 3.9, y: 0.05 }, walls, 0.3)).toEqual({ x: 4, y: 0 });
	});

	it("poza promieniem zwraca null", () => {
		expect(nearestEndpoint({ x: 2, y: 2 }, walls, 0.3)).toBeNull();
	});

	it("bierze pod uwagę oba końce każdej ściany", () => {
		expect(nearestEndpoint({ x: 0.1, y: 0.1 }, walls, 0.3)).toEqual({ x: 0, y: 0 });
		expect(nearestEndpoint({ x: 4.05, y: 2.95 }, walls, 0.3)).toEqual({ x: 4, y: 3 });
	});
});

describe("dociąganie do poziomu i pionu", () => {
	it("mała odchyłka od poziomu prostuje ścianę", () => {
		expect(orthoSnap({ x: 0, y: 0 }, { x: 10, y: 0.2 })).toEqual({ x: 10, y: 0 });
	});

	it("mała odchyłka od pionu prostuje ścianę", () => {
		expect(orthoSnap({ x: 0, y: 0 }, { x: 0.2, y: 10 })).toEqual({ x: 0, y: 10 });
	});

	it("wyraźna skośna zostaje skośna", () => {
		const to = { x: 10, y: 10 };
		expect(orthoSnap({ x: 0, y: 0 }, to)).toBe(to);
	});

	it("tolerancja jest sterowalna — ciaśniejsza przepuszcza tę samą odchyłkę", () => {
		const to = { x: 10, y: 0.2 };
		expect(orthoSnap({ x: 0, y: 0 }, to, 0.001)).toBe(to);
	});
});

describe("dopasowanie widoku", () => {
	it("pusta lista punktów nie ma prostokąta", () => {
		expect(boundsOf([])).toBeNull();
	});

	it("środek rzutu ląduje na środku okna", () => {
		const bounds = boundsOf([
			{ x: 0, y: 0 },
			{ x: 8, y: 6 },
		]);
		if (!bounds) throw new Error("brak prostokąta");
		const view = fitView(bounds, { w: 800, h: 600 }, 40);
		// środek świata (4; 3) po przeliczeniu na ekran musi trafić w (400; 300)
		expect((4 - view.x) * view.scale).toBeCloseTo(400, 6);
		expect((3 - view.y) * view.scale).toBeCloseTo(300, 6);
	});

	it("cały rzut mieści się w oknie razem z marginesem", () => {
		const bounds = boundsOf([
			{ x: -2, y: 1 },
			{ x: 18, y: 4 },
		]);
		if (!bounds) throw new Error("brak prostokąta");
		const view = fitView(bounds, { w: 800, h: 600 }, 40);
		const left = (bounds.min.x - view.x) * view.scale;
		const right = (bounds.max.x - view.x) * view.scale;
		expect(left).toBeGreaterThanOrEqual(39.9);
		expect(right).toBeLessThanOrEqual(760.1);
	});

	it("jeden punkt nie robi zoomu w nieskończoność", () => {
		const bounds = boundsOf([{ x: 5, y: 5 }]);
		if (!bounds) throw new Error("brak prostokąta");
		// górny limit skali jest twardy: 120 px na metr
		expect(fitView(bounds, { w: 800, h: 600 }).scale).toBe(120);
	});
});

describe("wykończenie narożników", () => {
	const wall = (a: Vec2, b: Vec2, thickness = 0.2): Wall => createWall(a, b, thickness);

	it("dwie prostopadłe ściany przedłużają się o pół grubości sąsiada", () => {
		const south = wall({ x: 0, y: 0 }, { x: 4, y: 0 });
		const east = wall({ x: 4, y: 0 }, { x: 4, y: 3 });
		const walls = [south, east];
		// koniec „b" południowej styka się z „a" wschodniej
		expect(wallJoinExtensions(south, walls)).toEqual({ a: 0, b: 0.1 });
		expect(wallJoinExtensions(east, walls)).toEqual({ a: 0.1, b: 0 });
	});

	it("wolny koniec ściany nie wystaje", () => {
		const solo = wall({ x: 0, y: 0 }, { x: 4, y: 0 });
		expect(wallJoinExtensions(solo, [solo])).toEqual({ a: 0, b: 0 });
	});

	it("styk w kształcie T nie przedłuża — koniec jest już zakryty grubością sąsiada", () => {
		const long = wall({ x: 0, y: 0 }, { x: 4, y: 0 });
		// dobita w połowie, nie do końca
		const branch = wall({ x: 2, y: 0 }, { x: 2, y: 3 });
		expect(wallJoinExtensions(branch, [long, branch])).toEqual({ a: 0, b: 0 });
	});

	it("ostry kąt nie wypuszcza kolca — miter jest ograniczony", () => {
		const a = wall({ x: 0, y: 0 }, { x: 4, y: 0 });
		// ~1,4° do poziomu: bez ograniczenia przedłużenie sięgałoby kilku metrów
		const b = wall({ x: 4, y: 0 }, { x: 0, y: 0.1 });
		const ext = wallJoinExtensions(a, [a, b]).b;
		expect(ext).toBe(a.thickness * 4);
	});

	it("ściany współliniowe nie tworzą narożnika", () => {
		const a = wall({ x: 0, y: 0 }, { x: 4, y: 0 });
		const b = wall({ x: 4, y: 0 }, { x: 8, y: 0 });
		expect(wallJoinExtensions(a, [a, b])).toEqual({ a: 0, b: 0 });
	});

	it("grubszy sąsiad wymaga większej dokładki", () => {
		const thin = wall({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.1);
		const thick = wall({ x: 4, y: 0 }, { x: 4, y: 3 }, 0.4);
		expect(wallJoinExtensions(thin, [thin, thick]).b).toBeCloseTo(0.2, 9);
		expect(wallJoinExtensions(thick, [thin, thick]).a).toBeCloseTo(0.05, 9);
	});
});
