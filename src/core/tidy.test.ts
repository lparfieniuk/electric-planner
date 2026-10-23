import { describe, expect, it } from "vitest";
import { createBox, createLevel, createMechanism, createWall } from "./project";
import { frameCircuitFixes, frameHeightFixes, switchHeightFixes } from "./tidy";

const level = () => {
	const l = createLevel("Parter", 0);
	l.walls.push(createWall({ x: 0, y: 0 }, { x: 6, y: 0 }, 0.12));
	return l;
};

const at = (x: number, h: number, kind: "switch" | "socket" = "switch") =>
	createBox({ kind: "free", x, y: 1 }, h, [createMechanism(kind)]);

describe("wyrównanie wysokości łączników", () => {
	it("zgłasza tylko łączniki odbiegające od standardu", () => {
		const l = level();
		l.boxes.push(at(1, 1.05), at(2, 1.2), at(3, 1.05));
		const fixes = switchHeightFixes(l, 1.05);
		expect(fixes).toHaveLength(1);
		expect(fixes[0]).toMatchObject({ from: 1.2, to: 1.05 });
	});

	it("łącznik niżej niż 80 cm zostaje — to świadoma decyzja, nie pomyłka", () => {
		const l = level();
		l.boxes.push(at(1, 0.4));
		expect(switchHeightFixes(l, 1.05)).toHaveLength(0);
	});

	it("gniazda nie są ruszane przez regułę łączników", () => {
		const l = level();
		l.boxes.push(at(1, 1.4, "socket"));
		expect(switchHeightFixes(l, 1.05)).toHaveLength(0);
	});
});

describe("wyrównanie ramki", () => {
	it("wyrównuje do wysokości NAJCZĘSTSZEJ w skupisku, nie do średniej", () => {
		const l = level();
		// trzy puszki obok siebie: 1,05 / 1,05 / 1,20 → cel 1,05, nie 1,10
		l.boxes.push(at(1, 1.05), at(1.1, 1.05), at(1.2, 1.2));
		const fixes = frameHeightFixes(l);
		expect(fixes).toHaveLength(1);
		expect(fixes[0].to).toBe(1.05);
	});

	it("łącznik nad gniazdem nie jest ściągany do gniazda", () => {
		// Ten sam punkt na rzucie (łącznik 1,05 m nad gniazdem 0,30 m). Bez progu
		// wysokości „Wyrównaj puszki w ramkach" sadzało łącznik przy podłodze
		// jednym kliknięciem, bez pytania i bez śladu na rzucie.
		const l = level();
		l.boxes.push(at(1, 1.05, "switch"), at(1, 0.3, "socket"));
		expect(frameHeightFixes(l)).toHaveLength(0);
	});

	it("puszki daleko od siebie to nie jedna ramka", () => {
		const l = level();
		l.boxes.push(at(1, 1.05), at(4, 1.2));
		expect(frameHeightFixes(l)).toHaveLength(0);
	});

	it("przy remisie wygrywa niższa — ramka schodzi w dół, a nie w górę", () => {
		const l = level();
		l.boxes.push(at(1, 1.05), at(1.1, 1.2));
		const fixes = frameHeightFixes(l);
		expect(fixes).toHaveLength(1);
		expect(fixes[0]).toMatchObject({ from: 1.2, to: 1.05 });
	});
});

describe("uzupełnienie obwodu w ramce", () => {
	it("mechanizm bez obwodu przejmuje obwód sąsiada tego samego rodzaju", () => {
		const l = level();
		const withCircuit = createMechanism("socket");
		withCircuit.circuitId = "c1";
		const orphan = createMechanism("socket");
		l.boxes.push(createBox({ kind: "free", x: 1, y: 1 }, 0.3, [withCircuit, orphan]));

		const fixes = frameCircuitFixes(l);
		expect(fixes).toHaveLength(1);
		expect(fixes[0].circuitId).toBe("c1");
	});

	it("łącznik nie przejmuje obwodu gniazda — inny rodzaj, inny obwód", () => {
		const l = level();
		const socket = createMechanism("socket");
		socket.circuitId = "c1";
		const sw = createMechanism("switch");
		l.boxes.push(createBox({ kind: "free", x: 1, y: 1 }, 1.05, [socket, sw]));
		expect(frameCircuitFixes(l)).toHaveLength(0);
	});
});
