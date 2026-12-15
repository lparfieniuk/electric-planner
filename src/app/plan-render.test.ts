import { Context } from "svgcanvas";
import { describe, expect, it } from "vitest";
import { anchorOnWall } from "@/core/boxes";
import { outerExtent } from "@/core/dimensions";
import type { Level } from "@/core/model";
import {
	createBox,
	createLevel,
	createMechanism,
	createOpening,
	createWall,
	createWetFixture,
} from "@/core/project";
import { detectRooms } from "@/core/rooms";
import { ZONE2_R } from "@/core/zones";
import { PRINT_PALETTE, SCREEN_PALETTE } from "./palette";
import {
	drawTitleBlock,
	planBounds,
	renderPlan,
	SHEET,
	sheetLayout,
	sheetView,
	TITLE_H,
	toScreen,
	UNITS_PER_MM,
} from "./plan-render";

/**
 * Nagrywarka wywołań udająca kontekst 2D.
 *
 * Sedno wydruku wektorowego jest takie, że `renderPlan` NIE zna płótna — dostaje
 * dowolny obiekt o tym API i na papier idzie kontekst `svgcanvas`. Nagrywarka
 * sprawdza dokładnie ten warunek, i to bez przeglądarki: gdyby rysowanie
 * sięgnęło po coś spoza API kontekstu, test się wywali tutaj, a nie u użytkownika
 * przy wydruku.
 */
function recorder() {
	const calls: { name: string; args: unknown[] }[] = [];
	const props: Record<string, unknown> = {};
	const ctx = new Proxy(
		{},
		{
			get(_t, key: string) {
				if (key === "measureText") return (t: string) => ({ width: t.length * 6 });
				if (key in props) return props[key];
				return (...args: unknown[]) => {
					calls.push({ name: key, args });
				};
			},
			set(_t, key: string, value: unknown) {
				props[key] = value;
				calls.push({ name: `set:${key}`, args: [value] });
				return true;
			},
		},
	) as unknown as CanvasRenderingContext2D;

	return {
		ctx,
		calls,
		/** Wszystkie kolory, jakimi cokolwiek narysowano. */
		colors: () =>
			calls
				.filter((c) => c.name === "set:strokeStyle" || c.name === "set:fillStyle")
				.map((c) => String(c.args[0])),
		texts: () => calls.filter((c) => c.name === "fillText").map((c) => String(c.args[0])),
		named: (name: string) => calls.filter((c) => c.name === name),
	};
}

