/**
 * Czysta logika rysowania ściany z klawiatury — wyjęta z `Canvas.tsx`, bo to
 * jedyny kawałek tamtego komponentu, który da się (i warto) testować. Reszta
 * Canvasu maluje po płótnie.
 */
import { dist } from "@/core/geometry";
import type { Opening, Vec2 } from "@/core/model";
import { OPENING_DEFAULTS } from "@/core/openings";
import { parseLength } from "@/core/units";

/**
 * Kierunek bierzemy spod kursora, długość z klawiatury — jeśli coś wpisano.
 * Pusty albo błędny wpis znaczy „zostaw jak na ekranie", nigdy NaN.
 */
export function endpointFor(from: Vec2, to: Vec2, typed: string, fallbackDir: Vec2): Vec2 {
	const length = typed ? parseLength(typed) : null;
	if (length === null || length <= 0) return to;
	// Mysz nie drgnęła od pierwszego kliknięcia — kierunku nie ma skąd wziąć,
	// więc ciągniemy w tę samą stronę co poprzednia ściana.
	const dir = dist(from, to) < 1e-6 ? fallbackDir : { x: to.x - from.x, y: to.y - from.y };
	// Wpisany wymiar to deklaracja „dokładnie tyle, w tę stronę" — kierunek
	// dociągamy do wielokrotności 45°, żeby ręka na myszy nie krzywiła ściany.
	const angle = Math.round(Math.atan2(dir.y, dir.x) / (Math.PI / 4)) * (Math.PI / 4);
	return {
		x: from.x + Math.cos(angle) * length,
		y: from.y + Math.sin(angle) * length,
	};
}

/**
 * Szerokość wstawianego otworu: wpisana z klawiatury (w mm, jak przy ścianie)
 * albo typowa dla rodzaju. Śmieci w polu nie mogą dać otworu zerowej szerokości.
 */
export function openingWidth(kind: Opening["kind"], typed: string): number {
	const width = typed ? parseLength(typed) : null;
	return width !== null && width > 0 ? width : OPENING_DEFAULTS[kind].width;
}
