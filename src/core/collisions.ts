/**
 * Kolizje i duplikaty osprzętu — usterki, których NIE WIDAĆ na rzucie, bo
 * symbole leżą na sobie albo po dwóch stronach ściany. Murarz odkrywa je
 * z wiertłem w ręku.
 *
 * Część problemu poprzednika rozwiązuje sam model: mechanizmy siedzą w puszce,
 * więc „dwa gniazda w jednym punkcie" to jedna puszka z dwoma mechanizmami,
 * a nie duplikat. Zostaje to, czego model nie broni.
 */

import { boxPoint } from "./boxes";
import { dist } from "./geometry";
import type { Box, Level, MechanismKind } from "./model";

/** Bliżej tego dwie puszki z tym samym rodzajem osprzętu to prawie na pewno kopia [m]. */
export const DUP_R = 0.15;

/** Puszki naprzeciw siebie bliżej tego zderzą się w środku ściany [m]. */
export const OPPOSITE_R = 0.2;

export type DuplicatePair = { a: Box; b: Box; kind: MechanismKind; gap: number };

/**
 * Puszki stojące na sobie z tym samym rodzajem osprzętu. Typowy powód: kopiuj
 * i wklej albo dwa kliknięcia zamiast jednego — na rzucie symbole nakładają się
 * idealnie i nic nie widać.
 */
export function duplicateBoxes(level: Level): DuplicatePair[] {
	const points = new Map<string, ReturnType<typeof boxPoint>>();
	for (const b of level.boxes) points.set(b.id, boxPoint(b, level.walls));
	const out: DuplicatePair[] = [];
	for (let i = 0; i < level.boxes.length; i++) {
		for (let j = i + 1; j < level.boxes.length; j++) {
			const a = level.boxes[i];
			const b = level.boxes[j];
			const pa = points.get(a.id);
			const pb = points.get(b.id);
			if (!pa || !pb) continue;
			const gap = dist(pa, pb);
			if (gap > DUP_R) continue;
			// dwa łączniki tej samej grupy po PRZECIWNYCH stronach ściany to układ
			// przy drzwiach (zapalasz wchodząc, gasisz od środka), nie duplikat
			if (onOppositeSides(a, b)) continue;
			for (const kind of sharedKinds(a, b)) out.push({ a, b, kind, gap });
		}
	}
	return out.sort((x, y) => x.gap - y.gap);
}

const onOppositeSides = (a: Box, b: Box): boolean =>
	a.anchor.kind === "wall" &&
	b.anchor.kind === "wall" &&
	a.anchor.wallId === b.anchor.wallId &&
	a.anchor.side !== b.anchor.side;

function sharedKinds(a: Box, b: Box): MechanismKind[] {
	const ka = new Set(a.mechanisms.map((m) => m.kind));
	return [...new Set(b.mechanisms.map((m) => m.kind))].filter((k) => ka.has(k));
}

export type OppositePair = { a: Box; b: Box; along: number; dh: number };

/**
 * Puszki po dwóch stronach TEJ SAMEJ ściany, w tej samej osi pionowej i na
 * zbliżonej wysokości. Otwory spotkają się w środku muru — przy ścianie 12 cm
 * to dziura na wylot. Na rzucie oba symbole są poprawne, każdy z innej strony.
 */
export function opposingBoxes(level: Level, radius = OPPOSITE_R): OppositePair[] {
	const out: OppositePair[] = [];
	for (let i = 0; i < level.boxes.length; i++) {
		for (let j = i + 1; j < level.boxes.length; j++) {
			const a = level.boxes[i];
			const b = level.boxes[j];
			if (!onOppositeSides(a, b)) continue;
			if (a.anchor.kind !== "wall" || b.anchor.kind !== "wall") continue;
			const along = Math.abs(a.anchor.off - b.anchor.off);
			const dh = Math.abs(a.h - b.h);
			if (along > radius || dh > radius) continue;
			out.push({ a, b, along, dh });
		}
	}
	return out.sort((x, y) => x.along - y.along);
}

/** Puszka Ø60 bliżej krawędzi otworu niż to po prostu nie wejdzie [m]. */
export const FRAME_R = 0.08;

export type OverOpening = {
	box: Box;
	openingId: string;
	kind: "w otworze" | "nad nadprożem" | "przy ościeżnicy";
	/** Sam punkt świetlny nad oknem to zwykle kinkiet na podbitce, nie kucie w nadprożu. */
	lightOnly: boolean;
	/** Odstęp od krawędzi otworu [m] — tylko dla „przy ościeżnicy". */
	gap?: number;
};

