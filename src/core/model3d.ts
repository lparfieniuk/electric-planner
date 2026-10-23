/**
 * Geometria 3D wyprowadzona z modelu — bez DOM i bez three.js.
 *
 * Widok 3D nie dostaje własnego modelu danych: ściana ma już `a`, `b`
 * i `thickness`, kondygnacja `height`, otwór `off`/`width`/`height`/`sill`,
 * a puszka kotwicę `{wallId, off, side}` i `h`. To komplet — 3D jest funkcją
 * tych danych, nie drugim ich zapisem. Dzięki temu ten plik da się przetestować
 * bez przeglądarki, a widok zostaje cienki (BRIEF.md §4, CLAUDE.md zasada 1).
 *
 * Układ współrzędnych: rzut trzyma (x, y) z osią Y w dół ekranu, three.js ma
 * Y w górę. Zamiana jest jedna i tylko tutaj: `x → x`, `y → z`, wysokość → `y`.
 * Rozjazd tej konwencji po plikach byłby ceną, którą się płaci przy każdym
 * kolejnym elemencie — patrz odbicie osi Y przy imporcie DXF.
 */
import { MECHANISM_LABELS, symbolGroups } from "./boxes";
import {
	pointAlong,
	projectOnSegment,
	wallDir,
	wallJoinExtensions,
	wallLength,
	wallNormal,
} from "./geometry";
import type { Box, Level, Luminaire, MechanismKind, Settings, Vec2, Wall } from "./model";

/** Punkt w przestrzeni sceny [m]: `y` to wysokość nad posadzką kondygnacji. */
export type Vec3 = { x: number; y: number; z: number };

/** Rzut (x, y) → scena (x, wysokość, z). Jedyne miejsce zamiany osi. */
export const toScene = (p: Vec2, height = 0): Vec3 => ({ x: p.x, y: height, z: p.y });

/**
 * Kawałek ściany jako prostopadłościan: środek, wymiary i obrót wokół pionu.
 * Trzymamy to zamiast gotowej siatki, żeby rdzeń nie zależał od three.js —
 * widok robi z tego `boxGeometry` w jednej linii.
 */
export type WallSolid = {
	wallId: string;
	/** Środek bryły w scenie. */
	center: Vec3;
	/** Długość × grubość × wysokość [m]. */
	size: { length: number; thickness: number; height: number };
	/** Obrót wokół osi pionowej [rad], 0 = ściana wzdłuż osi X. */
	rotationY: number;
	structural: boolean;
	/**
	 * Rola kawałka — do rozpoznania na rysunku i w testach. `full` to ściana bez
	 * otworu, `pier` filarek między otworami, `lintel` nadproże nad otworem,
	 * `sill` podokiennik pod oknem.
	 */
	part: "full" | "pier" | "lintel" | "sill";
};

/** Kąt ściany w scenie: obrót wokół pionu, liczony od osi X. */
const wallAngle = (wall: Wall): number => {
	const d = wallDir(wall);
	// oś Z sceny biegnie tam, gdzie Y rzutu, więc znak kąta jest odwrotny
	return -Math.atan2(d.y, d.x);
};

/**
 * Ściany pocięte na prostopadłościany z uwzględnieniem otworów.
 *
 * Otwór NIE jest tu odejmowany bryłowo (CSG): ściana z drzwiami to filarki po
 * bokach plus nadproże, a z oknem dodatkowo podokiennik — same prostopadłościany.
 * CSG wymagałoby biblioteki (`three-bvh-csg`) i liczenia siatek przy każdej
 * zmianie rzutu, a daje dokładnie ten sam obraz: otwór w ścianie prostej jest
 * prostokątny. Podział zostaje w rdzeniu, więc da się go sprawdzić testem.
 */
