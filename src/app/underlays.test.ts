import { beforeEach, describe, expect, it, vi } from "vitest";
import { importDxf, loadPolylines } from "./underlays";

/** IndexedDB nie istnieje w Node — podmieniamy magazyn na mapę w pamięci. */
const store = new Map<string, unknown>();
vi.mock("idb-keyval", () => ({
	get: vi.fn(async (key: string) => store.get(key)),
	set: vi.fn(async (key: string, value: unknown) => {
		store.set(key, value);
	}),
}));

const dxfFile = (name: string, ...tuples: (string | number)[]) =>
	new File(
		[
			[
				"0",
				"SECTION",
				"2",
				"HEADER",
				"9",
				"$INSUNITS",
				"70",
				"4",
				"0",
				"ENDSEC",
				"0",
				"SECTION",
				"2",
				"ENTITIES",
				...tuples.map(String),
				"0",
				"ENDSEC",
				"0",
				"EOF",
			].join("\n"),
		],
		name,
	);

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

describe("import podkładu", () => {
	beforeEach(() => store.clear());

	it("zapisuje geometrię w IndexedDB, a w dokumencie zostawia sam klucz", async () => {
		const { underlay: u, notice } = await importDxf(dxfFile("parter.dxf", ...line(0, 0, 12000, 0)));
		expect(notice).toBeNull(); // jednostka z nagłówka, nie ma czego zgłaszać

		expect(u.kind).toBe("dxf");
		expect(u.name).toBe("parter.dxf");
		// w dokumencie nie ma geometrii — sam klucz do IndexedDB
		expect(Object.keys(u)).not.toContain("polylines");
		expect(JSON.stringify(u)).not.toContain("12000");
		expect(await loadPolylines(u.blobKey)).toEqual([
			[
				{ x: 0, y: 0 },
				{ x: 12, y: 0 },
			],
		]);
	});

	it("dosuwa rysunek odsunięty od zera układu do początku świata", async () => {
		// niesymetrycznie: przesunięcie w X inne niż w Y
		const { underlay: u } = await importDxf(
			dxfFile("geo.dxf", ...line(100000, 50000, 112000, 53000)),
		);
		// y w DXF rośnie w górę, więc po odbiciu górny róg to -53 m
		expect(u.origin).toEqual({ x: -100, y: 53 });
	});

	it("odmawia importu rysunku bez linii zamiast wstawiać pusty podkład", async () => {
		await expect(importDxf(dxfFile("puste.dxf"))).rejects.toThrow(/linii/i);
	});
});
