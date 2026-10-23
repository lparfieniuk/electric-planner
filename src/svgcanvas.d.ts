/**
 * Pakiet `svgcanvas` (MIT, 2.6.x) nie ma własnych typów. Podstawia obiekt
 * zgodny z `CanvasRenderingContext2D`, który zamiast malować po bitmapie składa
 * drzewo SVG — na tym stoi wydruk wektorowy.
 *
 * Deklarujemy `Context` jako `CanvasRenderingContext2D` plus `getSerializedSvg`.
 * To jest świadome i wąskie uproszczenie: sprawdzone w źródle
 * (`node_modules/svgcanvas/context.js`), że pakiet implementuje wszystkie
 * metody i pola, których używa nasze rysowanie — z `roundRect` (w. 795)
 * i `setLineDash` włącznie. Gdyby kod rysujący sięgnął po coś spoza tej listy,
 * kompilator tego nie złapie; złapie to `plan-render.test.ts`, który buduje
 * PRAWDZIWY `Context` (na podstawionym dokumencie, bez `jsdom`) i przepuszcza
 * przez niego całą kondygnację.
 *
 * Uwaga o ograniczeniu pakietu: rysowanie tekstu (`__applyText`, context.js:947)
 * sięga po GLOBALNY `document`, mimo że konstruktor przyjmuje własny. Poza
 * przeglądarką trzeba go podstawić — test to robi.
 */
declare module "svgcanvas" {
	/** Kontekst rysowania, który zamiast bitmapy zwraca SVG. */
	export interface Context extends CanvasRenderingContext2D {
		/** Gotowy dokument SVG jako tekst. */
		getSerializedSvg(fixNamedEntities?: boolean): string;
		getSvg(): SVGSVGElement;
	}

	export const Context: {
		new (options: {
			/** Rozmiar rysunku w jednostkach SVG. */
			width: number;
			height: number;
			/**
			 * Dokument do tworzenia elementów. Domyślnie globalny `document` —
			 * podstawiamy własny tylko w teście.
			 */
			document?: Document;
			/**
			 * Prawdziwy kontekst 2D do pomiaru tekstu. Bez niego pakiet tworzy
			 * własne `<canvas>` przez `document.createElement` — co w przeglądarce
			 * działa, a w jsdom bez pakietu `canvas` zwraca `null`.
			 */
			ctx?: CanvasRenderingContext2D;
			enableMirroring?: boolean;
			debug?: boolean;
		}): Context;
	};
}
