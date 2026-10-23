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
		const orphans = level.boxes
			.flatMap((b) => b.mechanisms)
			.filter((m) => !m.circuitId && m.kind !== "data");
		expect(orphans).toEqual([]);
	});
});
