import { describe, expect, it } from "vitest";
import { formatArea, formatLength, formatMm, fromMm, parseLength, toMm } from "./units";

describe("jednostki", () => {
	it("zamienia metry na milimetry w obie strony", () => {
		expect(toMm(4.2)).toBe(4200);
		expect(toMm(0.0125)).toBe(13); // zaokrąglenie do pełnego milimetra
		expect(fromMm(4200)).toBe(4.2);
	});

	it("formatuje wymiary i powierzchnie po polsku", () => {
		expect(formatLength(4.2)).toBe("4200 mm");
		expect(formatMm(4.2)).toBe("4200"); // pole edycji — bez jednostki
		expect(formatArea(16.006)).toBe("16,01 m²");
		expect(formatArea(20)).toBe("20,00 m²");
	});

	it("czyta wpis użytkownika w kilku zapisach", () => {
		expect(parseLength("4200")).toBe(4.2);
		expect(parseLength(" 4200 mm ")).toBe(4.2);
		expect(parseLength("420 cm")).toBe(4.2);
		expect(parseLength("4,2 m")).toBe(4.2);
	});

	it("zwraca null zamiast NaN przy śmieciach — pole nie może wpisać NaN do modelu", () => {
		for (const bad of ["", "  ", "-", "abc", "4200 stóp", "4.2.1"]) {
			expect(parseLength(bad)).toBeNull();
		}
	});

	it("zwraca null, gdy liczba przestaje być skończona", () => {
		// same cyfry, więc wyrażenie regularne przepuszcza — dopiero Number() daje Infinity
		expect(parseLength("9".repeat(400))).toBeNull();
	});

	it("przyjmuje wymiar ujemny — sens znaku rozstrzyga wywołujący", () => {
		expect(parseLength("-3000")).toBe(-3);
	});
});