/** Pokój 4×3 ze ścianami 20 cm, jednym gniazdem i nazwą. */
function room(): Level {
	const level = createLevel("Parter", 0);
	level.walls.push(
		createWall({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.2),
		createWall({ x: 4, y: 0 }, { x: 4, y: 3 }, 0.2),
		createWall({ x: 4, y: 3 }, { x: 0, y: 3 }, 0.2),
		createWall({ x: 0, y: 3 }, { x: 0, y: 0 }, 0.2),
	);
	level.boxes.push(
		createBox(anchorOnWall(level.walls[0], { x: 2, y: 0 }), 0.3, [createMechanism("socket")]),
	);
	return level;
}

const input = (level: Level) => ({
	level,
	boards: [],
	risers: [],
	rooms: detectRooms(level.walls),
	view: { x: -1, y: -1, scale: 40 },
	width: 800,
	height: 600,
	dxfData: {},
	images: {},
});

describe("rzut rysuje się w dowolnym kontekście 2D", () => {
	it("rysuje ściany, powierzchnię pomieszczenia i wymiary bez płótna", () => {
		const rec = recorder();
		renderPlan(rec.ctx, input(room()));

		// cztery ściany, każda jedną kreską (bez otworów) — plus siatka
		expect(rec.named("stroke").length).toBeGreaterThanOrEqual(4);
		// powierzchnia i dwa łańcuchy: w świetle muru (3,8) i gabaryt po licach (4,2);
		// długość po osi (4,0) tylko przy zaznaczonej ścianie
		// w świetle muru: 3,8 × 2,8, jak wymiar „3800 mm" obok — nie 12,00 po osiach
		expect(rec.texts()).toContain("10,64 m²");
		expect(rec.texts()).toContain("3800 mm");
		expect(rec.texts()).toContain("4200 mm");
		expect(rec.texts()).not.toContain("oś 4000 mm");
	});

	it("łańcuch zewnętrzny mieści się na arkuszu także przy grubym murze i maksymalnej skali", () => {
		// mała kondygnacja z murem 0,3 — skala wydruku dobija do sufitu 400 px/m
		const level = room();
		for (const w of level.walls) w.thickness = 0.3;
		const view = sheetView(planBounds({ level, boards: [], risers: [], segments: null }));
		const ext = outerExtent(level.walls);
		if (!ext) throw new Error("brak gabarytu");
		const min = toScreen(ext.min, view);
		// linia 24 px od lica + podpis 7 px dalej + pół wysokości tekstu 11 px
		const reach = 24 + 7 + 6;
		expect(min.x - reach).toBeGreaterThanOrEqual(0);
		expect(min.y - reach).toBeGreaterThanOrEqual(0);
	});

	it("zaznaczona ściana pokazuje długość po osi — tę, którą się edytuje", () => {
		const rec = recorder();
		const level = room();
		renderPlan(rec.ctx, { ...input(level), selection: { kind: "wall", id: level.walls[0].id } });
		expect(rec.texts()).toContain("oś 4000 mm");
	});

	it("paleta ekranu maluje siatkę i nie maluje tła", () => {
		const rec = recorder();
		renderPlan(rec.ctx, input(room()), SCREEN_PALETTE);

		expect(rec.colors()).toContain(SCREEN_PALETTE.grid);
		expect(rec.colors()).toContain(SCREEN_PALETTE.wall);
		expect(rec.named("fillRect")).toHaveLength(0);
	});

	it("paleta wydruku maluje białe tło, pomija siatkę i rysuje czarną kreską", () => {
		const rec = recorder();
		renderPlan(rec.ctx, input(room()), PRINT_PALETTE);

		// tło jest jedynym `fillRect` — bez niego rysunek szedłby na przezroczyste
		expect(rec.named("fillRect")).toHaveLength(1);
		expect(rec.named("fillRect")[0].args).toEqual([0, 0, 800, 600]);
		expect(rec.colors()).toContain(PRINT_PALETTE.background);
		expect(rec.colors()).toContain(PRINT_PALETTE.wall);
		// siatka ekranu nie może przeciec na papier
		expect(rec.colors()).not.toContain(SCREEN_PALETTE.grid);
		expect(rec.colors()).not.toContain(SCREEN_PALETTE.wall);
	});

	it("symbol osprzętu dostaje kolor palety, nie stałą z modułu", () => {
		const screen = recorder();
		renderPlan(screen.ctx, input(room()), SCREEN_PALETTE);
		const print = recorder();
		renderPlan(print.ctx, input(room()), PRINT_PALETTE);

		expect(screen.colors()).toContain(SCREEN_PALETTE.symbol);
		expect(print.colors()).toContain(PRINT_PALETTE.symbol);
		expect(print.colors()).not.toContain(SCREEN_PALETTE.symbol);
	});

	it("paleta wraca do poprzedniej po rysowaniu", () => {
		const print = recorder();
		renderPlan(print.ctx, input(room()), PRINT_PALETTE);
		const after = recorder();
		renderPlan(after.ctx, input(room()));
		expect(after.colors()).toContain(SCREEN_PALETTE.wall);
	});
});

describe("kadr arkusza", () => {
	it("cały rysunek mieści się na arkuszu i jest wyśrodkowany", () => {
		const level = room();
		const bounds = planBounds({ level, boards: [], risers: [] });
		const view = sheetView(bounds);
		const min = toScreen(bounds.min, view);
		const max = toScreen(bounds.max, view);

		expect(min.x).toBeGreaterThanOrEqual(0);
		expect(min.y).toBeGreaterThanOrEqual(0);
		expect(max.x).toBeLessThanOrEqual(SHEET.w);
		// pas tabelki u dołu jest zarezerwowany — rzut nie wchodzi na nią
		expect(max.y).toBeLessThanOrEqual(SHEET.h - TITLE_H);
		// marginesy równe z obu stron — inaczej rzut ucieka w róg kartki
		expect(min.x).toBeCloseTo(SHEET.w - max.x, 6);
		expect(min.y).toBeCloseTo(SHEET.h - TITLE_H - max.y, 6);
	});

	it("mieszkanie idzie w 1:50 — metr na papierze to 20 mm", () => {
		const layout = sheetLayout({ min: { x: 0, y: 0 }, max: { x: 8, y: 6 } });
		expect(layout.scale).toBe(50);
		expect(layout.view.scale / UNITS_PER_MM).toBeCloseTo(20, 9);
	});

	it("większa kondygnacja spada do 1:100, za duża na 1:200 — bez skali", () => {
		expect(sheetLayout({ min: { x: 0, y: 0 }, max: { x: 30, y: 20 } }).scale).toBe(100);
		expect(sheetLayout({ min: { x: 0, y: 0 }, max: { x: 120, y: 90 } }).scale).toBeNull();
	});

	it("tabelka podaje skalę albo jej brak i bazę wymiarów", () => {
		const base = { project: "Dom", level: "Parter", elevation: 0, date: "2026-10-22" };
		const scaled = recorder();
		drawTitleBlock(scaled.ctx, { ...base, scale: 50 }, PRINT_PALETTE);
		expect(scaled.texts()).toContain("Skala 1:50 · 2026-10-22");
		expect(scaled.texts().some((t) => t.includes("w świetle muru surowego"))).toBe(true);
		const fitted = recorder();
		drawTitleBlock(fitted.ctx, { ...base, scale: null }, PRINT_PALETTE);
		expect(fitted.texts().some((t) => t.startsWith("Bez skali"))).toBe(true);
		// bez skali nie ma podziałki — kłamałaby
		expect(fitted.texts()).not.toContain("5 m");
	});

	it("podziałka 5 m ma długość pięciu metrów w skali arkusza", () => {
		const rec = recorder();
		drawTitleBlock(
			rec.ctx,
			{ project: "Dom", level: "Parter", elevation: 0, date: "2026-10-22", scale: 50 },
			PRINT_PALETTE,
		);
		const start = rec.named("moveTo")[0].args as number[];
		const end = rec.named("lineTo")[0].args as number[];
		// 5 m w 1:50 = 100 mm papieru
		expect((end[0] - start[0]) / UNITS_PER_MM).toBeCloseTo(100, 9);
	});

	it("tabelka siedzi w swoim pasie, a długa nazwa nie wychodzi za ramkę", () => {
		const rec = recorder();
		drawTitleBlock(
			rec.ctx,
			{ project: "X".repeat(200), level: "Parter", elevation: 0, date: "2026-10-22", scale: 50 },
			PRINT_PALETTE,
		);
		for (const c of rec.named("fillText")) {
			expect(c.args[2] as number).toBeGreaterThan(SHEET.h - TITLE_H);
			expect(c.args[2] as number).toBeLessThanOrEqual(SHEET.h);
		}
		expect(rec.texts()[0].length).toBeLessThanOrEqual(80);
		expect(rec.texts()[0].endsWith("…")).toBe(true);
		// stały wiersz o bazie wymiarów nie jest cięty
		expect(rec.texts()).toContain(
			"Wymiary w mm: wewnątrz w świetle muru surowego, na zewnątrz gabaryt po licach; bez tynku.",
		);
	});

	it("obrys obejmuje strefę wilgotną wanny, nie sam jej środek", () => {
		const level = room();
		const plain = planBounds({ level, boards: [], risers: [] });
		// wanna dosunięta do ściany północnej — tak stoi w praktyce
		level.wetFixtures.push(createWetFixture("bathtub", { x: 2, y: 2.6 }));
		const withTub = planBounds({ level, boards: [], risers: [] });

		const tub = level.wetFixtures[0];
		// obrys strefy 2 sięga ZONE2_R poza krawędź wanny — w metrach, więc przy
		// skali wydruku nie maleje i musi się zmieścić na arkuszu
		expect(withTub.max.y).toBeGreaterThan(plain.max.y);
		expect(withTub.max.y).toBeGreaterThanOrEqual(tub.at.y + tub.d / 2 + ZONE2_R);
	});

	it("obrys obejmuje trasy przewodów, gdy idą na wydruk", () => {
		const level = room();
		const bare = planBounds({ level, boards: [], risers: [] });
		const routed = planBounds({
			level,
			boards: [],
			risers: [],
			segments: [
				{
					pts: [
						{ x: -5, y: 1 },
						{ x: 1, y: 1 },
					],
					color: "#fff",
				} as never,
			],
		});
		expect(routed.min.x).toBeLessThan(bare.min.x);
	});

	it("obrys obejmuje grubość ściany i łuk drzwi, nie same osie", () => {
		const level = room();
		const plain = planBounds({ level, boards: [], risers: [] });
		level.openings.push(createOpening(level.walls[0].id, "door", 1, 0.9));
		const withDoor = planBounds({ level, boards: [], risers: [] });

		// oś ściany zaczyna się w 0, obrys musi wyjść poza nią
		expect(plain.min.x).toBeLessThan(0);
		// drzwi w ścianie południowej: łuk wychodzi w OSI Y, więc obrys rośnie
		// tam, a nie równo z każdej strony
		expect(withDoor.min.y).toBeLessThan(plain.min.y);
		expect(withDoor.min.x).toBe(plain.min.x);
	});
});

/**
 * Najmniejszy dokument, jakiego potrzebuje `svgcanvas` — sprawdzone w źródle
 * `node_modules/svgcanvas/context.js`: pakiet tworzy węzły przez
 * `createElementNS`/`createElement`/`createTextNode` i składa je
 * `appendChild`/`setAttribute`. Dzięki opcji `document` (w. 252) idzie to bez
 * przeglądarki i bez `jsdom` — a bez tego testu deklaracja `src/svgcanvas.d.ts`
 * byłaby obietnicą, której nic nie sprawdza.
 */
type FakeNode = {
	nodeName: string;
	attrs: Record<string, string>;
	childNodes: FakeNode[];
	children: FakeNode[];
	parentNode: FakeNode | null;
	textContent: string;
	style: Record<string, string>;
	setAttribute(k: string, v: unknown): void;
	setAttributeNS(ns: string | null, k: string, v: unknown): void;
	getAttribute(k: string): string | null;
	appendChild(n: FakeNode): FakeNode;
	removeChild(n: FakeNode): FakeNode;
};

function fakeDocument() {
	const node = (nodeName: string): FakeNode => {
		const n: FakeNode = {
			nodeName,
			attrs: {},
			childNodes: [],
			children: [],
			parentNode: null,
			textContent: "",
			// `__applyText` tworzy `<span>` i czyta z niego `style`, żeby rozłożyć
			// skrót `font` na rodzinę/rozmiar/wagę. To wymaga parsera CSS, którego
			// w node nie ma — puste pola dają `<text>` bez atrybutów czcionki
			// i to wystarcza, żeby sprawdzić, że drzewo w ogóle powstaje.
			style: {},
			setAttribute(k, v) {
				n.attrs[k] = String(v);
			},
			setAttributeNS(_ns, k, v) {
				n.attrs[k] = String(v);
			},
			getAttribute: (k) => n.attrs[k] ?? null,
			appendChild(child) {
				child.parentNode = n;
				n.childNodes.push(child);
				n.children.push(child);
				return child;
			},
			removeChild(child) {
				n.childNodes = n.childNodes.filter((x) => x !== child);
				n.children = n.children.filter((x) => x !== child);
				return child;
			},
		};
		return n;
	};
	return {
		createElement: (tag: string) => node(tag),
		createElementNS: (_ns: string, tag: string) => node(tag),
		createTextNode: (text: string) => {
			const n = node("#text");
			n.textContent = text;
			return n;
		},
	} as unknown as Document;
}

/**
 * Macierz przekształcenia 2×3, której `svgcanvas` szuka w globalnym
 * `DOMMatrix` — przeglądarka ją ma, node nie. Pakiet używa z niej dokładnie
 * `a`…`f`, `multiply`, `translate` i `scale` (sprawdzone w `context.js`),
 * więc tyle wystarczy; to nie jest implementacja `DOMMatrix`.
 */
class Affine {
	a = 1;
	b = 0;
	c = 0;
	d = 1;
	e = 0;
	f = 0;
	constructor(v?: number[]) {
		if (v) [this.a, this.b, this.c, this.d, this.e, this.f] = v;
	}
	multiply(m: Affine): Affine {
		return new Affine([
			this.a * m.a + this.c * m.b,
			this.b * m.a + this.d * m.b,
			this.a * m.c + this.c * m.d,
			this.b * m.c + this.d * m.d,
			this.a * m.e + this.c * m.f + this.e,
			this.b * m.e + this.d * m.f + this.f,
		]);
	}
	translate(x: number, y: number): Affine {
		return this.multiply(new Affine([1, 0, 0, 1, x, y]));
	}
	scale(x: number, y = x): Affine {
		return this.multiply(new Affine([x, 0, 0, y, 0, 0]));
	}
}

/** Punkt przekształcany macierzą — druga rzecz, której `svgcanvas` szuka w oknie. */
class Point {
	x: number;
	y: number;
	constructor(x: number, y: number) {
		this.x = x;
		this.y = y;
	}
	matrixTransform(m: Affine): Point {
		return new Point(m.a * this.x + m.c * this.y + m.e, m.b * this.x + m.d * this.y + m.f);
	}
}

/** Wszystkie węzły drzewa, wszerz. */
function flatten(root: FakeNode): FakeNode[] {
	const out: FakeNode[] = [];
	const walk = (n: FakeNode) => {
		out.push(n);
		for (const c of n.childNodes) walk(c);
	};
	walk(root);
	return out;
}

describe("rzut przechodzi przez prawdziwy svgcanvas", () => {
	const svgTree = () => {
		// biome-ignore lint/suspicious/noExplicitAny: podstawiamy globalny DOMMatrix, którego node nie ma
		(globalThis as any).DOMMatrix = Affine;
		// biome-ignore lint/suspicious/noExplicitAny: jw.
		(globalThis as any).DOMPoint = Point;
		// `__applyText` (context.js:947) sięga po GLOBALNY `document`, mimo że
		// konstruktor przyjmuje własny — bez tego pakiet nie narysuje tekstu poza
		// przeglądarką. To ograniczenie biblioteki, nie nasze.
		// biome-ignore lint/suspicious/noExplicitAny: jw.
		(globalThis as any).document = fakeDocument();
		const ctx = new Context({
			width: SHEET.w,
			height: SHEET.h,
			document: fakeDocument(),
			// pomiar tekstu robi normalnie prawdziwe płótno; w node podstawiamy
			// zaślepkę, żeby pakiet nie wołał `createElement("canvas").getContext`
			ctx: { measureText: (t: string) => ({ width: t.length * 6 }) } as CanvasRenderingContext2D,
		});
		const level = room();
		renderPlan(
			ctx as unknown as CanvasRenderingContext2D,
			{
				...input(level),
				width: SHEET.w,
				height: SHEET.h,
				view: sheetView(planBounds({ level, boards: [], risers: [] })),
			},
			PRINT_PALETTE,
		);
		return flatten(ctx.getSvg() as unknown as FakeNode);
	};

	it("składa drzewo SVG: ściany jako ścieżki, wymiary jako tekst", () => {
		const nodes = svgTree();

		const paths = nodes.filter((n) => n.nodeName === "path");
		expect(paths.length).toBeGreaterThan(0);
		// ściana idzie czarną kreską o grubości muru, nie domyślną
		expect(paths.some((n) => n.getAttribute("stroke") === PRINT_PALETTE.wall)).toBe(true);

		const texts = nodes.filter((n) => n.nodeName === "#text").map((n) => n.textContent);
		expect(texts).toContain("3800 mm");
		expect(texts).toContain("4200 mm");
		expect(texts).toContain("10,64 m²");
	});

	it("tło arkusza jest białym prostokątem na całą stronę", () => {
		const rect = svgTree().find(
			(n) => n.nodeName === "rect" && n.getAttribute("fill") === PRINT_PALETTE.background,
		);
		expect(rect?.getAttribute("width")).toBe(String(SHEET.w));
		expect(rect?.getAttribute("height")).toBe(String(SHEET.h));
	});
});