/**
 * Osprzęt w pionie otworu: w samym otworze (nie ma tam muru), nad nadprożem
 * (belka nośna — kucie w niej to nie decyzja elektryka) albo tuż przy
 * ościeżnicy (puszka Ø60 nie wejdzie).
 *
 * `off` otworu to KRAWĘDŹ, nie środek (`openings.ts`). Audyt liczył to
 * odwrotnie i cały czas mylił się o pół szerokości otworu.
 */
export function boxesOverOpenings(level: Level): OverOpening[] {
	const out: OverOpening[] = [];
	for (const box of level.boxes) {
		if (box.anchor.kind !== "wall") continue;
		const anchor = box.anchor;
		for (const o of level.openings) {
			if (o.wallId !== anchor.wallId) continue;
			const lightOnlyBox =
				box.mechanisms.length > 0 && box.mechanisms.every((m) => m.kind === "light");
			if (anchor.off < o.off || anchor.off > o.off + o.width) {
				const gap = Math.min(
					Math.abs(anchor.off - o.off),
					Math.abs(anchor.off - (o.off + o.width)),
				);
				if (gap < FRAME_R)
					out.push({
						box,
						openingId: o.id,
						kind: "przy ościeżnicy",
						lightOnly: lightOnlyBox,
						gap,
					});
				continue;
			}
			const top = o.sill + o.height;
			const lightOnly =
				box.mechanisms.length > 0 && box.mechanisms.every((m) => m.kind === "light");
			if (box.h >= o.sill && box.h <= top)
				out.push({ box, openingId: o.id, kind: "w otworze", lightOnly });
			else if (box.h > top) out.push({ box, openingId: o.id, kind: "nad nadprożem", lightOnly });
		}
	}
	return out;
}

/** Puszki bliżej tego uchodzą za jedną ramkę — jak `CLU_R` u poprzednika [m]. */
export const FRAME_R_CLUSTER = 0.35;

/** Różnica wysokości większa niż to widać gołym okiem na ścianie [m]. */
export const FRAME_DH = 0.02;

/**
 * Powyżej tej różnicy wysokości puszki są na DWÓCH RÓŻNYCH wysokościach montażu
 * celowo, a nie krzywo w jednej ramce [m].
 *
 * Rzut jest widokiem z góry, więc łącznik na 1,05 m i gniazdo na 0,30 m pod nim
 * mają ten sam punkt — bez tego progu „jedna ramka" znaczyło „ten sam punkt na
 * rzucie" i układ pionowy przy drzwiach był nie do odróżnienia od ramki
 * podwójnej.
 *
 * Wartość jest OSZACOWANIEM, nie liczbą z normy. Dobrana tak, żeby zmieściła się
 * pod najmniejszym celowym odstępem między wysokościami z `settings.heights`
 * (gniazdo 400 V 1,40 m nad łącznikiem 1,05 m = 0,35 m) i nad realnym
 * przekrzywieniem ramki, które idzie w centymetrach, nie w decymetrach.
 */
export const FRAME_DH_MAX = 0.25;

/**
 * Czy dwie puszki są jedną ramką: blisko siebie NA RZUCIE i na tej samej
 * wysokości. Jedno kryterium bez drugiego nie wystarcza — patrz `FRAME_DH_MAX`.
 */
export const sameFrame = (a: Box, b: Box, gap: number): boolean =>
	gap <= FRAME_R_CLUSTER && Math.abs(a.h - b.h) <= FRAME_DH_MAX;

export type FrameMismatch = { a: Box; b: Box; dh: number };

/**
 * Puszki stojące obok siebie (jedna ramka wielokrotna) na RÓŻNYCH wysokościach.
 * Na rzucie z góry różnicy wysokości nie widać wcale; na ścianie widać ją
 * zawsze i już po tynku.
 *
 * Różnice większe niż `FRAME_DH_MAX` nie są zgłaszane: to nie jest krzywa ramka,
 * tylko łącznik nad gniazdem.
 */
export function frameHeightMismatch(level: Level): FrameMismatch[] {
	const points = new Map<string, ReturnType<typeof boxPoint>>();
	for (const b of level.boxes) points.set(b.id, boxPoint(b, level.walls));
	const out: FrameMismatch[] = [];
	for (let i = 0; i < level.boxes.length; i++) {
		for (let j = i + 1; j < level.boxes.length; j++) {
			const a = level.boxes[i];
			const b = level.boxes[j];
			if (onOppositeSides(a, b)) continue;
			const pa = points.get(a.id);
			const pb = points.get(b.id);
			if (!pa || !pb || !sameFrame(a, b, dist(pa, pb))) continue;
			const dh = Math.abs(a.h - b.h);
			if (dh > FRAME_DH) out.push({ a, b, dh });
		}
	}
	return out.sort((x, y) => y.dh - x.dh);
}