export function wallSolids(level: Level): WallSolid[] {
	const out: WallSolid[] = [];
	for (const wall of level.walls) {
		const length = wallLength(wall);
		const angle = wallAngle(wall);
		const H = level.height;
		// wykończenie narożnika: bryła wychodzi poza oś, żeby nie było schodka
		const ext = wallJoinExtensions(wall, level.walls);

		/** Kawałek od `from` do `to` wzdłuż ściany, od `bottom` do `top` wzwyż. */
		const piece = (
			from: number,
			to: number,
			bottom: number,
			top: number,
			part: WallSolid["part"],
		) => {
			const len = to - from;
			const h = top - bottom;
			// zerowe i ujemne kawałki wypadają: drzwi dobite do narożnika nie mają
			// filarka, okno pod sam strop nie ma nadproża
			if (len <= 1e-6 || h <= 1e-6) return;
			const mid = pointAlong(wall, from + len / 2);
			out.push({
				wallId: wall.id,
				center: toScene(mid, bottom + h / 2),
				size: { length: len, thickness: wall.thickness, height: h },
				rotationY: angle,
				structural: wall.structural,
				part,
			});
		};

		// otwory tej ściany, przycięte do niej i posortowane wzdłuż
		const holes = level.openings
			.filter((o) => o.wallId === wall.id)
			.map((o) => ({
				from: Math.max(0, Math.min(length, o.off)),
				to: Math.max(0, Math.min(length, o.off + o.width)),
				bottom: Math.max(0, Math.min(H, o.sill)),
				top: Math.max(0, Math.min(H, o.sill + o.height)),
			}))
			.filter((o) => o.to - o.from > 1e-6 && o.top - o.bottom > 1e-6)
			.sort((a, b) => a.from - b.from);

		if (!holes.length) {
			piece(-ext.a, length + ext.b, 0, H, "full");
			continue;
		}

		let cursor = -ext.a;
		for (const hole of holes) {
			// otwory zachodzące na siebie (błąd rysunku) nie mogą dać ujemnego filarka
			if (hole.from > cursor) piece(cursor, hole.from, 0, H, "pier");
			piece(hole.from, hole.to, 0, hole.bottom, "sill");
			piece(hole.from, hole.to, hole.top, H, "lintel");
			cursor = Math.max(cursor, hole.to);
		}
		piece(cursor, length + ext.b, 0, H, "pier");
	}
	return out;
}

/**
 * Element budowlany otworu: ościeżnica, skrzydło drzwi, szyba, parapet.
 * Ten sam kształt danych co `WallSolid`, bo widok robi z nich to samo —
 * prostopadłościan o zadanym środku i obrocie.
 */
export type OpeningPart = {
	openingId: string;
	kind: "door" | "window" | "passage";
	role: "frame" | "leaf" | "glass" | "sill";
	center: Vec3;
	size: { length: number; thickness: number; height: number };
	rotationY: number;
};

/** Grubości elementów budowlanych [m] — wymiary typowe, nie z normy. */
const BUILD = {
	/** Ościeżnica: listwa wokół otworu. */
	frame: 0.06,
	/** Skrzydło drzwi. */
	leaf: 0.04,
	/** Szyba (pakiet). */
	glass: 0.024,
	/** Parapet: grubość płyty i ile wystaje w pokój poza lico ściany. */
	sillSlab: 0.03,
	sillOverhang: 0.05,
};

/**
 * Otwory jako elementy budowlane — to, co odróżnia „dziurę w ścianie" od okna.
 *
 * Kierunku otwierania drzwi **nie ma w modelu** (tak samo jak na rzucie, patrz
 * `drawOpening`), więc skrzydło stoi zawsze po tej samej stronie: zawias na
 * początku otworu, skrzydło uchylone o 90°. Rzut rysuje łuk dokładnie w tę samą
 * stronę — dwa widoki mają kłamać tak samo albo wcale.
 */
