/**
 * Chodzenie po wnętrzu — gdzie kamera może stanąć i dokąd wolno jej przejść.
 *
 * Rdzeń, bez three.js: widok pierwszej osoby to tylko kamera na wysokości oczu,
 * a cała reguła „przez mur nie przejdziesz" jest geometrią rzutu. Dzięki temu
 * da się ją sprawdzić testem, a nie tylko chodzeniem po scenie.
 *
 * Model wolnej przestrzeni: **pomieszczenia wykryte z grafu ścian** plus
 * **prześwity otworów**. Sam wielokąt pomieszczenia nie wystarcza — biegnie po
 * OSIACH ścian, więc drzwi są dokładnie na jego krawędzi i z jakimkolwiek
 * odstępem od ściany nie dałoby się przejść do sąsiedniego pokoju. Okno nie
 * jest przejściem, więc do prześwitów nie trafia.
 */

import { dist, pointAlong, polygonEdgeDist, projectOnSegment } from "./geometry";
import type { Level, Vec2 } from "./model";
import { pointInPolygon, type Room } from "./rooms";

/** Prześwit otworu: prostokąt w poprzek ściany, którym da się przejść. */
type Doorway = {
	/** Oś prześwitu wzdłuż ściany. */
	a: Vec2;
	b: Vec2;
	/** Grubość ściany [m] — głębokość prześwitu. */
	thickness: number;
};

/**
 * `obstacles` — obrysy, na które nie wolno wejść: bieg schodowy na kondygnacji,
 * z której wychodzi (stopnie, nie podłoga), i otwór w stropie na kondygnacji
 * wyżej (tam się spada). Chodzenia PO schodach widok nie ma.
 */
export type WalkSpace = { rooms: Room[]; doorways: Doorway[]; obstacles: Vec2[][] };

/**
 * Promień sylwetki [m] — jak blisko ściany wolno podejść. Liczony od OSI ściany,
 * bo tamtędy biegnie wielokąt pomieszczenia: przy 0,3 m kamera stawała 20 cm od
 * lica i ekran wypełniał jednolity mur. 0,45 zostawia jakieś 35 cm od tynku.
 *
 * Stała siedzi w RDZENIU, a nie w widoku, i to jest tu najważniejsze: gdy widok
 * miał własną wartość, a test własną, przejście przez drzwi działało w teście
 * i nie działało w aplikacji. Jedna liczba, jedno miejsce.
 */
export const BODY_RADIUS = 0.45;

/**
 * Wolna przestrzeń kondygnacji. `rooms` podajemy z zewnątrz, bo `detectRooms`
 * jest drogie, a widok i tak je już ma policzone.
 */
export function walkSpace(level: Level, rooms: Room[], obstacles: Vec2[][] = []): WalkSpace {
	const doorways: Doorway[] = [];
	for (const opening of level.openings) {
		// okno to nie przejście; drzwi i przejście — tak
		if (opening.kind === "window") continue;
		const wall = level.walls.find((w) => w.id === opening.wallId);
		if (!wall) continue;
		doorways.push({
			a: pointAlong(wall, opening.off),
			b: pointAlong(wall, opening.off + opening.width),
			thickness: wall.thickness,
		});
	}
	return { rooms, doorways, obstacles };
}

/**
 * Czy punkt leży w prześwicie otworu.
 *
 * Zasięg w poprzek ściany to pół grubości PLUS ten sam `clearance`, którym
 * mierzy się odstęp od ściany w pomieszczeniu. To nie jest kosmetyka: gdy była
 * tu osobna stała 0,3, a widok chodził z promieniem 0,45, między jedną strefą
 * a drugą zostawał martwy pas 9 cm — za daleko od drzwi, żeby liczyć się jako
 * prześwit, za blisko ściany, żeby liczyć się jako pokój. Idący prosto na drzwi
 * zatrzymywał się przed nimi na zawsze, bo krok jednej klatki jest mniejszy niż
 * ten pas. Dwie strefy muszą się ZACHODZIĆ, a nie stykać.
 */
function inDoorway(at: Vec2, d: Doorway, clearance: number): boolean {
	const { t, point } = projectOnSegment(at, d.a, d.b);
	// poza odcinkiem otworu: `projectOnSegment` przycina `t`, więc rzut siada
	// na końcu — ościeże jest ścianą i przez nie się nie przechodzi
	if (t <= 0 || t >= 1) return false;
	return dist(at, point) <= d.thickness / 2 + clearance;
}

/**
 * Czy człowiek może tu stanąć. `clearance` to promień sylwetki — z nim kamera
 * nie wchodzi nosem w mur, co w widoku pierwszej osoby wygląda jak awaria.
 */
