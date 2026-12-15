/**
 * Rysowanie rzutu kondygnacji — wszystko, co idzie i na ekran, i na papier.
 *
 * Wyjęte z `Canvas.tsx`, żeby dało się zawołać DWA RAZY: raz z kontekstem
 * płótna, raz z kontekstem `svgcanvas`, który zamiast malować składa SVG.
 * To jest cały mechanizm wydruku wektorowego (`docs/ADR/0012`). W komponencie
 * zostaje to, czego na papierze być nie ma: podglądy pod kursorem, zaznaczenie
 * prostokątem, przeciągana ściana.
 *
 * Kolory idą z palety (`palette.ts`), nie z literałów — papier ma odwrotny
 * kontrast niż ekran.
 */
import { roomName } from "@/core/audit";
import { boxPoint, symbolGroups } from "@/core/boxes";
import { outerExtent, roomClearArea, roomClearDimensions } from "@/core/dimensions";
import {
	boundsOf,
	fitView,
	pointAlong,
	wallJoinExtensions,
	wallLength,
	wallNormal,
} from "@/core/geometry";
import type { Board, Level, Riser, Underlay, Vec2, Wall } from "@/core/model";
import { openingSegment, wallSolidSpans } from "@/core/openings";
import type { Room } from "@/core/rooms";
import type { Segment } from "@/core/routing";
import {
	type PlacedStair,
	stairAxes,
	stairCaption,
	stairCutAlong,
	stairLength,
	stairPoint,
} from "@/core/stairs";
import { underlayToWorld } from "@/core/underlay";
import { formatArea, formatLength } from "@/core/units";
import { ZONE2_R } from "@/core/zones";
import { type PlanPalette, palette, SCREEN_PALETTE, withPalette } from "./palette";
import type { Selection, View } from "./store";
import {
	boxFacing,
	drawBoard,
	drawBox,
	drawLuminaire,
	drawOpening,
	drawRiser,
	drawWetFixture,
	FRAME_SPREAD,
} from "./symbols";

/** Punkt rzutu (metry) na piksel ekranu. */
export const toScreen = (p: Vec2, v: View) => ({
	x: (p.x - v.x) * v.scale,
	y: (p.y - v.y) * v.scale,
});

function drawGrid(ctx: CanvasRenderingContext2D, v: View, w: number, h: number) {
	const p = palette();
	const grid = p.grid;
	// papier nie dostaje siatki pomocniczej — to element ekranu, nie rysunku
	if (!grid) return;
	const step = v.scale < 25 ? 5 : 1; // przy oddaleniu tylko co 5 m
	const x0 = Math.floor(v.x / step) * step;
	const y0 = Math.floor(v.y / step) * step;
	ctx.lineWidth = 1;
	for (let x = x0; x < v.x + w / v.scale; x += step) {
		const sx = Math.round((x - v.x) * v.scale) + 0.5;
		ctx.strokeStyle = Math.abs(x) < 1e-9 ? p.gridAxis : grid;
		ctx.beginPath();
		ctx.moveTo(sx, 0);
		ctx.lineTo(sx, h);
		ctx.stroke();
	}
	for (let y = y0; y < v.y + h / v.scale; y += step) {
		const sy = Math.round((y - v.y) * v.scale) + 0.5;
		ctx.strokeStyle = Math.abs(y) < 1e-9 ? p.gridAxis : grid;
		ctx.beginPath();
		ctx.moveTo(0, sy);
		ctx.lineTo(w, sy);
		ctx.stroke();
	}
}

/**
 * Podkład DXF rysujemy pod wszystkim — to rysunek architekta, po którym się
 * obrysowuje ściany, a nie warstwa dokumentu.
 */
function drawDxfUnderlays(
	ctx: CanvasRenderingContext2D,
	underlays: Underlay[],
	data: Record<string, Vec2[][]>,
	v: View,
) {
	ctx.save();
	ctx.strokeStyle = palette().underlayDxf;
	ctx.lineWidth = 1;
	for (const u of underlays) {
		const polylines = data[u.blobKey];
		if (!u.visible || u.kind !== "dxf" || !polylines) continue;
		ctx.globalAlpha = u.opacity;
		ctx.beginPath();
		for (const line of polylines) {
			line.forEach((p, i) => {
				const s = toScreen(underlayToWorld(u, p), v);
				if (i === 0) ctx.moveTo(s.x, s.y);
				else ctx.lineTo(s.x, s.y);
			});
		}
		ctx.stroke();
	}
	ctx.restore();
}