export function openingParts(level: Level): OpeningPart[] {
	const out: OpeningPart[] = [];
	for (const opening of level.openings) {
		const wall = level.walls.find((w) => w.id === opening.wallId);
		if (!wall) continue;
		const len = wallLength(wall);
		const from = Math.max(0, Math.min(len, opening.off));
		const to = Math.max(0, Math.min(len, opening.off + opening.width));
		const width = to - from;
		if (width <= 1e-6) continue;
		const bottom = Math.max(0, Math.min(level.height, opening.sill));
		const top = Math.max(0, Math.min(level.height, opening.sill + opening.height));
		const height = top - bottom;
		if (height <= 1e-6) continue;

		const angle = wallAngle(wall);
		const n = wallNormal(wall);
		const mid = pointAlong(wall, from + width / 2);
		const push = (
			role: OpeningPart["role"],
			at: Vec2,
			y: number,
			size: OpeningPart["size"],
			rot = angle,
		) =>
			out.push({
				openingId: opening.id,
				kind: opening.kind,
				role,
				center: toScene(at, y),
				size,
				rotationY: rot,
			});

		// ościeżnica: dwa boki i nadproże, listwy na całą grubość ściany
		if (opening.kind !== "passage") {
			const f = BUILD.frame;
			for (const side of [-1, 1] as const) {
				const at = pointAlong(wall, from + width / 2 + (side * (width - f)) / 2);
				push("frame", at, bottom + height / 2, {
					length: f,
					thickness: wall.thickness,
					height,
				});
			}
			push("frame", mid, top - f / 2, { length: width, thickness: wall.thickness, height: f });
		}

		if (opening.kind === "door") {
			// skrzydło uchylone o 90°: zawias na początku otworu, płyta prostopadle
			// do ściany. `-wallNormal`, bo tam rzut rysuje łuk otwierania.
			const hinge = pointAlong(wall, from);
			const leafCenter = {
				x: hinge.x - n.x * (width / 2),
				y: hinge.y - n.y * (width / 2),
			};
			push(
				"leaf",
				leafCenter,
				bottom + (height - BUILD.frame) / 2,
				{ length: width - BUILD.frame, thickness: BUILD.leaf, height: height - BUILD.frame },
				angle + Math.PI / 2,
			);
		}

		if (opening.kind === "window") {
			push("glass", mid, bottom + height / 2, {
				length: width - 2 * BUILD.frame,
				thickness: BUILD.glass,
				height: height - 2 * BUILD.frame,
			});
			// parapet: płyta pod oknem, wystająca w pokój
			push(
				"sill",
				{ x: mid.x + (n.x * BUILD.sillOverhang) / 2, y: mid.y + (n.y * BUILD.sillOverhang) / 2 },
				bottom - BUILD.sillSlab / 2,
				{
					length: width + 2 * BUILD.frame,
					thickness: wall.thickness + BUILD.sillOverhang,
					height: BUILD.sillSlab,
				},
			);
		}
	}
	return out;
}

/** Osprzęt w przestrzeni: gdzie stoi, w którą stronę patrzy i co narysować. */
export type Fixture3d = {
	id: string;
	kind: "box" | "luminaire";
	at: Vec3;
	/**
	 * Aparaty do narysowania — te same grupy co na rzucie (`symbolGroups`),
	 * żeby ramka „łącznik + gniazdo" wyglądała w obu widokach tak samo.
	 * Oprawa ma zamiast tego `luminaireKind`.
	 */
	symbols: { kind: MechanismKind; variant: string; count: number }[];
	/** Rodzaj oprawy (`ceiling`/`wall`…) — tylko dla `kind === "luminaire"`. */
	luminaireKind?: string;
	/**
	 * Normalna lica ściany, w którą wpuszczony jest osprzęt — po niej widok
	 * obraca symbol. Oprawa sufitowa nie ma ściany, więc patrzy w dół.
	 */
	normal: Vec3;
	/**
	 * Obwody, na których wiszą aparaty tej puszki — LISTA, bo ramka „gniazdo +
	 * łącznik" normalnie siedzi na dwóch (CLAUDE.md zasada 3). Pusta znaczy
	 * „nieprzypisany", a nie „błąd": audyt ma na to własną regułę.
	 */
	circuitIds: string[];
};

