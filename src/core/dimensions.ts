/**
 * Wymiarowanie rzutu — dwa łańcuchy, jawna konwencja produktu (ADR 0013):
 *
 * - **wewnętrzny** — każde pomieszczenie w świetle muru surowego, czyli wielokąt
 *   pomieszczenia (biegnący po OSIACH ścian) odsunięty do środka o pół grubości;
 * - **zewnętrzny** — gabaryt kondygnacji po licach zewnętrznych.
 *
 * Nie twierdzimy zgodności z PN-B-01029 — treści normy nie mamy
 * (`docs/RESEARCH-WYMIAROWANIE.md`). Tynku nie doliczamy: model nie ma warstw
 * wykończenia, a dopisany na oko centymetr byłby liczbą zmyśloną.
 */
import {
	type Bounds,
	boundsOf,
	distToWall,
	NODE_TOLERANCE,
	wallDir,
	wallJoinExtensions,
} from "./geometry";
import type { Vec2, Wall } from "./model";

export type DimensionLine = {
	a: Vec2;
	b: Vec2;
	/** Jednostkowy kierunek do wnętrza pomieszczenia — tam idzie podpis. */
	inward: Vec2;
	/** Długość [m]. */
	length: number;
};

const EPS = 1e-9;
/** Próg równoległości — wspólny dla scalania krawędzi i przecięcia prostych. */
const PARALLEL = 1e-9;

const cross = (u: Vec2, v: Vec2) => u.x * v.y - u.y * v.x;
const dot = (u: Vec2, v: Vec2) => u.x * v.x + u.y * v.y;

/** Ta sama prosta, ten sam zwrot — zawrócenie na kikucie ściany to NIE przedłużenie. */
const sameRay = (u: Vec2, v: Vec2) => Math.abs(cross(u, v)) < PARALLEL && dot(u, v) > 0;

const signedArea = (poly: Vec2[]): number => {
	let sum = 0;
	for (let i = 0; i < poly.length; i++) sum += cross(poly[i], poly[(i + 1) % poly.length]);
	return sum / 2;
};

/**
 * Grubość ściany, na której osi leży krawędź pomieszczenia; `null` gdy żadna.
 * Przy kilku nakładających się ścianach bierzemy najgrubszą — jej lico wyznacza
 * światło, a wynik nie zależy od kolejności na liście.
 */
function edgeThickness(a: Vec2, b: Vec2, walls: Wall[]): number | null {
	const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
	const len = Math.hypot(b.x - a.x, b.y - a.y);
	const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
	let best: number | null = null;
	for (const w of walls) {
		if (Math.abs(cross(dir, wallDir(w))) > 1e-6) continue;
		if (distToWall(mid, w) <= NODE_TOLERANCE + EPS) best = Math.max(best ?? 0, w.thickness);
	}
	return best;
}

/** Przecięcie prostych `p + t·u` i `q + s·v`; `null` dla równoległych. */
function lineIntersection(p: Vec2, u: Vec2, q: Vec2, v: Vec2): Vec2 | null {
	const den = cross(u, v);
	if (Math.abs(den) < PARALLEL) return null;
	const t = cross({ x: q.x - p.x, y: q.y - p.y }, v) / den;
	return { x: p.x + u.x * t, y: p.y + u.y * t };
}

/**
 * Łańcuch wewnętrzny jednego pomieszczenia: krawędzie wielokąta w świetle muru.
 *
 * Krawędzie współliniowe tej samej grubości są scalane — trójnik ścianki
 * działowej dzieli oś ściany zewnętrznej węzłem, ale mur od środka ciągnie się
 * dalej. Współliniowe o RÓŻNEJ grubości dają uskok, który zostaje osobnym,
 * krótkim odcinkiem — to prawdziwy załom lica.
 */
export function roomClearDimensions(polygon: Vec2[], walls: Wall[]): DimensionLine[] {
	const off = offsetEdges(polygon, walls, 1);
	if (!off) return [];
	const { shifted, starts, ends, side } = off;

	const out: DimensionLine[] = [];
	for (let i = 0; i < shifted.length; i++) {
		const a = starts[i];
		const b = ends[i];
		// Długość ze znakiem: wnęka węższa niż zdjęte z niej połówki grubości ma
		// światło ≤ 0 — wtedy końce się mijają i `hypot` dałby fałszywy dodatni wymiar.
		const signed = dot({ x: b.x - a.x, y: b.y - a.y }, shifted[i].dir);
		if (shifted[i].known && signed > EPS)
			out.push({ a, b, inward: shifted[i].inward, length: signed });
		// uskok między równoległymi krawędziami różnej grubości
		const next = starts[(i + 1) % shifted.length];
		const jog = Math.hypot(next.x - b.x, next.y - b.y);
		if (jog > EPS) {
			const j = { x: (next.x - b.x) / jog, y: (next.y - b.y) / jog };
			out.push({ a: b, b: next, inward: { x: -j.y * side, y: j.x * side }, length: jog });
		}
	}
	return out;
}

