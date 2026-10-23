import { describe, expect, it } from "vitest";
import type { Box, Luminaire, Project, Wall } from "./model";
import {
	createBox,
	createLevel,
	createMechanism,
	createProject,
	createRiser,
	createWall,
} from "./project";
import {
	astar,
	buildGrid,
	CELL,
	cableEstimate,
	circuitLengths,
	projectCircuitLengths,
	routeLevel,
} from "./routing";

/** Pokój 6×4 m — jak scenariusz w testach poprzednika. */
const room = (project: Project): Wall[] => {
	const walls = [
		createWall({ x: 0, y: 0 }, { x: 6, y: 0 }, 0.25),
		createWall({ x: 6, y: 0 }, { x: 6, y: 4 }, 0.25),
		createWall({ x: 6, y: 4 }, { x: 0, y: 4 }, 0.25),
		createWall({ x: 0, y: 4 }, { x: 0, y: 0 }, 0.25),
	];
	project.levels[0].walls.push(...walls);
	return walls;
};

const freeBox = (x: number, y: number, mechs: ReturnType<typeof createMechanism>[]): Box =>
	createBox({ kind: "free", x, y }, 0.3, mechs);

const ceilingLuminaire = (id: string, x: number, y: number): Luminaire => ({
	id,
	at: { x, y },
	h: null,
	kind: "ceiling",
	ctrlGroupId: null,
	circuitId: null,
	label: "",
});

const projectWithBoard = (): Project => {
	const p = createProject();
	room(p);
	p.boards.push({
		id: "brd",
		levelId: p.levels[0].id,
		name: "RZ",
		at: { x: 1, y: 1 },
	});
	return p;
};

describe("A* po siatce", () => {
	it("buduje siatkę tylko przy ścianach", () => {
		expect(buildGrid([])).toBeNull();
		const g = buildGrid([createWall({ x: 0, y: 0 }, { x: 5, y: 0 })]);
		expect(g).not.toBeNull();
		expect(g?.nx).toBeGreaterThan(10);
	});

	it("ścieżka istnieje i jest nie krótsza niż euklides", () => {
		const g = buildGrid([
			createWall({ x: 0, y: 0 }, { x: 6, y: 0 }),
			createWall({ x: 6, y: 0 }, { x: 6, y: 4 }),
			createWall({ x: 6, y: 4 }, { x: 0, y: 4 }),
			createWall({ x: 0, y: 4 }, { x: 0, y: 0 }),
		]);
		const a = { x: 0.5, y: 0.5 };
		const b = { x: 5.5, y: 3.5 };
		const r = astar(g!, a, b);
		expect(r).not.toBeNull();
		const eucl = Math.hypot(b.x - a.x, b.y - a.y);
		expect(r!.len).toBeGreaterThanOrEqual(eucl - 1e-6);
	});

	it("sąsiednie punkty trasy nie przeskakują komórek", () => {
		const g = buildGrid([createWall({ x: 0, y: 0 }, { x: 6, y: 0 })]);
		const r = astar(g!, { x: 0.5, y: 0.5 }, { x: 5.5, y: 2.5 });
		for (let k = 1; k < r!.pts.length; k++) {
			const d = Math.hypot(r!.pts[k].x - r!.pts[k - 1].x, r!.pts[k].y - r!.pts[k - 1].y);
			expect(d).toBeLessThanOrEqual(CELL * 1.01);
		}
	});
});