/** Rastrowe podkłady (obraz, strona PDF) — drawImage z tą samą transformacją co DXF.
 *  `draft` = podgląd przeciągania: przesunięcie rysowane na żywo, dokument dostaje
 *  je dopiero raz, po puszczeniu myszy. */
function drawImageUnderlays(
	ctx: CanvasRenderingContext2D,
	underlays: Underlay[],
	images: Record<string, HTMLImageElement>,
	v: View,
	draft?: { id: string; dx: number; dy: number } | null,
) {
	for (const u of underlays) {
		const img = images[u.blobKey];
		if (!u.visible || u.kind !== "image" || !img) continue;
		let ox = 0;
		let oy = 0;
		if (draft && draft.id === u.id) {
			ox = draft.dx;
			oy = draft.dy;
		}
		const wPx = img.naturalWidth * u.scale * v.scale;
		const hPx = img.naturalHeight * u.scale * v.scale;
		const s = toScreen({ x: u.origin.x + ox, y: u.origin.y + oy }, v);
		ctx.save();
		ctx.globalAlpha = u.opacity;
		if (u.rotation) {
			ctx.translate(s.x, s.y);
			ctx.rotate(u.rotation);
			ctx.drawImage(img, 0, 0, wPx, hPx);
		} else {
			ctx.drawImage(img, s.x, s.y, wPx, hPx);
		}
		ctx.restore();
	}
}

/**
 * Pomieszczenia z powierzchnią i NAZWĄ. Nazwa to etykieta leżąca w poligonie —
 * ta sama, którą czyta audyt. Bez narysowania jej na rzucie komunikat
 * „ŁAZIENKA: gniazdo w pomieszczeniu wilgotnym" wskazywał na pokój, którego
 * użytkownik nie umiał znaleźć.
 */
function drawRooms(ctx: CanvasRenderingContext2D, rooms: Room[], v: View, level: Level) {
	const p = palette();
	ctx.textAlign = "center";
	for (const room of rooms) {
		ctx.beginPath();
		room.polygon.forEach((p, i) => {
			const s = toScreen(p, v);
			if (i === 0) ctx.moveTo(s.x, s.y);
			else ctx.lineTo(s.x, s.y);
		});
		ctx.closePath();
		ctx.fillStyle = p.roomFill;
		ctx.fill();

		const c = toScreen(room.center, v);
		const name = roomName(level, room);
		ctx.fillStyle = p.roomName;
		if (name) {
			ctx.font = "600 13px system-ui";
			ctx.fillText(name, c.x, c.y - 8);
		}
		ctx.fillStyle = p.roomArea;
		ctx.font = "12px system-ui";
		// w świetle muru, jak wymiary wewnętrzne obok — nie po osiach (`room.area`)
		const clear = roomClearArea(room.polygon, room.holes, level.walls);
		ctx.fillText(formatArea(clear), c.x, name ? c.y + 8 : c.y);
	}
	ctx.textAlign = "start";
}

/**
 * Długość PO OSI zaznaczonej ściany — tak trzyma ją model i tak się ją edytuje.
 * Tylko na ekranie: na papierze wymiary mówią łańcuchy (`drawDimensionChains`).
 */
function drawWallDimension(ctx: CanvasRenderingContext2D, wall: Wall, v: View) {
	ctx.font = "11px system-ui";
	ctx.fillStyle = palette().dimension;
	ctx.textAlign = "center";
	const a = toScreen(wall.a, v);
	const b = toScreen(wall.b, v);
	ctx.save();
	ctx.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
	let angle = Math.atan2(b.y - a.y, b.x - a.x);
	if (angle > Math.PI / 2 || angle < -Math.PI / 2) angle += Math.PI; // opis zawsze czytelny
	ctx.rotate(angle);
	// Odsunięcie liczone od LICA, nie od osi: przy 8 px nad osią podpis
	// wchodził w mur, gdy tylko pół grubości przekroczyło te 8 px — na ekranie
	// dopiero przy dużym zbliżeniu, na wydruku (skala ~100 px/m) zawsze.
	ctx.fillText(`oś ${formatLength(wallLength(wall))}`, 0, -((wall.thickness * v.scale) / 2 + 5));
	ctx.restore();
	ctx.textAlign = "start";
}

/** Poniżej tej długości na ekranie/papierze odcinek łańcucha nie dostaje podpisu. */
const MIN_DIM_PX = 40;
/** Odsunięcie łańcucha od lica / gabarytu. */
const DIM_GAP_PX = 10;
const OUTER_GAP_PX = 24;

