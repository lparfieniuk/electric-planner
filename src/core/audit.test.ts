import { describe, expect, it } from "vitest";
import { auditLevel, roomName, roomTitle } from "./audit";
import type { Label, Luminaire, Project } from "./model";
import {
	createBox,
	createLevel,
	createLuminaire,
	createMechanism,
	createProject,
	createRiser,
	createStair,
	createWall,
	createWetFixture,
} from "./project";
import { detectRooms } from "./rooms";

/** Pokój 4×3 z etykietą w środku. */
const setup = () => {
	const p = createProject();
	const level = p.levels[0];
	level.walls.push(
		createWall({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.2),
		createWall({ x: 4, y: 0 }, { x: 4, y: 3 }, 0.2),
		createWall({ x: 4, y: 3 }, { x: 0, y: 3 }, 0.2),
		createWall({ x: 0, y: 3 }, { x: 0, y: 0 }, 0.2),
	);
	return { p, level };
};

const socketAt = (
	level: ReturnType<typeof createProject>["levels"][number],
	x: number,
	h = 0.3,
) => {
	const m = createMechanism("socket");
	level.boxes.push(createBox({ kind: "free", x, y: 1 }, h, [m]));
	return m;
};

const lampAt = (p: Project, id: string): Luminaire => {
	const lum: Luminaire = {
		id,
		at: { x: 2, y: 1.5 },
		h: null,
		kind: "ceiling",
		ctrlGroupId: null,
		circuitId: null,
		label: "",
	};
	p.levels[0].luminaires.push(lum);
	return lum;
};

describe("audyt kondygnacji", () => {
	it("punkt kilkanaście metrów od budynku dostaje uwagę, punkt przy ścianie nie", () => {
		const { p, level } = setup();
		socketAt(level, 2); // w środku pokoju
		level.boxes.push(createBox({ kind: "free", x: 22, y: 1 }, 0.3, [createMechanism("socket")]));
		const strays = auditLevel(p, level.id).filter(
			(f) => f.rule === "punkt poza obrysem kondygnacji",
		);
		expect(strays).toHaveLength(1);
		expect(strays[0].message).toContain("22.00");
	});

	it("bezimienne pomieszczenia różnią się w uwadze punktem podpisu", () => {
		const p = createProject();
		const level = p.levels[0];
		// dwa osobne kwadraty 3×3, żaden bez etykiety
		for (const dx of [0, 10]) {
			level.walls.push(
				createWall({ x: dx, y: 0 }, { x: dx + 3, y: 0 }, 0.2),
				createWall({ x: dx + 3, y: 0 }, { x: dx + 3, y: 3 }, 0.2),
				createWall({ x: dx + 3, y: 3 }, { x: dx, y: 3 }, 0.2),
				createWall({ x: dx, y: 3 }, { x: dx, y: 0 }, 0.2),
			);
		}
		const titles = detectRooms(level.walls).map((r) => roomTitle(level, r));
		expect(new Set(titles).size).toBe(2);
		expect(titles.every((t) => t.startsWith("pomieszczenie bez nazwy @"))).toBe(true);
	});

	it("brak rozdzielnicy to błąd krytyczny", () => {
		const { p } = setup();
		const findings = auditLevel(p, p.levels[0].id);
		expect(findings.some((f) => f.rule === "brak rozdzielnicy" && f.severity === "err")).toBe(true);
	});

	it("łącznik bez grupy i lampa bez grupy dostają ostrzeżenia", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		level.boxes.push(createBox({ kind: "free", x: 1, y: 2.8 }, 1.05, [createMechanism("switch")]));
		lampAt(p, "lum1");
		const rules = auditLevel(p, level.id).map((f) => f.rule);
		expect(rules).toContain("łącznik bez grupy");
		expect(rules).toContain("lampa bez grupy");
	});

	it("pomieszczenie bez gniazda jest wykrywane na poligonie, nie po etykiecie", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		socketAt(level, 10); // gniazdo daleko poza pokojem
		const findings = auditLevel(p, level.id);
		expect(findings.some((f) => f.message.includes("ani jednego gniazda"))).toBe(true);

		socketAt(level, 2); // gniazdo w pokoju — uwaga znika
		expect(auditLevel(p, level.id).some((f) => f.message.includes("ani jednego gniazda"))).toBe(
			false,
		);
	});

	it("pomieszczenie z nazwą zewnętrzną (taras) nie wymaga gniazda", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		const label: Label = { id: "lab1", at: { x: 2, y: 1.5 }, text: "Taras" };
		level.labels.push(label);
		const findings = auditLevel(p, level.id);
		expect(findings.filter((f) => f.rule === "pomieszczenie bez gniazda")).toHaveLength(0);
	});

	it("strefa wilgotna dostaje podpowiedź IP44/RCD", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		const label: Label = { id: "lab1", at: { x: 2, y: 1.5 }, text: "Łazienka" };
		level.labels.push(label);
		socketAt(level, 2);
		const wet = auditLevel(p, level.id).filter((f) => f.rule === "strefa wilgotna");
		expect(wet).toHaveLength(1);
		expect(wet[0].message).toContain("IP44");
	});

	it("gniazdo i łącznik w strefie wanny to błędy, oprawa pod sufitem dostaje info", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		// wanna 1,70 × 0,75 wokół (2; 1) — obrys sięga y od 0,625 do 1,375
		level.wetFixtures.push(createWetFixture("bathtub", { x: 2, y: 1 }));
		socketAt(level, 2, 1.1); // (2; 1) wprost nad wanną → strefa 1
		const sw = createMechanism("switch");
		// 0,30 m za krawędzią obrysu → strefa 2
		level.boxes.push(createBox({ kind: "free", x: 2, y: 1.675 }, 1.1, [sw]));
		lampAt(p, "l-wanna"); // sufit 2,70 m, czyli powyżej 2,25 m, ale nad wanną

		const f = auditLevel(p, level.id);
		const socket = f.filter((x) => x.rule === "gniazdo w strefie");
		expect(socket).toHaveLength(1);
		expect(socket[0].severity).toBe("err");
		expect(socket[0].message).toContain("strefie 1");

		const swi = f.filter((x) => x.rule === "łącznik w strefie");
		expect(swi).toHaveLength(1);
		expect(swi[0].severity).toBe("warn"); // strefa 2
		expect(f.filter((x) => x.rule === "oprawa nad wanną")).toHaveLength(1);
	});

	it("osprzęt w strefie na obwodzie bez RCD to błąd", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		level.wetFixtures.push(createWetFixture("shower", { x: 2, y: 1 }));
		p.circuits.push({
			id: "c-laz",
			name: "GN-lazienka",
			kind: "sockets",
			protection: "B16",
			nr: 1,
			rcdId: null,
			cableMm2: 2.5,
			kW: 0,
			phase: "L1",
			boardId: null,
		});
		// circuitId ustawiamy PRZED createBox — Zod parsuje mechanizmy na nowe
		// obiekty, więc mutacja zwróconego mechanizmu nie trafiłaby do modelu
		const m = createMechanism("socket");
		m.circuitId = "c-laz";
		level.boxes.push(createBox({ kind: "free", x: 2, y: 1 }, 1.1, [m]));

		const rcd = auditLevel(p, level.id).filter((x) => x.rule === "strefa bez RCD");
		expect(rcd).toHaveLength(1);
		expect(rcd[0].severity).toBe("err");
		expect(rcd[0].message).toContain("30 mA");
	});

	it("400 V zmieszane z 230 V to błąd, a sam obwód 400 V musi mieć fazę 3f", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		p.circuits.push({
			id: "c-400",
			name: "SIŁA-1",
			kind: "dedicated",
			protection: "B16",
			nr: 1,
			rcdId: "rcd-1",
			cableMm2: 2.5,
			kW: 0,
			phase: "L1", // celowo NIE 3f
			boardId: null,
		});
		const plyta = createMechanism("outlet400");
		plyta.circuitId = "c-400";
		const gniazdo = createMechanism("socket");
		gniazdo.circuitId = "c-400";
		level.boxes.push(createBox({ kind: "free", x: 1, y: 1 }, 0.3, [plyta, gniazdo]));

		const f = auditLevel(p, level.id);
		const mix = f.filter((x) => x.rule === "obwód 400 V zmieszany");
		expect(mix).toHaveLength(1);
		expect(mix[0].severity).toBe("err");
		expect(mix[0].message).toContain("5-żyłowego");
		expect(f.filter((x) => x.rule === "obwód 400 V na jednej fazie")).toHaveLength(1);
	});

	it("dwa odbiorniki 400 V na czystym obwodzie 3f to tylko informacja", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		p.circuits.push({
			id: "c-400",
			name: "SIŁA-1",
			kind: "dedicated",
			protection: "B16/3",
			nr: 1,
			rcdId: "rcd-1",
			cableMm2: 2.5,
			kW: 0,
			phase: "3f",
			boardId: null,
		});
		for (const x of [1, 2]) {
			const m = createMechanism("socket400");
			m.circuitId = "c-400";
			level.boxes.push(createBox({ kind: "free", x, y: 1 }, 1.4, [m]));
		}
		const f = auditLevel(p, level.id);
		expect(f.filter((x) => x.rule === "obwód 400 V zmieszany")).toHaveLength(0);
		expect(f.filter((x) => x.rule === "obwód 400 V na jednej fazie")).toHaveLength(0);
		const many = f.filter((x) => x.rule === "obwód 400 V wielopunktowy");
		expect(many).toHaveLength(1);
		expect(many[0].severity).toBe("info");
	});

	it("dwa punkty sterowania na zwykłych łącznikach to zły schemat", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		p.ctrlGroups.push({ id: "g1", name: "korytarz", color: "#7dd3fc" });
		for (const x of [1, 3]) {
			const m = createMechanism("switch"); // wariant pusty = zwykły
			m.ctrlGroupId = "g1";
			level.boxes.push(createBox({ kind: "free", x, y: 1 }, 1.05, [m]));
		}
		const bad = auditLevel(p, level.id).filter((x) => x.rule === "zły typ łączników w grupie");
		expect(bad).toHaveLength(1);
		expect(bad[0].message).toContain("2× łącznik schodowy");

		// te same dwa punkty na łącznikach schodowych — cisza
		for (const b of level.boxes) for (const m of b.mechanisms) m.variant = "schodowy";
		expect(
			auditLevel(p, level.id).filter((x) => x.rule === "zły typ łączników w grupie"),
		).toHaveLength(0);
	});

	it("trzy punkty sterowania wymagają 2× schodowy i 1× krzyżowy", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		p.ctrlGroups.push({ id: "g1", name: "schody", color: "#7dd3fc" });
		const add = (x: number, variant: string) => {
			const m = createMechanism("switch");
			m.ctrlGroupId = "g1";
			m.variant = variant;
			level.boxes.push(createBox({ kind: "free", x, y: 1 }, 1.05, [m]));
		};
		add(1, "schodowy");
		add(2, "schodowy");
		add(3, "schodowy"); // trzeci powinien być krzyżowy
		expect(
			auditLevel(p, level.id).filter((x) => x.rule === "zły typ łączników w grupie"),
		).toHaveLength(1);

		level.boxes[2].mechanisms[0].variant = "krzyżowy";
		expect(
			auditLevel(p, level.id).filter((x) => x.rule === "zły typ łączników w grupie"),
		).toHaveLength(0);
	});

	it("puszka za końcem skróconej ściany to błąd, nie ostrzeżenie", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		const wall = level.walls[0]; // 4 m wzdłuż osi X
		level.boxes.push(
			createBox({ kind: "wall", wallId: wall.id, off: 5.2, side: 1 }, 0.3, [
				createMechanism("socket"),
			]),
		);
		const out = auditLevel(p, level.id).filter((f) => f.rule === "poza ścianą");
		expect(out).toHaveLength(1);
		expect(out[0].severity).toBe("err");
	});

	it("kinkiet bez grupy, grupa na gnieździe i podwójny łącznik z jedną grupą", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		p.ctrlGroups.push({ id: "g1", name: "salon", color: "#7dd3fc" });

		const kinkiet = createMechanism("light"); // bez grupy
		const gniazdo = createMechanism("socket");
		gniazdo.ctrlGroupId = "g1"; // gniazdo w grupie sterowania — pomyłka
		const podwojny = createMechanism("switch");
		podwojny.variant = "podwójny";
		podwojny.ctrlGroupId = "g1";
		level.boxes.push(createBox({ kind: "free", x: 1, y: 1 }, 1.05, [kinkiet, gniazdo, podwojny]));

		const f = auditLevel(p, level.id);
		expect(f.filter((x) => x.rule === "kinkiet bez grupy")).toHaveLength(1);
		expect(f.filter((x) => x.rule === "grupa nieoświetleniowa")).toHaveLength(1);
		expect(f.filter((x) => x.rule === "wolny klawisz")).toHaveLength(1);
	});

	it('grupa z samym kinkietem nie jest „grupą bez światła"', () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		p.ctrlGroups.push({ id: "g1", name: "hol", color: "#7dd3fc" });
		const sw = createMechanism("switch");
		sw.ctrlGroupId = "g1";
		const kinkiet = createMechanism("light");
		kinkiet.ctrlGroupId = "g1";
		level.boxes.push(createBox({ kind: "free", x: 1, y: 1 }, 1.05, [sw]));
		level.boxes.push(createBox({ kind: "free", x: 3, y: 1 }, 1.8, [kinkiet]));

		expect(auditLevel(p, level.id).filter((x) => x.rule === "grupa bez światła")).toHaveLength(0);
	});

	it("łącznik i gniazdo w jednej ramce to NIE są rozdzielone obwody", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		p.circuits.push(
			{
				id: "c-gn",
				name: "GN-1",
				kind: "sockets",
				protection: "B16",
				nr: 1,
				rcdId: "rcd-1",
				cableMm2: 2.5,
				kW: 0,
				phase: "L1",
				boardId: null,
			},
			{
				id: "c-os",
				name: "OŚ-1",
				kind: "lighting",
				protection: "B10",
				nr: 1,
				rcdId: "rcd-1",
				cableMm2: 1.5,
				kW: 0,
				phase: "L1",
				boardId: null,
			},
		);
		const sw = createMechanism("switch");
		sw.circuitId = "c-os";
		sw.ctrlGroupId = null;
		const gn = createMechanism("socket");
		gn.circuitId = "c-gn";
		level.boxes.push(createBox({ kind: "free", x: 2, y: 1 }, 1.05, [sw, gn]));
		expect(
			auditLevel(p, level.id).filter((x) => x.rule === "ramka z rozdzielonymi obwodami"),
		).toHaveLength(0);

		// dwa GNIAZDA z różnych obwodów w jednej ramce — to już warto pokazać
		const gn2 = createMechanism("socket");
		gn2.circuitId = "c-os";
		level.boxes.push(createBox({ kind: "free", x: 3, y: 1 }, 0.3, [gn, gn2]));
		expect(
			auditLevel(p, level.id).filter((x) => x.rule === "ramka z rozdzielonymi obwodami"),
		).toHaveLength(1);
	});

	it("11 gnazd na obwodzie podnosi regułę obwodu z circuits.ts", () => {
		const { p, level } = setup();
		p.boards.push({ id: "b", levelId: level.id, name: "RZ", at: { x: 1, y: 1 } });
		const c = { ...p.circuits[0] };
		p.circuits.length = 0;
		const circuit = {
			id: "c1",
			name: "GN-1",
			kind: "sockets" as const,
			protection: "B16",
			nr: 1,
			rcdId: "rcd-1",
			cableMm2: 2.5,
			kW: 0,
			phase: "L1" as const,
			boardId: null,
		};
		p.circuits.push(circuit, c);
		for (let i = 0; i < 11; i++) {
			const m = createMechanism("socket");
			m.circuitId = circuit.id;
			level.boxes.push(createBox({ kind: "free", x: 1 + i * 0.15, y: 1 }, 0.3, [m]));
		}
		expect(auditLevel(p, level.id).some((f) => f.message.includes("limit 10"))).toBe(true);
	});

	it("nazwa pomieszczenia pochodzi z etykiety w poligonie", () => {
		const { level } = setup();
		const rooms = detectRooms(level.walls);
		expect(rooms).toHaveLength(1);
		expect(roomName(level, rooms[0])).toBeNull();

		level.labels.push({ id: "lab1", at: { x: 2, y: 1.5 }, text: "Salon" });
		expect(roomName(level, detectRooms(level.walls)[0])).toBe("Salon");

		// etykieta poza poligonem nie nazywa pokoju
		level.labels.push({ id: "lab2", at: { x: 50, y: 50 }, text: "Nieistniejące" });
		expect(roomName(level, detectRooms(level.walls)[0])).toBe("Salon");
	});
});

