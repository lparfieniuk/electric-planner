/**
 * Zapis rzutu do DXF R12 (ASCII) — najprostszy wariant formatu, który czyta
 * KAŻDY program CAD, łącznie z darmowymi przeglądarkami. Bez bloków, bez
 * warstw z kolorami ACI ponad minimum: rzut ma trafić do projektanta
 * architektury albo do wykonawcy, a nie zastąpić dokumentacji.
 *
 * Oś Y idzie w DXF w górę, u nas w dół (jak na płótnie) — dlatego każdy punkt
 * wychodzi z odwróconym `y`. Bez tego rzut w CAD-zie jest lustrzany.
 */

import { boxPoint } from "./boxes";
import { pointAlong } from "./geometry";
import type { Level, Project, Vec2 } from "./model";
import { openingSegment } from "./openings";

/** Warstwy DXF — nazwy bez polskich znaków, bo R12 nie gwarantuje UTF-8. */
import { stairCaption, stairLength, stairOutline, stairPoint, stairsOnPlan } from "./stairs";
export const DXF_LAYERS = {
	walls: "SCIANY",
	openings: "OTWORY",
	boxes: "OSPRZET",
	luminaires: "OPRAWY",
	wet: "STREFY",
	stairs: "SCHODY",
	labels: "OPISY",
} as const;

type Out = string[];

const pair = (out: Out, code: number, value: string | number): void => {
	out.push(String(code), typeof value === "number" ? value.toFixed(4) : value);
};

const line = (out: Out, layer: string, a: Vec2, b: Vec2): void => {
	pair(out, 0, "LINE");
	pair(out, 8, layer);
	pair(out, 10, a.x);
	pair(out, 20, -a.y);
	pair(out, 11, b.x);
	pair(out, 21, -b.y);
};

const circle = (out: Out, layer: string, at: Vec2, r: number): void => {
	pair(out, 0, "CIRCLE");
	pair(out, 8, layer);
	pair(out, 10, at.x);
	pair(out, 20, -at.y);
	pair(out, 40, r);
};

const text = (out: Out, layer: string, at: Vec2, height: number, value: string): void => {
	pair(out, 0, "TEXT");
	pair(out, 8, layer);
	pair(out, 10, at.x);
	pair(out, 20, -at.y);
	pair(out, 40, height);
	// R12 nie gwarantuje UTF-8: polskie znaki zamieniamy na ASCII, zamiast
	// wypuszczać plik, który w CAD-zie pokaże krzaki
	pair(out, 1, asciiFold(value));
};

const FOLD: Record<string, string> = {
	ą: "a",
	ć: "c",
	ę: "e",
	ł: "l",
	ń: "n",
	ó: "o",
	ś: "s",
	ź: "z",
	ż: "z",
	Ą: "A",
	Ć: "C",
	Ę: "E",
	Ł: "L",
	Ń: "N",
	Ó: "O",
	Ś: "S",
	Ź: "Z",
	Ż: "Z",
	// opis biegu „16 × 188 / 260" i przekroje „YDY 3×2,5" — bez tego znak zapytania
	"×": "x",
	"—": "-",
	"–": "-",
};

export const asciiFold = (s: string): string => s.replace(/[^\x20-\x7E]/g, (ch) => FOLD[ch] ?? "?");

/** Prostokąt obrócony o `rot` stopni wokół środka — obrys wanny/brodzika. */
function rectCorners(at: Vec2, w: number, d: number, rot: number): Vec2[] {
	const a = (rot * Math.PI) / 180;
	const ca = Math.cos(a);
	const sa = Math.sin(a);
	return [
		[-w / 2, -d / 2],
		[w / 2, -d / 2],
		[w / 2, d / 2],
		[-w / 2, d / 2],
	].map(([u, v]) => ({ x: at.x + u * ca - v * sa, y: at.y + u * sa + v * ca }));
}

/**
 * Rzut jednej kondygnacji jako DXF. Ściany idą OSIAMI, nie licami — tak samo
 * jak w modelu; grubość jest w opisie warstwy, nie w geometrii.
 */