/** Linia wymiarowa z ukośnymi kreskami na końcach i podpisem po stronie `side`. */
function drawDimLine(ctx: CanvasRenderingContext2D, a: Vec2, b: Vec2, side: Vec2, text: string) {
	const len = Math.hypot(b.x - a.x, b.y - a.y);
	if (len < 1e-6) return;
	const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
	// kreska architektoniczna: 45° do linii wymiarowej
	const tick = { x: (d.x - d.y) * 3, y: (d.y + d.x) * 3 };
	ctx.beginPath();
	ctx.moveTo(a.x, a.y);
	ctx.lineTo(b.x, b.y);
	for (const p of [a, b]) {
		ctx.moveTo(p.x - tick.x, p.y - tick.y);
		ctx.lineTo(p.x + tick.x, p.y + tick.y);
	}
	ctx.stroke();
	ctx.save();
	ctx.translate((a.x + b.x) / 2 + side.x * 7, (a.y + b.y) / 2 + side.y * 7);
	let angle = Math.atan2(d.y, d.x);
	if (angle > Math.PI / 2 || angle < -Math.PI / 2) angle += Math.PI;
	ctx.rotate(angle);
	ctx.textBaseline = "middle";
	ctx.fillText(text, 0, 0);
	ctx.restore();
}

/**
 * Dwa łańcuchy (ADR 0013): wewnątrz każdego pomieszczenia wymiary w świetle
 * muru surowego, na zewnątrz gabaryt kondygnacji po licach. Bez tynku.
 */
function drawDimensionChains(ctx: CanvasRenderingContext2D, rooms: Room[], level: Level, v: View) {
	const p = palette();
	ctx.save();
	ctx.font = "11px system-ui";
	ctx.fillStyle = p.dimension;
	ctx.strokeStyle = p.dimension;
	ctx.lineWidth = 0.75;
	ctx.textAlign = "center";
	for (const room of rooms) {
		for (const dim of roomClearDimensions(room.polygon, level.walls)) {
			if (dim.length * v.scale < MIN_DIM_PX) continue; // za krótki, podpis by zaśmiecał
			const off = { x: dim.inward.x * DIM_GAP_PX, y: dim.inward.y * DIM_GAP_PX };
			const a = toScreen(dim.a, v);
			const b = toScreen(dim.b, v);
			drawDimLine(
				ctx,
				{ x: a.x + off.x, y: a.y + off.y },
				{ x: b.x + off.x, y: b.y + off.y },
				dim.inward,
				formatLength(dim.length),
			);
		}
	}
	const ext = outerExtent(level.walls);
	if (ext) {
		const min = toScreen(ext.min, v);
		const max = toScreen(ext.max, v);
		const y = min.y - OUTER_GAP_PX;
		const x = min.x - OUTER_GAP_PX;
		if (max.x - min.x >= MIN_DIM_PX)
			drawDimLine(
				ctx,
				{ x: min.x, y },
				{ x: max.x, y },
				{ x: 0, y: -1 },
				formatLength(ext.max.x - ext.min.x),
			);
		if (max.y - min.y >= MIN_DIM_PX)
			drawDimLine(
				ctx,
				{ x, y: min.y },
				{ x, y: max.y },
				{ x: -1, y: 0 },
				formatLength(ext.max.y - ext.min.y),
			);
	}
	ctx.restore();
}

/** Ściana rysowana kreską przerwaną w otworach — `wallSolidSpans` liczy przerwy. */
function drawWalls(
	ctx: CanvasRenderingContext2D,
	level: Level,
	v: View,
	ghost: boolean,
	selectedWallId?: string,
) {
	const p = palette();
	ctx.lineCap = "butt";
	// wykończenie narożników liczymy raz na kondygnację, nie raz na ścianę:
	// `wallJoinExtensions` przechodzi całą listę, więc w pętli byłoby to O(n²)
	// na każde przerysowanie
	const ext = new Map(level.walls.map((w) => [w.id, wallJoinExtensions(w, level.walls)]));
	for (const wall of level.walls) {
		ctx.strokeStyle = ghost ? p.wallGhost : wall.id === selectedWallId ? p.wallSelected : p.wall;
		ctx.lineWidth = Math.max(1, wall.thickness * v.scale);
		for (const span of wallSolidSpans(wall, level.openings, ext.get(wall.id))) {
			const a = toScreen(span.a, v);
			const b = toScreen(span.b, v);
			ctx.beginPath();
			ctx.moveTo(a.x, a.y);
			ctx.lineTo(b.x, b.y);
			ctx.stroke();
		}
	}
}

