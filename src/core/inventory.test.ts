import { describe, expect, it } from "vitest";
import {
	boardCsv,
	cableTotals,
	materialList,
	mechanismCounts,
	orderMeters,
	toCsv,
} from "./inventory";
import { createBox, createMechanism, createProject } from "./project";

describe("zestawienie materiału", () => {
	it("liczy mechanizmy wg rodzaju i wariantu", () => {
		const p = createProject();
		p.levels[0].boxes.push(
			createBox({ kind: "free", x: 0, y: 0 }, 0.3, [
				createMechanism("socket"),
				createMechanism("socket"),
			]),
		);
		const double = createMechanism("socket");
		double.variant = "double";
		const lan = createMechanism("data");
		p.levels[0].boxes.push(createBox({ kind: "free", x: 1, y: 1 }, 0.3, [double, lan]));

		const counts = mechanismCounts(p);
		expect(counts.get("Gniazdo 230 V")).toBe(2);
		expect(counts.get("Gniazdo 230 V (double)")).toBe(1);
		expect(counts.get("LAN")).toBe(1);
	});

	it("CSV ma średniki, BOM i wiersze nagłówka", () => {
		const p = createProject();
		p.levels[0].boxes.push(
			createBox({ kind: "free", x: 0, y: 0 }, 0.3, [createMechanism("socket")]),
		);
		const csv = toCsv(materialList(p));
		expect(csv.charCodeAt(0)).toBe(0xfeff);
		const lines = csv.trim().split("\r\n");
		expect(lines[0]).toBe("Grupa;Nazwa;Sztuk;Metry z tras;Do zamówienia [m]");
		expect(lines.some((l) => l.startsWith("Osprzęt;"))).toBe(true);
	});

	it("metry w zestawieniu mają przecinek, jak reszta liczb w pliku", () => {
		// ten sam plik pisze niżej „1,15×"; „49.2" polski Excel czyta jako tekst
		const rows = [{ group: "Kable", name: "3×2.5", meters: 49.2, order: 100 }];
		const line =
			toCsv(rows)
				.split("\r\n")
				.find((l) => l.startsWith("Kable;")) ?? "";
		expect(line).toContain(";49,2;");
		expect(line).not.toContain("49.2");
	});

	it("bez rozdzielnicy zestawienie nadal działa — brak sekcji kabli", () => {
		const p = createProject();
		p.levels[0].boxes.push(
			createBox({ kind: "free", x: 0, y: 0 }, 0.3, [createMechanism("socket")]),
		);
		const rows = materialList(p);
		expect(rows.filter((r) => r.group === "Kable")).toHaveLength(0);
		expect(cableTotals(p).size).toBe(0);
	});
});

describe("CSV rozdzielnicy", () => {
	const project = () => {
		const p = createProject();
		p.circuits.push(
			{
				id: "c1",
				name: "GN-1",
				kind: "sockets",
				protection: "B16",
				nr: 1,
				rcdId: "rcd-1",
				cableMm2: 2.5,
				kW: 3,
				phase: "L1",
				boardId: null,
			},
			{
				id: "c2",
				name: "OŚ-1",
				kind: "lighting",
				protection: "B10",
				nr: 1,
				rcdId: null,
				cableMm2: 1.5,
				kW: 0,
				phase: "L2",
				boardId: null,
			},
		);
		return p;
	};

	it("wiersz na obwód, przecinek dziesiętny i ΔU tylko tam, gdzie da się policzyć", () => {
		const csv = boardCsv(project(), new Map([["c1", { total: 60, worst: 25 }]]));
		const lines = csv.split("\r\n");
		expect(lines[0]).toContain("Delta U [%]");
		// kolumna 0 to numer obwodu; nazwa jest druga
		const gn = lines.find((l) => l.includes(";GN-1;"))?.split(";") ?? [];
		expect(gn[3]).toBe("3,00"); // polski Excel czyta przecinek, nie kropkę
		expect(gn[9]).toBe("25,0"); // droga do najdalszego punktu, nie 60 m sumy
		expect(gn[10]).not.toBe(""); // ΔU policzone
		// obwód bez mocy i bez trasy: kolumna ΔU pusta, zamiast liczby z wypełniacza
		const os = lines.find((l) => l.includes(";OŚ-1;"))?.split(";") ?? [];
		expect(os[9]).toBe("0,0");
		expect(os[10]).toBe("");
	});

	it("nagłówek ma tyle kolumn, co wiersz obwodu", () => {
		// Znaleziona w teście przeglądarkowym 2026-09-01: nagłówek miał 11 nazw
		// na 12 wartości w wierszu, więc w arkuszu wykonawcy przekrój siedział
		// pod „Metrami", a metry pod „Do najdalszego". Plik wyglądał poprawnie.
		const csv = boardCsv(project(), new Map([["c1", { total: 60, worst: 25 }]]));
		const lines = csv.split("\r\n");
		const head = lines[0].split(";");
		for (const l of lines.filter((x) => /^\d/.test(x))) {
			expect(l.split(";")).toHaveLength(head.length);
		}
		// i nazwy trafiają tam, gdzie obiecuje nagłówek
		const gn = lines.find((l) => l.includes(";GN-1;"))?.split(";") ?? [];
		expect(head[gn.indexOf("GN-1")]).toBe("Nazwa");
		expect(head[gn.indexOf("gniazda")]).toBe("Rodzaj");
		expect(head[gn.indexOf("B16")]).toBe("Zabezpieczenie");
	});

	it("średnik w treści ostrzeżenia jest w cudzysłowie, nie rozbija wiersza", () => {
		// tekst ma w środku średnik; bez cudzysłowu arkusz urywał ostrzeżenie
		// w połowie zdania i przenosił resztę do kolejnej komórki
		const csv = boardCsv(project(), new Map());
		const uwaga = csv.split("\r\n").find((l) => l.includes("niepotwierdzony")) ?? "";
		expect(uwaga).toBe(
			';UWAGA;"wzór symetrii niepotwierdzony w źródle; wskaźnik porównawczy, nie wartość normowa"',
		);
	});

	it("stopka niesie bilans faz i ostrzeżenie o zgadniętym wzorze symetrii", () => {
		const csv = boardCsv(project(), new Map());
		expect(csv).toContain(";L1 [kW];3,00");
		expect(csv).toContain(";L2 [kW];0,00");
		expect(csv).toContain("Symetria");
		expect(csv).toContain("niepotwierdzony w źródle");
	});
});

describe("zapas kabla", () => {
	it("surowe metry rosną o 15 % i idą w górę do pełnego kręgu 50 m", () => {
		// 100 m × 1,15 = 115 m → krąg 150 m; kto zamówi 100, stanie w połowie domu
		expect(orderMeters(100)).toBe(150);
		// 40 m × 1,15 = 46 m → nadal jeden krąg
		expect(orderMeters(40)).toBe(50);
		// zero metrów to zero kręgów, nie jeden
		expect(orderMeters(0)).toBe(0);
	});
});
