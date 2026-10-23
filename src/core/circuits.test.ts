import { describe, expect, it } from "vitest";
import {
	AMPACITY,
	balancePhases,
	boardTotals,
	circHints,
	circuitIssues,
	circuitLightPoints,
	circuitSockets,
	createCircuit,
	createCtrlGroup,
	mcbAmps,
	nextCircuitName,
	retuneCircuitKind,
	voltDrop,
} from "./circuits";
import type { Box, Circuit, Luminaire, Project } from "./model";
import { createBox, createLevel, createMechanism, createProject } from "./project";

const projectWith = (
	boxes: Box[],
	luminaires: Luminaire[] = [],
	circuits: Circuit[] = [],
): Project => {
	const p = createProject();
	p.levels[0].boxes.push(...boxes);
	p.levels[0].luminaires.push(...luminaires);
	p.circuits.push(...circuits);
	return p;
};

describe("nazewnictwo obwodów", () => {
	it("numeruje obwody w obrębie rodzaju, nie globalnie", () => {
		const sockets = createCircuit("sockets", []);
		const lighting = createCircuit("lighting", [sockets]);
		expect(sockets.name).toBe("GN-1");
		expect(lighting.name).toBe("OŚ-1");
		expect(nextCircuitName("sockets", [sockets, lighting])).toBe("GN-2");
	});

	it("numer czyta się z opisowej nazwy, więc nazwa się nie powtarza", () => {
		const gn1 = createCircuit("sockets", []);
		gn1.name = "GN-1 pokoje";
		expect(nextCircuitName("sockets", [gn1])).toBe("GN-2");
	});

	it("nazwa zajęta ręcznie jest omijana", () => {
		const a = createCircuit("sockets", []);
		const b = createCircuit("sockets", [a]);
		b.name = "GN-3";
		a.name = "kuchnia";
		// numer z „GN-3" daje 4, ale gdyby dał 3 — nazwa i tak musi być wolna
		expect(nextCircuitName("sockets", [a, b])).toBe("GN-4");
	});

	it("zmiana rodzaju podmienia domyślne zabezpieczenie i przekrój", () => {
		const gn = createCircuit("sockets", []);
		expect(retuneCircuitKind(gn, "lighting")).toEqual({
			kind: "lighting",
			protection: "B10",
			cableMm2: 1.5,
		});
	});

	it("ręcznie wpisane zabezpieczenie zostaje przy zmianie rodzaju", () => {
		const gn = createCircuit("sockets", []);
		gn.protection = "B25";
		expect(retuneCircuitKind(gn, "lighting")).toEqual({ kind: "lighting", cableMm2: 1.5 });
	});

	it("po dziurze w sekwencji numeracja rośnie dalej", () => {
		const a = createCircuit("sockets", []);
		a.name = "GN-1";
		const b = createCircuit("sockets", [a]);
		b.name = "GN-3";
		expect(nextCircuitName("sockets", [a, b])).toBe("GN-4");
	});

	it("grupy sterowania dostają G1, G2…", () => {
		const g1 = createCtrlGroup([]);
		expect(g1.name).toBe("G1");
		expect(createCtrlGroup([g1]).name).toBe("G2");
	});
});

describe("domyślne parametry wg rodzaju", () => {
	it("oświetlenie: B10 i 1,5 mm², gniazda: B16 i 2,5 mm²", () => {
		expect(createCircuit("lighting", []).protection).toBe("B10");
		expect(createCircuit("lighting", []).cableMm2).toBe(1.5);
		expect(createCircuit("sockets", []).protection).toBe("B16");
		expect(createCircuit("sockets", []).cableMm2).toBe(2.5);
	});
});

