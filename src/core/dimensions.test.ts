import { describe, expect, it } from "vitest";
import { outerExtent, roomClearArea, roomClearDimensions } from "./dimensions";
import type { Wall } from "./model";
import { createWall } from "./project";
import { detectRooms } from "./rooms";

const wall = (ax: number, ay: number, bx: number, by: number, t = 0.2) =>
	createWall({ x: ax, y: ay }, { x: bx, y: by }, t);

const rect = (w: number, h: number, t = 0.2): Wall[] => [
	wall(0, 0, w, 0, t),
	wall(w, 0, w, h, t),
	wall(w, h, 0, h, t),
	wall(0, h, 0, 0, t),
];

const lengths = (walls: Wall[], roomIndex = 0) => {
	const rooms = detectRooms(walls);
	return roomClearDimensions(rooms[roomIndex].polygon, walls)
		.map((d) => Math.round(d.length * 1000))
		.sort((a, b) => a - b);
};

describe("łańcuch wewnętrzny — w świetle muru", () => {
	it("prostokąt 4×3 po osiach, mur 0,2: w świetle 3,8×2,8", () => {
		expect(lengths(rect(4, 3))).toEqual([2800, 2800, 3800, 3800]);
	});

	it("styk T: ścianka działowa 0,12 odejmuje po pół grubości z każdej strony", () => {
		const walls = [...rect(4, 3), wall(2, 0, 2, 3, 0.12)];
		// pokoje są równe — każdy: 2 − 0,1 − 0,06 = 1,84 na 2,8
		expect(lengths(walls, 0)).toEqual([1840, 1840, 2800, 2800]);
		expect(lengths(walls, 1)).toEqual([1840, 1840, 2800, 2800]);
	});

	it("trójnik nie dzieli lica ściany zewnętrznej na dwa wymiary", () => {
		const walls = [...rect(4, 3), wall(2, 0, 2, 3, 0.12)];
		const rooms = detectRooms(walls);
		expect(roomClearDimensions(rooms[0].polygon, walls)).toHaveLength(4);
	});

	it("różne grubości: zewnętrzne 0,3, działowa 0,1", () => {
		const walls = [...rect(5, 4, 0.3), wall(3, 0, 3, 4, 0.1)];
		const all = detectRooms(walls).map((r) =>
			roomClearDimensions(r.polygon, walls).map((d) => Math.round(d.length * 1000)),
		);
		// większy: 3 − 0,15 − 0,05 = 2,8; mniejszy: 2 − 0,05 − 0,15 = 1,8; głębokość 3,7
		expect(all.map((l) => [...l].sort((a, b) => a - b))).toEqual([
			[2800, 2800, 3700, 3700],
			[1800, 1800, 3700, 3700],
		]);
	});

	it("kąt ≠ 90°: trójkąt w świetle jest podobny, promień wpisany mniejszy o pół grubości", () => {
		// trójkąt 3-4-5: promień wpisany r = (3 + 4 − 5) / 2 = 1
		const t = 0.2;
		const walls = [wall(0, 0, 4, 0, t), wall(4, 0, 0, 3, t), wall(0, 3, 0, 0, t)];
		const dims = roomClearDimensions(detectRooms(walls)[0].polygon, walls);
		const perimeter = dims.reduce((s, d) => s + d.length, 0);
		expect(perimeter).toBeCloseTo(12 * (1 - t / 2), 9);
	});

	it("kierunek do wnętrza wskazuje środek pomieszczenia", () => {
		const walls = rect(4, 3);
		for (const d of roomClearDimensions(detectRooms(walls)[0].polygon, walls)) {
			const mid = { x: (d.a.x + d.b.x) / 2, y: (d.a.y + d.b.y) / 2 };
			const toCenter = { x: 2 - mid.x, y: 1.5 - mid.y };
			expect(d.inward.x * toCenter.x + d.inward.y * toCenter.y).toBeGreaterThan(0);
		}
	});

	it("uskok lica: ta sama oś, różne grubości po obu stronach trójnika", () => {
		// dolna ściana złożona z dwóch odcinków: 0,3 i 0,1
		const walls = [
			wall(0, 0, 2, 0, 0.3),
			wall(2, 0, 4, 0, 0.1),
			wall(4, 0, 4, 3, 0.2),
			wall(4, 3, 0, 3, 0.2),
			wall(0, 3, 0, 0, 0.2),
		];
		const l = lengths(walls);
		// uskok 0,15 − 0,05 = 0,1 jest osobnym odcinkiem
		expect(l).toContain(100);
		expect(l).toHaveLength(6);
	});

	it("obchód zaczęty w połowie ściany: pierwsza i ostatnia krawędź scalają się", () => {
		const poly = [
			{ x: 2, y: 0 },
			{ x: 4, y: 0 },
			{ x: 4, y: 3 },
			{ x: 0, y: 3 },
			{ x: 0, y: 0 },
		];
		const l = roomClearDimensions(poly, rect(4, 3)).map((d) => Math.round(d.length * 1000));
		expect(l.sort((a, b) => a - b)).toEqual([2800, 2800, 3800, 3800]);
	});

	it("odwrotny obieg wielokąta daje te same wymiary i dalej celuje do środka", () => {
		const poly = [
			{ x: 0, y: 0 },
			{ x: 0, y: 3 },
			{ x: 4, y: 3 },
			{ x: 4, y: 0 },
		];
		const dims = roomClearDimensions(poly, rect(4, 3));
		expect(dims.map((d) => Math.round(d.length * 1000)).sort((a, b) => a - b)).toEqual([
			2800, 2800, 3800, 3800,
		]);
		for (const d of dims) {
			const mid = { x: (d.a.x + d.b.x) / 2, y: (d.a.y + d.b.y) / 2 };
			expect(d.inward.x * (2 - mid.x) + d.inward.y * (1.5 - mid.y)).toBeGreaterThan(0);
		}
	});

	it("kikut ściany w pokoju: zawrócenie nie jest scalane z przedłużeniem", () => {
		// ścianka 0,1 wystająca 1 m od dolnej ściany do środka
		const walls = [...rect(4, 3), wall(2, 0, 2, 1, 0.1)];
		// dół rozcięty kikutem: 2 − 0,1 − 0,05 = 1,85 po obu stronach; boki kikuta 0,9;
		// czoło kikuta = jego grubość
		expect(lengths(walls)).toEqual([100, 900, 900, 1850, 1850, 2800, 2800, 3800]);
	});

	it("krawędź bez ściany nie dostaje wymiaru „w świetle”", () => {
		const walls = rect(4, 3).slice(1); // bez dolnej
		const poly = [
			{ x: 0, y: 0 },
			{ x: 4, y: 0 },
			{ x: 4, y: 3 },
			{ x: 0, y: 3 },
		];
		const l = roomClearDimensions(poly, walls).map((d) => Math.round(d.length * 1000));
		expect(l.sort((a, b) => a - b)).toEqual([2900, 2900, 3800]);
	});

	it("wnęka węższa niż zdjęte z niej połówki muru nie dostaje dodatniego wymiaru", () => {
		// wnęka 0,25 w murze 0,3: światło 0,25 − 0,3 < 0
		const t = 0.3;
		const walls = [
			wall(0, 0, 1, 0, t),
			wall(1, 0, 1, -1, t),
			wall(1, -1, 1.25, -1, t),
			wall(1.25, -1, 1.25, 0, t),
			wall(1.25, 0, 4, 0, t),
			wall(4, 0, 4, 3, t),
			wall(4, 3, 0, 3, t),
			wall(0, 3, 0, 0, t),
		];
		const dims = roomClearDimensions(detectRooms(walls)[0].polygon, walls);
		for (const d of dims) expect(d.length).toBeGreaterThan(0);
		// dawny błąd: `hypot` z mijających się końców dawał 50 mm
		expect(dims.map((d) => Math.round(d.length * 1000))).not.toContain(50);
	});
});

