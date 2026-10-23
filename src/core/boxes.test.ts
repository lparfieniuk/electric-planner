import { describe, expect, it } from "vitest";
import { anchorOnWall, boxCaption, boxPoint, defaultBoxHeight, symbolGroups } from "./boxes";
import { Settings } from "./model";
import { createBox, createLevel, createMechanism, createWall, reshapeWall } from "./project";

/** Ściana ukośna 3–4–5 — normalna (-0.8, 0.6) nie pokrywa się z żadną osią. */
const diagonal = () => createWall({ x: 1, y: 2 }, { x: 4, y: 6 }, 0.2);

const heights = Settings.parse({}).heights;

describe("kotwica osprzętu na ścianie", () => {
	it("bierze `off` z rzutu punktu na oś ściany", () => {
		const wall = diagonal();
		expect(anchorOnWall(wall, { x: 2.5, y: 4 }).off).toBeCloseTo(2.5, 9);
	});

	it("rozpoznaje stronę ściany, po której kliknięto", () => {
		const wall = diagonal();
		// normalna ściany to (-0.8, 0.6): punkt przesunięty w tę stronę ma side +1
		expect(anchorOnWall(wall, { x: 2.5 - 0.8, y: 4 + 0.6 }).side).toBe(1);
		expect(anchorOnWall(wall, { x: 2.5 + 0.8, y: 4 - 0.6 }).side).toBe(-1);
	});

	it("puszka siedzi na licu ściany, nie na jej osi", () => {
		const wall = diagonal();
		const box = createBox(anchorOnWall(wall, { x: 2.5 - 0.8, y: 4 + 0.6 }), 0.3);
		const p = boxPoint(box, [wall]);
		// pół grubości (0.1 m) wzdłuż normalnej od punktu na osi (2.5, 4)
		expect(p?.x).toBeCloseTo(2.5 - 0.08, 9);
		expect(p?.y).toBeCloseTo(4 + 0.06, 9);
	});

	it("przesunięcie ściany przesuwa osprzęt na niej", () => {
		const wall = diagonal();
		const level = createLevel("Parter", 0);
		level.walls.push(wall);
		level.boxes.push(createBox(anchorOnWall(wall, { x: 2.5 - 0.8, y: 4 + 0.6 }), 0.3));
		const before = boxPoint(level.boxes[0], level.walls);

		reshapeWall(level, wall.id, { x: 3, y: 1 }, { x: 6, y: 5 });

		const after = boxPoint(level.boxes[0], level.walls);
		expect((after?.x ?? 0) - (before?.x ?? 0)).toBeCloseTo(2, 9);
		expect((after?.y ?? 0) - (before?.y ?? 0)).toBeCloseTo(-1, 9);
	});

	it("wolnostojąca puszka ma własne współrzędne, osierocona nie ma żadnych", () => {
		expect(boxPoint(createBox({ kind: "free", x: 3, y: 7 }, 0.3), [])).toEqual({ x: 3, y: 7 });
		expect(
			boxPoint(createBox({ kind: "wall", wallId: "brak", off: 1, side: 1 }, 0.3), []),
		).toBeNull();
	});
});

describe("puszka i mechanizmy", () => {
	it("wysokość montażu bierze się z ustawień, nie z literału", () => {
		expect(defaultBoxHeight("socket", heights)).toBe(0.3);
		expect(defaultBoxHeight("switch", heights)).toBe(1.05);
		expect(defaultBoxHeight("sensor", heights)).toBe(1.05);
		expect(defaultBoxHeight("tv", heights)).toBe(0.3);
	});

	it("LAN ma własny wpis, nie dziedziczy po gnieździe", () => {
		const custom = Settings.parse({ heights: { data: 0.45 } }).heights;
		expect(defaultBoxHeight("data", custom)).toBe(0.45);
		expect(defaultBoxHeight("socket", custom)).toBe(0.3); // gniazdo nietknięte
	});

	it("plik zapisany przed rozbiciem pól wczytuje się bez migracji", () => {
		// tak wyglądał zapis, gdy `heights` miało cztery klucze
		const old = Settings.parse({
			heights: { socket: 0.32, socketOverCounter: 1.1, switch: 1.2, socket400: 1.4 },
		}).heights;
		expect(old.socket).toBe(0.32);
		// brakujące rodzaje dostają domyślne = dotychczasowe zachowanie
		expect(defaultBoxHeight("data", old)).toBe(0.3);
		expect(defaultBoxHeight("outlet", old)).toBe(0.3);
		// czujnik nadal idzie za łącznikiem — także tym podniesionym w starym pliku
		expect(defaultBoxHeight("sensor", old)).toBe(1.2);
	});

	it("liczba modułów ramki idzie za liczbą mechanizmów", () => {
		const box = createBox({ kind: "free", x: 0, y: 0 }, 0.3, [
			createMechanism("socket"),
			createMechanism("socket"),
		]);
		expect(box.frameModules).toBe(2);
		expect(box.mechanisms).toHaveLength(2);
	});

	it("pusta puszka też jest legalna i ma jeden moduł", () => {
		const box = createBox({ kind: "free", x: 0, y: 0 }, 0.3);
		expect(box.frameModules).toBe(1);
		expect(boxCaption(box)).toBe("pusta puszka");
	});

	it("opis puszki: etykieta wygrywa z rodzajem, liczba mnoga z pojedynczą", () => {
		const two = createBox({ kind: "free", x: 0, y: 0 }, 0.3, [
			createMechanism("socket"),
			createMechanism("socket"),
		]);
		expect(boxCaption(two)).toBe("2× Gniazdo 230 V");

		const named = createBox({ kind: "free", x: 0, y: 0 }, 1.05, [createMechanism("switch")]);
		expect(boxCaption(named)).toBe("Łącznik");
		named.mechanisms[0].label = "Salon — górne";
		expect(boxCaption(named)).toBe("Salon — górne");
	});
});

describe("aparaty do narysowania z jednej puszki", () => {
	const box = (...kinds: Parameters<typeof createMechanism>[0][]) =>
		createBox(
			{ kind: "free", x: 0, y: 0 },
			0.3,
			kinds.map((k) => createMechanism(k)),
		);

	it("ramka mieszana daje osobny symbol na każdy rodzaj, nie cyfrę", () => {
		// to jest cała usterka P8 poz. 14: „łącznik + gniazdo" wychodziło na
		// rzucie jako GNIAZDO Z CYFRĄ 2, a cyfra znaczy krotność jednego aparatu
		const groups = symbolGroups(box("switch", "socket"));
		expect(groups).toEqual([
			{ kind: "switch", variant: "", count: 1 },
			{ kind: "socket", variant: "", count: 1 },
		]);
	});

	it("dwa takie same gniazda zostają jednym symbolem z cyfrą 2", () => {
		// zgodne z PN-EN 60617 poz. 11-13-02 — N sztuk TEGO SAMEGO
		expect(symbolGroups(box("socket", "socket"))).toEqual([
			{ kind: "socket", variant: "", count: 2 },
		]);
	});

	it("ten sam rodzaj w różnych wariantach to różne aparaty", () => {
		const b = box("switch", "switch");
		b.mechanisms[1].variant = "staircase";
		expect(symbolGroups(b).map((g) => [g.variant, g.count])).toEqual([
			["", 1],
			["staircase", 1],
		]);
	});

	it("pusta puszka nie ma czego rysować", () => {
		expect(symbolGroups(box())).toEqual([]);
	});
});