function drawOpenings(
	ctx: CanvasRenderingContext2D,
	level: Level,
	v: View,
	selectedId: string | undefined,
) {
	for (const opening of level.openings) {
		const wall = level.walls.find((w) => w.id === opening.wallId);
		if (!wall) continue;
		const seg = openingSegment(wall, opening);
		drawOpening(
			ctx,
			opening,
			toScreen(seg.a, v),
			toScreen(seg.b, v),
			wall.thickness * v.scale,
			opening.id === selectedId,
		);
	}
}

function drawBoxes(
	ctx: CanvasRenderingContext2D,
	level: Level,
	v: View,
	selectedId: string | undefined,
) {
	for (const box of level.boxes) {
		const p = boxPoint(box, level.walls);
		if (!p) continue;
		const facing = boxFacing(box.anchor, level.walls);
		const at = toScreen(p, v);
		// jeden symbol na aparat, nie jeden na ramkę — patrz `symbolGroups`
		const groups = symbolGroups(box);
		if (!groups.length) {
			drawBox(ctx, at, null, 0, box.id === selectedId, facing);
			continue;
		}
		// wzdłuż ściany, czyli prostopadle do kierunku „na ścianę"
		const along = facing + Math.PI / 2;
		const step = FRAME_SPREAD;
		const start = -((groups.length - 1) * step) / 2;
		for (const [i, g] of groups.entries()) {
			const off = start + i * step;
			drawBox(
				ctx,
				{ x: at.x + Math.cos(along) * off, y: at.y + Math.sin(along) * off },
				g.kind,
				g.count,
				box.id === selectedId,
				facing,
				g.variant,
			);
		}
	}
}

function drawLuminaires(
	ctx: CanvasRenderingContext2D,
	level: Level,
	v: View,
	selectedId: string | undefined,
) {
	for (const lum of level.luminaires) {
		drawLuminaire(ctx, toScreen(lum.at, v), lum.kind, lum.id === selectedId);
	}
}

/** Wanny i brodziki rysują się POD osprzętem — to podkład dla stref, nie symbol. */
function drawWetFixtures(
	ctx: CanvasRenderingContext2D,
	level: Level,
	v: View,
	selectedId: string | undefined,
) {
	for (const f of level.wetFixtures) {
		drawWetFixture(ctx, toScreen(f.at, v), f, v.scale, f.id === selectedId);
	}
}

/**
 * Bieg schodowy wg PN-B-01025 (docs/NORMY.md §10).
 *
 * `own` — bieg wychodzi z tej kondygnacji: stopnie do płaszczyzny cięcia
 * ciągłą kreską, łamana linia cięcia, reszta biegu (nad płaszczyzną) kreskowana.
 * `arriving` — bieg z dołu widziany przez otwór w stropie: cały, ciągłą kreską,
 * w grubszej ramce krawędzi stropu. Oś biegu w obu przypadkach: kółko na
 * początku wznoszenia, grot w stronę wznoszenia.
 */