export function canStand(at: Vec2, space: WalkSpace, clearance: number): boolean {
	// przeszkoda przed prześwitem: schody tuż za drzwiami też zatrzymują
	if (space.obstacles.some((o) => pointInPolygon(at, o) || polygonEdgeDist(at, o) < clearance))
		return false;
	if (space.doorways.some((d) => inDoorway(at, d, clearance))) return true;
	// wyspa (szyb, słup) to mur od środka pokoju — ten sam odstęp co od ścian
	const clearOf = (poly: Vec2[]) => polygonEdgeDist(at, poly) >= clearance;
	return space.rooms.some(
		(room) =>
			pointInPolygon(at, room.polygon) &&
			clearOf(room.polygon) &&
			room.holes.every((h) => !pointInPolygon(at, h) && clearOf(h)),
	);
}

/** Jeden krok krótszy niż promień sylwetki — ze ślizganiem wzdłuż ściany. */
function microStep(from: Vec2, to: Vec2, space: WalkSpace, clearance: number): Vec2 {
	if (canStand(to, space, clearance)) return to;
	const alongX = { x: to.x, y: from.y };
	if (canStand(alongX, space, clearance)) return alongX;
	const alongY = { x: from.x, y: to.y };
	if (canStand(alongY, space, clearance)) return alongY;
	return from;
}

/**
 * Dokąd naprawdę dojdzie krok z `from` do `to`.
 *
 * Dwie rzeczy, obie wyszły z testu. Po pierwsze: gdy cel jest zajęty, próbujemy
 * ruchu po jednej osi naraz — to daje ślizganie wzdłuż ściany zamiast
 * zatrzymania w miejscu, bo bez tego chodzenie pod kątem do ściany blokuje się
 * całkowicie. Po drugie: krok dłuższy niż promień sylwetki dzielimy na kawałki,
 * bo sprawdzanie samego CELU przepuszcza przeskok przez ścianę — wystarczy,
 * że po drugiej stronie muru da się stanąć.
 */
export function walkTo(from: Vec2, to: Vec2, space: WalkSpace, clearance: number): Vec2 {
	const steps = Math.max(1, Math.ceil(dist(from, to) / Math.max(clearance, 0.05)));
	let at = from;
	for (let i = 1; i <= steps; i++) {
		const t = i / steps;
		const next = microStep(
			at,
			{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t },
			space,
			clearance,
		);
		// Podkrok, który nie ruszył z miejsca, znaczy „tu jest ściana". Bez
		// przerwania pętli następny cel byłby liczony od `from`, a nie od miejsca,
		// w którym stoimy — i po drugiej stronie muru znów dałoby się stanąć.
		if (dist(next, at) < 1e-9) break;
		at = next;
	}
	return at;
}

/**
 * Punkt startowy dla wejścia do środka: środek największego pomieszczenia,
 * a gdy ten wypada w wyspie — pierwszy punkt siatki, na którym da się stanąć.
 * Pusta kondygnacja nie ma wnętrza i zwraca `null`.
 */
export function startPoint(space: WalkSpace, clearance: number): Vec2 | null {
	const rooms = [...space.rooms].sort((a, b) => b.area - a.area);
	for (const room of rooms) {
		if (canStand(room.center, space, clearance)) return room.center;
		const xs = room.polygon.map((p) => p.x);
		const ys = room.polygon.map((p) => p.y);
		const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
		const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
		const N = 9;
		for (let i = 0; i < N; i++)
			for (let j = 0; j < N; j++) {
				const p = {
					x: x0 + ((x1 - x0) * (i + 0.5)) / N,
					y: y0 + ((y1 - y0) * (j + 0.5)) / N,
				};
				if (canStand(p, space, clearance)) return p;
			}
	}
	return null;
}

/**
 * Dokąd zwrócić kamerę na wejściu: w stronę NAJDALSZEGO narożnika pomieszczenia,
 * czyli wzdłuż najdłuższej linii widoku.
 *
 * Pierwsza wersja patrzyła na najbliższą ścianę — i to był błąd widoczny
 * od razu: z środka pokoju ściana jest metr od oczu i wypełnia cały ekran.
 * Człowiek wchodzący do pokoju patrzy w głąb, a dopiero potem się rozgląda.
 */
export function facingFrom(at: Vec2, space: WalkSpace): number {
	const room = space.rooms.find((r) => pointInPolygon(at, r.polygon)) ?? space.rooms[0];
	if (!room) return 0;
	let best = room.polygon[0];
	let bestDist = -1;
	for (const p of room.polygon) {
		const d = dist(at, p);
		if (d <= bestDist) continue;
		bestDist = d;
		best = p;
	}
	return Math.atan2(best.y - at.y, best.x - at.x);
}