export function levelToDxf(project: Project, level: Level): string {
	const out: Out = [];
	// HEADER z $INSUNITS = 6 (metry). Bez tego czytający musi zgadywać jednostkę
	// — nasz własny import robi dokładnie to i przy rzucie 4 m potrafi uznać
	// rysunek za milimetrowy.
	pair(out, 0, "SECTION");
	pair(out, 2, "HEADER");
	pair(out, 9, "$INSUNITS");
	out.push("70", "6");
	pair(out, 0, "ENDSEC");
	pair(out, 0, "SECTION");
	pair(out, 2, "ENTITIES");

	for (const wall of level.walls) line(out, DXF_LAYERS.walls, wall.a, wall.b);

	for (const opening of level.openings) {
		const wall = level.walls.find((w) => w.id === opening.wallId);
		if (!wall) continue;
		const seg = openingSegment(wall, opening);
		line(out, DXF_LAYERS.openings, seg.a, seg.b);
		// krótka kreska w poprzek na obu krawędziach — widać, gdzie kończy się mur
		for (const t of [opening.off, opening.off + opening.width]) {
			const p = pointAlong(wall, t);
			line(
				out,
				DXF_LAYERS.openings,
				{ x: p.x - wall.thickness / 2, y: p.y },
				{ x: p.x + wall.thickness / 2, y: p.y },
			);
		}
	}

	for (const box of level.boxes) {
		const p = boxPoint(box, level.walls);
		if (!p) continue;
		circle(out, DXF_LAYERS.boxes, p, 0.06);
		const label = box.mechanisms.map((m) => m.kind).join("+");
		if (label) text(out, DXF_LAYERS.boxes, { x: p.x + 0.08, y: p.y }, 0.08, label);
	}

	for (const lum of level.luminaires) {
		circle(out, DXF_LAYERS.luminaires, lum.at, 0.12);
		line(
			out,
			DXF_LAYERS.luminaires,
			{ x: lum.at.x - 0.09, y: lum.at.y - 0.09 },
			{ x: lum.at.x + 0.09, y: lum.at.y + 0.09 },
		);
		line(
			out,
			DXF_LAYERS.luminaires,
			{ x: lum.at.x - 0.09, y: lum.at.y + 0.09 },
			{ x: lum.at.x + 0.09, y: lum.at.y - 0.09 },
		);
	}

	for (const f of level.wetFixtures) {
		const corners = rectCorners(f.at, f.w, f.d, f.rot);
		for (let i = 0; i < corners.length; i++)
			line(out, DXF_LAYERS.wet, corners[i], corners[(i + 1) % corners.length]);
	}

	// Schody jako geometria: obrys, krawędzie stopni, oś biegu i opis. Bez linii
	// cięcia — ta jest konwencją rysunku, a DXF idzie do dalszej obróbki w CAD.
	// Bieg z dołu wychodzi tu tylko obrysem otworu w stropie.
	const { own, arriving } = stairsOnPlan(project, level.id);
	for (const { stair, rise } of own) {
		const L = stairLength(stair);
		const h = stair.width / 2;
		line(out, DXF_LAYERS.stairs, stairPoint(stair, 0, h), stairPoint(stair, L, h));
		line(out, DXF_LAYERS.stairs, stairPoint(stair, 0, -h), stairPoint(stair, L, -h));
		for (let k = 0; k < stair.steps; k++)
			line(
				out,
				DXF_LAYERS.stairs,
				stairPoint(stair, k * stair.going, h),
				stairPoint(stair, k * stair.going, -h),
			);
		line(out, DXF_LAYERS.stairs, stairPoint(stair, 0), stairPoint(stair, L));
		text(out, DXF_LAYERS.stairs, stairPoint(stair, L / 2, h / 2), 0.1, stairCaption(stair, rise));
	}
	for (const { stair } of arriving) {
		const corners = stairOutline(stair);
		for (let i = 0; i < corners.length; i++)
			line(out, DXF_LAYERS.stairs, corners[i], corners[(i + 1) % corners.length]);
	}

	for (const lab of level.labels) text(out, DXF_LAYERS.labels, lab.at, 0.15, lab.text);

	// stopka: nazwa projektu i kondygnacji nad rzutem, żeby wydruk z CAD-a
	// nie był anonimowy
	const top = level.walls.length
		? Math.min(...level.walls.flatMap((w) => [w.a.y, w.b.y])) - 0.5
		: -0.5;
	const left = level.walls.length ? Math.min(...level.walls.flatMap((w) => [w.a.x, w.b.x])) : 0;
	text(out, DXF_LAYERS.labels, { x: left, y: top }, 0.25, `${project.meta.name} - ${level.name}`);

	pair(out, 0, "ENDSEC");
	pair(out, 0, "EOF");
	return `${out.join("\r\n")}\r\n`;
}