export function drawStair(
	ctx: CanvasRenderingContext2D,
	{ stair, rise }: PlacedStair,
	v: View,
	mode: "own" | "arriving",
	selected: boolean,
) {
	const L = stairLength(stair);
	const h = stair.width / 2;
	const cut = mode === "own" && rise !== null ? stairCutAlong(stair, rise) : L;
	const P = (along: number, across = 0) => toScreen(stairPoint(stair, along, across), v);
	const line = (a: { x: number; y: number }, b: { x: number; y: number }) => {
		ctx.beginPath();
		ctx.moveTo(a.x, a.y);
		ctx.lineTo(b.x, b.y);
		ctx.stroke();
	};
	const path = (pts: { x: number; y: number }[]) => {
		ctx.beginPath();
		for (const [i, p] of pts.entries()) {
			if (i) ctx.lineTo(p.x, p.y);
			else ctx.moveTo(p.x, p.y);
		}
	};
	const color = selected ? palette().symbolSelected : palette().stair;
	ctx.save();
	ctx.strokeStyle = color;
	ctx.fillStyle = color;
	ctx.lineWidth = selected ? 2 : 1;

	// lekkie tło biegu — bez niego stopnie zlewają się z siatką rysunku
	const outline = [P(0, h), P(L, h), P(L, -h), P(0, -h)];
	ctx.globalAlpha = 0.07;
	path(outline);
	ctx.closePath();
	ctx.fill();
	ctx.globalAlpha = 1;

	// policzki i krawędzie stopni: ciągłe do cięcia, kreskowane nad nim
	const edges = (from: number, to: number) => {
		line(P(from, h), P(to, h));
		line(P(from, -h), P(to, -h));
		for (let k = 0; k < stair.steps; k++) {
			const at = k * stair.going;
			if (at >= from - 1e-9 && at <= to + 1e-9) line(P(at, h), P(at, -h));
		}
	};
	edges(0, cut);
	if (cut < L) {
		ctx.setLineDash([4, 4]);
		ctx.globalAlpha = 0.6;
		edges(cut, L);
		ctx.setLineDash([]);
		ctx.globalAlpha = 1;
		// linia cięcia: skośna z załamaniem pośrodku, przez całą szerokość biegu
		const d = Math.min(0.2, stair.going);
		const zig = [P(cut - d, -h), P(cut, -0.06), P(cut - d / 2, 0.06), P(cut + d / 2, h)];
		ctx.lineWidth = selected ? 2.5 : 1.5;
		path(zig);
		ctx.stroke();
		ctx.lineWidth = selected ? 2 : 1;
	}
	if (mode === "arriving") {
		// krawędź otworu w stropie
		ctx.lineWidth = 2;
		path(outline);
		ctx.closePath();
		ctx.stroke();
		ctx.lineWidth = 1;
	}

	// oś biegu: kółko na początku wznoszenia, grot na końcu
	const start = P(0.15);
	const end = P(L - 0.05);
	ctx.beginPath();
	ctx.arc(start.x, start.y, 3.5, 0, Math.PI * 2);
	ctx.stroke();
	const cutPx = P(Math.max(cut, 0.15));
	line(start, cutPx);
	if (cut < L) {
		ctx.setLineDash([4, 4]);
		line(cutPx, end);
		ctx.setLineDash([]);
	}
	const { u } = stairAxes(stair);
	const ang = Math.atan2(u.y, u.x);
	const head = 8;
	ctx.beginPath();
	ctx.moveTo(end.x, end.y);
	ctx.lineTo(end.x - head * Math.cos(ang - 0.4), end.y - head * Math.sin(ang - 0.4));
	ctx.lineTo(end.x - head * Math.cos(ang + 0.4), end.y - head * Math.sin(ang + 0.4));
	ctx.closePath();
	ctx.fill();

	// opis „liczba × wysokość / głębokość" wzdłuż biegu, czytelny od dołu
	if (v.scale >= 26) {
		const mid = P(L * 0.55, Math.min(0.18, h * 0.5));
		ctx.translate(mid.x, mid.y);
		ctx.rotate(Math.abs(ang) > Math.PI / 2 ? ang + Math.PI : ang);
		ctx.font = "10px sans-serif";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(stairCaption(stair, rise), 0, 0);
	}
	ctx.restore();
}

/** Rozdzielnice i piony należą do dokumentu; rysują się na kondygnacjach, których dotyczą. */
function drawGlobalElements(
	ctx: CanvasRenderingContext2D,
	level: Level,
	boards: Board[],
	risers: Riser[],
	v: View,
	selection: Selection,
) {
	for (const board of boards) {
		if (board.levelId !== level.id) continue;
		drawBoard(ctx, toScreen(board.at, v), selection?.kind === "board" && selection.id === board.id);
	}
	for (const riser of risers) {
		if (!riser.levelIds.includes(level.id)) continue;
		drawRiser(ctx, toScreen(riser.at, v), selection?.kind === "riser" && selection.id === riser.id);
	}
}

/** Trasa przewodu: polilinia w kolorze obwodu/grupy, półprzezroczysta. */
function drawSegments(ctx: CanvasRenderingContext2D, segs: Segment[], v: View) {
	ctx.save();
	ctx.lineWidth = 2;
	for (const seg of segs) {
		ctx.strokeStyle = seg.color;
		ctx.globalAlpha = 0.75;
		ctx.beginPath();
		seg.pts.forEach((p, i) => {
			const s = toScreen(p, v);
			if (i === 0) ctx.moveTo(s.x, s.y);
			else ctx.lineTo(s.x, s.y);
		});
		ctx.stroke();
	}
	ctx.restore();
}

