/**
 * Wykrywanie pomieszczeń z grafu ścian — największy brak poprzednika (tam pokój
 * zgadywano po najbliższym opisie tekstowym). Pomieszczenie jest **pochodną**
 * ścian, nie polem w dokumencie: liczy się je, nie zapisuje.
 *
 * Algorytm: obchodzenie ścian grafu planarnego (half-edge). Każda ściana daje
 * dwie półkrawędzie; w każdym węźle sortujemy je po kącie, a następnik
 * półkrawędzi to sąsiad jej bliźniaka. Cykle, które z tego wychodzą, to ściany
 * grafu — czyli pomieszczenia plus jedna ściana zewnętrzna na każdą spójną
 * składową, odsiewana po znaku pola.
 *
 * Nie ma na to gotowej biblioteki na MIT — patrz docs/RESEARCH-PLANNERY.md §2.
 *
 * Obchodzenie grafu samo w sobie nie zna zagnieżdżenia: wolnostojący obrys
 * wewnątrz innego (szyb w środku hali) jest OSOBNĄ spójną składową, więc pokój
 * dookoła policzyłby się razem z nim. Domyka to `subtractIslands` niżej —
 * dodatnie cykle (obrysy zewnętrzne składowych) zamiast wylecieć, szukają
 * pokoju, w którym leżą, i odejmują się od jego powierzchni.
 */
import { NODE_TOLERANCE, polygonEdgeDist, projectOnSegment, segmentIntersection } from "./geometry";
import type { Vec2, Wall } from "./model";

export type Room = {
	/** Stabilny w obrębie jednego wyniku; przelicza się przy każdej zmianie ścian. */
	id: string;
	polygon: Vec2[];
	/** Powierzchnia w m². */
	area: number;
	center: Vec2;
	/**
	 * Obrysy wysp (szyb, słup) leżących w pomieszczeniu — po osiach ich ścian.
	 * Powierzchnia ma je już odjęte; tu są dla tego, co pyta o miejsce w pokoju.
	 */
	holes: Vec2[][];
};

/** Zapas na błąd zaokrągleń przy porównaniu z tolerancją (0,08 − 0,06 ≠ 0,02 w double). */
const EPS = 1e-9;

/** Poniżej tego pole traktujemy jako artefakt, nie pomieszczenie. */
const MIN_AREA = 0.25;

const shoelace = (poly: Vec2[]): number => {
	let sum = 0;
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i];
		const b = poly[(i + 1) % poly.length];
		sum += a.x * b.y - b.x * a.y;
	}
	return sum / 2;
};

/** Test „punkt w wielokącie" (ray casting) — wspólny dla audytu i stref. */
export function pointInPolygon(p: Vec2, polygon: Vec2[]): boolean {
	let inside = false;
	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const xi = polygon[i].x;
		const yi = polygon[i].y;
		const xj = polygon[j].x;
		const yj = polygon[j].y;
		const intersect =
			yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + Number.EPSILON) + xi;
		if (intersect) inside = !inside;
	}
	return inside;
}

export const polygonArea = (poly: Vec2[]): number => Math.abs(shoelace(poly));

export function polygonCenter(poly: Vec2[]): Vec2 {
	// środek ciężkości wielokąta; przy zdegenerowanym polu — średnia wierzchołków
	const a = shoelace(poly);
	if (Math.abs(a) < 1e-9) {
		const n = poly.length || 1;
		return {
			x: poly.reduce((s, p) => s + p.x, 0) / n,
			y: poly.reduce((s, p) => s + p.y, 0) / n,
		};
	}
	let cx = 0;
	let cy = 0;
	for (let i = 0; i < poly.length; i++) {
		const p = poly[i];
		const q = poly[(i + 1) % poly.length];
		const cross = p.x * q.y - q.x * p.y;
		cx += (p.x + q.x) * cross;
		cy += (p.y + q.y) * cross;
	}
	return { x: cx / (6 * a), y: cy / (6 * a) };
}

