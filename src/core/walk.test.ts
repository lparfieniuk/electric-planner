import { describe, expect, it } from "vitest";
import type { Level } from "./model";
import { createLevel, createOpening, createWall } from "./project";
import { detectRooms } from "./rooms";
import { BODY_RADIUS, canStand, facingFrom, startPoint, walkSpace, walkTo } from "./walk";

/**
 * Promień sylwetki — importowany z rdzenia, NIE przepisany.
 *
 * Poprzednia wersja testu miała własne 0,3 i dlatego przepuściła błąd, który
 * w aplikacji blokował przejście przez drzwi: widok chodził z 0,45, a przy tej
 * wartości strefa prześwitu i strefa pokoju przestawały się zachodzić. Test na
 * innych liczbach niż produkcja sprawdza inny program.
 */
const R = BODY_RADIUS;

/**
 * Dwa pokoje 4×3 obok siebie, rozdzielone ścianą działową.
 * Otwór w ścianie środkowej dokładamy osobno, żeby mieć oba przypadki.
 */
function twoRooms(): Level {
	const level = createLevel("Parter", 0);
	level.walls.push(
		createWall({ x: 0, y: 0 }, { x: 8, y: 0 }, 0.2),
		createWall({ x: 8, y: 0 }, { x: 8, y: 3 }, 0.2),
		createWall({ x: 8, y: 3 }, { x: 0, y: 3 }, 0.2),
		createWall({ x: 0, y: 3 }, { x: 0, y: 0 }, 0.2),
		createWall({ x: 4, y: 0 }, { x: 4, y: 3 }, 0.1),
	);
	return level;
}

const spaceOf = (level: Level) => walkSpace(level, detectRooms(level.walls));

describe("gdzie można stanąć", () => {
	it("schody i otwór w stropie to przeszkoda: nie wejdzie się ani na bieg, ani w jego pobliże", () => {
		const level = twoRooms();
		// bieg wzdłuż górnej ściany lewego pokoju: x 0,5..3,5, y 0,1..1,0
		const stair = [
			{ x: 0.5, y: 0.1 },
			{ x: 3.5, y: 0.1 },
			{ x: 3.5, y: 1.0 },
			{ x: 0.5, y: 1.0 },
		];
		const space = walkSpace(level, detectRooms(level.walls), [stair]);
		expect(canStand({ x: 2, y: 0.6 }, space, R)).toBe(false);
		expect(canStand({ x: 2, y: 1.3 }, space, R)).toBe(false);
		// dość daleko od krawędzi biegu stoi się normalnie
		expect(canStand({ x: 2, y: 2.2 }, space, R)).toBe(true);
		// a bez schodów to samo miejsce przy krawędzi jest wolne
		expect(canStand({ x: 2, y: 1.3 }, spaceOf(level), R)).toBe(true);
	});

	it("szyb na środku hali: z hali się do niego nie wejdzie, obok przejdzie", () => {
		const level = createLevel("Parter", 0);
		level.walls.push(
			createWall({ x: 0, y: 0 }, { x: 10, y: 0 }, 0.2),
			createWall({ x: 10, y: 0 }, { x: 10, y: 8 }, 0.2),
			createWall({ x: 10, y: 8 }, { x: 0, y: 8 }, 0.2),
			createWall({ x: 0, y: 8 }, { x: 0, y: 0 }, 0.2),
			// szyb 2×2 jako wolnostojący obrys
			createWall({ x: 4, y: 3 }, { x: 6, y: 3 }, 0.2),
			createWall({ x: 6, y: 3 }, { x: 6, y: 5 }, 0.2),
			createWall({ x: 6, y: 5 }, { x: 4, y: 5 }, 0.2),
			createWall({ x: 4, y: 5 }, { x: 4, y: 3 }, 0.2),
		);
		const space = spaceOf(level);
		expect(space.rooms.some((r) => r.holes.length === 1)).toBe(true);
		// wnętrze zamkniętego szybu to osobne pomieszczenie (mogłoby mieć drzwi),
		// więc stać w nim wolno — zakazany jest mur szybu i pas przy nim od hali
		expect(canStand({ x: 5, y: 4 }, space, R)).toBe(true);
		expect(canStand({ x: 4, y: 4 }, space, R)).toBe(false);
		expect(canStand({ x: 4 - R / 2, y: 4 }, space, R)).toBe(false);
		expect(canStand({ x: 2, y: 4 }, space, R)).toBe(true);
		// marsz z hali prosto na środek szybu zatrzymuje się przed jego murem
		const stop = walkTo({ x: 2, y: 4 }, { x: 5, y: 4 }, space, R);
		expect(stop.x).toBeLessThan(4 - R + 1e-9);
	});

	it("środek pokoju tak, punkt za ścianą nie", () => {
		const space = spaceOf(twoRooms());
		expect(canStand({ x: 2, y: 1.5 }, space, R)).toBe(true);
		expect(canStand({ x: -1, y: 1.5 }, space, R)).toBe(false);
	});

	it("tuż przy licu ściany nie — sylwetka ma promień", () => {
		const space = spaceOf(twoRooms());
		// 10 cm od osi ściany, czyli mniej niż promień sylwetki
		expect(canStand({ x: 0.1, y: 1.5 }, space, R)).toBe(false);
		expect(canStand({ x: 0.6, y: 1.5 }, space, R)).toBe(true);
	});

	it("bez otworu nie da się przejść do sąsiedniego pokoju", () => {
		const space = spaceOf(twoRooms());
		// wielokąt pomieszczenia biegnie po OSI ściany działowej, więc punkt na niej
		// jest na krawędzi obu pokoi i z odstępem odpada
		expect(canStand({ x: 4, y: 1.5 }, space, R)).toBe(false);
		// wolno podejść pod ścianę, nie wolno się przez nią przebić — i to jest
		// właśnie test na przeskok: cel leży w sąsiednim pokoju, gdzie stanąć MOŻNA
		const out = walkTo({ x: 3, y: 1.5 }, { x: 5, y: 1.5 }, space, R);
		expect(out.x).toBeGreaterThan(3);
		expect(out.x).toBeLessThan(4 - R);
	});

	it("przez otwór — tak, i to jest cały powód, dla którego prześwity są w modelu", () => {
		const level = twoRooms();
		// przejście w ścianie działowej, 0,9 m szerokości, w połowie jej długości
		level.openings.push(createOpening(level.walls[4].id, "passage", 1.05, 0.9));
		const space = spaceOf(level);

		expect(canStand({ x: 4, y: 1.5 }, space, R)).toBe(true);
		expect(walkTo({ x: 3.8, y: 1.5 }, { x: 4.2, y: 1.5 }, space, R)).toEqual({ x: 4.2, y: 1.5 });
	});

	it("okno przejściem nie jest", () => {
		const level = twoRooms();
		level.openings.push(createOpening(level.walls[4].id, "window", 1.05, 0.9));
		expect(canStand({ x: 4, y: 1.5 }, spaceOf(level), R)).toBe(false);
	});
});

