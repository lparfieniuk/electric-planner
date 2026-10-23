import { describe, expect, it } from "vitest";
import { boxPoint } from "./boxes";
import { importLegacy } from "./legacy-import";

/** Minimalny zapis v4 w kształcie plików poprzednika. */
const save = {
	planVersion: 4,
	wallHeight: 2.8,
	walls: [
		{ id: 1, x1: 0, y1: 0, x2: 6, y2: 0, t: 0.25 },
		{ id: 2, x1: 6, y1: 0, x2: 6, y2: 4, t: 0.25 },
	],
	openings: [
		{ wallId: 1, off: 3, type: "door", w: 0.9, sill: 0, h: 2.1 },
		{ wallId: 1, off: 5, type: "window", w: 1.2, sill: 0.9, h: 1.3 },
	],
	devices: [
		{ id: 10, type: "rz", x: 1.5, y: 0.5, h: 1.4 },
		{ id: 11, type: "g1", wallId: 1, off: 1, side: -1, h: 0.3, circuit: "GN-1" },
		// bank dwóch gniazd 5 cm od siebie → jedna puszka
		{
			id: 12,
			type: "g2",
			x: 3,
			y: 0.3,
			h: 0.3,
			circuit: "GN-KUCHNIA",
			buttons: [
				{ label: "", ctrl: "wyspa", type: "l1" },
				{ label: "", ctrl: "stół", type: "l1" },
			],
		},
		{ id: 13, type: "g1", x: 3.05, y: 0.32, h: 0.3, circuit: "GN-KUCHNIA" },
		{ id: 14, type: "ls", wallId: 2, off: 2, side: 1, h: 1.05, ctrl: "schody", circuit: "OŚ-1" },
	],
	lamps: [
		{ x: 3, y: 2, label: "salon", ctrl: "schody", circuit: "OŚ-1" },
		{ x: 4, y: 2, label: "", ctrl: "" },
	],
	labels: [{ x: 2, y: 2, text: "SALON (12.00)" }],
};

describe("import z poprzednika v4", () => {
	it("przenosi ściany i wysokość kondygnacji", () => {
		const { project } = importLegacy(save);
		expect(project.levels).toHaveLength(1);
		expect(project.levels[0].walls).toHaveLength(2);
		expect(project.levels[0].height).toBe(2.8);
	});

	it("otwory mapują się na ściany po nowym identyfikatorze", () => {
		const { project } = importLegacy(save);
		const openings = project.levels[0].openings;
		expect(openings).toHaveLength(2);
		const door = openings.find((o) => o.kind === "door")!;
		const parent = project.levels[0].walls.find((w) => w.id === door.wallId)!;
		expect(parent.a.x).toBe(0);
	});

	it("rozdzielnica zostaje rozdzielnicą, nie puszką", () => {
		const { project } = importLegacy(save);
		expect(project.boards).toHaveLength(1);
		expect(project.boards[0].at).toEqual({ x: 1.5, y: -0.5 });
	});

	it("bank gniazd bliższy niż 6 cm staje się jedną puszką", () => {
		const report = importLegacy(save);
		expect(report.mechanisms).toBe(5); // g1 + 2 klawisze + g1(bank) + ls
		const free = report.project.levels[0].boxes.filter((b) => b.anchor.kind === "free");
		expect(free).toHaveLength(1);
		expect(free[0].mechanisms).toHaveLength(3);
		expect(free[0].frameModules).toBe(3);
	});

	it("napisy obwodów stają się obiektami Circuit z rodzajem po prefiksie", () => {
		const { project } = importLegacy(save);
		const kinds = Object.fromEntries(project.circuits.map((c) => [c.name, c.kind]));
		expect(kinds["GN-1"]).toBe("sockets");
		expect(kinds["GN-KUCHNIA"]).toBe("sockets");
		expect(kinds["OŚ-1"]).toBe("lighting");
	});

	it("grupy sterowania zachowują nazwy; klawisze to osobne mechanizmy", () => {
		const report = importLegacy(save);
		// wyspa + stół (klawisze łącznika podwójnego) + schody (ŁS i lampa)
		expect(report.groups).toBe(3);
		const double = report.project.levels[0].boxes
			.flatMap((b) => b.mechanisms)
			.filter((m) => m.variant === "");
		expect(double.length).toBeGreaterThan(0);
	});

	it("lampy przechodzą z grupami i obwodami", () => {
		const { project, lamps } = importLegacy(save);
		expect(lamps).toBe(2);
		const named = project.levels[0].luminaires.find((l) => l.label === "salon")!;
		const group = project.ctrlGroups.find((g) => g.name === "schody")!;
		expect(named.ctrlGroupId).toBe(group.id);
		expect(named.circuitId).toBe(project.circuits.find((c) => c.name === "OŚ-1")!.id);
	});

	it("etykiety zostają etykietami", () => {
		const { project } = importLegacy(save);
		expect(project.levels[0].labels.map((l) => l.text)).toContain("SALON (12.00)");
	});

	it("odrzuca nieznaną wersję planu", () => {
		expect(() => importLegacy({ ...save, planVersion: 99 })).toThrow(/wersja/i);
	});
});