type Segment = { a: Vec2; b: Vec2 };

/**
 * Odstęp punktu od BRYŁY ściany: odległość od osi minus połowa grubości.
 * Zero znaczy „dotyka lica". Poprzednik rysuje ścianki działowe do LICA ściany
 * zewnętrznej, więc ich koniec leży pół grubości (12–13 cm) od cudzej osi —
 * mierzone po osiach wyglądałoby to na szczelinę w obrysie, a jest normalnym
 * narożnikiem.
 */
export function gapToWall(p: Vec2, wall: Wall): number {
	const { point } = projectOnSegment(p, wall.a, wall.b);
	return Math.max(0, Math.hypot(p.x - point.x, p.y - point.y) - wall.thickness / 2);
}

/**
 * Dociąga końce ścian dobite do LICA innej ściany na jej oś. Bez tego graf się
 * nie domyka: koniec 12 cm od cudzej osi nie tworzy węzła, cykl się rozspaja
 * i cały rzut zwraca ZERO pomieszczeń — dokładnie to robił import z poprzednika.
 */
function snapEndsToWalls(walls: Wall[]): Wall[] {
	return walls.map((wall) => {
		const fix = (p: Vec2): Vec2 => {
			for (const other of walls) {
				if (other.id === wall.id) continue;
				if (gapToWall(p, other) > NODE_TOLERANCE + EPS) continue;
				const { point } = projectOnSegment(p, other.a, other.b);
				// sam koniec cudzej ściany zostaje końcem — nie przesuwamy go na oś
				if (Math.hypot(p.x - point.x, p.y - point.y) <= NODE_TOLERANCE) return p;
				return point;
			}
			return p;
		};
		return { ...wall, a: fix(wall.a), b: fix(wall.b) };
	});
}

/**
 * Ścianka działowa dobita do środka ściany zewnętrznej nie tworzy tam węzła —
 * a bez węzła obchodzenie grafu widzi jeden pokój zamiast dwóch. Dzielimy więc
 * każdą ścianę w punktach, w których leży koniec innej ściany, oraz tam, gdzie
 * dwie ściany krzyżują się „na krzyż" (bez tego cztery ćwiartki są jednym
 * obszarem, a pomieszczenie, którego nie ma, nie ma też reguł audytu).
 *
 * Przecięcia współliniowe i te wypadające na końcu odcinka odpadają same —
 * `segmentIntersection` zwraca dla nich `null`, a końce łapie pętla wyżej.
 */
function splitAtNodes(walls: Wall[]): Segment[] {
	const endpoints = walls.flatMap((w) => [w.a, w.b]);
	const out: Segment[] = [];

	for (const wall of walls) {
		const length = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
		if (length < NODE_TOLERANCE) continue;

		const cuts: number[] = [];
		for (const p of endpoints) {
			const { point, t } = projectOnSegment(p, wall.a, wall.b);
			if (t * length < NODE_TOLERANCE || (1 - t) * length < NODE_TOLERANCE) continue;
			if (Math.hypot(p.x - point.x, p.y - point.y) > NODE_TOLERANCE) continue;
			cuts.push(t);
		}

		for (const other of walls) {
			if (other.id === wall.id) continue;
			const hit = segmentIntersection(wall.a, wall.b, other.a, other.b);
			if (!hit) continue;
			// odstęp od końców liczony w metrach na OBU odcinkach — przecięcie tuż
			// przy cudzym końcu to trójnik, który dostał już węzeł wyżej
			const otherLength = Math.hypot(other.b.x - other.a.x, other.b.y - other.a.y);
			if (hit.t * length < NODE_TOLERANCE || (1 - hit.t) * length < NODE_TOLERANCE) continue;
			if (hit.u * otherLength < NODE_TOLERANCE || (1 - hit.u) * otherLength < NODE_TOLERANCE)
				continue;
			cuts.push(hit.t);
		}

		const ts = [0, ...cuts.sort((x, y) => x - y), 1];
		for (let i = 0; i < ts.length - 1; i++) {
			if ((ts[i + 1] - ts[i]) * length < NODE_TOLERANCE) continue;
			out.push({
				a: {
					x: wall.a.x + (wall.b.x - wall.a.x) * ts[i],
					y: wall.a.y + (wall.b.y - wall.a.y) * ts[i],
				},
				b: {
					x: wall.a.x + (wall.b.x - wall.a.x) * ts[i + 1],
					y: wall.a.y + (wall.b.y - wall.a.y) * ts[i + 1],
				},
			});
		}
	}
	return out;
}