/**
 * Obrys tego, co faktycznie ląduje na rysunku — do wykadrowania arkusza.
 *
 * Same końce ścian nie wystarczą: ściana jest rysowana na swoją grubość, łuk
 * otwierania drzwi wychodzi na szerokość skrzydła poza lico, a wymiary i nazwy
 * pomieszczeń mają własny odstęp. Na ekranie nadmiar nie boli, bo można
 * przesunąć widok; na papierze ucięta ściana zostaje ucięta.
 */
export function planBounds(input: {
	level: Level;
	boards: Board[];
	risers: Riser[];
	/** Trasy przewodów, jeśli idą na rysunek — chodzą poza obrys ścian. */
	segments?: Segment[] | null;
}): { min: Vec2; max: Vec2 } {
	const { level } = input;
	const points: Vec2[] = [
		...level.walls.flatMap((w) => [w.a, w.b]),
		...level.luminaires.map((l) => l.at),
		...level.labels.map((l) => l.at),
		...input.boards.filter((b) => b.levelId === level.id).map((b) => b.at),
		...input.risers.filter((r) => r.levelIds.includes(level.id)).map((r) => r.at),
		...(input.segments ?? []).flatMap((s) => s.pts),
	];

	// Wanna/brodzik rysuje się z obrysem strefy 2, a ten sięga ZONE2_R = 0,6 m
	// poza krawędź — w METRACH, nie w pikselach, więc przy skali wydruku nie
	// maleje. Sam punkt środkowy nie wystarcza: wanna stoi zwykle przy ścianie
	// zewnętrznej, czyli dokładnie na skraju obrysu, i kreska strefy schodziła
	// z kartki bez ostrzeżenia.
	for (const f of level.wetFixtures) {
		const hw = f.w / 2 + ZONE2_R;
		const hd = f.d / 2 + ZONE2_R;
		const a = (f.rot * Math.PI) / 180;
		const cos = Math.cos(a);
		const sin = Math.sin(a);
		for (const [sx, sy] of [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1],
		] as const)
			points.push({
				x: f.at.x + sx * hw * cos - sy * hd * sin,
				y: f.at.y + sx * hw * sin + sy * hd * cos,
			});
	}
	for (const box of level.boxes) {
		const at = boxPoint(box, level.walls);
		if (at) points.push(at);
	}
	// Łuk otwierania drzwi wychodzi na szerokość skrzydła, ale TYLKO po jednej
	// stronie swojej ściany. Doliczanie go do zapasu z każdej strony rysunku
	// zostawiało ćwierć arkusza pustej bieli.
	for (const opening of level.openings) {
		if (opening.kind === "passage") continue;
		const wall = level.walls.find((w) => w.id === opening.wallId);
		if (!wall) continue;
		const hinge = pointAlong(wall, opening.off);
		const n = wallNormal(wall);
		const r = opening.width;
		points.push(
			{ x: hinge.x - n.x * r, y: hinge.y - n.y * r },
			{ x: hinge.x + n.x * r, y: hinge.y + n.y * r },
		);
	}
	const bounds = boundsOf(points) ?? { min: { x: 0, y: 0 }, max: { x: 10, y: 10 } };
	// zapas: pół najgrubszej ściany plus miejsce na podpis wymiaru i symbol
	const pad = 0.4 + Math.max(0, ...level.walls.map((w) => w.thickness / 2));
	return {
		min: { x: bounds.min.x - pad, y: bounds.min.y - pad },
		max: { x: bounds.max.x + pad, y: bounds.max.y + pad },
	};
}

/**
 * Pole rysunku: A3 w poziomie (420×297 mm) minus marginesy `@page` 12 mm.
 * Wymiar w mm jest potrzebny, żeby wydruk był W SKALI, a nie „na stronę".
 */
export const SHEET_MM = { w: 396, h: 273 };

/**
 * Arkusz rysunku w jednostkach SVG. To NIE są piksele wydruku: SVG jest
 * wektorem, więc drukarka rysuje we własnej rozdzielczości niezależnie od tej
 * liczby. Proporcje = pole rysunku A3, więc jednostka ma stałą długość w mm.
 */
export const SHEET = { w: 1600, h: Math.round((1600 * SHEET_MM.h) / SHEET_MM.w) };

/** Jednostek arkusza na milimetr papieru. */
export const UNITS_PER_MM = SHEET.w / SHEET_MM.w;

/** Pas u dołu arkusza na tabelkę rysunkową — rzut go nie zajmuje. */
export const TITLE_H = 120;

