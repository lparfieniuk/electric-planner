/** Czysta geometria 2D w metrach. Zero DOM, zero canvasu. */
import type { Vec2, Wall } from "./model";

export const dist = (a: Vec2, b: Vec2): number => Math.hypot(b.x - a.x, b.y - a.y);

export const wallLength = (w: Wall): number => dist(w.a, w.b);

/** Ściany zbiegające się bliżej niż to, uznajemy za spotykające się w węźle. */
export const NODE_TOLERANCE = 0.02;

/**
 * Dociąganie do siatki. Wynik zaokrąglany do mikrometra, bo `round(v/step)*step`
 * daje 1.2000000000000002 — a te liczby trafiają do pliku projektu i do porównań.
 */
export const snap = (v: number, step: number): number =>
	step > 0 ? Math.round(Math.round(v / step) * step * 1e6) / 1e6 : v;

export const snapPoint = (p: Vec2, step: number): Vec2 => ({
	x: snap(p.x, step),
	y: snap(p.y, step),
});

/** Kąt ściany w radianach, od osi X. */
export const wallAngle = (w: Wall): number => Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x);

/** Wektor jednostkowy A→B. Ściana zerowej długości daje oś X, nie NaN. */
export function wallDir(w: Wall): Vec2 {
	const len = wallLength(w);
	if (len === 0) return { x: 1, y: 0 };
	return { x: (w.b.x - w.a.x) / len, y: (w.b.y - w.a.y) / len };
}

/** Normalna jednostkowa ściany — kierunek A→B obrócony o +90°. Wyznacza `side` kotwicy. */
export function wallNormal(w: Wall): Vec2 {
	const d = wallDir(w);
	return { x: -d.y, y: d.x };
}

/** Punkt na osi ściany w odległości `off` [m] od punktu A. */
export function pointAlong(w: Wall, off: number): Vec2 {
	const d = wallDir(w);
	return { x: w.a.x + d.x * off, y: w.a.y + d.y * off };
}

/**
 * Rzut punktu na odcinek. `t` to parametr 0..1 wzdłuż A→B — z niego bierze się
 * `off` kotwicy osprzętu, więc jest zwracany razem z punktem.
 */
export function projectOnSegment(p: Vec2, a: Vec2, b: Vec2): { point: Vec2; t: number } {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const l2 = dx * dx + dy * dy;
	if (l2 === 0) return { point: { ...a }, t: 0 };
	const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
	return { point: { x: a.x + t * dx, y: a.y + t * dy }, t };
}

/**
 * Odległość punktu od OBWODU wielokąta [m]. Nie mówi, czy punkt jest w środku —
 * na to jest `pointInPolygon`; te dwie rzeczy razem dają „jak głęboko w środku".
 */
export function polygonEdgeDist(p: Vec2, polygon: Vec2[]): number {
	let out = Number.POSITIVE_INFINITY;
	for (let i = 0; i < polygon.length; i++) {
		const a = polygon[i];
		const b = polygon[(i + 1) % polygon.length];
		out = Math.min(out, dist(p, projectOnSegment(p, a, b).point));
	}
	return out;
}

/** Odległość punktu od ściany [m] — podstawa trafiania klikiem. */
export const distToWall = (p: Vec2, w: Wall): number =>
	dist(p, projectOnSegment(p, w.a, w.b).point);

/** Ściana najbliższa punktowi w promieniu `maxDist`, albo null. */
export function nearestWall(p: Vec2, walls: Wall[], maxDist: number): Wall | null {
	let best: Wall | null = null;
	let bestD = maxDist;
	for (const w of walls) {
		const d = distToWall(p, w);
		if (d <= bestD) {
			bestD = d;
			best = w;
		}
	}
	return best;
}

/**
 * Najbliższy koniec istniejącej ściany w promieniu `maxDist`, albo null.
 * Magnetyzm do narożników jest tym, co domyka obrys — dociąganie do siatki nie
 * wystarcza, bo ściana o wpisanej długości ląduje pomiędzy oczkami siatki.
 */
export function nearestEndpoint(p: Vec2, walls: Wall[], maxDist: number): Vec2 | null {
	let best: Vec2 | null = null;
	let bestD = maxDist;
	for (const w of walls) {
		for (const end of [w.a, w.b]) {
			const d = dist(p, end);
			if (d <= bestD) {
				bestD = d;
				best = end;
			}
		}
	}
	return best;
}

/** Dociąga koniec ściany do poziomu/pionu, jeśli odchyłka jest mała. */
export function orthoSnap(from: Vec2, to: Vec2, toleranceRad = 0.12): Vec2 {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	if (Math.abs(dy) < Math.abs(dx) * Math.tan(toleranceRad)) return { x: to.x, y: from.y };
	if (Math.abs(dx) < Math.abs(dy) * Math.tan(toleranceRad)) return { x: from.x, y: to.y };
	return to;
}