type Island = { polygon: Vec2[]; area: number };

/** Ile próbek na bok przy szukaniu miejsca na podpis pokoju z wyspą. */
const LABEL_SAMPLES = 21;

/**
 * Odstęp podpisu pokoju od krawędzi wyspy [m]. Sam warunek „poza wyspą" stawiał
 * podpis tuż przy jej licu — dokładnie tam, gdzie rysuje się wymiar wyspy
 * („1000 mm"), i dwie liczby zachodziły na siebie. To szacunek z wysokości
 * napisu na rzucie (dwie linie po ~13 px przy typowym zoomie), nie wymiar
 * z normy — stąd rezerwowe przejście bez marginesu niżej.
 */
const LABEL_CLEARANCE = 0.35;

/**
 * Podpis pokoju z wyspą nie może wylądować NA wyspie — środek ciężkości pokoju
 * 6×6 z szybem 2×2 pośrodku trafia dokładnie w szyb. Szukamy punktu najbliższego
 * środkowi, który leży w pokoju i poza każdą wyspą; siatka 21×21 na prostokącie
 * otaczającym wystarcza, bo to pozycja etykiety, nie wynik obliczeń.
 */
function labelPoint(polygon: Vec2[], center: Vec2, holes: Vec2[][]): Vec2 {
	const clear = (p: Vec2, margin: number) =>
		holes.every((h) => !pointInPolygon(p, h) && polygonEdgeDist(p, h) >= margin);
	if (clear(center, LABEL_CLEARANCE)) return center;

	const xs = polygon.map((p) => p.x);
	const ys = polygon.map((p) => p.y);
	const x0 = Math.min(...xs);
	const x1 = Math.max(...xs);
	const y0 = Math.min(...ys);
	const y1 = Math.max(...ys);

	const search = (margin: number): Vec2 | null => {
		let best: Vec2 | null = null;
		let bestDist = Number.POSITIVE_INFINITY;
		for (let i = 0; i < LABEL_SAMPLES; i++) {
			for (let j = 0; j < LABEL_SAMPLES; j++) {
				const p = {
					x: x0 + ((x1 - x0) * (i + 0.5)) / LABEL_SAMPLES,
					y: y0 + ((y1 - y0) * (j + 0.5)) / LABEL_SAMPLES,
				};
				if (!pointInPolygon(p, polygon) || !clear(p, margin)) continue;
				const d = Math.hypot(p.x - center.x, p.y - center.y);
				if (d >= bestDist) continue;
				bestDist = d;
				best = p;
			}
		}
		return best;
	};

	// wąski pasek wokół wyspy nie mieści podpisu z odstępem — wtedy lepszy
	// podpis przy licu niż podpis NA wyspie, więc drugie podejście bez marginesu
	// pokój węższy niż oczko siatki albo szczelnie zabudowany — zostaje środek
	return search(LABEL_CLEARANCE) ?? search(0) ?? center;
}

