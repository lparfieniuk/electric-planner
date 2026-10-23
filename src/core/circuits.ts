import type { Circuit, CtrlGroup, Mechanism, MechanismKind, Project, Rcd } from "./model";
import { id } from "./project";

/** Prefiks nazwy obwodu wg rodzaju — konwencja opisów z poprzednika (GN-1, OŚ-2…). */
export const CIRCUIT_PREFIX: Record<Circuit["kind"], string> = {
	sockets: "GN",
	lighting: "OŚ",
	dedicated: "DE",
};

/** Domyślne zabezpieczenie i przekrój wg rodzaju obwodu. */
export const CIRCUIT_DEFAULTS: Record<Circuit["kind"], { protection: string; cableMm2: number }> = {
	sockets: { protection: "B16", cableMm2: 2.5 },
	lighting: { protection: "B10", cableMm2: 1.5 },
	dedicated: { protection: "B16", cableMm2: 2.5 },
};

/**
 * Numeracja rośnie (max+1), nawet gdy po skasowaniu obwodu powstała dziura —
 * elektryk ma wydruk z numerami, które nie mogą się przestawiać.
 */
export function nextCircuitName(kind: Circuit["kind"], circuits: Circuit[]): string {
	const prefix = CIRCUIT_PREFIX[kind];
	let max = 0;
	for (const c of circuits) {
		if (c.kind !== kind) continue;
		// numer szukamy w DOWOLNYM miejscu nazwy: „GN-1 pokoje" to nadal numer 1.
		// Regex zakotwiczony na końcu widział tam brak numeru i kolejny obwód
		// dostawał znów „GN-1" — dwie różne pozycje o tej samej nazwie na wydruku.
		const m = /-(\d+)/.exec(c.name);
		if (m) max = Math.max(max, Number(m[1]));
	}
	// pas i szelki: nazwa musi być wolna niezależnie od tego, co da numeracja
	const used = new Set(circuits.map((c) => c.name));
	let n = max + 1;
	while (used.has(`${prefix}-${n}`)) n++;
	return `${prefix}-${n}`;
}

/**
 * Patch przy zmianie rodzaju obwodu. Zabezpieczenie i przekrój idą za rodzajem,
 * ale tylko dopóki mają wartość domyślną starego rodzaju — ręcznie wpisane B25
 * zostaje B25. Bez tego obwód oświetleniowy zrobiony z gniazdowego szedł do CSV
 * rozdzielnicy z B16 i 2,5 mm².
 */
export function retuneCircuitKind(circuit: Circuit, kind: Circuit["kind"]): Partial<Circuit> {
	const old = CIRCUIT_DEFAULTS[circuit.kind];
	const next = CIRCUIT_DEFAULTS[kind];
	const patch: Partial<Circuit> = { kind };
	if (circuit.protection === old.protection) patch.protection = next.protection;
	if (circuit.cableMm2 === old.cableMm2) patch.cableMm2 = next.cableMm2;
	return patch;
}

/**
 * Czy odbiór tego rodzaju należy do obwodu tego rodzaju. Decyduje o edycji
 * zbiorczej: ramka obejmuje pokój w całości, a „przypisz GN-2" ma dotyczyć
 * gniazd, nie sufitówek. Łącznik nie jest odbiorem — nigdy nie bierze obwodu.
 */
export function circuitTakes(kind: Circuit["kind"], target: MechanismKind | "luminaire"): boolean {
	if (target === "switch") return false;
	if (kind === "dedicated") return true; // obwód dedykowany bierze to, co mu wskazano
	const lighting = target === "light" || target === "luminaire";
	return kind === "lighting" ? lighting : !lighting;
}

export function createCircuit(kind: Circuit["kind"], circuits: Circuit[]): Circuit {
	return {
		id: id("c"),
		name: nextCircuitName(kind, circuits),
		kind,
		nr: circuits.reduce((max, c) => Math.max(max, c.nr), 0) + 1,
		protection: CIRCUIT_DEFAULTS[kind].protection,
		rcdId: null,
		cableMm2: CIRCUIT_DEFAULTS[kind].cableMm2,
		kW: 0,
		phase: "L1",
		boardId: null,
	};
}

/** Domyślna różnicówka mieszkaniowa: 30 mA, typ A (obejmuje prądy pulsujące). */
export function createRcd(rcds: Rcd[]): Rcd {
	const used = new Set(rcds.map((r) => r.name));
	let n = 1;
	while (used.has(`RCD${n}`)) n++;
	return { id: id("rcd"), name: `RCD${n}`, rating: 30, type: "A" };
}

/**
 * Różnicówka obwodu albo `null`. Osobna funkcja, bo pytanie „czy ten obwód ma
 * RCD" pada w audycie, zestawieniu i wydruku — i wszędzie musi znaczyć to samo.
 */
