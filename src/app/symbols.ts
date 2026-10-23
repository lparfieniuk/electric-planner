/**
 * Symbole osprzętu na rzucie — kształty wg PN-EN 60617-11, przerysowane z
 * tablic pozycji normowych (źródła i status każdego kształtu: docs/NORMY.md §1,
 * znaczniki 🟡). Pozycje bez zweryfikowanego kształtu zostają przy konwencjach
 * projektowych i są oznaczone `provisional` — nic nie jest zgadywane „z pamięci".
 */

import { wallNormal } from "@/core/geometry";
import type { Anchor, MechanismKind, Opening, Vec2, Wall, WetFixture } from "@/core/model";
import { ZONE2_R } from "@/core/zones";
import { palette } from "./palette";

/**
 * Kolory bierzemy z palety obowiązującej dla trwającego rysowania, nie ze
 * stałych: ten sam `drawBox` idzie na ekran (jasny symbol na ciemnym tle)
 * i na papier (czarna kreska na bieli). Patrz `palette.ts` i ADR 0012.
 */
const COLORS = {
	get symbol() {
		return palette().symbol;
	},
	get selected() {
		return palette().symbolSelected;
	},
	get opening() {
		return palette().opening;
	},
	get sill() {
		return palette().sill;
	},
};

/** Rodzaje bez zweryfikowanego symbolu normowego — litera w kółku. */
const PROVISIONAL_GLYPH: Partial<Record<MechanismKind, string>> = {
	sensor: "C",
	outlet: "W",
	// 400 V rysujemy jak odpowiednik 230 V z literą — kształtu normowego dla
	// gniazda trójfazowego nie mamy zweryfikowanego (docs/NORMY.md §1)
	socket400: "3",
	outlet400: "3",
};

/**
 * Kąt od puszki w stronę osi ściany — tam gdzie norma chce trzonek gniazda.
 * Puszka wolnostojąca nie ma kierunku; rysujemy jakby ściana była u góry.
 */
export function boxFacing(box: Anchor, walls: Wall[]): number {
	if (box.kind !== "wall") return -Math.PI / 2;
	const wall = walls.find((w) => w.id === box.wallId);
	if (!wall) return -Math.PI / 2;
	const n = wallNormal(wall);
	return Math.atan2(-n.y * box.side, -n.x * box.side);
}

/**
 * Otwór na rzucie. Ściana jest już przerwana (`wallSolidSpans`), więc tutaj
 * dorysowujemy tylko to, co odróżnia drzwi od okna od przejścia.
 *
 * `a`/`b` to krawędzie otworu w pikselach, `thickness` — grubość ściany w px.
 */
export function drawOpening(
	ctx: CanvasRenderingContext2D,
	opening: Opening,
	a: Vec2,
	b: Vec2,
	thickness: number,
	selected: boolean,
) {
	const width = Math.hypot(b.x - a.x, b.y - a.y);
	const angle = Math.atan2(b.y - a.y, b.x - a.x);
	const half = Math.max(1, thickness) / 2;

	ctx.save();
	ctx.translate(a.x, a.y);
	ctx.rotate(angle);
	ctx.strokeStyle = selected ? COLORS.selected : COLORS.opening;
	ctx.lineWidth = selected ? 2 : 1;

	// ościeżnica: krótkie kreski w poprzek ściany na obu krawędziach otworu
	ctx.beginPath();
	ctx.moveTo(0, -half);
	ctx.lineTo(0, half);
	ctx.moveTo(width, -half);
	ctx.lineTo(width, half);
	ctx.stroke();

	if (opening.kind === "door") {
		// skrzydło otwarte na 90° plus łuk otwierania — kierunek otwierania nie jest
		// jeszcze w modelu, więc zawsze w tę samą stronę
		ctx.beginPath();
		ctx.moveTo(0, 0);
		ctx.lineTo(0, -width);
		ctx.stroke();
		ctx.beginPath();
		ctx.arc(0, 0, width, -Math.PI / 2, 0);
		ctx.strokeStyle = selected ? COLORS.selected : COLORS.sill;
		ctx.stroke();
	} else if (opening.kind === "window") {
		// dwie kreski: rama zewnętrzna i wewnętrzna
		ctx.beginPath();
		ctx.moveTo(0, -half / 2);
		ctx.lineTo(width, -half / 2);
		ctx.moveTo(0, half / 2);
		ctx.lineTo(width, half / 2);
		ctx.stroke();
	}

	// Parapet to jedyna informacja, której nie widać z rzutu — opis w mm nad otworem.
	if (opening.kind === "window" && width > 30) {
		ctx.fillStyle = COLORS.sill;
		ctx.font = "10px system-ui";
		ctx.textAlign = "center";
		const flip = angle > Math.PI / 2 || angle < -Math.PI / 2;
		ctx.save();
		ctx.translate(width / 2, 0);
		if (flip) ctx.rotate(Math.PI);
		ctx.fillText(`p. ${Math.round(opening.sill * 1000)}`, 0, -half - 4);
		ctx.restore();
		ctx.textAlign = "start";
	}

	ctx.restore();
}