describe("adres uwagi (klik na liście audytu)", () => {
	it("uwaga o lampie bez grupy wskazuje tę lampę i jej miejsce", () => {
		const { p } = setup();
		const lum = lampAt(p, "lum1");
		const f = auditLevel(p, p.levels[0].id).find((x) => x.rule === "lampa bez grupy");
		expect(f?.sel).toEqual({ kind: "luminaire", id: lum.id });
		expect(f?.at).toEqual(lum.at);
	});

	it("uwaga o pomieszczeniu wskazuje jego środek, a nie róg", () => {
		const { p, level } = setup();
		level.labels.push({ id: "lab1", at: { x: 2, y: 1.5 }, text: "SALON" } as Label);
		const f = auditLevel(p, p.levels[0].id).find((x) => x.rule === "pomieszczenie bez gniazda");
		// pokój 4×3 mierzony po licach ścian — środek leży w jego wnętrzu
		expect(f?.at?.x).toBeGreaterThan(0.5);
		expect(f?.at?.x).toBeLessThan(3.5);
		expect(f?.at?.y).toBeGreaterThan(0.5);
		expect(f?.at?.y).toBeLessThan(2.5);
	});

	it("uwaga o obwodzie nie udaje, że ma miejsce na rzucie", () => {
		const { p } = setup();
		const f = auditLevel(p, p.levels[0].id).find((x) => x.rule === "brak rozdzielnicy");
		expect(f?.at).toBeUndefined();
		expect(f?.sel).toBeUndefined();
	});
});

