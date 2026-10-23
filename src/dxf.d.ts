/**
 * Pakiet `dxf` (MIT, 5.3.x) nie ma własnych typów. Deklarujemy tylko to, czego
 * używamy w `src/core/dxf.ts` — reszta API (SVG, denormalizacja) nas nie dotyczy.
 */
declare module "dxf" {
	export type DxfPolyline = {
		/** Wierzchołki jako `[x, y]` w jednostkach rysunku. */
		vertices: [number, number][];
		rgb: [number, number, number];
		layer?: { name?: string } | undefined;
	};

	/**
	 * Encja z sekcji ENTITIES — deklarujemy tylko pola opisów. TEXT trzyma
	 * treść w `string`, MTEXT w `text`; biblioteka tego nie ujednolica.
	 */
	export type DxfEntity = {
		type: string;
		x?: number;
		y?: number;
		string?: string;
		text?: string;
		layer?: string;
	};

	export class Helper {
		constructor(contents: string);
		/** `$INSUNITS` siedzi w `header.insUnits`. */
		readonly parsed: { header: { insUnits?: number }; entities?: DxfEntity[] };
		toPolylines(): { polylines: DxfPolyline[] };
	}
}
