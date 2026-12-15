import { describe, expect, it } from "vitest";
import {
	distToWall,
	nearestEndpoint,
	nearestWall,
	orthoSnap,
	projectOnSegment,
	snapPoint,
	wallAngle,
	wallLength,
} from "./geometry";
import { Project as ProjectSchema, SCHEMA_VERSION } from "./model";
import {
	createLevel,
	createProject,
	createWall,
	id,
	levelBelow,
	parseProject,
	riserPartnerLevel,
} from "./project";

describe("projekt", () => {
	it("startuje z jedną kondygnacją i przechodzi walidację schematu", () => {
		const p = createProject("Dom");
		expect(p.levels).toHaveLength(1);
		expect(p.levels[0].elevation).toBe(0);
		expect(() => ProjectSchema.parse(p)).not.toThrow();
	});

	it("wypełnia wartości domyślne kondygnacji", () => {
		const l = createLevel("Poddasze", 2.9);
		expect(l.walls).toEqual([]);
		expect(l.ceilingType).toBe("flat");
		expect(l.height).toBe(2.7);
	});

	it("znajduje kondygnację poniżej po rzędnej, nie po kolejności w liście", () => {
		const p = createProject();
		const attic = createLevel("Poddasze", 2.9);
		const cellar = createLevel("Piwnica", -2.6);
		p.levels.push(attic, cellar);
		expect(levelBelow(p, attic.id)?.name).toBe("Parter");
		expect(levelBelow(p, p.levels[0].id)?.name).toBe("Piwnica");
		expect(levelBelow(p, cellar.id)).toBeUndefined();
	});

	it("nowy pion domyślnie łączy się z kondygnacją rozdzielnicy, a bez niej z sąsiednią", () => {
		const p = createProject();
		const ground = p.levels[0];
		const attic = createLevel("Poddasze", 2.9);
		p.levels.push(attic);
		// rozdzielnica stoi na parterze — pion na poddaszu ma iść do niej
		expect(riserPartnerLevel(p, attic.id)).toBe(ground.id);
		// pion NA kondygnacji rozdzielnicy schodzi niżej, a gdy niżej nic nie ma — wyżej
		expect(riserPartnerLevel(p, ground.id)).toBe(attic.id);
		const cellar = createLevel("Piwnica", -2.6);
		p.levels.push(cellar);
		expect(riserPartnerLevel(p, ground.id)).toBe(cellar.id);
		// jedyna kondygnacja: nie ma z czym łączyć
		const solo = createProject();
		expect(riserPartnerLevel(solo, solo.levels[0].id)).toBeNull();
	});

	it("odrzuca plik o innej wersji schematu", () => {
		const p = createProject();
		// plik z NOWSZEJ wersji dostaje komunikat, który mówi, co zrobić
		expect(() => parseProject({ ...p, schemaVersion: 99 })).toThrow(/nowsz/i);
		expect(() => parseProject({ ...p, schemaVersion: 99 })).toThrow(/Zaktualizuj/);
		// starszy nieznany numer to uszkodzony plik, nie prośba o aktualizację
		expect(() => parseProject({ ...p, schemaVersion: 0 })).toThrow(/uszkodzony/i);
		expect(parseProject(JSON.parse(JSON.stringify(p))).meta.name).toBe(p.meta.name);
		expect(SCHEMA_VERSION).toBe(5);
	});

	it("plik z niepoprawnymi danymi: komunikat z polem, a nie surowy JSON z Zod", () => {
		const base = JSON.parse(JSON.stringify(createProject()));
		base.levels[0].stairs = [{ id: "s", at: { x: 0, y: 0 }, steps: 200000 }];
		expect(() => parseProject(base)).toThrow(/levels\.0\.stairs\.0\.steps/);
		expect(() => parseProject(base)).not.toThrow(/"code"/);
	});

	it("migruje v4 → v5: kondygnacje dostają pustą listę schodów, wersja się podbija", () => {
		const base = JSON.parse(JSON.stringify(createProject()));
		for (const l of base.levels) delete l.stairs;
		const up = parseProject({ ...base, schemaVersion: 4 });
		expect(up.schemaVersion).toBe(SCHEMA_VERSION);
		expect(up.levels[0].stairs).toEqual([]);
	});

	it("migruje v3 → v4: `rcd: true` staje się jedną wspólną różnicówką RCD1", () => {
		const p = createProject();
		const base = JSON.parse(JSON.stringify(p));
		const v3 = {
			...base,
			schemaVersion: 3,
			circuits: [
				{
					id: "c1",
					name: "GN-1",
					kind: "sockets",
					protection: "B16",
					rcd: true,
					cableMm2: 2.5,
					kW: 0,
					phase: "L1",
					boardId: null,
				},
				{
					id: "c2",
					name: "OŚ-1",
					kind: "lighting",
					protection: "B10",
					rcd: false,
					cableMm2: 1.5,
					kW: 0,
					phase: "L1",
					boardId: null,
				},
			],
		};
		const up = parseProject(v3);
		expect(up.rcds).toHaveLength(1);
		expect(up.rcds[0].name).toBe("RCD1");
		expect(up.rcds[0].rating).toBe(30);
		// obwód, który miał `rcd: true`, wisi na tej różnicówce; drugi nie
		expect(up.circuits[0].rcdId).toBe(up.rcds[0].id);
		expect(up.circuits[1].rcdId).toBeNull();
		// stare pole znika, a numery obwodów są nadane z kolejności
		expect("rcd" in up.circuits[0]).toBe(false);
		expect(up.circuits.map((c) => c.nr)).toEqual([1, 2]);
		// metryka dokumentu wchodzi z domyślnych: puste pola, jednoczesność 1
		expect(up.docInfo.object).toBe("");
		expect(up.docInfo.simultaneity).toBe(1);
	});

	it("plik v3 bez ani jednego obwodu z RCD nie dostaje pustej różnicówki", () => {
		const base = JSON.parse(JSON.stringify(createProject()));
		const up = parseProject({ ...base, schemaVersion: 3, circuits: [] });
		expect(up.rcds).toEqual([]);
	});

	it("migruje plik v1 i v2: obwód dostaje kW=0 i fazę L1, kondygnacja pustą listę wanien", () => {
		const p = createProject();
		const circuit = {
			id: "c1",
			name: "GN-1",
			kind: "sockets",
			protection: "B16",
			rcd: true,
			cableMm2: 2.5,
			boardId: null,
		};
		const v1 = { ...JSON.parse(JSON.stringify(p)), schemaVersion: 1, circuits: [circuit] };
		const migrated = parseProject(v1);
		expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
		expect(migrated.circuits[0].kW).toBe(0);
		expect(migrated.circuits[0].phase).toBe("L1");

		// v2 → v3: `wetFixtures` ma domyślną pustą listę, więc stary plik wchodzi
		// bez przepisywania danych — ale wersja MUSI się podbić, inaczej zapis
		// wróci z numerem, którego bieżący schemat już nie przyjmuje
		const v2 = { ...JSON.parse(JSON.stringify(p)), schemaVersion: 2 };
		const up = parseProject(v2);
		expect(up.schemaVersion).toBe(SCHEMA_VERSION);
		expect(up.levels[0].wetFixtures).toEqual([]);
	});

	it("odrzuca plik uszkodzony, pusty i bez wersji", () => {
		expect(() => parseProject(null)).toThrow(/wersja/i);
		expect(() => parseProject("{niepoprawny json}")).toThrow(/wersja/i);
		expect(() => parseProject({})).toThrow(/wersja/i);
		expect(() => parseProject({ schemaVersion: "1" })).toThrow(/wersja/i);
	});

	it("odrzuca plik z właściwą wersją, ale bez kondygnacji", () => {
		// pusta lista przeszłaby przez `schemaVersion`, a rozwaliła store,
		// który zawsze sięga po `levels[0]`
		const p = createProject();
		expect(() => parseProject({ ...p, levels: [] })).toThrow();
		expect(() => parseProject({ ...p, levels: [{ id: "x", name: "Bez rzędnej" }] })).toThrow();
	});

	it("wczytuje podkład zapisany przed dodaniem pola `kind`", () => {
		// plik z sesji 1: schemat ten sam, podkład bez `kind` i `name`
		const p = createProject();
		const loaded = parseProject({
			...p,
			levels: [
				{
					...p.levels[0],
					underlays: [{ id: "u1", blobKey: "k", origin: { x: 0, y: 0 }, scale: 0.01 }],
				},
			],
		});
		expect(loaded.levels[0].underlays[0].kind).toBe("image");
		expect(loaded.levels[0].underlays[0].name).toBe("");
	});

	it("nie szuka kondygnacji poniżej nieistniejącej", () => {
		expect(levelBelow(createProject(), "nie_ma_takiej")).toBeUndefined();
	});

	it("generuje identyfikatory także bez crypto.randomUUID (dev-serwer po IP)", () => {
		const original = globalThis.crypto;
		Object.defineProperty(globalThis, "crypto", { value: {}, configurable: true });
		try {
			const generated = id("w");
			expect(generated).toMatch(/^w_.{1,8}$/);
			expect(generated).not.toBe(id("w"));
		} finally {
			Object.defineProperty(globalThis, "crypto", { value: original, configurable: true });
		}
	});

	it("puszka trzyma listę mechanizmów od pierwszego dnia", () => {
		const p = createProject();
		const parsed = ProjectSchema.parse({
			...p,
			levels: [
				{
					...p.levels[0],
					boxes: [
						{
							id: "b1",
							anchor: { kind: "free", x: 1, y: 2 },
							mechanisms: [
								{ id: "m1", kind: "socket" },
								{ id: "m2", kind: "socket" },
							],
						},
					],
				},
			],
		});
		expect(parsed.levels[0].boxes[0].mechanisms).toHaveLength(2);
		expect(parsed.levels[0].boxes[0].h).toBe(0.3);
		expect(parsed.levels[0].boxes[0].mechanisms[0].circuitId).toBeNull();
	});
});