/** Obwody aparatów puszki, bez powtórzeń i bez pustych. */
function boxCircuits(box: Box): string[] {
	const out: string[] = [];
	for (const m of box.mechanisms)
		if (m.circuitId && !out.includes(m.circuitId)) out.push(m.circuitId);
	return out;
}

/** Odsunięcie symbolu od lica ściany [m], żeby nie tonął w murze. */
const FACE_OFFSET = 0.01;

/**
 * Miejsce i zwrot osprzętu na licu ściany. Wyjęte z `fixturePoints3d`, bo
 * podgląd „duch" pod kursorem liczy dokładnie to samo — a duch, który stoi
 * choćby o centymetr obok miejsca, gdzie klik postawi puszkę, jest gorszy niż
 * brak podglądu: obiecuje coś, czego nie dotrzyma.
 */
export function wallFacePose(
	wall: Wall,
	off: number,
	side: 1 | -1,
	h: number,
): { at: Vec3; normal: Vec3 } {
	const p = pointAlong(wall, off);
	const n = wallNormal(wall);
	const d = (side * wall.thickness) / 2 + side * FACE_OFFSET;
	return {
		at: { x: p.x + n.x * d, y: h, z: p.y + n.y * d },
		normal: { x: n.x * side, y: 0, z: n.y * side },
	};
}

/**
 * Pozioma prowadnica wysokości montażu na licu ściany. Widok robi z tego cienki
 * prostopadłościan, nie linię: `lineBasicMaterial` ignoruje `linewidth` na
 * większości sprzętu, więc linia z dwóch metrów znika.
 */
export type HeightGuide = {
	h: number;
	label: string;
	/** Środek paska na licu ściany, jego długość i obrót wokół pionu. */
	center: Vec3;
	length: number;
	rotationY: number;
	/** Gdzie postawić podpis — przy początku ściany, żeby nie zasłaniał środka. */
	labelAt: Vec3;
	/** Zwrot lica — po nim widok obraca podpis. */
	normal: Vec3;
};

/**
 * Rodzaje wyznaczające prowadnice. Trzy, nie wszystkie dziewięć: prowadnice mają
 * uczyć wysokości przy okazji pracy, a nie zamieniać ścianę w papier w linie.
 * Gniazdo 0,30 / łącznik 1,05 / 400 V 1,40 to trzy poziomy z `docs/NORMY.md` §3,
 * a wartości i tak idą z ustawień projektu — nie z literałów.
 */
const GUIDE_KINDS = ["socket", "switch", "socket400"] as const;

export function heightGuides(
	wall: Wall,
	side: 1 | -1,
	heights: Settings["heights"],
): HeightGuide[] {
	const length = wallLength(wall);
	const out: HeightGuide[] = [];
	for (const kind of GUIDE_KINDS) {
		const h = heights[kind];
		// dwa rodzaje na tej samej wysokości dają jedną prowadnicę, nie dwie
		// nałożone na siebie — inaczej migoczą i podpisy zachodzą na siebie
		if (out.some((g) => Math.abs(g.h - h) < 1e-6)) continue;
		const mid = wallFacePose(wall, length / 2, side, h);
		const label = wallFacePose(wall, Math.min(0.6, length / 2), side, h);
		out.push({
			h,
			label: `${MECHANISM_LABELS[kind]} ${h.toFixed(2).replace(".", ",")} m`,
			center: mid.at,
			length,
			rotationY: wallAngle(wall),
			labelAt: label.at,
			normal: mid.normal,
		});
	}
	return out;
}

