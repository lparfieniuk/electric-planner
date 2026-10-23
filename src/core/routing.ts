/**
 * Trasowanie przewodów i metraż — port z poprzednika (app/index.html, `buildGrid`/
 * `astar`/`computeRoutes`/`cableEstimate`), przełożony na model puszek,
 * obwodów i grup sterowania.
 *
 * Zasady bez zmian: siatka 24 cm po obrysie ścian (+0,6 m marginesu), komórka
 * wzdłuż ściany tańsza (WWEIGHT=0,3 w promieniu WNEAR=0,35 m) — kabel biegnie
 * po ścianach, nie po przekątnych pokoju. Heurystyka A* mnoży manhattan przez
 * najmniejszą wagę, więc pozostaje dopuszczalna.
 */

import { boxPoint } from "./boxes";
import { circuitColor } from "./circuits";
import type { Circuit, Project, Riser, Vec2, Wall } from "./model";
import { boardForLevel } from "./project";

export const CELL = 0.24;
export const WWEIGHT = 0.3;
export const WNEAR = 0.35;

/** Wysokość montażu rozdzielnicy — stała projektu, jak SW_H w poprzedniku. */
export const BOARD_H = 1.4;

function segDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
	const dx = x2 - x1;
	const dy = y2 - y1;
	const l2 = dx * dx + dy * dy;
	const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
	return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
}

export type Grid = { x0: number; y0: number; nx: number; ny: number; wt: Float32Array };

/**
 * Zapas siatki wokół prostokąta otaczającego ściany [m]. Poza nim `cellIdx`
 * przycina współrzędne do krawędzi, więc trasa liczy się do brzegu siatki
 * zamiast do punktu — audyt używa tej samej stałej, żeby zgłosić punkt, dla
 * którego metraż przestaje być prawdziwy.
 */
export const GRID_MARGIN = 0.6;

export function buildGrid(walls: Wall[]): Grid | null {
	if (!walls.length) return null;
	let x0 = Number.POSITIVE_INFINITY;
	let y0 = Number.POSITIVE_INFINITY;
	let x1 = Number.NEGATIVE_INFINITY;
	let y1 = Number.NEGATIVE_INFINITY;
	for (const w of walls) {
		x0 = Math.min(x0, w.a.x, w.b.x);
		y0 = Math.min(y0, w.a.y, w.b.y);
		x1 = Math.max(x1, w.a.x, w.b.x);
		y1 = Math.max(y1, w.a.y, w.b.y);
	}
	x0 -= GRID_MARGIN;
	y0 -= GRID_MARGIN;
	x1 += GRID_MARGIN;
	y1 += GRID_MARGIN;
	const nx = Math.ceil((x1 - x0) / CELL) + 1;
	const ny = Math.ceil((y1 - y0) / CELL) + 1;
	const wt = new Float32Array(nx * ny);
	for (let j = 0; j < ny; j++) {
		for (let i = 0; i < nx; i++) {
			const wx = x0 + i * CELL;
			const wy = y0 + j * CELL;
			let d = Number.POSITIVE_INFINITY;
			for (const w of walls) {
				d = Math.min(d, segDist(wx, wy, w.a.x, w.a.y, w.b.x, w.b.y));
				if (d < WNEAR) break;
			}
			wt[j * nx + i] = d < WNEAR ? WWEIGHT : 1.0;
		}
	}
	return { x0, y0, nx, ny, wt };
}

function cellIdx(g: Grid, x: number, y: number): number {
	const i = Math.max(0, Math.min(g.nx - 1, Math.round((x - g.x0) / CELL)));
	const j = Math.max(0, Math.min(g.ny - 1, Math.round((y - g.y0) / CELL)));
	return j * g.nx + i;
}

const NEIGHBORS: [number, number][] = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1],
];