/** Po której stronie prostej AB leży P — znak iloczynu wektorowego. */
const side = (a: Vec2, b: Vec2, p: Vec2): number =>
	(b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

/**
 * Punkt przecięcia odcinków AB i CD razem z parametrami wzdłuż obu — `t` na AB,
 * `u` na CD. Przecięcie musi być właściwe: końce leżące na drugim odcinku
 * i przypadki współliniowe dają `null`, bo węzeł w takim miejscu albo już jest
 * (koniec ściany), albo nie ma sensu (ściany biegnące wzdłuż siebie).
 */
export function segmentIntersection(
	a: Vec2,
	b: Vec2,
	c: Vec2,
	d: Vec2,
): { point: Vec2; t: number; u: number } | null {
	const d1 = side(c, d, a);
	const d2 = side(c, d, b);
	const d3 = side(a, b, c);
	const d4 = side(a, b, d);
	if (!(d1 * d2 < 0 && d3 * d4 < 0)) return null;
	const t = d1 / (d1 - d2);
	const u = d3 / (d3 - d4);
	return { point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, t, u };
}

/**
 * Czy odcinki AB i CD się przecinają. Przypadki współliniowe traktujemy jako
 * brak przecięcia — do pytania „czy między dwoma punktami stoi ściana" odcinek
 * biegnący WZDŁUŻ ściany nie jest przegrodą.
 */
export const segmentsCross = (a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean =>
	segmentIntersection(a, b, c, d) !== null;

export type Bounds = { min: Vec2; max: Vec2 };

/** Prostokąt otaczający punkty; `null`, gdy nie ma czego otaczać. */
export function boundsOf(points: Vec2[]): Bounds | null {
	if (!points.length) return null;
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const p of points) {
		minX = Math.min(minX, p.x);
		minY = Math.min(minY, p.y);
		maxX = Math.max(maxX, p.x);
		maxY = Math.max(maxY, p.y);
	}
	return { min: { x: minX, y: minY }, max: { x: maxX, y: maxY } };
}

/**
 * Widok mieszczący `bounds` w oknie o rozmiarze `viewport` (piksele), z marginesem.
 * Skala jest ograniczona z góry, żeby pojedyncza puszka nie zrobiła zoomu 500×.
 */
export function fitView(
	bounds: Bounds,
	viewport: { w: number; h: number },
	margin = 40,
	maxScale = 120,
): { x: number; y: number; scale: number } {
	const w = Math.max(bounds.max.x - bounds.min.x, 0.01);
	const h = Math.max(bounds.max.y - bounds.min.y, 0.01);
	const scale = Math.min(
		maxScale,
		Math.max(2, Math.min((viewport.w - 2 * margin) / w, (viewport.h - 2 * margin) / h)),
	);
	// środek rzutu ma trafić w środek okna
	const cx = (bounds.min.x + bounds.max.x) / 2;
	const cy = (bounds.min.y + bounds.max.y) / 2;
	return { x: cx - viewport.w / (2 * scale), y: cy - viewport.h / (2 * scale), scale };
}

/**
 * Ile najdalej ściana może wyjść poza swoją oś w narożniku, licząc w jej własnych
 * grubościach. Przy ostrym kącie miter rośnie do nieskończoności — bez tego
 * dwie ściany schodzące się pod 5° wypuszczałyby metrowy kolec.
 */
const MITER_LIMIT = 4;

/** Przedłużenie ściany za jeden jej koniec, żeby narożnik był wykończony. */
function extensionAt(wall: Wall, end: Vec2, walls: Wall[]): number {
	const dir = wallDir(wall);
	let out = 0;
	for (const other of walls) {
		if (other.id === wall.id) continue;
		// Tylko koniec do końca, czyli narożnik. Styku „T" nie ruszamy: ściana
		// dobita do osi drugiej jest zakryta jej połową grubości. Założenie trzyma
		// dla styku prostopadłego; przy skosie i gałęzi grubszej od pnia jej płaskie
		// zakończenie może wystawić skrawek poza lico. Ściany wewnętrzne są prawie
		// zawsze prostopadłe, więc zostawiamy to na zgłoszenie z realnego rzutu.
		if (dist(other.a, end) > NODE_TOLERANCE && dist(other.b, end) > NODE_TOLERANCE) continue;
		const od = wallDir(other);
		// |sin| kąta między ścianami: iloczyn wektorowy wersorów
		const sin = Math.abs(dir.x * od.y - dir.y * od.x);
		// współliniowe — narożnika nie ma, jest przedłużenie ściany
		if (sin < 1e-6) continue;
		out = Math.max(out, Math.min(other.thickness / 2 / sin, wall.thickness * MITER_LIMIT));
	}
	return out;
}

/**
 * O ile przedłużyć ścianę poza oś na każdym końcu, żeby narożnik był
 * wykończony, a nie zostawiał schodka.
 *
 * Model trzyma ściany **osiami** — dwie ściany schodzące się w narożniku kończą
 * się w jednym punkcie, więc kwadrat pół grubości na pół grubości po zewnętrznej
 * stronie narożnika nie należy do żadnej z nich. Na rzucie widać wcięcie,
 * w 3D — schodek. Człowiek mierzy ścianę do jej KOŃCA, nie do osi ściany
 * sąsiedniej, i tak samo ją buduje.
 *
 * Rachunek: żeby dosięgnąć dalszego lica sąsiada, trzeba przejść wzdłuż własnej
 * osi `t_sąsiada / 2 / |sin kąta|`. Dla dwóch prostopadłych ścian tej samej
 * grubości wychodzi pół grubości na każdą — czyli dokładnie ten brakujący
 * kwadrat, pokryty przez obie. Nakładka jest w środku muru, więc jej nie widać.
 *
 * Długość w modelu ani wymiar na rzucie się od tego NIE zmieniają: to jest
 * wykończenie rysunku, nie inna ściana.
 */
export function wallJoinExtensions(wall: Wall, walls: Wall[]): { a: number; b: number } {
	return {
		a: extensionAt(wall, wall.a, walls),
		b: extensionAt(wall, wall.b, walls),
	};
}