describe("krok pod ścianę ślizga się, nie zatrzymuje", () => {
	it("ruch po skosie w ścianę zostaje ruchem wzdłuż niej", () => {
		const space = spaceOf(twoRooms());
		// idziemy na północny wschód, ale ściana północna jest tuż obok
		const from = { x: 2, y: 0.5 };
		const to = { x: 2.3, y: 0.2 };
		const out = walkTo(from, to, space, R);

		// wzdłuż ściany posuwamy się, w jej stronę nie
		expect(out.x).toBeGreaterThan(2.2);
		expect(out.y).toBeCloseTo(0.5, 9);
	});

	it("krok prosto w mur nie rusza z miejsca", () => {
		const space = spaceOf(twoRooms());
		expect(walkTo({ x: 2, y: 0.5 }, { x: 2, y: 0.05 }, space, R)).toEqual({ x: 2, y: 0.5 });
	});
});

describe("marsz klatka po klatce, jak w scenie", () => {
	/** Krok jednej klatki przy 60 fps i prędkości spaceru — kilka centymetrów. */
	const FRAME_STEP = 0.04;

	/** Idzie w zadanym kierunku, aż przestanie się posuwać albo minie limit. */
	const march = (
		from: { x: number; y: number },
		dir: { x: number; y: number },
		space: ReturnType<typeof spaceOf>,
	) => {
		let at = from;
		for (let i = 0; i < 400; i++) {
			const next = walkTo(
				at,
				{ x: at.x + dir.x * FRAME_STEP, y: at.y + dir.y * FRAME_STEP },
				space,
				R,
			);
			if (Math.hypot(next.x - at.x, next.y - at.y) < 1e-9) break;
			at = next;
		}
		return at;
	};

	it("przechodzi przez przejście krokami wielkości klatki", () => {
		const level = twoRooms();
		level.openings.push(createOpening(level.walls[4].id, "passage", 1.05, 0.9));
		const space = spaceOf(level);

		// startujemy w lewym pokoju na wysokości otworu i idziemy prosto na wschód
		const end = march({ x: 2, y: 1.5 }, { x: 1, y: 0 }, space);
		// mamy WYJŚĆ do prawego pokoju, nie zatrzymać się przed drzwiami
		expect(end.x).toBeGreaterThan(4 + R);
	});

	it("bez przejścia marsz zatrzymuje się przed ścianą", () => {
		const space = spaceOf(twoRooms());
		const end = march({ x: 2, y: 1.5 }, { x: 1, y: 0 }, space);
		expect(end.x).toBeLessThan(4 - R + 1e-6);
	});
});

describe("wejście do wnętrza", () => {
	it("start w największym pomieszczeniu", () => {
		const level = twoRooms();
		// ścianę działową przesuwamy, żeby pokoje różniły się wielkością
		level.walls[4] = createWall({ x: 2, y: 0 }, { x: 2, y: 3 }, 0.1);
		const at = startPoint(spaceOf(level), R);
		if (!at) throw new Error("brak punktu startu");
		expect(at.x).toBeGreaterThan(2);
	});

	it("pusta kondygnacja nie ma wnętrza", () => {
		expect(startPoint(spaceOf(createLevel("Parter", 0)), R)).toBeNull();
	});

	it("kamera na starcie patrzy w głąb pokoju, nie w ścianę pod nosem", () => {
		const level = twoRooms();
		const space = spaceOf(level);
		// stoimy przy zachodniej ścianie lewego pokoju (0…4 × 0…3): najdalszy
		// narożnik jest po przekątnej na wschód, więc patrzymy w rosnący x —
		// gdyby kamera celowała w najbliższą ścianę, mielibyśmy mur w nosie
		const angle = facingFrom({ x: 0.7, y: 1.5 }, space);
		expect(Math.cos(angle)).toBeGreaterThan(0.5);
	});
});