export function rcdOf(project: Project, circuit: Circuit): Rcd | null {
	return project.rcds.find((r) => r.id === circuit.rcdId) ?? null;
}

export function createCtrlGroup(groups: CtrlGroup[]): CtrlGroup {
	const used = new Set(groups.map((g) => g.name));
	let n = 1;
	while (used.has(`G${n}`)) n++;
	return { id: id("g"), name: `G${n}`, color: "#7dd3fc" };
}

/**
 * Gniazda na obwodzie: mechanizm „podwójny" liczy się jako dwa punkty —
 * limit z normy dotyczy gniazd, nie puszek.
 */
const SOCKET_VARIANT_POINTS: Record<string, number> = { double: 2 };

function mechanismPoints(m: Mechanism): number {
	return SOCKET_VARIANT_POINTS[m.variant] ?? 1;
}

export function circuitSockets(project: Project, circuitId: string): number {
	let n = 0;
	for (const level of project.levels)
		for (const box of level.boxes)
			for (const m of box.mechanisms)
				if (m.circuitId === circuitId && m.kind === "socket") n += mechanismPoints(m);
	return n;
}

/** Punkty świetlne: oprawy i wypusty oświetleniowe przypisane do obwodu. */
export function circuitLightPoints(project: Project, circuitId: string): number {
	let n = project.levels
		.flatMap((l) => l.luminaires)
		.filter((lum) => lum.circuitId === circuitId).length;
	for (const level of project.levels)
		for (const box of level.boxes)
			for (const m of box.mechanisms)
				if (m.circuitId === circuitId && m.kind === "light") n += mechanismPoints(m);
	return n;
}

export type CircuitIssue = { circuitId: string; message: string };

/** Paleta obwodów — stabilna względem kolejności w dokumencie, jak w poprzedniku. */
const CIRCUIT_COLORS = [
	"#38bdf8",
	"#f472b6",
	"#4ade80",
	"#fb923c",
	"#a78bfa",
	"#facc15",
	"#2dd4bf",
	"#f87171",
	"#60a5fa",
	"#e879f9",
];

export const circuitColor = (project: Project, circuitId: string): string => {
	const i = project.circuits.findIndex((c) => c.id === circuitId);
	return i < 0 ? "#9ca3af" : CIRCUIT_COLORS[i % CIRCUIT_COLORS.length];
};
/**
 * Twarde reguły z docs/NORMY.md §obwody (źródła wtórne, zgodne z praktyką
 * poprzednika): limity punktów, RCD na gniazdach, rozdział rodzajów. Audyt
 * pomieszczeń (MVP pkt 8) to osobna, późniejsza warstwa.
 */
export function circuitIssues(project: Project): CircuitIssue[] {
	const issues: CircuitIssue[] = [];
	for (const circuit of project.circuits) {
		if (circuit.kind !== "lighting" && !circuit.rcdId)
			issues.push({ circuitId: circuit.id, message: "brak ochrony różnicowoprądowej" });
		const sockets = circuitSockets(project, circuit.id);
		if (sockets > 10)
			issues.push({ circuitId: circuit.id, message: `${sockets} gniazd — ponad limit 10` });
		const lights = circuitLightPoints(project, circuit.id);
		if (lights > 20)
			issues.push({
				circuitId: circuit.id,
				message: `${lights} punktów świetlnych — ponad limit 20`,
			});
		// jedyna reguła w tym pliku, która łapie rzecz groźną dla ludzi: zabezpieczenie
		// przepuści więcej prądu, niż przewód zniesie długotrwale (pożar w ścianie,
		// bezpiecznik nie zadziała). Nie wymaga tras, więc żyje w audycie, nie w podpowiedziach.
		const amps = mcbAmps(circuit.protection);
		const limit = AMPACITY[circuit.cableMm2];
		if (amps && limit && amps > limit)
			issues.push({
				circuitId: circuit.id,
				message: `${circuit.protection} na ${circuit.cableMm2} mm² — przewód wytrzyma ok. ${limit} A (PN-HD 60364-5-52, metoda B2)`,
			});
	}
	return issues;
}

// --- rozdzielnica: spadek napięcia i obciążalność ----------------------------
// Port z poprzednika (`voltDrop`, `AMPACITY`, `circHints`) RAZEM z ostrzeżeniami
// autora o słabościach tych wzorów — patrz komentarze niżej i docs/NORMY.md §8.

/** Rezystywność miedzi [Ω·mm²/m] i przyjęty współczynnik mocy. */
export const RHO_CU = 1 / 56;
export const COSF = 0.95;

