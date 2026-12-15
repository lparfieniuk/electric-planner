import { describe, expect, it } from "vitest";
import { auditLevel } from "./audit";
import { createDemoProject } from "./demo";
import { parseProject } from "./project";
import { detectRooms } from "./rooms";
import { routeLevel } from "./routing";

describe("przykładowy projekt", () => {
	const project = createDemoProject();
	const level = project.levels[0];

	it("przechodzi walidację schematu — to ma być prawdziwy plik, nie atrapa", () => {
		expect(() => parseProject(JSON.parse(JSON.stringify(project)))).not.toThrow();
	});

	it("ma dwie kondygnacje, a pion łączy piętro z rozdzielnicą na parterze", () => {
		expect(project.levels.map((l) => l.name)).toEqual(["Parter", "Piętro"]);
		const [ground, upper] = project.levels;
		expect(upper.elevation).toBeGreaterThan(ground.elevation + ground.height);
		expect(project.boards.map((b) => b.levelId)).toEqual([ground.id]);
		expect(
			project.risers.some((r) => r.levelIds.includes(ground.id) && r.levelIds.includes(upper.id)),
		).toBe(true);
	});

	it("piętro: korytarz, sypialnia i gabinet, każde z etykietą", () => {
		const upper = project.levels[1];
		expect(detectRooms(upper.walls)).toHaveLength(3);
		expect(upper.labels.map((l) => l.text).sort()).toEqual(["GABINET", "KORYTARZ", "SYPIALNIA"]);
	});

	it("piętro trasuje się przez pion do rozdzielnicy na parterze", () => {
		const routed = routeLevel(project, project.levels[1].id);
		expect(routed).not.toBeNull();
		expect(routed?.segs.length).toBeGreaterThan(10);
	});

	it("żadna kondygnacja nie zgłasza błędu ani ostrzeżenia, osprzęt wisi od środka", () => {
		for (const l of project.levels) {
			const findings = auditLevel(project, l.id);
			expect(findings.filter((f) => f.severity !== "info")).toEqual([]);
			// strona ściany to jeden znak — przykład miał kiedyś pół osprzętu na elewacji
			expect(findings.filter((f) => f.rule === "puszka po zewnętrznej stronie muru")).toEqual([]);
		}
	});

	it("obrys się domyka: dwa pomieszczenia, każde z własną etykietą", () => {
		// kuchnia jest otwarta na pokój — to jedno pomieszczenie, nie dwa
		const rooms = detectRooms(level.walls);
		expect(rooms).toHaveLength(2);
		expect(level.labels).toHaveLength(2);
	});

	it("trasuje się w całości — jest rozdzielnica i są ściany", () => {
		const routed = routeLevel(project, level.id);
		expect(routed).not.toBeNull();
		expect(routed?.segs.length).toBeGreaterThan(10);
	});

	it("audyt nie zgłasza ani błędu, ani ostrzeżenia", () => {
		// przykład, który zapala audyt na czerwono, uczyłby złych nawyków;
		// uwagi „info" zostają celowo — pokazują, co audyt potrafi doradzić
		const findings = auditLevel(project, level.id);
		expect(findings.filter((f) => f.severity === "err")).toEqual([]);
		expect(findings.filter((f) => f.severity === "warn")).toEqual([]);
	});

	it("łazienka ma wannę, a gniazdo stoi poza strefą 2", () => {
		expect(level.wetFixtures).toHaveLength(1);
		const zoneFindings = auditLevel(project, level.id).filter((f) =>
			/w strefie|strefa bez RCD/.test(f.rule),
		);
		expect(zoneFindings).toEqual([]);
	});

	it("każdy mechanizm ma obwód — inaczej nie wchodzi do metrażu ani do ΔU", () => {
		const orphans = project.levels
			.flatMap((l) => l.boxes)
			.flatMap((b) => b.mechanisms)
			.filter((m) => !m.circuitId && m.kind !== "data");
		expect(orphans).toEqual([]);
	});
});