/**
 * Powierzchnia pomieszczenia W ŚWIETLE MURU SUROWEGO — ta sama konwencja co
 * łańcuch wewnętrzny wymiarów (ADR 0013). `Room.area` liczy się po osiach ścian
 * i przy murze 25 cm zawyża mały pokój o kilkanaście procent; podpis na rzucie
 * obok wymiaru „w świetle" musi mówić o tym samym prostokącie.
 *
 * Wyspy (szyb, słup) odejmujemy razem z ich murem — obrys wyspy odsuwamy na
 * zewnątrz o pół grubości. Bez tynku, z tego samego powodu co wymiary.
 */
export function roomClearArea(polygon: Vec2[], holes: Vec2[][], walls: Wall[]): number {
	const area = (poly: Vec2[], sign: 1 | -1) => {
		const off = offsetEdges(poly, walls, sign);
		if (!off) return 0;
		const ring: Vec2[] = [];
		for (let i = 0; i < off.starts.length; i++) ring.push(off.starts[i], off.ends[i]);
		return Math.abs(signedArea(ring));
	};
	const net = area(polygon, 1) - holes.reduce((sum, h) => sum + area(h, -1), 0);
	return Math.max(0, net);
}

/**
 * Krawędzie wielokąta po osiach przesunięte o pół grubości ściany: `sign` +1 do
 * środka (światło pomieszczenia), −1 na zewnątrz (obrys wyspy razem z murem).
 * `starts[i]`/`ends[i]` to końce i-tej przesuniętej krawędzi.
 */
function offsetEdges(polygon: Vec2[], walls: Wall[], sign: 1 | -1) {
	const n = polygon.length;
	if (n < 3) return null;
	const side = signedArea(polygon) > 0 ? 1 : -1;

	// `known: false` — krawędź nie leży na żadnej ścianie; geometria liczy ją jako
	// oś (t = 0), ale wymiaru „w świetle" dla niej nie podajemy, bo by kłamał
	type Edge = { a: Vec2; b: Vec2; dir: Vec2; inward: Vec2; t: number; known: boolean };
	const edges: Edge[] = [];
	for (let i = 0; i < n; i++) {
		const a = polygon[i];
		const b = polygon[(i + 1) % n];
		const len = Math.hypot(b.x - a.x, b.y - a.y);
		if (len < EPS) continue;
		const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
		// przy dodatnim polu wnętrze leży po lewej stronie krawędzi
		const inward = { x: -dir.y * side, y: dir.x * side };
		const found = edgeThickness(a, b, walls);
		const t = found ?? 0;
		const known = found !== null;
		const prev = edges[edges.length - 1];
		if (prev && sameRay(prev.dir, dir) && Math.abs(prev.t - t) < EPS && prev.known === known)
			prev.b = b;
		else edges.push({ a, b, dir, inward, t, known });
	}
	// pierwsza i ostatnia mogą być tą samą prostą rozciętą na starcie obchodu
	const first = edges[0];
	const last = edges[edges.length - 1];
	if (
		edges.length > 1 &&
		sameRay(first.dir, last.dir) &&
		Math.abs(first.t - last.t) < EPS &&
		first.known === last.known
	) {
		first.a = last.a;
		edges.pop();
	}

	const shifted = edges.map((e) => {
		const k = (sign * e.t) / 2;
		return { p: { x: e.a.x + e.inward.x * k, y: e.a.y + e.inward.y * k }, ...e };
	});
	const offsetAt = (e: (typeof shifted)[number], q: Vec2): Vec2 => ({
		x: q.x + (e.inward.x * sign * e.t) / 2,
		y: q.y + (e.inward.y * sign * e.t) / 2,
	});

	// wierzchołek i-ty = początek krawędzi i; uskok daje dwa punkty
	const starts: Vec2[] = [];
	const ends: Vec2[] = [];
	for (let i = 0; i < shifted.length; i++) {
		const prev = shifted[(i - 1 + shifted.length) % shifted.length];
		const cur = shifted[i];
		const hit = lineIntersection(prev.p, prev.dir, cur.p, cur.dir);
		ends[(i - 1 + shifted.length) % shifted.length] = hit ?? offsetAt(prev, cur.a);
		starts[i] = hit ?? offsetAt(cur, cur.a);
	}
	return { shifted, starts, ends, side };
}

/** Łańcuch zewnętrzny: gabaryt kondygnacji po licach, z wykończeniem narożników. */
export function outerExtent(walls: Wall[]): Bounds | null {
	const points: Vec2[] = [];
	for (const w of walls) {
		const d = wallDir(w);
		const nx = (-d.y * w.thickness) / 2;
		const ny = (d.x * w.thickness) / 2;
		const ext = wallJoinExtensions(w, walls);
		const a = { x: w.a.x - d.x * ext.a, y: w.a.y - d.y * ext.a };
		const b = { x: w.b.x + d.x * ext.b, y: w.b.y + d.y * ext.b };
		for (const p of [a, b]) points.push({ x: p.x + nx, y: p.y + ny }, { x: p.x - nx, y: p.y - ny });
	}
	return boundsOf(points);
}