describe("ramka wielokrotna", () => {
	it("łącznik i gniazdo NA TYM SAMYM off to dwie puszki, nie jedna", () => {
		// Poprzednik ma płaski rzut: łącznik 1,05 m i gniazdo 0,30 m pod nim mają
		// identyczne `off`. Scalone wchodziły jako jedna puszka na wysokości tego,
		// który trafił pierwszy — gniazdo po cichu jechało 75 cm w górę.
		const pion = {
			...save,
			devices: [
				{ id: 30, type: "l1", wallId: 1, off: 2.0, side: -1, h: 1.05, ctrl: "a" },
				{ id: 31, type: "g1", wallId: 1, off: 2.0, side: -1, h: 0.3, circuit: "GN-1" },
			],
		};
		const boxes = importLegacy(pion).project.levels[0].boxes.filter(
			(b) => b.anchor.kind === "wall" && Math.abs(b.anchor.off - 2.0) < 0.2,
		);
		expect(boxes).toHaveLength(2);
		expect(boxes.map((b) => b.h).sort()).toEqual([0.3, 1.05]);
	});

	it("łącznik i gniazdo OBOK siebie na tej samej wysokości to jedna ramka mieszana", () => {
		const mieszana = {
			...save,
			devices: [
				{ id: 30, type: "l1", wallId: 1, off: 2.0, side: -1, h: 1.05, ctrl: "a" },
				{ id: 31, type: "g1", wallId: 1, off: 2.06, side: -1, h: 1.05, circuit: "GN-1" },
			],
		};
		const boxes = importLegacy(mieszana).project.levels[0].boxes.filter(
			(b) => b.anchor.kind === "wall" && Math.abs(b.anchor.off - 2.03) < 0.2,
		);
		expect(boxes).toHaveLength(1);
		expect(boxes[0].mechanisms.map((m) => m.kind).sort()).toEqual(["socket", "switch"]);
		expect(boxes[0].frameModules).toBe(2);
	});

	it("trzy urządzenia w rozstawie 6 cm to JEDNA puszka, nie trzy", () => {
		const bank = {
			...save,
			devices: [
				{ id: 30, type: "l1", wallId: 1, off: 2.0, side: -1, h: 1.05, ctrl: "a" },
				{ id: 31, type: "l1", wallId: 1, off: 2.06, side: -1, h: 1.05, ctrl: "b" },
				{ id: 32, type: "l1", wallId: 1, off: 2.12, side: -1, h: 1.05, ctrl: "c" },
			],
		};
		const { project } = importLegacy(bank);
		const onWall = project.levels[0].boxes.filter(
			(b) => b.anchor.kind === "wall" && Math.abs(b.anchor.off - 2.06) < 0.2,
		);
		expect(onWall).toHaveLength(1);
		expect(onWall[0].mechanisms).toHaveLength(3);
	});
});

describe("otwory: środek u poprzednika, krawędź u nas", () => {
	it("drzwi o środku 3,00 m i szerokości 0,90 m zaczynają się na 2,55 m", () => {
		const withDoor = {
			...save,
			openings: [{ wallId: 1, off: 3, type: "door", w: 0.9, sill: 0, h: 2.04 }],
		};
		const { project } = importLegacy(withDoor);
		const op = project.levels[0].openings[0];
		expect(op.off).toBeCloseTo(2.55, 9);
		expect(op.off + op.width).toBeCloseTo(3.45, 9);
	});
});

describe("odbiorniki 400 V", () => {
	it("g3 i wy3 wchodzą jako 400 V, a obwód bez wiersza w tabeli dostaje fazę 3f", () => {
		const with400 = {
			...save,
			devices: [
				...save.devices,
				{ id: 20, type: "g3", x: 1, y: 1.2, h: 1.4, circuit: "SIŁA-GARAZ" },
				{ id: 21, type: "wy3", x: 4.5, y: 0.4, h: 0.3, circuit: "SIŁA-PLYTA" },
			],
		};
		const { project } = importLegacy(with400);
		const mechs = project.levels[0].boxes.flatMap((b) => b.mechanisms);
		expect(mechs.filter((m) => m.kind === "socket400")).toHaveLength(1);
		expect(mechs.filter((m) => m.kind === "outlet400")).toHaveLength(1);
		// tabela rozdzielnicy zapisu nie zna tych obwodów — fazę bierzemy z odbiornika
		for (const name of ["SIŁA-GARAZ", "SIŁA-PLYTA"])
			expect(project.circuits.find((c) => c.name === name)?.phase).toBe("3f");
		// obwód gniazd 230 V zostaje jednofazowy
		expect(project.circuits.find((c) => c.name === "GN-1")?.phase).toBe("L1");
	});
});

