import { describe, expect, it } from "vitest";
import { anchorOnWall, boxPoint } from "./boxes";
import { Settings } from "./model";
import {
	fixturePoints3d,
	heightGuides,
	levelBounds,
	openingParts,
	pickToAnchor,
	wallFacePose,
	wallSolids,
} from "./model3d";
import { createBox, createLevel, createMechanism, createOpening, createWall } from "./project";

/** Pokój 4×3, ściany 20 cm, wysokość domyślna. */
const room = () => {
	const level = createLevel("Parter", 0);
	level.walls.push(
		createWall({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.2),
		createWall({ x: 4, y: 0 }, { x: 4, y: 3 }, 0.2),
		createWall({ x: 4, y: 3 }, { x: 0, y: 3 }, 0.2),
		createWall({ x: 0, y: 3 }, { x: 0, y: 0 }, 0.2),
	);
	return level;
};

describe("bryły ścian", () => {
	it("ściana wzdłuż osi X ma środek w połowie i zerowy obrót", () => {
		const level = room();
		const [south] = wallSolids(level);
		// 4 m po osi plus pół grubości sąsiada na każdym końcu — wykończenie
		// narożnika (`wallJoinExtensions`). Środek zostaje w połowie, bo dokładka
		// jest symetryczna.
		expect(south.size.length).toBeCloseTo(4.2, 9);
		expect(south.size.thickness).toBe(0.2);
		expect(south.center.x).toBeCloseTo(2, 9);
		expect(south.center.z).toBeCloseTo(0, 9);
		expect(south.rotationY).toBeCloseTo(0, 9);
	});

	it("ściana wzdłuż osi Y rzutu jest obrócona o ćwierć obrotu", () => {
		const level = room();
		const east = wallSolids(level)[1];
		// oś Z sceny biegnie tam, gdzie Y rzutu, więc obrót jest ujemny
		expect(Math.abs(east.rotationY)).toBeCloseTo(Math.PI / 2, 9);
		expect(east.center.x).toBeCloseTo(4, 9);
		expect(east.center.z).toBeCloseTo(1.5, 9);
	});
});

describe("otwory dzielą ścianę na kawałki", () => {
	const forWall = (level: ReturnType<typeof room>, wallId: string) =>
		wallSolids(level).filter((s) => s.wallId === wallId);

	it("drzwi zostawiają dwa filarki i nadproże, bez podokiennika", () => {
		const level = room();
		const wall = level.walls[0];
		level.openings.push(createOpening(wall.id, "door", 1, 0.9));
		const parts = forWall(level, wall.id);
		expect(parts.map((p) => p.part).sort()).toEqual(["lintel", "pier", "pier"]);
		// filarki: −0,1…1 i 1,9…4,1 — po 10 cm dokładki na narożnik z każdej strony
		const piers = parts.filter((p) => p.part === "pier").map((p) => p.size.length);
		piers.sort((a, b) => a - b);
		expect(piers[0]).toBeCloseTo(1.1, 9);
		expect(piers[1]).toBeCloseTo(2.2, 9);
		// nadproże siedzi NAD otworem i sięga stropu
		const lintel = parts.find((p) => p.part === "lintel");
		expect(lintel?.size.height).toBeCloseTo(level.height - level.openings[0].height, 9);
	});

	it("okno dokłada podokiennik pod otworem", () => {
		const level = room();
		const wall = level.walls[0];
		level.openings.push(createOpening(wall.id, "window", 1, 1.2));
		const parts = forWall(level, wall.id);
		const sill = parts.find((p) => p.part === "sill");
		expect(sill).toBeDefined();
		expect(sill?.size.height).toBeCloseTo(level.openings[0].sill, 9);
		// suma wysokości podokiennika, otworu i nadproża to wysokość kondygnacji
		const lintel = parts.find((p) => p.part === "lintel");
		const total = (sill?.size.height ?? 0) + level.openings[0].height + (lintel?.size.height ?? 0);
		expect(total).toBeCloseTo(level.height, 9);
	});

	it("otwór wystający poza ścianę jest przycięty, nie robi dziury w powietrzu", () => {
		const level = room();
		const wall = level.walls[0];
		// szerokość 6 m na ścianie 4 m, wysokość ponad kondygnację
		level.openings.push(createOpening(wall.id, "passage", 1, 6));
		level.openings[0].height = 5;
		const parts = forWall(level, wall.id);
		// otwór zjada ścianę na całą wysokość, zostaje filarek −0,1…1 i sama
		// dokładka narożnika za otworem — narożnik ma być wykończony także wtedy,
		// gdy przejście sięga końca ściany
		expect(parts.map((p) => p.size.length.toFixed(2))).toEqual(["1.10", "0.10"]);
	});

	it("ściana bez otworów to jeden kawałek na pełną wysokość", () => {
		const level = room();
		const parts = forWall(level, level.walls[0].id);
		expect(parts).toHaveLength(1);
		expect(parts[0].part).toBe("full");
		expect(parts[0].size.height).toBeCloseTo(level.height, 9);
	});

	it("otwór na skasowanej ścianie niczego nie psuje", () => {
		const level = room();
		level.openings.push(createOpening("nie-ma-takiej", "door", 1, 0.9));
		expect(wallSolids(level).every((p) => p.part === "full")).toBe(true);
	});
});

describe("osprzęt w przestrzeni", () => {
	it("puszka siedzi na licu ściany, na swojej wysokości", () => {
		const level = room();
		const wall = level.walls[0];
		const box = createBox(anchorOnWall(wall, { x: 2, y: -0.5 }), 0.3, [createMechanism("socket")]);
		level.boxes.push(box);
		const [f] = fixturePoints3d(level);
		expect(f.at.y).toBeCloseTo(0.3, 9);
		// pozycja na rzucie musi zgadzać się z 2D — inaczej widoki pokazują co innego.
		// Różnica to wyłącznie FACE_OFFSET (1 cm), żeby symbol nie tonął w murze.
		const flat = boxPoint(box, level.walls);
		expect(Math.abs(f.at.x - (flat?.x ?? Number.NaN))).toBeLessThanOrEqual(0.011);
		expect(Math.abs(f.at.z - (flat?.y ?? Number.NaN))).toBeLessThanOrEqual(0.011);
	});

	it("oprawa bez wysokości wisi pod stropem", () => {
		const level = room();
		level.luminaires.push({
			id: "l1",
			at: { x: 2, y: 1.5 },
			h: null,
			kind: "ceiling",
			ctrlGroupId: null,
			circuitId: null,
			label: "",
		});
		const [f] = fixturePoints3d(level);
		expect(f.at.y).toBeCloseTo(level.height, 9);
		expect(f.normal).toEqual({ x: 0, y: -1, z: 0 });
	});
});

describe("klik w ścianę w 3D → kotwica osprzętu", () => {
	it("wraca dokładnie tam, skąd wyszedł", () => {
		// to jest warunek, na którym stoi cały widok 3D: pozycja liczona z kotwicy
		// i kotwica liczona z pozycji muszą się zgadzać, inaczej postawiony punkt
		// „ucieka" po pierwszym przerysowaniu
		const level = room();
		const wall = level.walls[0];
		const box = createBox(anchorOnWall(wall, { x: 1.4, y: -0.5 }), 1.05, [
			createMechanism("switch"),
		]);
		level.boxes.push(box);
		const [f] = fixturePoints3d(level);
		const back = pickToAnchor(f.at, wall, level);
		expect(back).not.toBeNull();
		if (!back || box.anchor.kind !== "wall") return;
		expect(back.anchor.off).toBeCloseTo(box.anchor.off, 6);
		expect(back.anchor.side).toBe(box.anchor.side);
		expect(back.h).toBeCloseTo(1.05, 6);
	});

	it("wysokość spoza kondygnacji jest przycinana do niej", () => {
		const level = room();
		const wall = level.walls[0];
		expect(pickToAnchor({ x: 2, y: 99, z: -0.1 }, wall, level)?.h).toBe(level.height);
		expect(pickToAnchor({ x: 2, y: -5, z: -0.1 }, wall, level)?.h).toBe(0);
	});
});

describe("obrys kondygnacji", () => {
	it("liczy środek i rozpiętość ze ścian", () => {
		const b = levelBounds(room());
		expect(b.center).toEqual({ x: 2, y: 1.5 });
		expect(b.span).toBe(4);
	});

	it("pusta kondygnacja dostaje scenę, a nie punkt", () => {
		expect(levelBounds(createLevel("Puste", 0)).span).toBeGreaterThan(0);
	});
});

describe("elementy budowlane otworów", () => {
	it("drzwi mają ościeżnicę i skrzydło uchylone prostopadle do ściany", () => {
		const level = room();
		const wall = level.walls[0]; // wzdłuż osi X, więc obrót bryły ≈ 0
		level.openings.push(createOpening(wall.id, "door", 1, 0.9));
		const parts = openingParts(level);
		expect(parts.filter((p) => p.role === "frame")).toHaveLength(3); // dwa boki + nadproże
		const leaf = parts.find((p) => p.role === "leaf");
		expect(leaf).toBeDefined();
		// skrzydło stoi PROSTOPADLE do ściany — o ćwierć obrotu więcej
		expect(Math.abs((leaf?.rotationY ?? 0) - Math.PI / 2)).toBeLessThan(1e-6);
		// i nie wisi w powietrzu: dolna krawędź przy posadzce
		expect((leaf?.center.y ?? 0) - (leaf?.size.height ?? 0) / 2).toBeLessThan(0.05);
	});

	it("okno ma szybę w otworze i parapet pod nim", () => {
		const level = room();
		const wall = level.walls[0];
		level.openings.push(createOpening(wall.id, "window", 1, 1.2));
		const parts = openingParts(level);
		const glass = parts.find((p) => p.role === "glass");
		const sill = parts.find((p) => p.role === "sill");
		expect(glass).toBeDefined();
		expect(sill).toBeDefined();
		// szyba mieści się w otworze, nie wystaje poza ościeżnicę
		expect(glass?.size.length).toBeLessThan(level.openings[0].width);
		// parapet siedzi POD szybą i wystaje poza lico ściany
		expect(sill?.center.y ?? 1).toBeLessThan(glass?.center.y ?? 0);
		expect(sill?.size.thickness ?? 0).toBeGreaterThan(wall.thickness);
	});

	it("przejście bez drzwi nie dostaje ani ościeżnicy, ani skrzydła", () => {
		const level = room();
		level.openings.push(createOpening(level.walls[0].id, "passage", 1, 1));
		expect(openingParts(level)).toHaveLength(0);
	});

	it("otwór na skasowanej ścianie nie produkuje elementów", () => {
		const level = room();
		level.openings.push(createOpening("nie-ma-takiej", "window", 1, 1.2));
		expect(openingParts(level)).toHaveLength(0);
	});
});

describe("podgląd pod kursorem stoi tam, gdzie stanie puszka", () => {
	it("duch z kliknięcia i postawiona puszka mają tę samą pozycję", () => {
		const level = room();
		const wall = level.walls[0];
		// punkt trafiony w lico południowej ściany od strony pokoju
		const hit = pickToAnchor({ x: 1.5, y: 1.05, z: 0.1 }, wall, level);
		if (!hit) throw new Error("brak trafienia");

		const ghost = wallFacePose(wall, hit.anchor.off, hit.anchor.side, hit.h);
		const box = createBox(hit.anchor, hit.h, [createMechanism("switch")]);
		level.boxes.push(box);
		const placed = fixturePoints3d(level).find((f) => f.id === box.id);

		expect(placed?.at).toEqual(ghost.at);
		expect(placed?.normal).toEqual(ghost.normal);
	});

	it("prowadnice biegną przez całą ścianę na wysokościach z ustawień", () => {
		const level = room();
		const heights = Settings.parse({}).heights;
		const guides = heightGuides(level.walls[0], 1, heights);

		expect(guides.map((g) => g.h)).toEqual([0.3, 1.05, 1.4]);
		expect(guides[0].length).toBeCloseTo(4, 9);
		// lico od strony pokoju: pół grubości plus odsunięcie symbolu
		expect(guides[0].center).toEqual({ x: 2, y: 0.3, z: 0.11 });
		expect(guides[0].rotationY).toBeCloseTo(0, 9);
		expect(guides[1].label).toBe("Łącznik 1,05 m");
	});

	it("dwa rodzaje na tej samej wysokości dają jedną prowadnicę", () => {
		const level = room();
		const heights = Settings.parse({}).heights;
		const guides = heightGuides(level.walls[0], 1, { ...heights, socket400: 1.05 });
		expect(guides.map((g) => g.h)).toEqual([0.3, 1.05]);
	});
});

describe("obwody na punktach 3D", () => {
	it("ramka na dwóch obwodach zwraca oba, bez powtórzeń", () => {
		const level = room();
		const wall = level.walls[0];
		const gniazdo = createMechanism("socket");
		const drugie = createMechanism("socket");
		const lacznik = createMechanism("switch");
		gniazdo.circuitId = "c-gn";
		drugie.circuitId = "c-gn";
		lacznik.circuitId = "c-os";
		const box = createBox(anchorOnWall(wall, { x: 2, y: 0 }), 0.3, [gniazdo, drugie, lacznik]);
		level.boxes.push(box);

		const f = fixturePoints3d(level).find((x) => x.id === box.id);
		expect(f?.circuitIds).toEqual(["c-gn", "c-os"]);
	});

	it("aparat bez obwodu nie wnosi pustego wpisu", () => {
		const level = room();
		const box = createBox(anchorOnWall(level.walls[0], { x: 2, y: 0 }), 0.3, [
			createMechanism("socket"),
		]);
		level.boxes.push(box);
		expect(fixturePoints3d(level).find((x) => x.id === box.id)?.circuitIds).toEqual([]);
	});
});