/**
 * Gniazdo wtykowe instalacyjne, PN-EN 60617 poz. 11-13-01: półkole płaską
 * stroną do ściany + trzonek od środka średnicy do ściany. Liczba gniazd jako
 * cyfra przy symbolu (poz. 11-13-02). Styk ochronny (poz. 11-13-04) to kreska
 * przez średnicę wystająca poza półkole. Po obróceniu układu lokalnego ściana
 * jest nad punktem (0,0), półkole wybrzusza się w pokój.
 */
function drawSocket(ctx: CanvasRenderingContext2D, count: number, pe: boolean): void {
	const r = 5.5;
	const stem = 3.5;
	ctx.beginPath();
	ctx.moveTo(0, 0);
	ctx.lineTo(0, -(r + stem));
	ctx.stroke();
	ctx.beginPath();
	ctx.arc(0, -(r + stem), r, 0, Math.PI);
	ctx.stroke();
	if (pe) {
		ctx.beginPath();
		ctx.moveTo(-r - 3, -(r + stem));
		ctx.lineTo(r + 3, -(r + stem));
		ctx.stroke();
	}
	if (count > 1) {
		ctx.fillStyle = COLORS.symbol;
		ctx.font = "8px system-ui";
		ctx.fillText(`${count}`, r + 2, -r);
	}
}

/**
 * Łącznik instalacyjny, PN-EN 60617 poz. 11-14-x: kółko z dźwigniami.
 * Ogólny/jednobiegunowy (11-14-01/-03) jedna dźwignia w pokój; świecznikowy
 * (11-14-05) para w rozsunięcie V; schodowy (11-14-06) dźwignie po obu
 * stronach kółka; krzyżowy (11-14-07) dwie pary w obie strony.
 *
 * Po obrocie układu lokalnego ściana jest NAD punktem (0,0), a oś Y canvasa
 * rośnie W DÓŁ ekranu — „w pokój" to więc kąt +π/2, nie −π/2.
 */
function drawSwitch(ctx: CanvasRenderingContext2D, variant: string, count: number): void {
	const r = 4.5;
	ctx.beginPath();
	ctx.arc(0, 0, r, 0, Math.PI * 2);
	ctx.stroke();

	const lever = (angle: number) => {
		ctx.beginPath();
		ctx.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
		ctx.lineTo(Math.cos(angle) * (r + 7), Math.sin(angle) * (r + 7));
		ctx.stroke();
	};

	const room = Math.PI / 2; // w pokój, od ściany która jest nad symbolem
	const spread = Math.PI / 4;
	const vShape = () => {
		lever(room - spread);
		lever(room + spread);
	};
	if (/cross|krzy/i.test(variant)) {
		lever(room - spread);
		lever(room + spread);
		lever(room - spread + Math.PI);
		lever(room + spread + Math.PI);
	} else if (/stair|schod/i.test(variant)) {
		lever(room);
		lever(room + Math.PI);
	} else if (/double|podwój|świecz|grup/i.test(variant)) {
		// podwójny/świecznikowy (11-14-05) — para w rozsunięcie V, nawet gdy
		// importer dał jeden mechanizm „l2" zamiast dwóch kluczy w puszcze
		vShape();
	} else if (count > 1) {
		vShape();
	} else {
		lever(room);
	}
}

/**
 * Wypust oświetleniowy, PN-EN 60617 poz. 11-15-01: odcinek zakończony
 * krzyżykiem ×.
 */
function drawLightOutlet(ctx: CanvasRenderingContext2D): void {
	const len = 12;
	const cross = 3;
	ctx.beginPath();
	ctx.moveTo(-len, 0);
	ctx.lineTo(len, 0);
	ctx.moveTo(len - cross, -cross);
	ctx.lineTo(len + cross, cross);
	ctx.moveTo(len - cross, cross);
	ctx.lineTo(len + cross, -cross);
	ctx.stroke();
}