export function astar(g: Grid, a: Vec2, b: Vec2): { pts: Vec2[]; len: number } | null {
	const N = g.nx * g.ny;
	const si = cellIdx(g, a.x, a.y);
	const ti = cellIdx(g, b.x, b.y);
	const ti_i = ti % g.nx;
	const ti_j = Math.floor(ti / g.nx);
	const gS = new Float32Array(N).fill(Number.POSITIVE_INFINITY);
	const f = new Float32Array(N).fill(Number.POSITIVE_INFINITY);
	const came = new Int32Array(N).fill(-1);
	const inOpen = new Uint8Array(N);
	// admissible: koszt manhattan × najtańsza możliwa waga komórki
	const heuristic = (idx: number) =>
		(Math.abs((idx % g.nx) - ti_i) + Math.abs(Math.floor(idx / g.nx) - ti_j)) * WWEIGHT;
	gS[si] = 0;
	f[si] = heuristic(si);
	const open: number[] = [si];
	inOpen[si] = 1;
	while (open.length) {
		// liniowy wybór min-f: siatka mała (~5k), open krótki. Kopiec przy większym domu.
		let bi = 0;
		for (let k = 1; k < open.length; k++) if (f[open[k]] < f[open[bi]]) bi = k;
		const cur = open.splice(bi, 1)[0];
		inOpen[cur] = 0;
		if (cur === ti) break;
		const ci = cur % g.nx;
		const cj = Math.floor(cur / g.nx);
		for (const [di, dj] of NEIGHBORS) {
			const ni = ci + di;
			const nj = cj + dj;
			if (ni < 0 || nj < 0 || ni >= g.nx || nj >= g.ny) continue;
			const nidx = nj * g.nx + ni;
			const ng = gS[cur] + g.wt[nidx];
			if (ng < gS[nidx]) {
				came[nidx] = cur;
				gS[nidx] = ng;
				f[nidx] = ng + heuristic(nidx);
				if (!inOpen[nidx]) {
					open.push(nidx);
					inOpen[nidx] = 1;
				}
			}
		}
	}
	if (ti !== si && came[ti] < 0) return null;
	const pts: Vec2[] = [];
	for (let c = ti; c !== -1; c = c === si ? -1 : came[c]) {
		pts.push({ x: g.x0 + (c % g.nx) * CELL, y: g.y0 + Math.floor(c / g.nx) * CELL });
	}
	pts.reverse();
	let len = 0;
	for (let k = 1; k < pts.length; k++) {
		len += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
	}
	return { pts, len };
}

// --- topologia połączeń -----------------------------------------------------

export type SegmentRole = "feed" | "corr" | "switched" | "neutral" | "power";

export type Segment = {
	/** Nazwa obwodu albo grupy sterowania — klucz zestawienia kabli. */
	label: string;
	/**
	 * Obwód, na który odcinek się liczy. Dla oświetlenia `label` to nazwa GRUPY
	 * sterowania, a nie obwodu — bez tego pola nie da się policzyć ani metrów,
	 * ani spadku napięcia PER OBWÓD (ta sama pułapka co w poprzedniku, tam pole `circ`).
	 */
	circuitId: string | null;
	color: string;
	role: SegmentRole;
	wires: number;
	cable: string;
	pts: Vec2[];
	/** Metry poziome z A*. */
	len: number;
	/** Metry pionowe: podejście pod strop i zesłanie do punktu. */
	drop: number;
	/**
	 * Droga OD ROZDZIELNICY do końca tego odcinka (poziom + piony).
	 * To NIE jest suma metrów obwodu: obwód 12 gniazd ma 60 m kabla, ale
	 * najdalsze gniazdo leży 25 m od rozdzielnicy i o spadku napięcia decyduje
	 * te 25 m. Pomylenie tych dwóch liczb zawyża ΔU wielokrotnie.
	 */
	cum: number;
};

/**
 * Specyfikacja żył wg roli — praktyka PL, jak w poprzedniku. Obwód 400 V idzie
 * pięcioma żyłami (L1, L2, L3, N, PE): 400 V na trzech żyłach to brak fazy albo
 * brak N, a poprzednik miał tu dziurę — dołożenie punktu 400 V do istniejącego
 * obwodu zostawiało stary, 3-żyłowy kabel.
 */
