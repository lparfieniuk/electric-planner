/**
 * Zestawienie materiału — to, po co inwestor otwiera tę aplikację: ile sztuk
 * czego kupić i ile metrów jakiego kabla pociąć. Czyste funkcje, zero DOM.
 */
import { MECHANISM_LABELS } from "./boxes";
import { boardTotals, circuitPoints, PHASES, rcdOf, voltDrop } from "./circuits";
import type { Project } from "./model";
import { cableEstimate, routeLevel } from "./routing";

export type MaterialRow = {
	group: string;
	name: string;
	count?: number;
	detail?: string;
	/** Metry z tras — surowa długość, bez zapasu. */
	meters?: number;
	/** Metry do zamówienia: z zapasem i zaokrągleniem do kręgu. */
	order?: number;
};

/**
 * Zapas na zejścia, zapasy w puszkach i błędy trasowania. 1,15 = +15 %, wartość
 * przeniesiona z poprzednika (praktyka wykonawcza, nie norma 🟡). Kto zamówi dokładnie
 * tyle, ile mierzy trasa, stanie w połowie domu.
 */
export const CABLE_SPARE = 1.15;

/** Kable sprzedaje się w kręgach; zamówienie zaokrąglamy w górę do wielokrotności. */
export const CABLE_COIL = 50;

/** Metry do zamówienia: surowa długość × zapas, w górę do pełnego kręgu. */
export function orderMeters(meters: number, spare = CABLE_SPARE, coil = CABLE_COIL): number {
	if (meters <= 0) return 0;
	return Math.ceil((meters * spare) / coil) * coil;
}

/** Licznik mechanizmów wg rodzaju i wariantu — „gniazdo podwójne" to jedna pozycja. */
export function mechanismCounts(project: Project): Map<string, number> {
	const counts = new Map<string, number>();
	for (const level of project.levels) {
		for (const box of level.boxes) {
			for (const m of box.mechanisms) {
				const key = m.variant
					? `${MECHANISM_LABELS[m.kind]} (${m.variant})`
					: MECHANISM_LABELS[m.kind];
				counts.set(key, (counts.get(key) ?? 0) + 1);
			}
		}
	}
	return counts;
}

export function luminaireCounts(project: Project): Map<string, number> {
	const counts = new Map<string, number>();
	for (const level of project.levels)
		for (const lum of level.luminaires) {
			const key = `Oprawa ${lum.kind}`;
			counts.set(key, (counts.get(key) ?? 0) + 1);
		}
	return counts;
}

/**
 * Metraż kabli ze wszystkich kondygnacji, zgrupowany wg typu przewodu
 * („3×2.5"), bo po taki to idzie do sklepu.
 */
export function cableTotals(project: Project): Map<string, number> {
	const totals = new Map<string, number>();
	for (const level of project.levels) {
		const routes = routeLevel(project, level.id);
		if (!routes) continue;
		for (const [, e] of Object.entries(cableEstimate(routes.segs))) {
			for (const cable of e.cables)
				totals.set(cable, (totals.get(cable) ?? 0) + e.m / e.cables.size);
		}
	}
	return totals;
}

/** Całe zestawienie w kolejności: osprzęt → oprawy → kable → zabezpieczenia. */
export function materialList(project: Project): MaterialRow[] {
	const rows: MaterialRow[] = [];

	for (const [name, count] of mechanismCounts(project)) {
		rows.push({ group: "Osprzęt", name, count });
	}
	for (const [name, count] of luminaireCounts(project)) {
		rows.push({ group: "Oprawy", name, count });
	}
	for (const box of project.levels.flatMap((l) => l.boxes)) {
		if (box.frameModules > 1)
			rows.push({
				group: "Ramki",
				name: `Ramka ${box.frameModules}-krotna`,
				count: 1,
			});
	}

	for (const [cable, meters] of [...cableTotals(project)].sort((a, b) => b[1] - a[1])) {
		rows.push({ group: "Kable", name: cable, meters, order: orderMeters(meters) });
	}

	const protections = new Map<string, number>();
	for (const c of project.circuits) {
		const rcd = rcdOf(project, c);
		const key = `${c.protection}${rcd ? ` + ${rcd.name} (${rcd.rating} mA, typ ${rcd.type})` : ""}`;
		protections.set(key, (protections.get(key) ?? 0) + 1);
	}
	for (const [key, count] of protections) {
		rows.push({ group: "Zabezpieczenia", name: key, count });
	}

	return rows;
}