describe("piony między kondygnacjami", () => {
	it("obwód bez pionu do kondygnacji rozdzielnicy to błąd", () => {
		const p = createProject();
		const ground = p.levels[0];
		p.boards.push({ id: "brd", levelId: ground.id, name: "RZ", at: { x: 1, y: 1 } });
		const up = createLevel("Piętro", 2.8);
		p.levels.push(up);
		up.walls.push(createWall({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.2));
		const circuit = {
			id: "c1",
			name: "GN-UP",
			kind: "sockets" as const,
			protection: "B16",
			nr: 1,
			rcdId: "rcd-1",
			cableMm2: 2.5,
			kW: 0,
			phase: "L1" as const,
			boardId: null,
		};
		p.circuits.push(circuit);
		const socket = createMechanism("socket");
		socket.circuitId = circuit.id;
		up.boxes.push(createBox({ kind: "free", x: 3, y: 1 }, 0.3, [socket]));

		const findings = auditLevel(p, up.id);
		expect(findings.some((f) => f.rule === "brak pionu" && f.severity === "err")).toBe(true);

		// drugi obwód na tej samej kondygnacji nie mnoży ustaleń — jeden brakujący
		// pion to jedna usterka, a jego nazwa musi się znaleźć w komunikacie
		const second = { ...circuit, id: "c2", name: "OSW-UP", kind: "lighting" as const };
		p.circuits.push(second);
		const light = createMechanism("light");
		light.circuitId = second.id;
		up.boxes.push(createBox({ kind: "free", x: 1, y: 1 }, 1.1, [light]));
		const many = auditLevel(p, up.id).filter((f) => f.rule === "brak pionu");
		expect(many).toHaveLength(1);
		expect(many[0].message).toContain("GN-UP");
		expect(many[0].message).toContain("OSW-UP");

		// pion przebijający obie kondygnacje zamyka regułę
		const riser = createRiser({ x: 5, y: 0.5 }, ground.id);
		riser.levelIds.push(up.id);
		p.risers.push(riser);
		expect(auditLevel(p, up.id).some((f) => f.rule === "brak pionu")).toBe(false);
	});

	it("puszka na elewacji dostaje uwagę, ta sama puszka od środka nie", () => {
		const { p, level } = setup();
		const south = level.walls[0]; // (0,0)→(4,0): strona +1 to wnętrze (y > 0)
		const outside = createBox({ kind: "wall", wallId: south.id, off: 1, side: -1 }, 0.3, [
			createMechanism("socket"),
		]);
		const inside = createBox({ kind: "wall", wallId: south.id, off: 3, side: 1 }, 0.3, [
			createMechanism("socket"),
		]);
		level.boxes.push(outside, inside);
		const flagged = auditLevel(p, level.id).filter(
			(f) => f.rule === "puszka po zewnętrznej stronie muru",
		);
		expect(flagged.map((f) => f.sel?.id)).toEqual([outside.id]);
	});

	it("puszka na ściance wolnostojącej bez pomieszczeń nie dostaje uwagi o elewacji", () => {
		const p = createProject();
		const level = p.levels[0];
		const wall = createWall({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.2);
		level.walls.push(wall);
		level.boxes.push(
			createBox({ kind: "wall", wallId: wall.id, off: 1, side: -1 }, 0.3, [
				createMechanism("socket"),
			]),
		);
		const flagged = auditLevel(p, level.id).filter(
			(f) => f.rule === "puszka po zewnętrznej stronie muru",
		);
		expect(flagged).toEqual([]);
	});

	describe("schody", () => {
		/** Parter z biegiem wzdłuż +x od (0,5; 0,5) i piętro +3,00. */
		const withStair = () => {
			const { p, level } = setup();
			const upper = createLevel("Piętro", 3.0);
			p.levels.push(upper);
			const stair = { ...createStair({ x: 0.5, y: 0.5 }), steps: 12, going: 0.25 };
			level.stairs.push(stair);
			return { p, level, upper, stair };
		};
		const rules = (p: Project, id: string) =>
			auditLevel(p, id)
				.map((f) => f.rule)
				.filter((r) => r.startsWith("schody"));
		const switchBox = (group: string) => {
			const box = createBox({ kind: "free", x: 0.3, y: 2 }, 1.05, [createMechanism("switch")]);
			box.mechanisms[0].ctrlGroupId = group;
			box.mechanisms[0].variant = "schodowy";
			return box;
		};

		it("bieg bez światła i bez kondygnacji wyżej", () => {
			const { p, level, upper } = withStair();
			expect(rules(p, level.id)).toEqual(["schody bez oświetlenia"]);
			p.levels = p.levels.filter((l) => l.id !== upper.id);
			expect(rules(p, level.id)).toEqual(["schody donikąd"]);
		});

		it("światło nad biegiem włączane tylko z dołu dostaje podpowiedź; z dołu i z góry — nie", () => {
			const { p, level, upper } = withStair();
			// oprawa pod stropem piętra, nad otworem
			const lum = createLuminaire({ x: 2, y: 0.5 });
			lum.ctrlGroupId = "g";
			upper.luminaires.push(lum);
			level.boxes.push(switchBox("g"));
			expect(rules(p, level.id)).toEqual(["schody sterowane z jednego końca"]);
			upper.boxes.push(switchBox("g"));
			expect(rules(p, level.id)).toEqual([]);
		});

		it("grupa z łącznikiem na dole i lampą na górze nie jest grupą bez światła", () => {
			const { p, level, upper } = withStair();
			level.boxes.push(switchBox("g"));
			const rule = (id: string) =>
				auditLevel(p, id).filter((f) => f.rule === "grupa bez światła" && f.message.includes("„g"));
			p.ctrlGroups.push({ id: "g", name: "g", color: "#fff" });
			expect(rule(level.id)).toHaveLength(1);
			const lum = createLuminaire({ x: 2, y: 0.5 });
			lum.ctrlGroupId = "g";
			upper.luminaires.push(lum);
			expect(rule(level.id)).toEqual([]);
		});

		it("oprawa daleko od biegu nie liczy się jako światło schodów", () => {
			const { p, level } = withStair();
			level.luminaires.push(createLuminaire({ x: 3, y: 2.5 }));
			expect(rules(p, level.id)).toEqual(["schody bez oświetlenia"]);
		});
	});
});