function wireSpec(role: SegmentRole, mm2: number, three = false): { wires: number; cable: string } {
	if (three && (role === "feed" || role === "power")) return { wires: 5, cable: `5×${mm2}` };
	switch (role) {
		case "feed":
			return { wires: 3, cable: `3×${mm2}` };
		case "corr":
			return { wires: 4, cable: `4×${mm2}` };
		case "switched":
		case "neutral":
			return { wires: 2, cable: `2×${mm2}` };
		case "power":
			return { wires: 3, cable: `3×${mm2}` };
	}
}

const SPECIAL_CABLE: Partial<Record<Circuit["kind"], string>> = {};

/**
 * Trasy jednej kondygnacji. Grupy sterowania idą łańcuchem (zasilanie → łącznik
 * najbliższy rozdzielnicy, potem sąsiedzi; schodowy = 4 żyły na odcinku między
 * łącznikami), reszta gwiazdą do rozdzielnicy swojego obwodu.
 *
 * Rozdzielnica może być na innej kondygnacji: każdy odcinek zasilający biegnie
 * wtedy poziomem do najbliższego pionu przebijającego obie kondygnacje, dalej
 * pionem (różnica rzędnych STROPÓW, nie podłóg) i poziomem po siatce
 * kondygnacji rozdzielnicy.
 * Metraż liczy całą drogę, ale `pts` zostają lokalne — rzut tej kondygnacji
 * nie maluje trasy po cudzym planie. Bez pasującego pionu zostaje stara trasa
 * wprost do punktu rozdzielnicy, a audyt zgłasza „brak pionu".
 */
