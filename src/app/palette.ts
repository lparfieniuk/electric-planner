/**
 * Kolory rzutu — dwa zestawy, jeden kod rysujący.
 *
 * Ekran rysuje jasne kreski na ciemnym tle. Papier ma odwrotnie: tło jest białe
 * z definicji, więc te same kolory na wydruku znikają. Dziś wydruk osadza zrzut
 * płótna, a płótno nie maluje tła (`clearRect`) — na papier idą jasnoszare
 * ściany na bieli i wypełnienia pomieszczeń o kryciu 7%. To jest gorsze niż
 * rozmycie, o którym mówiła roadmapa: rysunku po prostu nie widać.
 *
 * Zestaw wybiera się na czas rysowania, a nie przez drugą implementację
 * symboli — `drawBox` ma zostać JEDYNYM miejscem, gdzie symbol normowy jest
 * narysowany (ADR 0011 pkt 5, ADR 0012).
 */

export type PlanPalette = {
	/** Tło rysunku. `null` = nie malujemy (płótno na ekranie ma tło z CSS). */
	background: string | null;
	/** Siatka pomocnicza; `null` = nie rysujemy jej wcale (papier). */
	grid: string | null;
	gridAxis: string;
	wall: string;
	wallGhost: string;
	wallSelected: string;
	roomFill: string;
	roomName: string;
	roomArea: string;
	dimension: string;
	symbol: string;
	symbolSelected: string;
	opening: string;
	sill: string;
	underlayDxf: string;
	segment: string;
	/** Oprawa oświetleniowa. */
	luminaire: string;
	/** Rozdzielnica: obrys, wypełnienie i podpis „RZ". */
	board: string;
	boardFill: string;
	boardLabel: string;
	/** Pion międzykondygnacyjny. */
	riser: string;
	riserFill: string;
	/** Wanna/brodzik i obrys strefy wilgotnej. */
	wet: string;
	wetLabel: string;
	/** Bieg schodowy: stopnie, oś biegu, opis. */
	stair: string;
};

export const SCREEN_PALETTE: PlanPalette = {
	background: null,
	grid: "#2b3442",
	gridAxis: "#3f4c5e",
	wall: "#c9d4e3",
	wallGhost: "#3d4757",
	wallSelected: "#f87171",
	roomFill: "rgba(56, 189, 248, 0.07)",
	roomName: "#cbd5e1",
	roomArea: "#94a3b8",
	dimension: "#64748b",
	symbol: "#fbbf24",
	symbolSelected: "#f87171",
	opening: "#c9d4e3",
	sill: "#64748b",
	underlayDxf: "#7dd3fc",
	segment: "#22d3ee",
	luminaire: "#eab308",
	board: "#e2e8f0",
	boardFill: "#111827",
	boardLabel: "#94a3b8",
	riser: "#a78bfa",
	riserFill: "#0f172a",
	wet: "#38bdf8",
	wetLabel: "#94a3b8",
	stair: "#94a3b8",
};

/**
 * Papier: czarna kreska na białym. Symbol normowy jest czarny, bo na rysunku
 * branżowym kolor nie niesie znaczenia — bursztyn z ekranu to podświetlenie,
 * nie konwencja (docs/NORMY.md §1). Siatki nie drukujemy.
 *
 * Mur jest SZARY, nie czarny. Gniazdo i gniazdo LAN leżą w grubości ściany
 * (`boxPoint` stawia puszkę na licu, symbol idzie w mur), więc czarny symbol
 * na czarnym murze po prostu znikał z wydruku. Szarość dobrana tak, żeby
 * kontrast był co najmniej 3:1 w obie strony — symbol na murze i mur na
 * bieli; pilnuje tego `palette.test.ts`.
 */
export const PRINT_PALETTE: PlanPalette = {
	background: "#ffffff",
	grid: null,
	gridAxis: "#e5e7eb",
	wall: "#7a8291",
	wallGhost: "#d1d5db",
	wallSelected: "#7a8291",
	roomFill: "rgba(0, 0, 0, 0.03)",
	roomName: "#111827",
	roomArea: "#374151",
	dimension: "#374151",
	symbol: "#111827",
	symbolSelected: "#111827",
	opening: "#111827",
	sill: "#6b7280",
	underlayDxf: "#9ca3af",
	segment: "#6b7280",
	luminaire: "#111827",
	board: "#111827",
	boardFill: "#ffffff",
	boardLabel: "#111827",
	riser: "#111827",
	riserFill: "#ffffff",
	wet: "#374151",
	wetLabel: "#374151",
	stair: "#374151",
};

/**
 * Zestaw używany przez trwające rysowanie.
 *
 * ponytail: stan modułowy zamiast przekazywania palety przez piętnaście funkcji
 * rysujących. Wolno tak, bo rysowanie jest synchroniczne i jednowątkowe —
 * `withPalette` przywraca poprzednią wartość w `finally`, więc zagnieżdżenie
 * też jest bezpieczne. Gdyby rysowanie kiedyś stało się asynchroniczne (worker,
 * `await` w środku), to przestaje działać i paletę trzeba przekazać jawnie.
 */
let current: PlanPalette = SCREEN_PALETTE;

export const palette = (): PlanPalette => current;

/** Rysuje `fn` w zadanej palecie i przywraca poprzednią. */
export function withPalette<T>(p: PlanPalette, fn: () => T): T {
	const before = current;
	current = p;
	try {
		return fn();
	} finally {
		current = before;
	}
}