describe("geometria", () => {
	const w = createWall({ x: 0, y: 0 }, { x: 4, y: 0 });

	it("liczy długość ściany", () => {
		expect(wallLength(w)).toBe(4);
		expect(wallLength(createWall({ x: 0, y: 0 }, { x: 3, y: 4 }))).toBe(5);
	});

	it("rzutuje punkt na odcinek i przycina do końców", () => {
		expect(projectOnSegment({ x: 2, y: 5 }, w.a, w.b)).toEqual({
			point: { x: 2, y: 0 },
			t: 0.5,
		});
		expect(projectOnSegment({ x: -9, y: 1 }, w.a, w.b).t).toBe(0);
		expect(projectOnSegment({ x: 99, y: 1 }, w.a, w.b).t).toBe(1);
	});

	it("mierzy odległość od ściany, nie od jej prostej", () => {
		expect(distToWall({ x: 2, y: 3 }, w)).toBe(3);
		expect(distToWall({ x: 8, y: 0 }, w)).toBe(4);
	});

	it("dociąga do siatki", () => {
		expect(snapPoint({ x: 1.234, y: -0.06 }, 0.1)).toEqual({ x: 1.2, y: -0.1 });
	});

	it("siatka wyłączona (krok 0) zostawia współrzędne bez zmian", () => {
		expect(snapPoint({ x: 1.234, y: -0.06 }, 0)).toEqual({ x: 1.234, y: -0.06 });
	});

	it("prostuje ścianę do poziomu/pionu tylko przy małej odchyłce", () => {
		expect(orthoSnap({ x: 0, y: 0 }, { x: 5, y: 0.1 })).toEqual({ x: 5, y: 0 });
		expect(orthoSnap({ x: 0, y: 0 }, { x: 0.1, y: 5 })).toEqual({ x: 0, y: 5 });
		expect(orthoSnap({ x: 0, y: 0 }, { x: 5, y: 5 })).toEqual({ x: 5, y: 5 });
	});

	it("na samym progu tolerancji orthoSnap już nie prostuje", () => {
		const tan = Math.tan(0.12);
		// dokładnie na progu — warunek jest ostry, więc punkt zostaje
		expect(orthoSnap({ x: 0, y: 0 }, { x: 1, y: tan })).toEqual({ x: 1, y: tan });
		// tuż pod progiem — prostuje
		expect(orthoSnap({ x: 0, y: 0 }, { x: 1, y: tan - 1e-9 })).toEqual({ x: 1, y: 0 });
		// próg jest parametrem: przy większej tolerancji ten sam punkt się prostuje
		expect(orthoSnap({ x: 0, y: 0 }, { x: 1, y: tan }, 0.3)).toEqual({ x: 1, y: 0 });
	});

	it("orthoSnap nie ruszy punktu tożsamego z początkiem", () => {
		// dx = dy = 0: żaden warunek nie jest spełniony (0 < 0 to fałsz)
		expect(orthoSnap({ x: 2, y: 2 }, { x: 2, y: 2 })).toEqual({ x: 2, y: 2 });
	});

	it("liczy kąt ściany od osi X", () => {
		expect(wallAngle(w)).toBeCloseTo(0, 9);
		expect(wallAngle(createWall({ x: 0, y: 0 }, { x: 0, y: 3 }))).toBeCloseTo(Math.PI / 2, 9);
	});

	it("rzut na odcinek zerowej długości zwraca jego początek", () => {
		expect(projectOnSegment({ x: 5, y: 5 }, { x: 1, y: 1 }, { x: 1, y: 1 })).toEqual({
			point: { x: 1, y: 1 },
			t: 0,
		});
	});
});