export function routeLevel(
	project: Project,
	levelId: string,
	grid?: Grid | null,
): { boardPoint: Vec2 | null; segs: Segment[] } | null {
	const level = project.levels.find((l) => l.id === levelId);
	if (!level) return null;
	const g = grid ?? buildGrid(level.walls);
	if (!g) return null;

	const board = boardForLevel(project, levelId);
	if (!board) return null;
	const bp = board.at;
	const H = level.height;

	// rozdzielnica na innej kondygnacji → zasilanie przez pion (przebicie stropu).
	// `null`, gdy rozdzielnica stoi tutaj albo jej kondygnacji nie ma w dokumencie.
	const home = project.levels.find((l) => l.id === board.levelId);
	const boardLevel = home && home.id !== levelId ? home : null;
	// Kabel biegnie POD STROPAMI, więc odcinek pionowy łączy dwa STROPY, nie dwie
	// podłogi. Rzędna stropu = elevation (gotowa podłoga) + height (wysokość w
	// świetle). Przy różnych `height` kondygnacji sama różnica `elevation` myli się
	// dokładnie o |H_a − H_b|, a ta liczba idzie wprost do zestawienia zakupowego.
	const elevDelta = boardLevel
		? Math.abs(boardLevel.elevation + boardLevel.height - (level.elevation + H))
		: 0;
	const topBoard = boardLevel ? boardLevel.height : H;
	const gBoard = boardLevel ? buildGrid(boardLevel.walls) : null;
	const risers = boardLevel
		? project.risers.filter(
				(r) => r.levelIds.includes(levelId) && r.levelIds.includes(boardLevel.id),
			)
		: [];

	const segs: Segment[] = [];
	/** Czy obwód jest trójfazowy — decyduje o liczbie żył kabla zasilającego. */
	const three = (circuitId: string | null): boolean =>
		project.circuits.find((c) => c.id === circuitId)?.phase === "3f";
	/** `base` = `cum` punktu, z którego ten odcinek wychodzi (0 = rozdzielnica). */
	const seg = (
		a: Vec2,
		b: Vec2,
		ha: number,
		hb: number,
		color: string,
		role: SegmentRole,
		label: string,
		mm2: number,
		circuitId: string | null,
		base = 0,
		specialCable?: string,
	): Segment | undefined => {
		const r = astar(g, a, b);
		if (!r) return;
		const spec = specialCable
			? {
					wires: role === "power" ? 1 : wireSpec(role, mm2, three(circuitId)).wires,
					cable: specialCable,
				}
			: wireSpec(role, mm2, three(circuitId));
		const drop = H - ha + (H - hb);
		const out: Segment = {
			label,
			circuitId,
			color,
			role,
			wires: spec.wires,
			cable: spec.cable,
			pts: r.pts,
			len: r.len,
			drop,
			cum: base + r.len + drop,
		};
		segs.push(out);
		return out;
	};

	/**
	 * Długość trasy pion → rozdzielnica po kondygnacji rozdzielnicy. Nie zależy od
	 * odbioru, więc liczy się RAZ na pion, nie raz na puszkę — inaczej wybór pionu
	 * po koszcie mnożyłby astar przez liczbę odbiorów.
	 *
	 * `cellIdx` przycina współrzędne do siatki, więc astar praktycznie nie zwraca
	 * null — realne ryzyko to nie awaria, tylko ZANIŻENIE metrów: pion postawiony
	 * poza obrysem ścian kondygnacji rozdzielnicy (+0,6 m marginesu) zostanie
	 * przyciągnięty do brzegu siatki i wynik wyjdzie krótszy niż w naturze.
	 */
	const farCache = new Map<string, number | null>();
	const farToBoard = (r: Riser): number | null => {
		const hit = farCache.get(r.id);
		if (hit !== undefined) return hit;
		const path = gBoard ? astar(gBoard, r.at, bp) : null;
		const len = path?.len ?? null;
		farCache.set(r.id, len);
		return len;
	};

	/**
	 * Odcinek zasilający kończący się na rozdzielnicy (feed/neutral/power).
	 * Przy rozdzielnicy na innej kondygnacji poziomy bieg urywa się na
	 * najbliższym pasującym pionie; odcinek pionowy i poziom po kondygnacji
	 * rozdzielnicy wliczają się w metraż (`len`/`drop`), ale `pts` zostają
	 * lokalne. Bez pasującego pionu — fallback: prosta trasa po tej kondygnacji.
	 */
	const segToBoard = (
		load: { p: Vec2; h: number },
		color: string,
		role: SegmentRole,
		label: string,
		mm2: number,
		circuitId: string | null,
		specialCable?: string,
	): Segment | undefined => {
		const spec = specialCable
			? {
					wires: role === "power" ? 1 : wireSpec(role, mm2, three(circuitId)).wires,
					cable: specialCable,
				}
			: wireSpec(role, mm2, three(circuitId));
		const pushSeg = (pts: Vec2[], len: number, extraDrop: number): Segment => {
			const drop = H - load.h + (topBoard - BOARD_H) + extraDrop;
			const out: Segment = {
				label,
				circuitId,
				color,
				role,
				wires: spec.wires,
				cable: spec.cable,
				pts,
				len,
				drop,
				// odcinek zaczyna się na rozdzielnicy, więc droga do jego końca to on sam
				cum: len + drop,
			};
			segs.push(out);
			return out;
		};

		if (!boardLevel) {
			const direct = astar(g, load.p, bp);
			return direct ? pushSeg(direct.pts, direct.len, 0) : undefined;
		}
		if (!risers.length || !gBoard) {
			const direct = astar(g, load.p, bp);
			return direct ? pushSeg(direct.pts, direct.len, 0) : undefined;
		}
		// Pion wybierany po KOSZCIE CAŁEJ TRASY, nie po odległości w linii prostej:
		// przy nieregularnym rzucie pion widoczny bliżej (przez dziedziniec) potrafi
		// leżeć dalej niż ten przy korytarzu, a metraż idzie do wyceny.
		let best: { pts: Vec2[]; len: number } | null = null;
		let bestCost = Number.POSITIVE_INFINITY;
		for (const r of risers) {
			const local = astar(g, load.p, r.at);
			if (!local) continue;
			const far = farToBoard(r);
			const cost = local.len + (far ?? Number.POSITIVE_INFINITY);
			if (cost >= bestCost) continue;
			bestCost = cost;
			best = { pts: local.pts, len: local.len + (far ?? 0) };
		}
		if (!best) return;
		return pushSeg(best.pts, best.len, elevDelta);
	};

	const groupedSwitchIds = new Set<string>();
	const groupedLuminaireIds = new Set<string>();

	// 1) grupy sterowania — łańcuch łączników
	for (const group of project.ctrlGroups) {
		const switches = level.boxes.flatMap((b) =>
			b.mechanisms.filter((m) => m.kind === "switch" && m.ctrlGroupId === group.id),
		);
		const switchPoints = new Map<string, { p: Vec2; h: number }>();
		for (const box of level.boxes) {
			const p = boxPointOf(box, level.walls);
			if (!p) continue;
			for (const m of box.mechanisms) switchPoints.set(m.id, { p, h: box.h });
		}
		const luminaires = level.luminaires.filter((l) => l.ctrlGroupId === group.id);

		if (!switches.length || !luminaires.length) continue;

		const chain: { p: Vec2; h: number }[] = [];
		const remaining = [...switches];
		let cur = bp;
		while (remaining.length) {
			let best = 0;
			for (let k = 1; k < remaining.length; k++) {
				const sp = switchPoints.get(remaining[k].id);
				const sb = switchPoints.get(remaining[best].id);
				if (!sp || !sb) continue;
				if (Math.hypot(sp.p.x - cur.x, sp.p.y - cur.y) < Math.hypot(sb.p.x - cur.x, sb.p.y - cur.y))
					best = k;
			}
			const sp = switchPoints.get(remaining[best].id);
			if (!sp) break;
			chain.push(sp);
			cur = sp.p;
			remaining.splice(best, 1);
		}
		if (!chain.length) continue;

		for (const s of switches) groupedSwitchIds.add(s.id);
		for (const l of luminaires) groupedLuminaireIds.add(l.id);

		const mm = 1.5; // oświetlenie
		// obwód grupy: z opraw, a jak żadna nie ma przypisania — z łączników
		const groupCircuitId =
			luminaires.find((l) => l.circuitId)?.circuitId ??
			switches.find((m) => m.circuitId)?.circuitId ??
			null;
		const feed = segToBoard(chain[0], group.color, "feed", group.name, mm, groupCircuitId);
		// droga od rozdzielnicy do i-tego łącznika w łańcuchu — baza dla lamp
		const chainCum = [feed?.cum ?? 0];
		for (let i = 0; i < chain.length - 1; i++) {
			const s = seg(
				chain[i].p,
				chain[i + 1].p,
				chain[i].h,
				chain[i + 1].h,
				group.color,
				"corr",
				group.name,
				mm,
				groupCircuitId,
				chainCum[i],
			);
			chainCum.push(s?.cum ?? chainCum[i]);
		}
		// lampy: każda do najbliższego łącznika (L przełączne) + neutral z rozdzielnicy
		for (const lum of luminaires) {
			let nb = 0;
			for (let i = 0; i < chain.length; i++) {
				if (
					Math.hypot(chain[i].p.x - lum.at.x, chain[i].p.y - lum.at.y) <
					Math.hypot(chain[nb].p.x - lum.at.x, chain[nb].p.y - lum.at.y)
				)
					nb = i;
			}
			const lh = lum.h ?? H;
			seg(
				lum.at,
				chain[nb].p,
				lh,
				chain[nb].h,
				group.color,
				"switched",
				group.name,
				mm,
				groupCircuitId,
				chainCum[nb],
			);
			segToBoard(
				{ p: lum.at, h: lh },
				"#94a3b8",
				"neutral",
				`${group.name} (N/PE)`,
				mm,
				groupCircuitId,
			);
		}
	}

	// 2) gwiazda: wszystko poza grupami → rozdzielnica, kolor i przekrój z obwodu
	for (const box of level.boxes) {
		const p = boxPointOf(box, level.walls);
		if (!p) continue;
		for (const m of box.mechanisms) {
			if (groupedSwitchIds.has(m.id)) continue;
			const circuit = project.circuits.find((c) => c.id === m.circuitId);
			const label = circuit?.name ?? "(bez obwodu)";
			const color = circuit ? circuitColor(project, circuit.id) : "#9ca3af";
			const special =
				m.kind === "data"
					? "U/UTP kat. 6"
					: m.kind === "tv"
						? "koncentryk RG-6"
						: SPECIAL_CABLE[circuit?.kind ?? "sockets"];
			segToBoard(
				{ p, h: box.h },
				color,
				"power",
				label,
				circuit?.cableMm2 ?? 2.5,
				circuit?.id ?? null,
				special,
			);
		}
	}
	for (const lum of level.luminaires) {
		if (groupedLuminaireIds.has(lum.id)) continue;
		const circuit = project.circuits.find((c) => c.id === lum.circuitId);
		const label = circuit?.name ?? "(bez obwodu)";
		const color = circuit ? circuitColor(project, circuit.id) : "#9ca3af";
		segToBoard(
			{ p: lum.at, h: lum.h ?? H },
			color,
			"power",
			label,
			circuit?.cableMm2 ?? 1.5,
			circuit?.id ?? null,
		);
	}

	return { boardPoint: bp, segs };
}