/**
 * Gniazdo telekomunikacyjne, PN-EN 60617 poz. 11-13-09: baza jak gniazda +
 * litera rodzaju (norma podaje TP/FX/M/L/TV).
 */
function drawTelecom(ctx: CanvasRenderingContext2D, label: string): void {
	drawSocket(ctx, 1, false);
	ctx.fillStyle = COLORS.symbol;
	ctx.font = "7px system-ui";
	ctx.textAlign = "center";
	ctx.fillText(label, 0, 10);
	ctx.textAlign = "start";
}

/**
 * Odstęp między symbolami aparatów z jednej ramki [px ekranu]. Symbol jest poza
 * skalą rysunku (docs/NORMY.md §1.1), więc odstęp też — przy 1:100 rzeczywisty
 * rozstaw modułów (ok. 71 mm) byłby cieńszy od kreski. Wartość z czytelności
 * rysunku, nie z normy: tyle, żeby półkola gniazd się nie stykały.
 */
export const FRAME_SPREAD = 15;

/**
 * Puszka na rzucie. `facing` to kąt wektor od puszki DO ściany (domyślnie
 * ściana u góry); pusta puszka to małe kółko — konwencja projektowa.
 */
export function drawBox(
	ctx: CanvasRenderingContext2D,
	at: Vec2,
	glyphKind: MechanismKind | null,
	count: number,
	selected: boolean,
	facing = -Math.PI / 2,
	variant = "",
) {
	ctx.save();
	ctx.translate(at.x, at.y);
	ctx.rotate(facing + Math.PI / 2);
	ctx.strokeStyle = selected ? COLORS.selected : COLORS.symbol;
	ctx.lineWidth = selected ? 2 : 1.5;

	if (!glyphKind) {
		ctx.beginPath();
		ctx.arc(0, 0, 3, 0, Math.PI * 2);
		ctx.stroke();
		ctx.restore();
		return;
	}

	switch (glyphKind) {
		case "socket":
			drawSocket(ctx, count, /pe|uziem|ziemi/i.test(variant));
			break;
		case "switch":
			drawSwitch(ctx, variant, count);
			break;
		case "light":
			drawLightOutlet(ctx);
			break;
		case "data":
			drawTelecom(ctx, "LAN");
			break;
		case "tv":
			drawTelecom(ctx, "TV");
			break;
		default: {
			// provisional: brak zweryfikowanej pozycji normowej (docs/NORMY.md §1)
			ctx.beginPath();
			ctx.arc(0, 0, 6, 0, Math.PI * 2);
			ctx.stroke();
			ctx.fillStyle = selected ? COLORS.selected : COLORS.symbol;
			ctx.font = "bold 8px system-ui";
			ctx.textAlign = "center";
			ctx.textBaseline = "middle";
			ctx.fillText(PROVISIONAL_GLYPH[glyphKind] ?? "·", 0, 0.5);
			ctx.textAlign = "start";
			ctx.textBaseline = "alphabetic";
		}
	}
	ctx.restore();
}

/**
 * Oprawa, PN-EN 60617 poz. 11-15-03 (lampa ogólna): okrąg z pełnym
 * krzyżykiem ⊗ dla sufitowej; ścienna jak kinkiet (poz. 11-15-02): odcinek
 * zakończony rozwartym krzyżykiem bez grota.
 */
export function drawLuminaire(
	ctx: CanvasRenderingContext2D,
	at: Vec2,
	kind: string,
	selected: boolean,
) {
	const r = 8;
	ctx.save();
	ctx.strokeStyle = selected ? COLORS.selected : palette().luminaire;
	ctx.lineWidth = selected ? 2 : 1.5;

	if (kind === "wall") {
		// kinkiet: odcinek od ściany + rozchylone ramiona w miejscu oprawy
		ctx.beginPath();
		ctx.moveTo(at.x - r - 8, at.y);
		ctx.lineTo(at.x, at.y);
		ctx.moveTo(at.x, at.y);
		ctx.lineTo(at.x - 6, at.y + 5);
		ctx.moveTo(at.x, at.y);
		ctx.lineTo(at.x - 6, at.y - 5);
		ctx.stroke();
	} else {
		ctx.beginPath();
		ctx.arc(at.x, at.y, r, 0, Math.PI * 2);
		ctx.stroke();
		const c = r * Math.SQRT1_2;
		ctx.beginPath();
		ctx.moveTo(at.x - c, at.y - c);
		ctx.lineTo(at.x + c, at.y + c);
		ctx.moveTo(at.x + c, at.y - c);
		ctx.lineTo(at.x - c, at.y + c);
		ctx.stroke();
	}
	ctx.restore();
}