/**
 * Odejmuje wyspy od pomieszczeń, w których leżą. Wyspa to obrys zewnętrzny
 * osobnej spójnej składowej (szyb, słup, patio) — bez tego pokój 6×6 z wyspą
 * 2×2 pokazuje 36 m² zamiast 32.
 *
 * Gospodarz musi być WIĘKSZY od wyspy: to odsiewa pomieszczenia leżące wewnątrz
 * samej wyspy (szyb ze ścianami ma własne wnętrze), które geometrycznie też
 * zawierają jej środek. Przy wyspie w wyspie wygrywa najmniejszy gospodarz,
 * czyli ten najbliżej.
 */
function subtractIslands(rooms: Room[], islands: Island[]): void {
	if (!islands.length) return;
	for (const island of islands) {
		const at = polygonCenter(island.polygon);
		let host: Room | null = null;
		for (const room of rooms) {
			if (room.area <= island.area) continue;
			if (!pointInPolygon(at, room.polygon)) continue;
			if (!host || room.area < host.area) host = room;
		}
		// obrys całego budynku nie leży w żadnym pokoju — i dobrze
		if (!host) continue;
		host.area -= island.area;
		host.holes.push(island.polygon);
	}

	for (const room of rooms) {
		if (room.holes.length) room.center = labelPoint(room.polygon, room.center, room.holes);
	}
}

export function detectRooms(walls: Wall[]): Room[] {
	const nodes: Vec2[] = [];
	const nodeIds = new Map<string, number>();

	/**
	 * Kubełkowanie po siatce samo w sobie NIE scala punktów bliskich sobie po
	 * dwóch stronach granicy kubełka — dwa punkty odległe o 15 mm potrafiłyby
	 * dostać różne węzły i rozspoić trójnik. Dlatego zaglądamy też do ośmiu
	 * sąsiednich kubełków i scalamy po faktycznej odległości.
	 */
	const nodeId = (p: Vec2): number => {
		const gx = Math.round(p.x / NODE_TOLERANCE);
		const gy = Math.round(p.y / NODE_TOLERANCE);
		for (let dx = -1; dx <= 1; dx++) {
			for (let dy = -1; dy <= 1; dy++) {
				const found = nodeIds.get(`${gx + dx}:${gy + dy}`);
				if (found === undefined) continue;
				const q = nodes[found];
				if (Math.hypot(p.x - q.x, p.y - q.y) <= NODE_TOLERANCE) return found;
			}
		}
		nodeIds.set(`${gx}:${gy}`, nodes.length);
		nodes.push(p);
		return nodes.length - 1;
	};

	// półkrawędzie, z odsianiem ścian zerowych i dubli na tej samej parze węzłów
	const seen = new Set<string>();
	const outgoing = new Map<number, number[]>();
	const halfEdges: { from: number; to: number }[] = [];

	for (const wall of splitAtNodes(snapEndsToWalls(walls))) {
		const a = nodeId(wall.a);
		const b = nodeId(wall.b);
		if (a === b) continue;
		const key = a < b ? `${a}|${b}` : `${b}|${a}`;
		if (seen.has(key)) continue;
		seen.add(key);
		for (const [from, to] of [
			[a, b],
			[b, a],
		]) {
			const index = halfEdges.length;
			halfEdges.push({ from, to });
			const list = outgoing.get(from) ?? [];
			list.push(index);
			outgoing.set(from, list);
		}
	}

	const angleOf = (he: { from: number; to: number }) =>
		Math.atan2(nodes[he.to].y - nodes[he.from].y, nodes[he.to].x - nodes[he.from].x);

	for (const list of outgoing.values()) {
		list.sort((i, j) => angleOf(halfEdges[i]) - angleOf(halfEdges[j]));
	}

	const indexOfHalfEdge = new Map<string, number>();
	for (const [i, he] of halfEdges.entries()) indexOfHalfEdge.set(`${he.from}>${he.to}`, i);

	/** Następnik: sąsiad bliźniaka w porządku kątowym wokół wspólnego węzła. */
	const nextOf = (index: number): number => {
		const he = halfEdges[index];
		const twin = indexOfHalfEdge.get(`${he.to}>${he.from}`);
		const ring = outgoing.get(he.to);
		if (twin === undefined || !ring) return index;
		const at = ring.indexOf(twin);
		return ring[(at + 1) % ring.length];
	};

	const visited = new Set<number>();
	const rooms: Room[] = [];
	/** Obrysy zewnętrzne spójnych składowych — kandydaci na wyspy. */
	const islands: Island[] = [];

	for (let start = 0; start < halfEdges.length; start++) {
		if (visited.has(start)) continue;
		const cycle: number[] = [];
		let current = start;
		while (!visited.has(current)) {
			visited.add(current);
			cycle.push(current);
			current = nextOf(current);
		}
		if (cycle.length < 3) continue;

		const polygon = cycle.map((i) => nodes[halfEdges[i].from]);
		const signed = shoelace(polygon);
		// Przy tym kierunku obchodzenia wnętrza wychodzą ujemne, a obrys zewnętrzny
		// każdej spójnej składowej — dodatni. Uwaga: dla pojedynczego prostokąta oba
		// wielokąty mają ten sam kształt, więc mylny znak widać dopiero przy ściance
		// działowej. Stąd test z dwoma pokojami.
		if (signed >= 0) {
			// obrys zewnętrzny składowej: albo cały budynek, albo wyspa w pokoju
			if (signed >= MIN_AREA) islands.push({ polygon, area: signed });
			continue;
		}
		const area = -signed;
		if (area < MIN_AREA) continue;

		rooms.push({
			id: `room_${rooms.length + 1}`,
			polygon,
			area,
			center: polygonCenter(polygon),
			holes: [],
		});
	}

	subtractIslands(rooms, islands);
	return rooms.sort((a, b) => b.area - a.area);
}