/** Pozycja puszki — rdzeń liczy ją tak samo jak rysunek. */
const boxPointOf = (box: Parameters<typeof boxPoint>[0], walls: Wall[]): Vec2 | null =>
	boxPoint(box, walls);

/**
 * Metraż per etykieta (obwód/grupa): suma poziomu i pionów, liczba odcinków,
 * rodzaje kabli. To jest liczba, po którą inwestor idzie do sklepu.
 */
export type CableEstimate = Record<string, { m: number; n: number; cables: Set<string> }>;

export function cableEstimate(segs: Segment[]): CableEstimate {
	const per: CableEstimate = {};
	for (const s of segs) {
		per[s.label] ??= { m: 0, n: 0, cables: new Set() };
		per[s.label].m += s.len + s.drop;
		per[s.label].n++;
		per[s.label].cables.add(s.cable);
	}
	return per;
}

/**
 * Metry per obwód. DWIE różne liczby, których nie wolno mylić:
 * - `total` — suma metrów kabla w obwodzie; to jest lista zakupów,
 * - `worst` — droga od rozdzielnicy do NAJDALSZEGO punktu (`max cum`); to jest
 *   liczba do spadku napięcia.
 * Obwód 12 gniazd potrafi mieć 60 m kabla przy 25 m do najdalszego gniazda —
 * podstawienie sumy do wzoru na ΔU zawyża wynik ponad dwukrotnie.
 */