describe("liczenie punktów obwodu", () => {
	it("gniazdo podwójne liczy się jako dwa", () => {
		const c = createCircuit("sockets", []);
		const m1 = createMechanism("socket");
		m1.circuitId = c.id;
		const m2 = createMechanism("socket");
		m2.circuitId = c.id;
		m2.variant = "double";
		const p = projectWith([createBox({ kind: "free", x: 0, y: 0 }, 0.3, [m1, m2])]);
		expect(circuitSockets(p, c.id)).toBe(3);
	});

	it("liczy mechanizmy ze wszystkich kondygnacji", () => {
		const c = createCircuit("sockets", []);
		const m = createMechanism("socket");
		m.circuitId = c.id;
		const p = projectWith([createBox({ kind: "free", x: 0, y: 0 }, 0.3, [m])]);
		p.levels.push(createLevel("Piętro", 2.9));
		p.levels[1].boxes.push(createBox({ kind: "free", x: 1, y: 1 }, 0.3, [m]));
		expect(circuitSockets(p, c.id)).toBe(2);
	});

	it("punkty świetlne to oprawy i wypusty, nie łączniki", () => {
		const c = createCircuit("lighting", []);
		const wypust = createMechanism("light");
		wypust.circuitId = c.id;
		const lacznik = createMechanism("switch");
		lacznik.circuitId = c.id;
		const lum: Luminaire = {
			id: "lum1",
			at: { x: 0, y: 0 },
			h: null,
			kind: "ceiling",
			ctrlGroupId: null,
			circuitId: c.id,
			label: "",
		};
		const p = projectWith([createBox({ kind: "free", x: 0, y: 0 }, 0.3, [wypust, lacznik])], [lum]);
		expect(circuitLightPoints(p, c.id)).toBe(2);
	});
});

describe("reguły walidacji z docs/NORMY.md", () => {
	it("obwód gniazd bez RCD jest niezgodny", () => {
		const c = createCircuit("sockets", []);
		c.rcdId = null;
		const issues = circuitIssues(projectWith([], [], [c]));
		expect(issues.some((i) => i.circuitId === c.id && i.message.includes("różnicowoprąd"))).toBe(
			true,
		);
	});

	it("obwód oświetleniowy bez RCD jest dopuszczalny", () => {
		const c = createCircuit("lighting", []);
		c.rcdId = null;
		expect(circuitIssues(projectWith([], [], [c]))).toHaveLength(0);
	});

	it("11 gniazd przekracza limit 10", () => {
		const c = createCircuit("sockets", []);
		const mechs = Array.from({ length: 11 }, () => {
			const m = createMechanism("socket");
			m.circuitId = c.id;
			return m;
		});
		const issues = circuitIssues(
			projectWith([createBox({ kind: "free", x: 0, y: 0 }, 0.3, mechs)], [], [c]),
		);
		expect(issues.filter((i) => i.message.includes("limit 10"))).toHaveLength(1);
	});

	it("10 gniazd pojedynczych mieści się w limicie", () => {
		const c = createCircuit("sockets", []);
		c.rcdId = "rcd-1"; // brak RCD to osobna reguła, tu badamy sam limit
		const mechs = Array.from({ length: 10 }, () => {
			const m = createMechanism("socket");
			m.circuitId = c.id;
			return m;
		});
		expect(
			circuitIssues(projectWith([createBox({ kind: "free", x: 0, y: 0 }, 0.3, mechs)], [], [c])),
		).toHaveLength(0);
	});
});