/** CSV z średnikiem i BOM-em — polski Excel otwiera to bez importu. */
export function toCsv(rows: MaterialRow[]): string {
	const esc = (v: string | number | undefined) => {
		const s = String(v ?? "");
		return /[";\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
	};
	const lines = ["Grupa;Nazwa;Sztuk;Metry z tras;Do zamówienia [m]"];
	for (const r of rows) {
		lines.push(
			[
				esc(r.group),
				esc(r.name),
				r.count ? String(r.count) : "",
				// przecinek, nie kropka: ten sam plik pisze niżej „1,15×", a polski Excel
				// czyta „49.2" jako tekst i metry przestają się sumować
				r.meters !== undefined ? r.meters.toFixed(1).replace(".", ",") : "",
				r.order !== undefined ? String(r.order) : "",
			].join(";"),
		);
	}
	lines.push("");
	lines.push(
		`;Zapas kabla;${CABLE_SPARE.toString().replace(".", ",")}× i zaokrąglenie w górę do ${CABLE_COIL} m (krąg)`,
	);
	return `\uFEFF${lines.join("\r\n")}\r\n`;
}

/**
 * Tabela obwodów rozdzielnicy do CSV — dokument dla elektryka, nie zestawienie
 * materiałów. Kolumny jak u poprzednika (`boardCSV`), plus ΔU z naszych tras.
 *
 * `worst` (droga do najdalszego punktu) przychodzi z `projectCircuitLengths`;
 * bez niej kolumna ΔU zostaje pusta zamiast pokazywać liczbę z wypełniacza.
 */
export function boardCsv(
	project: Project,
	lengths: Map<string, { total: number; worst: number }>,
): string {
	const dec = (n: number, digits = 2) => n.toFixed(digits).replace(".", ",");
	const esc = (v: string | number) => {
		const s = String(v);
		return /[";\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
	};
	// 12 kolumn, tyle samo co pól w wierszu niżej. Brakowało „Nazwy": nagłówek miał
	// 11 nazw na 12 wartości, więc w arkuszu WSZYSTKO od „Rodzaju" w prawo siedziało
	// o kolumnę za daleko — przekrój lądował pod „Metrami", a metry pod ΔU.
	const lines = [
		"Obwód;Nazwa;Rodzaj;Moc [kW];Faza;Zabezpieczenie;RCD;Przekrój [mm2];Metry;Do najdalszego [m];Delta U [%];Punktów",
	];
	for (const c of project.circuits) {
		const L = lengths.get(c.id) ?? { total: 0, worst: 0 };
		const vd = voltDrop(c, L.worst);
		lines.push(
			[
				c.nr || "",
				esc(c.name),
				c.kind === "sockets" ? "gniazda" : c.kind === "lighting" ? "oświetlenie" : "dedykowany",
				dec(c.kW),
				c.phase,
				esc(c.protection),
				rcdOf(project, c)?.name ?? "—",
				dec(c.cableMm2, 1),
				dec(L.total, 1),
				dec(L.worst, 1),
				vd ? dec(vd.pct) : "",
				String(circuitPoints(project, c.id)),
			].join(";"),
		);
	}

	const t = boardTotals(project.circuits);
	const info = project.docInfo;
	lines.push("");
	for (const [label, value] of [
		["Obiekt", info.object],
		["Adres", info.address],
		["Inwestor", info.investor],
		["Wykonawca", info.contractor],
		["WLZ", info.wlz],
		["Zabezpieczenie przedlicznikowe", info.mainProtection],
	] as const)
		if (value) lines.push(`;${label};${esc(value)}`);
	lines.push(`;Moc suma [kW];${dec(t.sum)}`);
	lines.push(`;Współczynnik jednoczesności;${dec(info.simultaneity)}`);
	lines.push(`;Moc obliczeniowa [kW];${dec(t.sum * info.simultaneity)}`);
	for (const p of PHASES)
		lines.push(
			`;${p} [kW];${dec(t.load[p])};${t.sum > 0 ? dec((t.load[p] / t.sum) * 100, 1) : "0"}%`,
		);
	// wzór symetrii jest ZGADNIĘTY (docs/NORMY.md §8.3 pkt 4) — ostrzeżenie jedzie
	// w pliku, żeby liczba nie zaczęła żyć własnym życiem w cudzym arkuszu
	lines.push(`;Symetria (min faza / średnia);${dec(t.sym * 100, 1)}%`);
	// przez `esc`, bo pierwszy tekst ma w środku średnik — surowy rozbijał go
	// na dwie komórki i ostrzeżenie urywało się w połowie zdania
	lines.push(
		`;UWAGA;${esc("wzór symetrii niepotwierdzony w źródle; wskaźnik porównawczy, nie wartość normowa")}`,
	);
	lines.push(
		`;UWAGA;${esc("Delta U liczona pełnym prądem na końcu najdłuższej trasy — wartość z zapasem")}`,
	);
	return `\uFEFF${lines.join("\r\n")}\r\n`;
}