describe("meble: tylko wanny i brodziki", () => {
	it("wanna i prysznic wchodzą jako wetFixtures z odbitą osią Y i obrotem, reszta idzie w pominięte", () => {
		const withFurn = {
			...save,
			furniture: [
				{ type: "wanna", x: 2, y: 1.5, w: 1.7, d: 0.75, rot: 30 },
				{ type: "prysz", x: 4, y: 2, w: 0.9, d: 0.9 }, // stary alias poprzednika
				{ type: "szafa", x: 5, y: 1, w: 2, d: 0.6 },
			],
		};
		const { project, skipped } = importLegacy(withFurn);
		const fixtures = project.levels[0].wetFixtures;
		expect(fixtures.map((f) => f.kind)).toEqual(["bathtub", "shower"]);
		// lustro osi Y odwraca też zwrot obrotu — inaczej wanna stanie w poprzek
		expect(fixtures[0].at).toEqual({ x: 2, y: -1.5 });
		expect(fixtures[0].rot).toBe(-30);
		expect(fixtures[1].at).toEqual({ x: 4, y: -2 });
		expect(skipped.szafa).toBe(1);
		expect(skipped.wanna).toBeUndefined();
	});
});

describe("lustro osi Y", () => {
	it("wolnostojący punkt wjeżdża z odwróconym Y", () => {
		const { project } = importLegacy(save);
		const free = project.levels[0].boxes.find((b) => b.anchor.kind === "free")!;
		expect(free.anchor.kind).toBe("free");
		if (free.anchor.kind === "free") expect(free.anchor.y).toBe(-0.3);
	});

	it("lampa też się odbija", () => {
		const { project } = importLegacy(save);
		const named = project.levels[0].luminaires.find((l) => l.label === "salon")!;
		expect(named.at.y).toBe(-2);
	});

	it("kotwica na ścianie ląduje po tej stronie, co rysował poprzednik", () => {
		// Ściana pozioma (0,0)→(6,0); u poprzednika normalna (0,1), device side=-1
		// siedzi w świecie y<0, a jego ekran (y=-world) pokazuje go NAD ścianą.
		// Po odbiciu do naszego świata (Y w dół) „nad ścianą" = y>0.
		const mirrored = {
			...save,
			devices: [
				{ id: 11, type: "g1", wallId: 1, off: 3, side: -1, h: 0.3 },
				...save.devices.filter((d) => d.type === "rz"),
			],
		};
		const { project } = importLegacy(mirrored);
		const level = project.levels[0];
		const box = level.boxes[0];
		const wall = level.walls[0];
		const p = boxPoint(box, level.walls);
		expect(p).not.toBeNull();
		// nasza normalna (-dy,dx) dla poziomej ściany A→B to (0,1); side po flipie = +1
		expect(box.anchor.kind).toBe("wall");
		if (box.anchor.kind === "wall") expect(box.anchor.side).toBe(1);
		expect(p!.y).toBeGreaterThan(wall.a.y);
		void wall;
	});
});

describe("tabela rozdzielnicy z zapisu v4", () => {
	it("przenosi moc, fazę, zabezpieczenie i przekrój z wiersza obwodu", () => {
		const report = importLegacy({
			...save,
			circuits: [
				{ name: "GN-1", kW: 3.5, faza: "L2", mcb: "B16", cable: "YDYżo 3×2,5" },
				{ name: "KUCHENKA", kW: 7, faza: "L1", u: "400V", mcb: "C16/3", cable: "YDYżo 5×4" },
			],
			devices: [...save.devices, { id: 90, type: "wy", x: 2, y: 2, h: 0.3, circuit: "KUCHENKA" }],
		});
		const gn = report.project.circuits.find((c) => c.name === "GN-1")!;
		expect(gn.kW).toBe(3.5);
		expect(gn.phase).toBe("L2");
		expect(gn.protection).toBe("B16");
		expect(gn.cableMm2).toBe(2.5);

		// 400 V wygrywa z zapisem fazy — poprzednik trzymał je w dwóch polach
		const stove = report.project.circuits.find((c) => c.name === "KUCHENKA")!;
		expect(stove.phase).toBe("3f");
		expect(stove.cableMm2).toBe(4);
	});

	it("obwód spoza tabeli dostaje kW = 0, czyli brak danych zamiast wypełniacza", () => {
		const gn = importLegacy(save).project.circuits.find((c) => c.name === "GN-1")!;
		expect(gn.kW).toBe(0);
		expect(gn.phase).toBe("L1");
	});
});