describe("spadek napięcia i obciążalność", () => {
	const circuit = (over: Partial<Circuit> = {}): Circuit => ({
		...createCircuit("sockets", []),
		kW: 3.5,
		...over,
	});

	it("ΔU 230 V liczone dokładnie: I = P/(U·cosφ), ΔU = 2·L·I·ρ/S", () => {
		const vd = voltDrop(circuit({ cableMm2: 2.5 }), 25)!;
		expect(vd.I).toBeCloseTo(16.0183, 4);
		expect(vd.pct).toBeCloseTo(2.4873, 4);
		expect(vd.lim).toBe(5);
	});

	it("ΔU 400 V ma √3 w liczniku i w mianowniku prądu, limit oświetlenia to 3%", () => {
		const vd = voltDrop(circuit({ cableMm2: 4, kW: 7, phase: "3f" }), 30)!;
		expect(vd.I).toBeCloseTo(10.6354, 4);
		expect(vd.pct).toBeCloseTo(0.6168, 4);
		expect(voltDrop(circuit({ kind: "lighting", cableMm2: 1.5, kW: 0.1 }), 20)?.lim).toBe(3);
	});

	it("bez mocy nie ma ΔU — zero jest brakiem danych, nie wynikiem", () => {
		expect(voltDrop(circuit({ kW: 0 }), 25)).toBeNull();
		expect(voltDrop(circuit(), 0)).toBeNull();
	});

	it("mcbAmps czyta prąd z zapisu zabezpieczenia", () => {
		expect(mcbAmps("B16")).toBe(16);
		expect(mcbAmps("C16/3")).toBe(16);
		expect(mcbAmps("")).toBe(0);
	});

	it("zabezpieczenie ponad obciążalność przewodu: błąd w audycie i w podpowiedziach", () => {
		const c = { ...createCircuit("sockets", []), protection: "B25", cableMm2: 1.5 };
		expect(AMPACITY[1.5]).toBe(15.5);
		const p = projectWith([], [], [c]);
		expect(circuitIssues(p).some((i) => /wytrzyma ok\. 15\.5 A/.test(i.message))).toBe(true);
		expect(circHints(c, 10, 4).some((h) => h.level === "err")).toBe(true);
	});

	it("ΔU ponad limit podpowiada konkretny grubszy przekrój", () => {
		// 5 kW na 1,5 mm² i 40 m: 9,48% przy limicie 5% — 4 mm² zbija do 3,55%
		const c = { ...createCircuit("sockets", []), kW: 5, cableMm2: 1.5, protection: "B10" };
		const hint = circHints(c, 40, 6).find((h) => h.text.startsWith("ΔU"));
		expect(voltDrop(c, 40)?.pct).toBeCloseTo(9.4755, 4);
		expect(hint?.text).toMatch(/przekrój 4 mm² zbija do 3\.55%/);
	});

	it("obwód bez punktów i obwód bez uwag mówią to wprost", () => {
		const c = { ...createCircuit("lighting", []), kW: 0.1 };
		expect(circHints(c, 12, 0)[0].text).toMatch(/osierocony/);
		expect(circHints(c, 12, 8)).toEqual([{ level: "ok", text: "bez uwag" }]);
	});
});

describe("bilans faz", () => {
	const circ = (id: string, kW: number, phase: Circuit["phase"]): Circuit => ({
		id,
		name: id,
		kind: "sockets",
		protection: "B16",
		nr: 1,
		rcdId: "rcd-1",
		cableMm2: 2.5,
		kW,
		phase,
		boardId: null,
	});

	it("obwód 3-fazowy dokłada kW/3 do każdej fazy, 1-fazowy całość do swojej", () => {
		const t = boardTotals([circ("a", 6, "3f"), circ("b", 2, "L1")]);
		expect(t.sum).toBe(8);
		expect(t.n1).toBe(1);
		expect(t.n3).toBe(1);
		expect(t.load).toEqual({ L1: 4, L2: 2, L3: 2 });
		// symetria = najmniej obciążona faza ÷ średnia (8/3); wzór ZGADNIĘTY, 🟡
		expect(t.sym).toBeCloseTo(2 / (8 / 3), 9);
	});

	it("pusta rozdzielnica ma symetrię 1, nie dzielenie przez zero", () => {
		const t = boardTotals([]);
		expect(t.sym).toBe(1);
		expect(t.load).toEqual({ L1: 0, L2: 0, L3: 0 });
	});

	it("LPT: największe obwody idą pierwsze, każdy na najlżej obciążoną fazę", () => {
		const circuits = [circ("a", 1, "L1"), circ("b", 3, "L1"), circ("c", 2, "L1")];
		const plan = balancePhases(circuits);
		// 3 kW → L1, 2 kW → L2, 1 kW → L3; kolejność wejścia nie ma znaczenia
		expect(plan.get("b")).toBe("L1");
		expect(plan.get("c")).toBe("L2");
		expect(plan.get("a")).toBe("L3");

		const after = boardTotals(circuits.map((c) => ({ ...c, phase: plan.get(c.id) ?? c.phase })));
		expect(after.load).toEqual({ L1: 3, L2: 2, L3: 1 });
		// przed rozłożeniem wszystko wisiało na L1 — symetria była zerowa
		expect(boardTotals(circuits).sym).toBe(0);
		expect(after.sym).toBeCloseTo(0.5, 9);
	});

	it("obwód 3-fazowy nie bierze udziału w rozkładzie, ale obciąża fazy przed nim", () => {
		const circuits = [circ("trzy", 3, "3f"), circ("x", 1, "L2"), circ("y", 1, "L2")];
		const plan = balancePhases(circuits);
		expect(plan.has("trzy")).toBe(false);
		// każda faza ma już po 1 kW z obwodu 3-fazowego, więc dwa jednofazowe
		// trafiają na dwie RÓŻNE fazy
		expect(new Set([plan.get("x"), plan.get("y")]).size).toBe(2);
	});
});