describe("magnetyzm", () => {
	// niesymetrycznie: ściany różnej długości i różnych kierunków, żeby remis
	// i kolejność nie chowały się za symetrią
	const walls = [
		createWall({ x: 0, y: 0 }, { x: 4, y: 0 }),
		createWall({ x: 4, y: 0 }, { x: 4, y: 2.5 }),
	];

	it("bez ścian nie ma czego łapać", () => {
		expect(nearestEndpoint({ x: 1, y: 1 }, [], 0.5)).toBeNull();
		expect(nearestWall({ x: 1, y: 1 }, [], 0.5)).toBeNull();
	});

	it("łapie najbliższy narożnik tylko w promieniu", () => {
		expect(nearestEndpoint({ x: 3.9, y: 0.05 }, walls, 0.2)).toEqual({ x: 4, y: 0 });
		expect(nearestEndpoint({ x: 2, y: 1.5 }, walls, 0.2)).toBeNull();
	});

	it("przy remisie odległości wygrywa ostatni z listy", () => {
		// punkt w równej odległości od (0,0) i od (4,0) — kolejność ma być
		// przewidywalna, bo od niej zależy, gdzie skoczy kursor
		expect(nearestEndpoint({ x: 2, y: 0 }, walls, 3)).toEqual({ x: 4, y: 0 });
		const two = [
			createWall({ x: 0, y: 0 }, { x: 1, y: 0 }),
			createWall({ x: 2, y: 0 }, { x: 3, y: 0 }),
		];
		expect(nearestEndpoint({ x: 1.5, y: 0 }, two, 1)).toEqual({ x: 2, y: 0 });
	});

	it("znajduje ścianę najbliższą punktowi, nie pierwszą trafioną", () => {
		expect(nearestWall({ x: 3.5, y: 0.05 }, walls, 0.5)?.id).toBe(walls[0].id);
		expect(nearestWall({ x: 3.9, y: 1.2 }, walls, 0.5)?.id).toBe(walls[1].id);
		expect(nearestWall({ x: 2, y: 5 }, walls, 0.5)).toBeNull();
	});

	it("przy remisie odległości od ścian też wygrywa ostatnia", () => {
		const parallel = [
			createWall({ x: 0, y: 0 }, { x: 4, y: 0 }),
			createWall({ x: 0, y: 2 }, { x: 4, y: 2 }),
		];
		expect(nearestWall({ x: 2, y: 1 }, parallel, 2)?.id).toBe(parallel[1].id);
	});
});
