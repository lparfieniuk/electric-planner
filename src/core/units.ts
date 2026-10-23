/**
 * Model trzyma metry, UI mówi milimetrami — tak wymiaruje się rysunek budowlany
 * i tak czyta go elektryk („4000", nie „4,00"). Patrz docs/ADR/0003-jednostki.md.
 *
 * Wyjątek: rzędne kondygnacji zostają w metrach (±0.00, +2.90) — to poziomy,
 * nie wymiary liniowe.
 */

export const toMm = (m: number): number => Math.round(m * 1000);

export const fromMm = (mm: number): number => mm / 1000;

/** „4200" — sama liczba, do pól edycji. */
export const formatMm = (m: number): string => String(toMm(m));

/** „4200 mm" — do opisów na rzucie. */
export const formatLength = (m: number): string => `${toMm(m)} mm`;

/** „16,25 m²" — powierzchnie zostają w metrach kwadratowych. */
export const formatArea = (m2: number): string => `${m2.toFixed(2).replace(".", ",")} m²`;

/**
 * Wejście z pola wymiaru: „4200", „4200 mm", „4,2 m". Zwraca metry albo null,
 * gdy się nie da — pole nie może po cichu wpisać do modelu NaN.
 */
export function parseLength(input: string): number | null {
	const text = input.trim().toLowerCase().replace(",", ".");
	if (!text) return null;
	const match = text.match(/^(-?\d+(?:\.\d+)?)\s*(mm|cm|m)?$/);
	if (!match) return null;
	const value = Number(match[1]);
	if (!Number.isFinite(value)) return null;
	switch (match[2]) {
		case "m":
			return value;
		case "cm":
			return value / 100;
		default:
			return fromMm(value);
	}
}
