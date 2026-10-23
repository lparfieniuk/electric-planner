import { describe, expect, it } from "vitest";
import type { Vec2 } from "./model";
import { createLevel, createOpening, createWall } from "./project";
import { danglingWallEnds, detectRooms, pointInPolygon, polygonArea, polygonCenter } from "./rooms";

const chain = (...points: Vec2[]) =>
	points.slice(0, -1).map((p, i) => createWall(p, points[i + 1]));

const square = (x: number, y: number, w: number, h: number) =>
	chain({ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }, { x, y });

describe("wykrywanie pomieszczeń", () => {
	it("zamknięty prostokąt to jedno pomieszczenie o właściwej powierzchni", () => {
		const rooms = detectRooms(square(0, 0, 4, 3));
		expect(rooms).toHaveLength(1);
		expect(rooms[0].area).toBeCloseTo(12, 6);
		expect(rooms[0].center.x).toBeCloseTo(2, 6);
		expect(rooms[0].center.y).toBeCloseTo(1.5, 6);
	});

	it("otwarty obrys nie daje pomieszczenia", () => {
		const open = square(0, 0, 4, 3).slice(0, 3); // brak czwartej ściany
		expect(detectRooms(open)).toHaveLength(0);
	});

	it("dwa pokoje ze wspólną ścianą to dwa pomieszczenia", () => {
		const walls = [
			...chain({ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 3 }, { x: 0, y: 3 }, { x: 0, y: 0 }),
			...chain({ x: 2, y: 0 }, { x: 2, y: 3 }), // ścianka działowa
		];
		const rooms = detectRooms(walls);
		expect(rooms).toHaveLength(2);
		expect(rooms.map((r) => Math.round(r.area)).sort((a, b) => a - b)).toEqual([6, 12]);
	});

	it("dwie ścianki na krzyż dzielą pokój na cztery", () => {
		// A1: bez węzła w punkcie przecięcia obchodzenie grafu widzi jeden obszar
		// zamiast czterech — a pomieszczenie, którego nie ma, nie ma reguł audytu.
		const walls = [
			...square(0, 0, 6, 6),
			...chain({ x: 0, y: 3 }, { x: 6, y: 3 }),
			...chain({ x: 3, y: 0 }, { x: 3, y: 6 }),
		];
		const rooms = detectRooms(walls);
		expect(rooms).toHaveLength(4);
		for (const room of rooms) expect(room.area).toBeCloseTo(9, 6);
	});

	it("ściany współliniowe nie mnożą węzłów", () => {
		// przecięcie „wzdłuż" nie jest węzłem — dwa odcinki tej samej ściany
		const walls = [
			...chain({ x: 0, y: 0 }, { x: 3, y: 0 }),
			...chain({ x: 3, y: 0 }, { x: 6, y: 0 }),
			...chain({ x: 6, y: 0 }, { x: 6, y: 3 }, { x: 0, y: 3 }, { x: 0, y: 0 }),
		];
		const rooms = detectRooms(walls);
		expect(rooms).toHaveLength(1);
		expect(rooms[0].area).toBeCloseTo(18, 6);
	});

	it("wyspa w środku pokoju odejmuje się od jego powierzchni", () => {
		// A6: szyb 2×2 w hali 6×6 — bez odejmowania wychodzi 36 m² zamiast 32
		const rooms = detectRooms([...square(0, 0, 6, 6), ...square(2, 2, 2, 2)]);
		expect(rooms.map((r) => r.area)).toEqual([32, 4]);
	});

	it("podpis pokoju z wyspą nie ląduje na wyspie", () => {
		// środek ciężkości hali 6×6 to (3,3) — dokładnie w szybie 2×2
		const [hall] = detectRooms([...square(0, 0, 6, 6), ...square(2, 2, 2, 2)]);
		const inIsland =
			hall.center.x > 2 && hall.center.x < 4 && hall.center.y > 2 && hall.center.y < 4;
		expect(inIsland).toBe(false);
		expect(pointInPolygon(hall.center, hall.polygon)).toBe(true);
		// i nie przykleja się do lica wyspy, gdzie rysuje się jej wymiar
		const gap = Math.min(
			Math.abs(hall.center.x - 2),
			Math.abs(hall.center.x - 4),
			Math.abs(hall.center.y - 2),
			Math.abs(hall.center.y - 4),
		);
		expect(gap).toBeGreaterThanOrEqual(0.35);
	});

	it("wyspa w wyspie odejmuje się od najbliższego gospodarza", () => {
		// hala 10×10, szyb 4×4, w szybie słup 1×1 — słup obciąża szyb, nie halę
		const rooms = detectRooms([
			...square(0, 0, 10, 10),
			...square(3, 3, 4, 4),
			...square(4.5, 4.5, 1, 1),
		]);
		expect(rooms.map((r) => r.area)).toEqual([84, 15, 1]);
	});

	it("dwa osobne budynki nie odejmują się od siebie", () => {
		// obrys zewnętrzny składowej jest wyspą tylko wtedy, gdy leży W pokoju
		const rooms = detectRooms([...square(0, 0, 4, 4), ...square(10, 0, 4, 4)]);
		expect(rooms.map((r) => r.area)).toEqual([16, 16]);
	});

	it("otwór w ściance działowej nie łączy pokojów w jeden", () => {
		// `splitAtNodes` nic nie wie o otworach — i tak ma zostać.
		// Drzwi to przerwa w kresce, nie dziura w grafie: pokój zostaje pokojem.
		const partition = createWall({ x: 2, y: 0 }, { x: 2, y: 3 });
		const walls = [
			...chain({ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 3 }, { x: 0, y: 3 }, { x: 0, y: 0 }),
			partition,
		];
		const level = createLevel("Parter", 0);
		level.walls.push(...walls);
		// szerokie przejście przez prawie całą ściankę — gdyby otwór kiedykolwiek
		// zaczął ciąć graf, ten przypadek pęknie pierwszy
		level.openings.push(createOpening(partition.id, "passage", 0.1, 2.8));

		const rooms = detectRooms(level.walls);
		expect(rooms).toHaveLength(2);
		expect(rooms.map((r) => Math.round(r.area)).sort((a, b) => a - b)).toEqual([6, 12]);
	});

	it("pomija wystające ściany, które niczego nie zamykają", () => {
		const walls = [...square(0, 0, 4, 4), ...chain({ x: 4, y: 0 }, { x: 7, y: -2 })];
		const rooms = detectRooms(walls);
		expect(rooms).toHaveLength(1);
		expect(rooms[0].area).toBeCloseTo(16, 6);
	});

	it("dwa osobne budynki dają dwa pomieszczenia, nie jedno wielkie", () => {
		const rooms = detectRooms([...square(0, 0, 2, 2), ...square(10, 10, 3, 3)]);
		expect(rooms.map((r) => Math.round(r.area))).toEqual([9, 4]);
	});

	it("ignoruje zdublowaną ścianę na tej samej parze punktów", () => {
		const walls = [...square(0, 0, 4, 3), createWall({ x: 0, y: 0 }, { x: 4, y: 0 })];
		expect(detectRooms(walls)).toHaveLength(1);
	});

	it("znosi ścianę zerowej długości z wczytanego pliku", () => {
		// store takiej nie doda, ale plik z zewnątrz może ją mieć
		const walls = [...square(0, 0, 4, 3), createWall({ x: 1, y: 1 }, { x: 1, y: 1 })];
		expect(detectRooms(walls)).toHaveLength(1);
	});

	it("scala węzły odległe o milimetry, także w poprzek kubełków siatki", () => {
		// ścianka działowa dobita 15 mm obok ściany zewnętrznej — tak wychodzi
		// z ręki na myszy i tak nie wolno rozspoić pokoju
		const walls = [
			...chain({ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 3 }, { x: 0, y: 3 }, { x: 0, y: 0 }),
			...chain({ x: 2, y: 0.015 }, { x: 2, y: 2.99 }),
		];
		expect(detectRooms(walls)).toHaveLength(2);
	});

	it("pomieszczenie wklęsłe (kształt L) ma pole całej powierzchni", () => {
		// niesymetrycznie i wklęśle — kwadrat przepuściłby błąd orientacji
		const walls = chain(
			{ x: 0, y: 0 },
			{ x: 6, y: 0 },
			{ x: 6, y: 3 },
			{ x: 3, y: 3 },
			{ x: 3, y: 5 },
			{ x: 0, y: 5 },
			{ x: 0, y: 0 },
		);
		const rooms = detectRooms(walls);
		expect(rooms).toHaveLength(1);
		expect(rooms[0].area).toBeCloseTo(24, 6);
		expect(rooms[0].polygon).toHaveLength(6);
	});

	it("ściana wystająca do środka pokoju nie zmienia jego powierzchni", () => {
		const walls = [...square(0, 0, 4, 4), ...chain({ x: 2, y: 0 }, { x: 2, y: 1.5 })];
		const rooms = detectRooms(walls);
		expect(rooms).toHaveLength(1);
		expect(rooms[0].area).toBeCloseTo(16, 6);
	});

	it("dwie ścianki działowe dzielą pokój na trzy", () => {
		const walls = [
			...square(0, 0, 6, 3),
			...chain({ x: 2, y: 0 }, { x: 2, y: 3 }),
			...chain({ x: 3.5, y: 0 }, { x: 3.5, y: 3 }),
		];
		const rooms = detectRooms(walls);
		expect(rooms.map((r) => r.area.toFixed(2))).toEqual(["7.50", "6.00", "4.50"]);
	});

	it("pole mniejsze niż próg to artefakt, nie pomieszczenie", () => {
		expect(detectRooms(square(0, 0, 0.4, 0.4))).toHaveLength(0);
		expect(detectRooms(square(0, 0, 0.6, 0.6))).toHaveLength(1);
	});

	it("granica domykania: koniec w LICU ściany jeszcze łączy, 1 mm dalej już nie", () => {
		// ściany domyślnie 0,12 m, więc lico leży 0,06 m od osi; do tego 20 mm
		// tolerancji węzła → 0,08 m jeszcze jest narożnikiem, 0,081 m to szczelina
		const room = (gap: number) => [
			...square(0, 0, 6, 3),
			...chain({ x: 2, y: gap }, { x: 2, y: 3 }),
		];
		expect(detectRooms(room(0.08))).toHaveLength(2);
		expect(detectRooms(room(0.081))).toHaveLength(1);
	});

	it("ścianka dobita do LICA grubej ściany domyka pokój (konwencja zapisu z poprzednika)", () => {
		// poprzednik rysuje ściankę do lica, nie do osi: przy ścianie 0,25 m koniec
		// leży 0,125 m od cudzej osi. Mierzone po osiach wyglądało to na szczelinę
		// i CAŁY zaimportowany rzut zwracał zero pomieszczeń.
		const t = 0.25;
		const outer = [
			createWall({ x: 0, y: 0 }, { x: 6, y: 0 }, t),
			createWall({ x: 6, y: 0 }, { x: 6, y: 3 }, t),
			createWall({ x: 6, y: 3 }, { x: 0, y: 3 }, t),
			createWall({ x: 0, y: 3 }, { x: 0, y: 0 }, t),
		];
		const partition = [createWall({ x: 3, y: t / 2 }, { x: 3, y: 3 - t / 2 }, 0.12)];
		expect(detectRooms([...outer, ...partition])).toHaveLength(2);
		expect(danglingWallEnds([...outer, ...partition])).toHaveLength(0);
	});

	it("liczy pole wielokąta niezależnie od kierunku obchodzenia", () => {
		const poly = [
			{ x: 0, y: 0 },
			{ x: 2, y: 0 },
			{ x: 2, y: 2 },
			{ x: 0, y: 2 },
		];
		expect(polygonArea(poly)).toBeCloseTo(4, 6);
		expect(polygonArea([...poly].reverse())).toBeCloseTo(4, 6);
	});

	it("środek wielokąta o zerowym polu to średnia wierzchołków, nie dzielenie przez zero", () => {
		const collinear = [
			{ x: 0, y: 0 },
			{ x: 2, y: 0 },
			{ x: 4, y: 0 },
		];
		expect(polygonCenter(collinear)).toEqual({ x: 2, y: 0 });
		expect(polygonCenter([])).toEqual({ x: 0, y: 0 });
	});
});