describe("topologia grupy schodowej", () => {
	it("feed + corr(4 żyły) + switched + neutral dla 2 ŁS i lampy", () => {
		const p = projectWithBoard();
		const group = { id: "g1", name: "schody", color: "#7dd3fc" };
		p.ctrlGroups.push(group);

		const s1 = createMechanism("switch");
		s1.ctrlGroupId = group.id;
		const s2 = createMechanism("switch");
		s2.ctrlGroupId = group.id;
		p.levels[0].boxes.push(freeBox(1, 0.5, [s1]), freeBox(5, 0.5, [s2]));
		p.levels[0].luminaires.push({ ...ceilingLuminaire("l1", 3, 2), ctrlGroupId: group.id });

		const routes = routeLevel(p, p.levels[0].id)!;
		expect(routes).not.toBeNull();
		const roles = new Set(routes.segs.map((s) => s.role));
		for (const need of ["feed", "corr", "switched", "neutral"])
			expect(roles.has(need as never)).toBe(true);

		const corr = routes.segs.find((s) => s.role === "corr")!;
		expect(corr.wires).toBeGreaterThanOrEqual(4);
		expect(corr.label).toBe("schody");
	});

	it("łącznik bez grupy idzie gwiazdą do rozdzielnicy", () => {
		const p = projectWithBoard();
		const circuit = { ...p.circuits[0] };
		p.circuits.length = 0;
		const c = {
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
		p.circuits.push(c, circuit);

		const sw = createMechanism("switch");
		p.levels[0].boxes.push(freeBox(4, 3, [sw]));

		const routes = routeLevel(p, p.levels[0].id)!;
		expect(routes.segs.some((s) => s.role === "power")).toBe(true);
	});
});

describe("gwiazda obwodów", () => {
	it("gniazdo na ścianie dostaje odcinek power z nazwą obwodu", () => {
		const p = projectWithBoard();
		const c = {
			id: "c1",
			name: "GN-KUCHNIA",
			kind: "sockets" as const,
			protection: "B16",
			nr: 1,
			rcdId: "rcd-1",
			cableMm2: 2.5,
			kW: 0,
			phase: "L1" as const,
			boardId: null,
		};
		p.circuits.push(c);
		const socket = createMechanism("socket");
		socket.circuitId = c.id;
		p.levels[0].boxes.push(freeBox(3, 0.5, [socket]));

		const routes = routeLevel(p, p.levels[0].id)!;
		const power = routes.segs.filter((s) => s.role === "power");
		expect(power).toHaveLength(1);
		expect(power[0].label).toBe("GN-KUCHNIA");
		expect(power[0].cable).toBe("3×2.5");
	});

	it("LAN dostaje specjalny kabel i jedną żyłę", () => {
		const p = projectWithBoard();
		const lan = createMechanism("data");
		p.levels[0].boxes.push(freeBox(2, 3, [lan]));

		const routes = routeLevel(p, p.levels[0].id)!;
		const seg = routes.segs.find((s) => s.role === "power")!;
		expect(seg.cable).toBe("U/UTP kat. 6");
		expect(seg.wires).toBe(1);
	});

	it("brak rozdzielnicy → brak tras", () => {
		const p = createProject();
		room(p);
		expect(routeLevel(p, p.levels[0].id)).toBeNull();
	});
});

describe("piony między kondygnacjami", () => {
	/** Parter z rozdzielnicą (1,1) + piętro o tym samym obrysie i rzędnej 2.8. */
	const twoFloors = () => {
		const p = projectWithBoard();
		const up = createLevel("Piętro", 2.8);
		p.levels.push(up);
		up.walls.push(
			createWall({ x: 0, y: 0 }, { x: 6, y: 0 }, 0.25),
			createWall({ x: 6, y: 0 }, { x: 6, y: 4 }, 0.25),
			createWall({ x: 6, y: 4 }, { x: 0, y: 4 }, 0.25),
			createWall({ x: 0, y: 4 }, { x: 0, y: 0 }, 0.25),
		);
		return { p, ground: p.levels[0], up };
	};

	const socketOnUp = (p: Project, up: ReturnType<typeof createLevel>) => {
		p.circuits.push({
			id: "c-up",
			name: "GN-UP",
			kind: "sockets",
			protection: "B16",
			nr: 1,
			rcdId: "rcd-1",
			cableMm2: 2.5,
			kW: 0,
			phase: "L1" as const,
			boardId: null,
		});
		const socket = createMechanism("socket");
		socket.circuitId = "c-up";
		up.boxes.push(freeBox(4.5, 3, [socket]));
	};

	const riserBothFloors = (at: { x: number; y: number }, groundId: string, upId: string) => {
		const riser = createRiser(at, groundId);
		riser.levelIds.push(upId);
		return riser;
	};

	it("obwód piętra urywa się na pionie TAŃSZYM TRASĄ, nie najbliższym w linii prostej", () => {
		const { p, ground, up } = twoFloors();
		socketOnUp(p, up); // gniazdo (4.5, 3), rozdzielnica na parterze (1, 1)
		p.risers.push(
			riserBothFloors({ x: 5, y: 0.5 }, ground.id, up.id),
			riserBothFloors({ x: 0.5, y: 0.5 }, ground.id, up.id),
		);

		// Pion (5, 0.5) jest bliżej gniazda w linii prostej (2,55 m vs 4,72 m), ale
		// leży po drugiej stronie rzutu niż rozdzielnica. Zmierzone trasy:
		// (5; 0,5) → 7,20 + 5,28 = 12,48 m; (0,5; 0,5) → 8,64 + 0,96 = 9,60 m.
		// Metraż idzie do wyceny, więc wygrywa koszt całej trasy, nie odległość.
		const power = routeLevel(p, up.id)!.segs.find((s) => s.role === "power")!;
		const end = power.pts[power.pts.length - 1];
		expect(Math.hypot(end.x - 0.5, end.y - 0.5)).toBeLessThanOrEqual(CELL * 1.01);
		// i nadal urywa się na pionie, nie biegnie wprost do rozdzielnicy
		expect(Math.hypot(end.x - 1, end.y - 1)).toBeGreaterThan(CELL);
	});

	it("metraż wlicza różnicę rzędnych kondygnacji", () => {
		const { p, ground, up } = twoFloors();
		socketOnUp(p, up);
		p.risers.push(riserBothFloors({ x: 5, y: 0.5 }, ground.id, up.id));

		const routes = routeLevel(p, up.id)!;
		const power = routes.segs.find((s) => s.role === "power")!;
		// podejście pod strop piętra (2,7 − 0,3) + zesłanie do rozdzielnicy (2,7 − 1,4)
		// + pion między stropami: |(0 + 2,7) − (2,8 + 2,7)| = 2,8
		expect(power.drop).toBeCloseTo(2.4 + 1.3 + 2.8, 6);

		const est = cableEstimate(routes.segs);
		expect(est["GN-UP"].m).toBeCloseTo(power.len + power.drop, 6);
	});

	it("pion mierzy się między STROPAMI — różne wysokości kondygnacji nie mylą metrażu", () => {
		const p = projectWithBoard();
		const ground = p.levels[0]; // rzędna 0,00, wysokość w świetle 2,70
		const up = createLevel("Piętro", 2.9, 2.4); // niższa kondygnacja nad grubszym stropem
		p.levels.push(up);
		up.walls.push(
			createWall({ x: 0, y: 0 }, { x: 6, y: 0 }, 0.25),
			createWall({ x: 6, y: 0 }, { x: 6, y: 4 }, 0.25),
			createWall({ x: 6, y: 4 }, { x: 0, y: 4 }, 0.25),
			createWall({ x: 0, y: 4 }, { x: 0, y: 0 }, 0.25),
		);
		socketOnUp(p, up);
		p.risers.push(riserBothFloors({ x: 5, y: 0.5 }, ground.id, up.id));

		const power = routeLevel(p, up.id)!.segs.find((s) => s.role === "power")!;
		// strop piętra: 2,9 + 2,4 = 5,30 ; strop parteru: 0 + 2,70 → pion 2,60 m.
		// Sama różnica rzędnych PODŁÓG dałaby 2,90 — o |2,7 − 2,4| = 0,30 m za dużo.
		expect(power.drop).toBeCloseTo(2.4 - 0.3 + (2.7 - 1.4) + 2.6, 6);
		expect(power.drop).not.toBeCloseTo(2.4 - 0.3 + (2.7 - 1.4) + 2.9, 6);
	});

	it("grupa sterowania na piętrze też idzie przez pion — feed i neutral", () => {
		const { p, ground, up } = twoFloors();
		const group = { id: "g-up", name: "PIĘTRO-HOL", color: "#7dd3fc" };
		p.ctrlGroups.push(group);
		const sw = createMechanism("switch");
		sw.ctrlGroupId = group.id;
		up.boxes.push(freeBox(1.5, 0.5, [sw]));
		up.luminaires.push({ ...ceilingLuminaire("l-up", 3, 2), ctrlGroupId: group.id });
		const riser = riserBothFloors({ x: 5, y: 0.5 }, ground.id, up.id);
		p.risers.push(riser);

		const segs = routeLevel(p, up.id)!.segs;
		for (const role of ["feed", "neutral"] as const) {
			const s = segs.find((x) => x.role === role)!;
			const end = s.pts[s.pts.length - 1];
			expect(Math.hypot(end.x - riser.at.x, end.y - riser.at.y)).toBeLessThanOrEqual(CELL * 1.01);
			// pion między stropami wchodzi w metraż mimo lokalnych `pts`
			expect(s.drop).toBeGreaterThanOrEqual(2.8);
		}
		// odcinek „switched" biegnie w obrębie piętra — pion go nie dotyczy
		const switched = segs.find((s) => s.role === "switched")!;
		const swEnd = switched.pts[switched.pts.length - 1];
		expect(Math.hypot(swEnd.x - riser.at.x, swEnd.y - riser.at.y)).toBeGreaterThan(CELL);
	});

	it("bez pasującego pionu trasa spada do starego zachowania — wprost do rozdzielnicy", () => {
		const { p, up } = twoFloors();
		socketOnUp(p, up);
		const wrong = createRiser({ x: 5, y: 0.5 }, up.id); // przebija tylko piętro
		p.risers.push(wrong);

		const power = routeLevel(p, up.id)!.segs.find((s) => s.role === "power")!;
		const end = power.pts[power.pts.length - 1];
		expect(Math.hypot(end.x - 1, end.y - 1)).toBeLessThanOrEqual(CELL * 1.01);
	});

	it("wynik dla tego samego dokumentu wraca z pamięci, a dla zmienionego liczy się od nowa", () => {
		const { p, ground, up } = twoFloors();
		socketOnUp(p, up);
		p.risers.push(riserBothFloors({ x: 5, y: 0.5 }, ground.id, up.id));

		const first = projectCircuitLengths(p);
		expect(projectCircuitLengths(p)).toBe(first); // ta sama referencja = brak liczenia
		// nowy obiekt dokumentu (tak działa immer w store) liczy się na nowo
		const copy = { ...p };
		expect(projectCircuitLengths(copy)).not.toBe(first);
		expect(projectCircuitLengths(copy).get("c-up")?.worst).toBe(first.get("c-up")?.worst);
	});

	it("metry obwodu liczą się przez WSZYSTKIE kondygnacje, nie tylko bieżącą", () => {
		const { p, ground, up } = twoFloors();
		socketOnUp(p, up); // gniazdo obwodu c-up stoi na piętrze
		p.risers.push(riserBothFloors({ x: 5, y: 0.5 }, ground.id, up.id));
		// drugie gniazdo TEGO SAMEGO obwodu, tuż przy rozdzielnicy na parterze
		const near = createMechanism("socket");
		near.circuitId = "c-up";
		ground.boxes.push(freeBox(2, 1, [near]));

		const perGround = circuitLengths(routeLevel(p, ground.id)!.segs).get("c-up")!;
		const perUp = circuitLengths(routeLevel(p, up.id)!.segs).get("c-up")!;
		const all = projectCircuitLengths(p).get("c-up")!;

		expect(all.total).toBeCloseTo(perGround.total + perUp.total, 9);
		expect(all.worst).toBe(Math.max(perGround.worst, perUp.worst));
		// punkt na piętrze jest dalszy — liczenie z samego parteru zaniżyłoby ΔU
		expect(perGround.worst).toBeLessThan(all.worst);
	});
});

describe("kabel obwodu 400 V", () => {
	it("obwód 3f dostaje 5 żył zamiast 3 — brak fazy albo N na trzech", () => {
		const p = projectWithBoard();
		p.circuits.length = 0;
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
		const m = createMechanism("socket400");
		m.circuitId = "c-400";
		p.levels[0].boxes.push(freeBox(4, 1, [m]));

		const seg = routeLevel(p, p.levels[0].id)!.segs.find((s) => s.label === "SIŁA-1")!;
		expect(seg.wires).toBe(5);
		expect(seg.cable).toBe("5×2.5");

		// ten sam punkt na obwodzie jednofazowym to nadal 3 żyły
		p.circuits[0].phase = "L1";
		const single = routeLevel(p, p.levels[0].id)!.segs.find((s) => s.label === "SIŁA-1")!;
		expect(single.wires).toBe(3);
	});
});

describe("metraż", () => {
	it("grupuje po etykiecie: suma len+drop, liczba odcinków, rodzaje kabli", () => {
		const p = projectWithBoard();
		const c = {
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
		p.circuits.push(c);
		const m1 = createMechanism("socket");
		m1.circuitId = c.id;
		const m2 = createMechanism("socket");
		m2.circuitId = c.id;
		p.levels[0].boxes.push(freeBox(2, 1, [m1]), freeBox(4, 1, [m2]));

		const est = cableEstimate(routeLevel(p, p.levels[0].id)!.segs);
		expect(Object.keys(est)).toContain("GN-1");
		const g = est["GN-1"];
		expect(g.n).toBe(2);
		expect(g.m).toBeGreaterThan(0);
		expect([...g.cables]).toEqual(["3×2.5"]);
	});
});

describe("cum — droga od rozdzielnicy", () => {
	it("łańcuch grupy kumuluje: corr startuje tam, gdzie skończył feed", () => {
		const p = projectWithBoard();
		const group = { id: "g1", name: "schody", color: "#7dd3fc" };
		p.ctrlGroups.push(group);
		const s1 = createMechanism("switch");
		s1.ctrlGroupId = group.id;
		const s2 = createMechanism("switch");
		s2.ctrlGroupId = group.id;
		p.levels[0].boxes.push(freeBox(1, 0.5, [s1]), freeBox(5, 0.5, [s2]));
		p.levels[0].luminaires.push({ ...ceilingLuminaire("l1", 3, 2), ctrlGroupId: group.id });

		const segs = routeLevel(p, p.levels[0].id)!.segs;
		const feed = segs.find((s) => s.role === "feed")!;
		const corr = segs.find((s) => s.role === "corr")!;
		const sw = segs.find((s) => s.role === "switched")!;

		// odcinek zasilający wychodzi z rozdzielnicy — jego cum to on sam
		expect(feed.cum).toBe(feed.len + feed.drop);
		// korespondencyjny wisi na feedzie; bez bazy wyszłaby sama długość odcinka
		expect(corr.cum).toBe(feed.cum + corr.len + corr.drop);
		// lampa wisi na najbliższym łączniku, czyli na pierwszym ogniwie łańcucha
		expect(sw.cum).toBe(feed.cum + sw.len + sw.drop);
	});

	it("gwiazda: cum najdalszego punktu jest MNIEJSZE niż suma metrów obwodu", () => {
		const p = projectWithBoard();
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
		p.circuits.length = 0;
		p.circuits.push(circuit);
		for (const [x, y] of [
			[5.5, 0.5],
			[5.5, 3.5],
			[0.5, 3.5],
		] as const) {
			const m = createMechanism("socket");
			m.circuitId = circuit.id;
			p.levels[0].boxes.push(freeBox(x, y, [m]));
		}

		const segs = routeLevel(p, p.levels[0].id)!.segs.filter((s) => s.label === "GN-1");
		expect(segs).toHaveLength(3);
		// każdy odcinek gwiazdy zaczyna się na rozdzielnicy
		for (const s of segs) expect(s.cum).toBe(s.len + s.drop);
		const worst = Math.max(...segs.map((s) => s.cum));
		const total = segs.reduce((a, s) => a + s.len + s.drop, 0);
		// to jest cała różnica: do ΔU liczy się worst, do zakupów total
		expect(worst).toBeLessThan(total);

		// circuitLengths podaje obie liczby osobno i wiąże je z obwodem, nie z etykietą
		const lengths = circuitLengths(routeLevel(p, p.levels[0].id)!.segs).get("c1")!;
		expect(lengths.total).toBeCloseTo(total, 9);
		expect(lengths.worst).toBe(worst);
	});
});