describe("łańcuch zewnętrzny — gabaryt po licach", () => {
	it("prostokąt 4×3 po osiach, mur 0,2: gabaryt 4,2×3,2", () => {
		const b = outerExtent(rect(4, 3));
		if (!b) throw new Error("brak gabarytu");
		expect(b.max.x - b.min.x).toBeCloseTo(4.2, 9);
		expect(b.max.y - b.min.y).toBeCloseTo(3.2, 9);
	});

	it("bez ścian nie ma gabarytu", () => {
		expect(outerExtent([])).toBeNull();
	});

	it("powierzchnia w świetle muru: pokój 4×3 po osiach, mur 20 cm → 3,8 × 2,8", () => {
		const walls = rect(4, 3);
		const [room] = detectRooms(walls);
		expect(room.area).toBeCloseTo(12, 6); // po osiach — tego NIE podpisujemy
		expect(roomClearArea(room.polygon, room.holes, walls)).toBeCloseTo(3.8 * 2.8, 6);
	});

	it("powierzchnia w świetle odejmuje wyspę razem z jej murem", () => {
		const shaft = [
			wall(2, 1, 3, 1, 0.1),
			wall(3, 1, 3, 2, 0.1),
			wall(3, 2, 2, 2, 0.1),
			wall(2, 2, 2, 1, 0.1),
		];
		const walls = [...rect(6, 4), ...shaft];
		const room = detectRooms(walls).find((r) => r.holes.length === 1);
		expect(room).toBeDefined();
		if (!room) return;
		// 5,8 × 3,8 minus szyb 1,1 × 1,1 (oś 1 m + dwie połówki muru 10 cm)
		expect(roomClearArea(room.polygon, room.holes, walls)).toBeCloseTo(5.8 * 3.8 - 1.1 * 1.1, 6);
	});
});