export function fixturePoints3d(level: Level): Fixture3d[] {
	const out: Fixture3d[] = [];
	for (const box of level.boxes) {
		const anchor = box.anchor;
		if (anchor.kind === "free") {
			out.push({
				id: box.id,
				kind: "box",
				at: { x: anchor.x, y: box.h, z: anchor.y },
				normal: { x: 0, y: 1, z: 0 },
				symbols: symbolGroups(box),
				circuitIds: boxCircuits(box),
			});
			continue;
		}
		const wall = level.walls.find((w) => w.id === anchor.wallId);
		if (!wall) continue;
		const pose = wallFacePose(wall, anchor.off, anchor.side, box.h);
		out.push({
			id: box.id,
			kind: "box",
			at: pose.at,
			normal: pose.normal,
			symbols: symbolGroups(box),
			circuitIds: boxCircuits(box),
		});
	}
	for (const lum of level.luminaires) {
		out.push({
			id: lum.id,
			kind: "luminaire",
			// `h` opraw jest opcjonalne: brak znaczy „pod stropem"
			at: { x: lum.at.x, y: lum.h ?? level.height, z: lum.at.y },
			normal: { x: 0, y: -1, z: 0 },
			symbols: [],
			luminaireKind: lum.kind,
			circuitIds: lum.circuitId ? [lum.circuitId] : [],
		});
	}
	return out;
}

/**
 * Odwrotność `fixturePoints3d`: punkt kliknięty na ścianie w 3D → kotwica
 * osprzętu i wysokość montażu.
 *
 * To jest cały powód, dla którego 3D nie wymaga zmian w modelu: kotwica jest
 * parametryczna (`{wallId, off, side}`), więc kliknięcie w lico ściany daje
 * dokładnie te trzy liczby, a wysokość bierze się wprost z `y` punktu.
 * Gdyby osprzęt miał sztywne x/y — jak w poprzedniku — trzeba by tu zgadywać,
 * do której ściany należy.
 */
export function pickToAnchor(
	point: Vec3,
	wall: Wall,
	level: Level,
): { anchor: { kind: "wall"; wallId: string; off: number; side: 1 | -1 }; h: number } | null {
	const flat: Vec2 = { x: point.x, y: point.z };
	const { t } = projectOnSegment(flat, wall.a, wall.b);
	const off = t * wallLength(wall);
	const n = wallNormal(wall);
	// po której stronie lica: znak rzutu wektora „od osi ściany do punktu"
	const sign = (flat.x - wall.a.x) * n.x + (flat.y - wall.a.y) * n.y;
	const h = Math.min(Math.max(0, point.y), level.height);
	return {
		anchor: { kind: "wall", wallId: wall.id, off, side: sign >= 0 ? 1 : -1 },
		h,
	};
}

/**
 * Prostokąt otaczający kondygnację [m] — do ustawienia kamery i podłogi.
 * Pusta kondygnacja dostaje kwadrat 10 m, żeby scena nie startowała w punkcie.
 */
export function levelBounds(level: Level): { min: Vec2; max: Vec2; center: Vec2; span: number } {
	let x0 = Number.POSITIVE_INFINITY;
	let y0 = Number.POSITIVE_INFINITY;
	let x1 = Number.NEGATIVE_INFINITY;
	let y1 = Number.NEGATIVE_INFINITY;
	for (const w of level.walls) {
		x0 = Math.min(x0, w.a.x, w.b.x);
		y0 = Math.min(y0, w.a.y, w.b.y);
		x1 = Math.max(x1, w.a.x, w.b.x);
		y1 = Math.max(y1, w.a.y, w.b.y);
	}
	if (!Number.isFinite(x0)) {
		x0 = 0;
		y0 = 0;
		x1 = 10;
		y1 = 10;
	}
	return {
		min: { x: x0, y: y0 },
		max: { x: x1, y: y1 },
		center: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 },
		span: Math.max(x1 - x0, y1 - y0, 1),
	};
}

/** Puszki i oprawy tej kondygnacji, po id — widok potrzebuje ich do zaznaczania. */
export const fixtureById = (level: Level, id: string): Box | Luminaire | undefined =>
	level.boxes.find((b) => b.id === id) ?? level.luminaires.find((l) => l.id === id);