export function circuitLengths(segs: Segment[]): Map<string, { total: number; worst: number }> {
	const per = new Map<string, { total: number; worst: number }>();
	for (const s of segs) {
		if (!s.circuitId) continue;
		const e = per.get(s.circuitId) ?? { total: 0, worst: 0 };
		e.total += s.len + s.drop;
		e.worst = Math.max(e.worst, s.cum);
		per.set(s.circuitId, e);
	}
	return per;
}

/**
 * Metry per obwód dla CAŁEGO projektu. Obwód potrafi mieć punkty na kilku
 * kondygnacjach (zasilanie idzie pionem), więc `circuitLengths` z jednej
 * kondygnacji gubi resztę i zaniża `worst` — a `worst` to wejście do ΔU.
 * Kondygnacja bez ścian albo bez rozdzielnicy nie trasuje się wcale i po
 * prostu nic nie wnosi.
 */
export function projectCircuitLengths(
	project: Project,
): Map<string, { total: number; worst: number }> {
	const cached = lengthCache.get(project);
	if (cached) return cached;
	const out = circuitLengths(project.levels.flatMap((l) => routeLevel(project, l.id)?.segs ?? []));
	lengthCache.set(project, out);
	return out;
}

/**
 * Pamięć podręczna wyniku dla JEDNEJ wersji dokumentu. Każda zmiana w store daje
 * nowy obiekt (immer), więc klucz sam się unieważnia, a `WeakMap` nie trzyma
 * starych dokumentów przy życiu.
 *
 * Bez tego panel liczył trasy CAŁEGO projektu raz na każdy rozwinięty obwód:
 * ~11 ms × liczba otwartych paneli przy każdym naciśnięciu klawisza.
 */
const lengthCache = new WeakMap<Project, Map<string, { total: number; worst: number }>>();