/**
 * Obciążalność długotrwała [A] wg PN-HD 60364-5-52, metoda B2 (przewód w rurce
 * lub korycie, izolacja PVC, miedź, 30 °C). Kabel klejony wprost na murze pod
 * tynkiem (metoda C) zniesie więcej — ten próg jest po bezpiecznej stronie.
 *
 * UWAGA: liczby przepisane z poprzednika, NIE z oryginału normy. Poprzednik opisał je
 * jako „2 obciążone żyły", ale są niższe niż tabele wtórne dla dwóch żył — czyli
 * to najpewniej kolumna dla TRZECH żył obciążonych. Kierunek błędu opisu jest
 * bezpieczny (próg zaniżony). Szczegóły i źródła: docs/NORMY.md §8.1.
 */
export const AMPACITY: Record<number, number> = {
	1.5: 15.5,
	2.5: 21,
	4: 28,
	6: 36,
	10: 50,
	16: 68,
};

/** Przekroje handlowe, rosnąco — do podpowiedzi „daj grubszy przewód". */
export const GAUGES = [1.5, 2.5, 4, 6, 10, 16];

/** Prąd znamionowy zabezpieczenia z zapisu typu: „B16" → 16, „C16/3" → 16. */
export function mcbAmps(protection: string): number {
	const m = /(\d+)/.exec(protection ?? "");
	return m ? Number(m[1]) : 0;
}

export type VoltDrop = {
	/** Prąd obliczeniowy [A]. */
	I: number;
	/** Droga do najdalszego punktu [m] — NIE suma metrów obwodu. */
	L: number;
	/** Spadek napięcia [%]. */
	pct: number;
	/** Limit [%]: 3 dla oświetlenia, 5 dla reszty. */
	lim: number;
};

/**
 * Szacunkowy spadek napięcia. UWAGA — ograniczenie wzoru, świadome:
 * pełny prąd obwodu jest przyłożony na KOŃCU najdłuższej trasy. W pętli
 * gniazdowej prąd maleje po drodze, więc realny spadek jest MNIEJSZY. To jest
 * wartość z zapasem — czerwona lampka „za cienki przewód", a nie obliczenie
 * do projektu. Wynik jest wart dokładnie tyle, co wpisane `kW`.
 *
 * `null`, gdy brakuje danych (kW = 0, brak przekroju, brak długości) — lepiej
 * nie pokazać liczby niż pokazać liczbę z wypełniacza.
 */
export function voltDrop(circuit: Circuit, length: number): VoltDrop | null {
	const P = (circuit.kW || 0) * 1000;
	const S = circuit.cableMm2;
	if (!S || !length || !P) return null;
	const three = circuit.phase === "3f";
	const U = three ? 400 : 230;
	const I = three ? P / (Math.sqrt(3) * U * COSF) : P / (U * COSF);
	const dU = ((three ? Math.sqrt(3) : 2) * length * I * RHO_CU) / S;
	return { I, L: length, pct: (dU / U) * 100, lim: circuit.kind === "lighting" ? 3 : 5 };
}

export type Hint = { level: "err" | "warn" | "info" | "ok"; text: string };

/**
 * Podpowiedzi do obwodu: konkret zamiast czerwonej liczby — co dokładnie
 * zrobić i czy to w ogóle problem. Kolejność = pilność.
 *
 * `worst` to droga do najdalszego punktu (`circuitLengths().worst`), NIE suma
 * metrów obwodu.
 */
export function circHints(circuit: Circuit, worst: number, points: number): Hint[] {
	const h: Hint[] = [];
	const S = circuit.cableMm2;
	const A = mcbAmps(circuit.protection);
	const lighting = circuit.kind === "lighting";

	if (!points)
		h.push({
			level: "warn",
			text: "0 punktów na rzucie — obwód osierocony; skasuj go albo przypisz punkty",
		});

	// 1) bezpieczeństwo: zabezpieczenie mocniejsze, niż wytrzyma przewód
	if (S && A && AMPACITY[S] && A > AMPACITY[S])
		h.push({
			level: "err",
			text: `${circuit.protection} na ${S} mm² — przewód wytrzyma ok. ${AMPACITY[S]} A (metoda B2). Daj B${S === 1.5 ? 10 : 16} albo grubszy przewód`,
		});

	// 400 V pod zabezpieczeniem 1-biegunowym. Liczby żył nie sprawdzamy — model
	// trzyma sam przekrój (`cableMm2`), nie zapis kabla, więc nie ma czego liczyć.
	if (circuit.phase === "3f" && A && !/\/3$/.test(circuit.protection))
		h.push({
			level: "err",
			text: `400 V pod zabezpieczeniem 1-biegunowym (${circuit.protection}) — musi być 3-biegunowe`,
		});

	// 2) ΔU: najpierw sprawdź, czy grubszy przewód wystarczy — to tańsze niż drugi obwód
	const vd = voltDrop(circuit, worst);
	if (vd && vd.pct > vd.lim) {
		const fix = GAUGES.filter((up) => up > S)
			.map((up) => ({ up, alt: voltDrop({ ...circuit, cableMm2: up }, worst) }))
			.find(({ alt }) => alt && alt.pct <= vd.lim);
		h.push(
			fix?.alt
				? {
						level: "warn",
						text: `ΔU ponad limit: przekrój ${fix.up} mm² zbija do ${fix.alt.pct.toFixed(2)}% — zwykle taniej niż drugi obwód`,
					}
				: {
						level: "warn",
						text: `ΔU ponad limit i grubszy przewód nie wystarczy (${worst.toFixed(0)} m do najdalszego punktu) — podziel obwód na dwa wyjścia z rozdzielnicy`,
					},
		);
	}

	// 3) najczęstszy fałszywy alarm: zawyżona moc obwodu oświetleniowego na LED-ach
	if (lighting && circuit.kW >= 0.3 && points)
		h.push({
			level: "info",
			text: `oświetlenie LED: ${points} pkt × ~10 W ≈ ${(points * 0.01).toFixed(2)} kW. Wpisane ${circuit.kW.toFixed(2)} kW zawyża ΔU kilkanaście razy`,
		});

	if (!h.length) h.push({ level: "ok", text: "bez uwag" });
	return h;
}

