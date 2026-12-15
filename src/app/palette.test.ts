import { describe, expect, it } from "vitest";
import { PRINT_PALETTE } from "./palette";

/** Względna luminancja WCAG 2.x dla koloru `#rrggbb`. */
function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

describe("paleta wydruku", () => {
	// gniazdo i LAN leżą w grubości muru — przy kontraście 1:1 znikały z papieru
	it("symbol osprzętu odróżnia się od muru", () => {
		expect(contrast(PRINT_PALETTE.symbol, PRINT_PALETTE.wall)).toBeGreaterThanOrEqual(3);
	});

	it("mur odróżnia się od białego arkusza", () => {
		expect(contrast(PRINT_PALETTE.wall, PRINT_PALETTE.background as string)).toBeGreaterThanOrEqual(
			3,
		);
	});
});
