import { describe, expect, it } from "vitest";
import { parseDxf } from "./dxf";
import { Underlay } from "./model";
import { underlayToWorld } from "./underlay";

/** DXF to pary „kod grupy / wartość", każda w osobnej linii. */
const dxf = (...tuples: (string | number)[]) => tuples.map(String).join("\n");

const header = (insUnits: number | null) =>
	insUnits === null
		? ["0", "SECTION", "2", "HEADER", "0", "ENDSEC"]
		: ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", insUnits, "0", "ENDSEC"];

const line = (x1: number, y1: number, x2: number, y2: number) => [
	"0",
	"LINE",
	"8",
	"0",
	"10",
	x1,
	"20",
	y1,
	"11",
	x2,
	"21",
	y2,
];

const file = (insUnits: number | null, ...entities: (string | number)[][]) =>
	dxf(
		...header(insUnits),
		"0",
		"SECTION",
		"2",
		"ENTITIES",
		...entities.flat(),
		"0",
		"ENDSEC",
		"0",
		"EOF",
	);

describe("import DXF", () => {
	it("przelicza milimetry z nagłówka na metry", () => {
		const d = parseDxf(file(4, line(0, 0, 4200, 0)));
		expect(d.unitScale).toBe(0.001);
		expect(d.unitSource).toBe("header");
		expect(d.polylines).toHaveLength(1);
		expect(d.polylines[0][1].x).toBeCloseTo(4.2, 9);
	});

	it("odrzuca nagłówek, przy którym rysunek nie ma rozmiaru budynku", () => {
		// zmierzone na cudzym pliku: mieszkanie rysowane w METRACH deklaruje
		// $INSUNITS = 4 (mm), więc podkład wchodził jako 13 mm i znikał z rzutu
		const d = parseDxf(file(4, line(0, 0, 13, 0)));
		expect(d.unitSource).toBe("header-implausible");
		expect(d.declaredName).toBe("milimetry");
		expect(d.unitName).toBe("metry");
		expect(d.polylines[0][1].x).toBeCloseTo(13, 9);
	});

	it("nie nadpisuje nagłówka, gdy zgadywanie też nie trafia w budynek", () => {
		// rysunek detalu: 0,5 mm to nie budynek, ale żadna inna jednostka też nie
		// daje budynku — wtedy deklaracja zostaje, bo nie ma jej czym zastąpić
		const d = parseDxf(file(4, line(0, 0, 0.5, 0)));
		expect(d.unitSource).toBe("header");
		expect(d.unitScale).toBe(0.001);
	});

	it("wyciąga opisy z rysunku, ale nie łańcuchy wymiarowe", () => {
		// na rzucie architekta nazwy pomieszczeń siedzą w TEXT — bez nich audyt
		// nie rozpozna łazienki, bo reguła WET patrzy na nazwę pomieszczenia
		const text = (x: number, y: number, s: string) => [
			"0",
			"TEXT",
			"8",
			"A-ANNO",
			"10",
			x,
			"20",
			y,
			"40",
			0.3,
			"1",
			s,
		];
		const d = parseDxf(
			file(6, line(0, 0, 12, 0), text(2, 3, "ŁAZIENKA"), text(6, -1, "12000"), text(1, 1, "  ")),
		);
		expect(d.texts).toHaveLength(1);
		expect(d.texts[0].text).toBe("ŁAZIENKA");
		// oś Y odwrócona tak samo jak w polilniach, inaczej opis ląduje po drugiej
		// stronie rzutu niż pomieszczenie, które nazywa
		expect(d.texts[0].at).toEqual({ x: 2, y: -3 });
	});

	it("zostawia metry bez zmian", () => {
		const d = parseDxf(file(6, line(0, 0, 4.2, 0)));
		expect(d.unitScale).toBe(1);
		expect(d.polylines[0][1].x).toBeCloseTo(4.2, 9);
	});

	it("czyta też cale i stopy", () => {
		expect(parseDxf(file(1, line(0, 0, 100, 0))).polylines[0][1].x).toBeCloseTo(2.54, 9);
		expect(parseDxf(file(2, line(0, 0, 10, 0))).polylines[0][1].x).toBeCloseTo(3.048, 9);
	});

	it("odwraca oś Y — DXF ma ją w górę, rzut w dół", () => {
		// niesymetrycznie, bo na kwadracie odbicie nie jest widoczne
		const d = parseDxf(file(6, line(1, 2, 3, 8)));
		expect(d.polylines[0]).toEqual([
			{ x: 1, y: -2 },
			{ x: 3, y: -8 },
		]);
	});

	it("bez $INSUNITS zgaduje jednostkę z rozmiaru rysunku", () => {
		const big = parseDxf(file(null, line(0, 0, 12000, 8000)));
		expect(big.unitScale).toBe(0.001);
		expect(big.unitSource).toBe("guess");
		expect(big.polylines[0][1].x).toBeCloseTo(12, 9);

		const small = parseDxf(file(null, line(0, 0, 12, 8)));
		expect(small.unitScale).toBe(1);
		expect(small.polylines[0][1].x).toBeCloseTo(12, 9);
	});

	it("zgaduje centymetry — nie tylko milimetry albo metry", () => {
		// A5: dom 12 m narysowany w cm to 1200 jednostek. Stary próg mm/m dawał
		// tu metry, czyli budynek szerokości 1,2 km.
		const d = parseDxf(file(null, line(0, 0, 1200, 900)));
		expect(d.unitScale).toBe(0.01);
		expect(d.unitName).toBe("centymetry");
		expect(d.polylines[0][1].x).toBeCloseTo(12, 9);
	});

	it("decymetry zostają alternatywą, nie wyborem", () => {
		// 1200 jednostek to 12 m w cm albo 120 m w dm — oba są budynkiem, więc
		// wygrywa jednostka częstsza, a druga idzie do komunikatu
		const d = parseDxf(file(null, line(0, 0, 1200, 900)));
		expect(d.unitScale).toBe(0.01);
		expect(d.unitAlternatives).toContain("decymetry");
	});

	it("przy niejednoznacznym rozmiarze zgłasza jednostki, które też pasowały", () => {
		// 12 jednostek: metry (12 m) i stopy (3,66 m) mieszczą się w rzucie budynku
		const d = parseDxf(file(null, line(0, 0, 12, 8)));
		expect(d.unitScale).toBe(1);
		expect(d.unitAlternatives).toContain("stopy");
	});

	it("jednostka z nagłówka nie ma alternatyw — nie było czego zgadywać", () => {
		const d = parseDxf(file(4, line(0, 0, 12000, 0)));
		expect(d.unitSource).toBe("header");
		expect(d.unitAlternatives).toEqual([]);
	});

	it("rysunek spoza rozmiaru budynku wraca do starego progu mm/m", () => {
		// detal 5 mm: żadna jednostka nie daje wielkości budynku, ale podkład ma
		// się wczytać — lepszy strzał niż odmowa
		const tiny = parseDxf(file(null, line(0, 0, 5, 3)));
		expect(tiny.unitScale).toBe(1);
		const huge = parseDxf(file(null, line(0, 0, 900000, 500000)));
		expect(huge.unitScale).toBe(0.001);
	});

	it("zgaduje z rozmiaru rysunku, nie z odległości od zera układu", () => {
		// rzut w metrach we współrzędnych geodezyjnych: setki tysięcy jednostek od
		// początku układu, ale sam budynek ma kilkanaście metrów
		const d = parseDxf(file(null, line(500000, 300000, 500012, 300008)));
		expect(d.unitScale).toBe(1);
		expect(d.polylines[0][1].x - d.polylines[0][0].x).toBeCloseTo(12, 6);
	});

	it("jednostka spoza rzutu budynku (mile) też trafia do zgadywania", () => {
		expect(parseDxf(file(3, line(0, 0, 12000, 0))).unitSource).toBe("guess");
	});

	it("czyta polilinię, nie tylko odcinki", () => {
		const poly = [
			"0",
			"LWPOLYLINE",
			"8",
			"0",
			"90",
			3,
			"70",
			0,
			"10",
			0,
			"20",
			0,
			"10",
			4000,
			"20",
			0,
			"10",
			4000,
			"20",
			3000,
		];
		const d = parseDxf(file(4, poly));
		expect(d.polylines[0]).toHaveLength(3);
		expect(d.polylines[0][2]).toEqual({ x: 4, y: -3 });
	});

	it("pomija encje bez dwóch punktów i pusty rysunek", () => {
		const point = ["0", "POINT", "8", "0", "10", 1000, "20", 1000];
		expect(parseDxf(file(4, point)).polylines).toHaveLength(0);
		expect(parseDxf(file(4)).polylines).toHaveLength(0);
	});

	it("pusty rysunek bez nagłówka nie wywala się na zgadywaniu", () => {
		const d = parseDxf(file(null));
		expect(d.polylines).toHaveLength(0);
		expect(d.unitScale).toBe(1);
	});
});

describe("transformacja podkładu", () => {
	const base = (patch: Record<string, unknown> = {}) =>
		Underlay.parse({
			id: "u1",
			blobKey: "k",
			origin: { x: 0, y: 0 },
			scale: 1,
			...patch,
		});

	it("domyślnie podkład jest rastrem i jest widoczny", () => {
		const u = base();
		expect(u.kind).toBe("image");
		expect(u.visible).toBe(true);
		expect(u.opacity).toBe(0.5);
	});

	it("przesuwa i skaluje punkt podkładu", () => {
		const u = base({ origin: { x: 10, y: -4 }, scale: 0.01 });
		expect(underlayToWorld(u, { x: 200, y: 100 })).toEqual({ x: 12, y: -3 });
	});

	it("obraca wokół początku podkładu, nie wokół zera świata", () => {
		const u = base({ origin: { x: 5, y: 5 }, scale: 1, rotation: Math.PI / 2 });
		const p = underlayToWorld(u, { x: 2, y: 0 });
		expect(p.x).toBeCloseTo(5, 9);
		expect(p.y).toBeCloseTo(7, 9);
	});
});