/**
 * Skale zalecane wg EN ISO 5455 (wpis katalogowy, `docs/NORMY.md` §6) — od
 * najdokładniejszej. Bierzemy pierwszą, w której kondygnacja się mieści.
 */
export const PRINT_SCALES = [50, 100, 200] as const;

const SHEET_MARGIN = 40;

export type SheetLayout = {
	view: View;
	/** Mianownik skali (50 → 1:50); `null` = rysunek dopasowany, bez skali. */
	scale: number | null;
};

/**
 * Widok rzutu na arkuszu: w skali normowej, jeśli któraś się mieści, inaczej
 * dopasowany do pola. `maxScale` 400 w trybie dopasowania: arkusz A3 to nie
 * okno przeglądarki, a mieszkanie 6×8 m przy ograniczeniu 120 zajmowałoby
 * ćwiartkę kartki.
 */
export function sheetLayout(bounds: { min: Vec2; max: Vec2 }): SheetLayout {
	const area = { w: SHEET.w, h: SHEET.h - TITLE_H };
	const w = bounds.max.x - bounds.min.x;
	const h = bounds.max.y - bounds.min.y;
	const cx = (bounds.min.x + bounds.max.x) / 2;
	const cy = (bounds.min.y + bounds.max.y) / 2;
	for (const n of PRINT_SCALES) {
		// 1 m w skali 1:n to 1000/n mm papieru
		const scale = (1000 / n) * UNITS_PER_MM;
		if (w * scale > area.w - 2 * SHEET_MARGIN || h * scale > area.h - 2 * SHEET_MARGIN) continue;
		return {
			view: { x: cx - area.w / (2 * scale), y: cy - area.h / (2 * scale), scale },
			scale: n,
		};
	}
	return { view: fitView(bounds, area, SHEET_MARGIN, 400), scale: null };
}

export const sheetView = (bounds: { min: Vec2; max: Vec2 }): View => sheetLayout(bounds).view;

export type TitleBlock = {
	project: string;
	level: string;
	elevation: number;
	scale: number | null;
	/** Data wydruku, `RRRR-MM-DD` — podawana z zewnątrz, żeby rysunek był deterministyczny. */
	date: string;
};

/**
 * Najdłuższa nazwa (projektu, kondygnacji) w tabelce, w znakach. Stałe wiersze
 * mają mniejszą czcionkę i mieszczą się w ramce. `svgcanvas.fillText` przyjmuje tylko
 * `(text, x, y)` — argument `maxWidth` przepada — więc tniemy po znakach.
 * ponytail: liczba znaków zamiast pomiaru szerokości; przy samych „W" w nazwie
 * wiersz może wyjść za ramkę, wtedy mierzyć `measureText`.
 */
const TITLE_MAX_CHARS = 80;
const clipText = (s: string) =>
	s.length > TITLE_MAX_CHARS ? `${s.slice(0, TITLE_MAX_CHARS - 1)}…` : s;

/** Długość podziałki liniowej [m] — zostaje prawdziwa, nawet gdy drukarka przeskaluje stronę. */
const SCALE_BAR_M = 5;

/**
 * Tabelka rysunkowa w pasie u dołu arkusza. Pola własne produktu, bez
 * deklaracji zgodności z normą tabelek — treści normy nie mamy.
 */
export function drawTitleBlock(ctx: CanvasRenderingContext2D, t: TitleBlock, p: PlanPalette) {
	withPalette(p, () => {
		// ramka i tekst tabelki kolorem symbolu — mur na papierze jest szary
		const c = palette().symbol;
		const top = SHEET.h - TITLE_H + 10;
		const left = SHEET.w - 760;
		ctx.save();
		// pas tabelki zakrywa to, co rzut mógłby w niego wypuścić (podkład, długi opis)
		if (palette().background) {
			ctx.fillStyle = palette().background as string;
			ctx.fillRect(0, SHEET.h - TITLE_H, SHEET.w, TITLE_H);
		}
		ctx.strokeStyle = c;
		ctx.fillStyle = c;
		ctx.lineWidth = 1;
		ctx.strokeRect(left, top, 740, TITLE_H - 20);
		const lines: [string, string][] = [
			["600 15px system-ui", clipText(t.project)],
			["13px system-ui", `${clipText(t.level)} · rzędna ${t.elevation.toFixed(2)} m`],
			[
				"13px system-ui",
				`${t.scale ? `Skala 1:${t.scale}` : "Bez skali — rysunek dopasowany do arkusza"} · ${t.date}`,
			],
			[
				"11px system-ui",
				"Wymiary w mm: wewnątrz w świetle muru surowego, na zewnątrz gabaryt po licach; bez tynku.",
			],
			[
				"11px system-ui",
				"Wydruk pomocniczy z Electric Planner — nie zastępuje projektu branżowego.",
			],
		];
		let y = top + 20;
		for (const [font, text] of lines) {
			ctx.font = font;
			ctx.fillText(text, left + 12, y);
			y += 18;
		}
		if (t.scale) {
			// podziałka po lewej: co metr, opis na końcach
			const unit = (1000 / t.scale) * UNITS_PER_MM;
			const x0 = 40;
			const yb = top + TITLE_H / 2 - 10;
			ctx.font = "11px system-ui";
			ctx.beginPath();
			ctx.moveTo(x0, yb);
			ctx.lineTo(x0 + unit * SCALE_BAR_M, yb);
			for (let m = 0; m <= SCALE_BAR_M; m++) {
				ctx.moveTo(x0 + unit * m, yb - 5);
				ctx.lineTo(x0 + unit * m, yb + 5);
			}
			ctx.stroke();
			ctx.fillText("0", x0 - 3, yb + 18);
			ctx.fillText(`${SCALE_BAR_M} m`, x0 + unit * SCALE_BAR_M - 8, yb + 18);
		}
		ctx.restore();
	});
}