describe("końce ścian w powietrzu", () => {
	it("zamknięty obrys nie ma wiszących końców", () => {
		expect(danglingWallEnds(square(0, 0, 4, 3))).toHaveLength(0);
	});

	it("szczelina 15 cm w obrysie: dwa wiszące końce, zmierzony odstęp i scalone pokoje", () => {
		// dwa pokoje ze wspólną ścianą, ale ścianka działowa nie dobija do góry
		const walls = [
			...chain({ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 3 }, { x: 0, y: 3 }, { x: 0, y: 0 }),
			...chain({ x: 3, y: 0 }, { x: 3, y: 2.85 }), // brakuje 15 cm do ściany y = 3
		];
		const ends = danglingWallEnds(walls);
		expect(ends).toHaveLength(1);
		expect(ends[0].at).toEqual({ x: 3, y: 2.85 });
		// odstęp mierzony do LICA: 0,15 m od osi minus połowa grubości 0,12 m
		expect(ends[0].gap).toBeCloseTo(0.09, 9);
		// to jest cały koszt usterki: zamiast dwóch pokoi wychodzi jeden
		expect(detectRooms(walls)).toHaveLength(1);
	});

	it("dociągnięta ścianka działowa daje dwa pokoje i zero uwag", () => {
		const walls = [
			...chain({ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 3 }, { x: 0, y: 3 }, { x: 0, y: 0 }),
			...chain({ x: 3, y: 0 }, { x: 3, y: 3 }),
		];
		expect(danglingWallEnds(walls)).toHaveLength(0);
		expect(detectRooms(walls)).toHaveLength(2);
	});
});