export type DanglingEnd = {
	wallId: string;
	/** Który koniec ściany wisi: "a" albo "b". */
	end: "a" | "b";
	at: Vec2;
	/** Odstęp do najbliższej innej ściany [m], liczony po osiach. */
	gap: number;
	/** Ściana, do której najbliżej — podpowiedź „dociągnij do tej". */
	nearestWallId: string | null;
};

/** Największa zgłaszana szczelina [m]. Wyżej to nie usterka rysunku, tylko wolno stojąca ścianka. */
const MAX_DANGLING_GAP = 3;

/**
 * Końce ścian wiszące w powietrzu. Cicha, ale kosztowna usterka: szczelina
 * w obrysie scala dwa pomieszczenia w jedno, więc KAŻDA reguła liczona per
 * pomieszczenie patrzy na złe dane, a na rzucie nic nie widać — ściany rysują
 * się normalnie.
 *
 * Mierzymy do LICA sąsiedniej ściany (`gapToWall`), bo tak samo liczy
 * `snapEndsToWalls` przy budowie grafu: koniec dobity do lica jest narożnikiem,
 * nie szczeliną. Zgłaszamy dopiero to, czego domknięcie nie sięga. Przejście bez
 * drzwi zgłasza się tak samo — od tego jest otwór typu „przejście", nie luka.
 */
export function danglingWallEnds(walls: Wall[]): DanglingEnd[] {
	const out: DanglingEnd[] = [];
	for (const wall of walls) {
		for (const end of ["a", "b"] as const) {
			const p = wall[end];
			let gap = Number.POSITIVE_INFINITY;
			let nearestWallId: string | null = null;
			for (const other of walls) {
				if (other.id === wall.id) continue;
				const d = gapToWall(p, other);
				if (d < gap) {
					gap = d;
					nearestWallId = other.id;
				}
			}
			if (gap > NODE_TOLERANCE + EPS && gap < MAX_DANGLING_GAP)
				out.push({ wallId: wall.id, end, at: p, gap, nearestWallId });
		}
	}
	return out;
}