/** Wszystko, co rzut potrzebuje wiedzieć, żeby się narysować. */
export type PlanInput = {
	level: Level;
	/** Kalka z kondygnacji niżej — `null` znaczy „nie rysuj". */
	below?: Level | null;
	boards: Board[];
	risers: Riser[];
	rooms: Room[];
	view: View;
	/** Rozmiar pola rysunku w tych samych jednostkach co `view.scale`. */
	width: number;
	height: number;
	dxfData: Record<string, Vec2[][]>;
	images: Record<string, HTMLImageElement>;
	/** Trasy przewodów — `null` gdy wyłączone. */
	segments?: Segment[] | null;
	selection?: Selection;
	/** Schody: biegi z tej kondygnacji i biegi z dołu widoczne w otworze. */
	stairs?: { own: PlacedStair[]; arriving: PlacedStair[] };
	/** Podgląd przeciągania podkładu; na papierze zawsze `null`. */
	underlayDraft?: { id: string; dx: number; dy: number } | null;
};

/**
 * Rzut kondygnacji w zadanym kontekście i palecie.
 *
 * Kolejność warstw jest znacząca: podkład architekta pod spodem, potem
 * pomieszczenia, ściany, otwory, osprzęt, na wierzchu trasy i wymiary.
 */
export function renderPlan(
	ctx: CanvasRenderingContext2D,
	input: PlanInput,
	p: PlanPalette = SCREEN_PALETTE,
): void {
	withPalette(p, () => {
		const { level, view, width, height } = input;
		if (p.background) {
			ctx.fillStyle = p.background;
			ctx.fillRect(0, 0, width, height);
		}
		drawGrid(ctx, view, width, height);
		drawDxfUnderlays(ctx, level.underlays, input.dxfData, view);
		drawImageUnderlays(ctx, level.underlays, input.images, view, input.underlayDraft ?? null);
		if (input.below) drawWalls(ctx, input.below, view, true);
		drawRooms(ctx, input.rooms, view, level);
		const sel = input.selection;
		drawWalls(ctx, level, view, false, sel?.kind === "wall" ? sel.id : undefined);
		drawOpenings(ctx, level, view, sel?.kind === "opening" ? sel.id : undefined);
		drawWetFixtures(ctx, level, view, sel?.kind === "wet" ? sel.id : undefined);
		for (const s of input.stairs?.arriving ?? []) drawStair(ctx, s, view, "arriving", false);
		for (const s of input.stairs?.own ?? [])
			drawStair(ctx, s, view, "own", sel?.kind === "stair" && sel.id === s.stair.id);
		drawBoxes(ctx, level, view, sel?.kind === "box" ? sel.id : undefined);
		drawLuminaires(ctx, level, view, sel?.kind === "luminaire" ? sel.id : undefined);
		drawGlobalElements(ctx, level, input.boards, input.risers, view, sel ?? null);
		if (input.segments) drawSegments(ctx, input.segments, view);
		drawDimensionChains(ctx, input.rooms, level, view);
		const selWall = sel?.kind === "wall" ? level.walls.find((w) => w.id === sel.id) : undefined;
		if (selWall) drawWallDimension(ctx, selWall, view);
	});
}