/**
 * Rozdzielnica, PN-EN 60617 poz. 11-12-07: prostokąt z grzebieniem kresek od
 * górnej krawędzi i wyprowadzeniem od dolnej. Opis RZ obok, żeby na wydruku
 * nie było wątpliwości, co jest czym.
 */
export function drawBoard(ctx: CanvasRenderingContext2D, at: Vec2, selected: boolean): void {
	const w = 22;
	const h = 13;
	const teeth = 4;
	ctx.save();
	ctx.strokeStyle = selected ? COLORS.selected : palette().board;
	ctx.fillStyle = palette().boardFill;
	ctx.lineWidth = selected ? 2 : 1.5;
	ctx.fillRect(at.x - w / 2, at.y - h / 2, w, h);
	ctx.strokeRect(at.x - w / 2, at.y - h / 2, w, h);

	ctx.beginPath();
	for (let i = 1; i <= teeth; i++) {
		const x = at.x - w / 2 + (i * w) / (teeth + 1);
		ctx.moveTo(x, at.y - h / 2);
		ctx.lineTo(x, at.y - h / 2 - 4);
	}
	ctx.moveTo(at.x, at.y + h / 2);
	ctx.lineTo(at.x, at.y + h / 2 + 4);
	ctx.stroke();

	ctx.fillStyle = selected ? COLORS.selected : palette().boardLabel;
	ctx.font = "bold 9px system-ui";
	ctx.fillText("RZ", at.x + w / 2 + 4, at.y + 3);
	ctx.restore();
}

/** Pion: romb z pionową kreską — przebicie stropu wiążące kondygnacje (`provisional`). */
export function drawRiser(ctx: CanvasRenderingContext2D, at: Vec2, selected: boolean): void {
	const r = 9;
	ctx.save();
	ctx.strokeStyle = selected ? COLORS.selected : palette().riser;
	ctx.fillStyle = palette().riserFill;
	ctx.lineWidth = selected ? 2 : 1.5;
	ctx.beginPath();
	ctx.moveTo(at.x, at.y - r);
	ctx.lineTo(at.x + r, at.y);
	ctx.lineTo(at.x, at.y + r);
	ctx.lineTo(at.x - r, at.y);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	ctx.beginPath();
	ctx.moveTo(at.x, at.y - r / 2);
	ctx.lineTo(at.x, at.y + r / 2);
	ctx.stroke();
	ctx.restore();
}

/**
 * Wanna albo brodzik: obrys wyrobu + kreskowana granica strefy 2. Bez tej
 * granicy nie widać, dlaczego audyt zgłasza gniazdo „w strefie" — a to
 * pierwsze pytanie, jakie zadaje patrzący na rzut.
 */
export function drawWetFixture(
	ctx: CanvasRenderingContext2D,
	at: Vec2,
	fixture: WetFixture,
	scale: number,
	selected: boolean,
): void {
	const w = fixture.w * scale;
	const d = fixture.d * scale;
	const r = ZONE2_R * scale;
	ctx.save();
	ctx.translate(at.x, at.y);
	ctx.rotate((fixture.rot * Math.PI) / 180);

	ctx.strokeStyle = selected ? COLORS.selected : palette().wet;
	ctx.fillStyle = palette().wet;
	ctx.globalAlpha = 0.12;
	ctx.beginPath();
	ctx.roundRect(-w / 2, -d / 2, w, d, Math.min(8, scale * 0.08));
	ctx.fill();
	ctx.globalAlpha = 1;
	ctx.lineWidth = selected ? 2.5 : 1.5;
	ctx.stroke();

	ctx.globalAlpha = 0.75;
	ctx.setLineDash([5, 4]);
	ctx.lineWidth = 1.2;
	ctx.strokeStyle = palette().wet;
	ctx.beginPath();
	ctx.roundRect(-w / 2 - r, -d / 2 - r, w + 2 * r, d + 2 * r, r);
	ctx.stroke();
	ctx.setLineDash([]);

	if (scale >= 26) {
		ctx.globalAlpha = 1;
		ctx.fillStyle = palette().wetLabel;
		ctx.font = "10px sans-serif";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(fixture.kind === "bathtub" ? "wanna" : "brodzik", 0, 0);
	}
	ctx.restore();
}