/** Wszystkie punkty obwodu — mechanizmy i oprawy razem. */
export function circuitPoints(project: Project, circuitId: string): number {
	let n = project.levels
		.flatMap((l) => l.luminaires)
		.filter((l) => l.circuitId === circuitId).length;
	for (const level of project.levels)
		for (const box of level.boxes)
			for (const m of box.mechanisms) if (m.circuitId === circuitId) n += mechanismPoints(m);
	return n;
}

// --- bilans faz --------------------------------------------------------------

export const PHASES = ["L1", "L2", "L3"] as const;
export type Phase = (typeof PHASES)[number];

export type BoardTotals = {
	/** Moc szczytowa na fazę [kW]; obwód 3-fazowy dokłada kW/3 do każdej. */
	load: Record<Phase, number>;
	/** Suma mocy wszystkich obwodów [kW]. */
	sum: number;
	/** Liczba obwodów 1-fazowych i 3-fazowych. */
	n1: number;
	n3: number;
	/** Średnia na fazę = `sum / 3`. */
	avg: number;
	/**
	 * Symetria: najmniej obciążona faza ÷ średnia. 1 = idealny rozkład.
	 *
	 * UWAGA: wzór ZGADNIĘTY przez autora poprzednika z jednego zrzutu arkusza ZPE
	 * i NIEPOTWIERDZONY w źródle (docs/NORMY.md §8.3 pkt 4). To wskaźnik
	 * porównawczy „przed / po rozłożeniu", nie wielkość normowa — nie wolno go
	 * podawać jako wynik obliczeń do projektu.
	 */
	sym: number;
};

/** Bilans rozdzielnicy. `sym` niesie ostrzeżenie z `BoardTotals` — patrz wyżej. */
export function boardTotals(circuits: Circuit[]): BoardTotals {
	const load: Record<Phase, number> = { L1: 0, L2: 0, L3: 0 };
	let sum = 0;
	let n1 = 0;
	let n3 = 0;
	for (const c of circuits) {
		const kW = c.kW || 0;
		sum += kW;
		if (c.phase === "3f") {
			n3++;
			for (const p of PHASES) load[p] += kW / 3;
		} else {
			n1++;
			load[c.phase] += kW;
		}
	}
	const avg = sum / 3;
	const min = Math.min(...PHASES.map((p) => load[p]));
	return { load, sum, n1, n3, avg, sym: avg > 0 ? min / avg : 1 };
}

/**
 * Rozkład obwodów 1-fazowych na fazy: największe najpierw, każdy na najlżej
 * obciążoną fazę (LPT — longest processing time). Obwody 3-fazowe siedzą na
 * wszystkich trzech i nie biorą udziału w rozkładzie.
 *
 * Zwraca SAMO przypisanie `id → faza`; nie dotyka dokumentu, bo zapis do modelu
 * ma iść jedną drogą (akcja store), razem z wpisem historii undo.
 */
export function balancePhases(circuits: Circuit[]): Map<string, Phase> {
	const load: Record<Phase, number> = { L1: 0, L2: 0, L3: 0 };
	for (const c of circuits)
		if (c.phase === "3f") for (const p of PHASES) load[p] += (c.kW || 0) / 3;

	const out = new Map<string, Phase>();
	for (const c of [...circuits]
		.filter((x) => x.phase !== "3f")
		.sort((a, b) => (b.kW || 0) - (a.kW || 0))) {
		const p = PHASES.reduce((best, x) => (load[best] <= load[x] ? best : x));
		out.set(c.id, p);
		load[p] += c.kW || 0;
	}
	return out;
}
