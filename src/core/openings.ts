/**
 * Otwory w ścianach — geometria i reguły dopasowania. Zero DOM.
 *
 * Otwór jest zakotwiczony parametrycznie: `off` to odległość jego krawędzi od
 * punktu A ściany. Dzięki temu przesunięcie ściany zabiera otwory ze sobą bez
 * przeliczania czegokolwiek, a przy skróceniu wystarczy przyciąć zakres —
 * patrz `fitOpenings` i `reshapeWall` w `project.ts`.
 *
 * Otwór **nie dzieli ściany** na dwie: w grafie pomieszczeń (`rooms.ts`) ściana
 * z przejściem dalej domyka pokój. Przejście między pokojami to nie jest osobne
 * pomieszczenie.
 */
import { pointAlong, projectOnSegment, wallLength } from "./geometry";
import type { Opening, Vec2, Wall } from "./model";

/** Poniżej tej szerokości otwór jest już tylko artefaktem po skróceniu ściany. */
export const MIN_OPENING_WIDTH = 0.1;

/**
 * Wymiary startowe pola edycji — typowe wyroby stolarki, **nie norma**. Docelową
 * szerokość i tak wpisuje użytkownik w milimetrach przy wstawianiu.
 */
export const OPENING_DEFAULTS: Record<
	Opening["kind"],
	{ width: number; height: number; sill: number }
> = {
	door: { width: 0.9, height: 2.05, sill: 0 },
	window: { width: 1.2, height: 1.4, sill: 0.9 },
	passage: { width: 1.0, height: 2.05, sill: 0 },
};

export const OPENING_LABELS: Record<Opening["kind"], string> = {
	door: "Drzwi",
	window: "Okno",
	passage: "Przejście",
};

/** Otwory należące do danej ściany, w kolejności od punktu A. */
export const openingsOnWall = (openings: Opening[], wallId: string): Opening[] =>
	openings.filter((o) => o.wallId === wallId).sort((a, b) => a.off - b.off);

/**
 * `off` otworu wyśrodkowanego na rzucie punktu na ścianę, dosunięty tak, żeby
 * otwór mieścił się w całości. Ściana krótsza niż otwór → null, bo wstawienie
 * go tam znaczyłoby wycięcie całej ściany.
 */
export function placeOpening(wall: Wall, at: Vec2, width: number): number | null {
	const length = wallLength(wall);
	if (width <= 0 || length < width) return null;
	const { t } = projectOnSegment(at, wall.a, wall.b);
	return Math.min(Math.max(t * length - width / 2, 0), length - width);
}

/** Krawędzie otworu w świecie — do rysunku i do asercji w testach. */
export function openingSegment(wall: Wall, o: Opening): { a: Vec2; b: Vec2 } {
	return { a: pointAlong(wall, o.off), b: pointAlong(wall, o.off + o.width) };
}

/**
 * Otwory dopasowane do nowej długości ściany: wystające poza koniec przycinamy,
 * a te, z których zostałby pasek węższy niż `MIN_OPENING_WIDTH` — usuwamy.
 * Zwraca nową listę, wejściowej nie rusza.
 */
export function fitOpenings(openings: Opening[], length: number): Opening[] {
	const out: Opening[] = [];
	for (const o of openings) {
		const start = Math.min(Math.max(o.off, 0), length);
		const end = Math.min(Math.max(o.off + o.width, start), length);
		// Otwór, który się mieści, zostaje tym samym obiektem — przeliczanie
		// `end - start` wpisałoby do pliku 0.8999999999999999 zamiast 0.9.
		if (start === o.off && end === o.off + o.width) {
			out.push(o);
			continue;
		}
		const width = end - start;
		if (width < MIN_OPENING_WIDTH) continue;
		out.push({ ...o, off: start, width });
	}
	return out;
}

/**
 * Ściana pocięta otworami — odcinki, które faktycznie rysujemy kreską.
 * Otwory nachodzące na siebie (użytkownik ma prawo je tak postawić) scalamy,
 * inaczej między nimi zostawałby odcinek ujemnej długości.
 *
 * `ext` to wykończenie narożników (`wallJoinExtensions`): ściana wychodzi poza
 * oś, żeby dobić do lica sąsiada. Otwory liczą się dalej od osi — przedłużenie
 * dokłada się na zewnątrz pierwszego i ostatniego odcinka, nigdy w środku.
 */
export function wallSolidSpans(
	wall: Wall,
	openings: Opening[],
	ext: { a: number; b: number } = { a: 0, b: 0 },
): { a: Vec2; b: Vec2 }[] {
	const length = wallLength(wall);
	if (length === 0) return [];

	const gaps = openingsOnWall(openings, wall.id)
		.map((o) => [Math.max(0, o.off), Math.min(length, o.off + o.width)] as const)
		.filter(([s, e]) => e > s);

	const spans: [number, number][] = [];
	let cursor = -ext.a;
	const end = length + ext.b;
	for (const [s, e] of gaps) {
		if (s > cursor) spans.push([cursor, s]);
		cursor = Math.max(cursor, e);
	}
	if (cursor < end) spans.push([cursor, end]);

	return spans.map(([s, e]) => ({ a: pointAlong(wall, s), b: pointAlong(wall, e) }));
}
