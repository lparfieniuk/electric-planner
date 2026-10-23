/**
 * Import podkładu z rzutu architekta w DXF. Wektory zamiast rastra znoszą
 * kalibrację dwoma punktami: rysunek ma jednostki w nagłówku, więc skala bierze
 * się z pliku, a nie z klikania w wymiar na obrazku.
 *
 * Zero DOM — parser (`dxf`, MIT) jest czystym JS-em i chodzi w Node, więc
 * całość mieści się w rdzeniu i da się przetestować bez przeglądarki.
 */
import { Helper } from "dxf";
import type { Vec2 } from "./model";

export type DxfDrawing = {
	/** Polilinie w metrach, w układzie świata (y rośnie w dół, jak na rzucie). */
	polylines: Vec2[][];
	/** Ile metrów miała jednostka rysunku — do pokazania, skąd wzięła się skala. */
	unitScale: number;
	/**
	 * Skąd wzięła się jednostka. `header-implausible` to nagłówek ODRZUCONY:
	 * plik deklarował jednostkę, przy której rysunek nie ma rozmiaru budynku.
	 */
	unitSource: "header" | "guess" | "header-implausible";
	/** Jednostka zadeklarowana w nagłówku, gdy została odrzucona — do komunikatu. */
	declaredName: string | null;
	/** Nazwa jednostki po polsku — do komunikatu przy imporcie. */
	unitName: string;
	/**
	 * Inne jednostki, przy których rysunek też wychodzi wielkości budynku.
	 * Niepuste znaczy „zgadywanie było niejednoznaczne" — użytkownik ma to
	 * zobaczyć, zanim zacznie rysować po podkładzie w złej skali.
	 */
	unitAlternatives: string[];
	/**
	 * Opisy z rysunku (TEXT/MTEXT) w metrach, w układzie świata. Nazwy
	 * pomieszczeń są na rzucie architekta właśnie tam — a bez nich audyt nie ma
	 * jak rozpoznać łazienki, więc reguły stref wilgotnych milczą.
	 */
	texts: { at: Vec2; text: string }[];
};

/**
 * `$INSUNITS` — kod grupy 70 w sekcji HEADER. Wartości wg DXF Reference
 * (0 = bez jednostki, 1 = cale, 2 = stopy, 4 = mm, 5 = cm, 6 = m, 14 = dm).
 * Reszta (mile, angstremy, parseki) w rzucie budynku nie wystąpi.
 */
const METERS_PER_UNIT: Record<number, number> = {
	1: 0.0254,
	2: 0.3048,
	4: 0.001,
	5: 0.01,
	6: 1,
	14: 0.1,
};

/** Nazwy jednostek do komunikatu — użytkownik ma wiedzieć, co zgadliśmy. */
export const UNIT_NAMES: Record<string, string> = {
	"0.001": "milimetry",
	"0.01": "centymetry",
	"0.1": "decymetry",
	"1": "metry",
	"0.0254": "cale",
	"0.3048": "stopy",
};

/**
 * Rzut budynku ma bok w tym przedziale [m]. Dolna granica odsiewa jednostkę,
 * która robi z domu zabawkę (12 m odczytane jako 12 mm), górna — tę, która robi
 * z niego osiedle. 2 m to najmniejszy sensowny fragment rysunku, 300 m to hala
 * z placem; poza tym przedziałem żaden rzut architektoniczny nie leży.
 */
const PLAUSIBLE_EXTENT = { min: 2, max: 300 };

/**
 * Kandydaci przy zgadywaniu, w kolejności prawdopodobieństwa w rysunku
 * architektonicznym. Tylko metryczne: cal i stopa są nierozstrzygalne po samym
 * rozmiarze (dom 12 m to 472 cale, a 472 cm to garaż — oba mieszczą się
 * w przedziale), a aplikacja stoi na polskich normach i sieci 230/400 V, więc
 * rysunek w calach jest tu przypadkiem brzegowym. Trafia do `unitAlternatives`,
 * czyli do komunikatu, nie do wyboru za użytkownika.
 *
 * Decymetra tu nie ma świadomie: przy tym przedziale wygrywa zawsze metr albo
 * centymetr, więc byłby gałęzią nieosiągalną. Zostaje w `ALL_UNITS`, bo jako
 * alternatywa w komunikacie ma sens.
 */
const GUESS_ORDER = [0.001, 1, 0.01];
const ALL_UNITS = [0.001, 0.01, 0.1, 1, 0.0254, 0.3048];

/**
 * Rysunek bez `$INSUNITS` (albo z zerem) trzeba obstawić rozmiarem: rzut domu
 * ma kilkanaście metrów, czyli kilkanaście tysięcy milimetrów.
 *
 * `scale` zostaje polem `Underlay` mimo tego zgadywania — świat bywa krzywszy
 * niż nagłówek pliku i suwak musi zostać.
 */
const drawingExtent = (polylines: Vec2[][]): number => {
	// rozmiar rysunku, nie odległość od zera układu: rzut w metrach postawiony we
	// współrzędnych geodezyjnych miałby setki tysięcy jednostek od początku układu
	// i wjechałby tu jako milimetry, czyli budynek szerokości 12 mm
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const line of polylines) {
		for (const p of line) {
			minX = Math.min(minX, p.x);
			minY = Math.min(minY, p.y);
			maxX = Math.max(maxX, p.x);
			maxY = Math.max(maxY, p.y);
		}
	}
	return Math.max(maxX - minX, maxY - minY);
};

const fits = (extent: number, scale: number): boolean => {
	const m = extent * scale;
	return m >= PLAUSIBLE_EXTENT.min && m <= PLAUSIBLE_EXTENT.max;
};

/**
 * Jednostka, przy której rysunek wychodzi wielkości budynku. Gdy pasuje kilka,
 * wygrywa najbardziej prawdopodobna, a reszta idzie do `unitAlternatives` —
 * zgadywanie ma być widoczne, nie ciche. Gdy nie pasuje żadna (rysunek detalu
 * albo mapa), zostaje stary próg mm/m: lepszy strzał niż brak podkładu.
 */
const guessUnit = (extent: number): { scale: number; alternatives: number[] } => {
	if (!Number.isFinite(extent) || extent <= 0) return { scale: 1, alternatives: [] };
	const scale = GUESS_ORDER.find((u) => fits(extent, u)) ?? (extent > 300 ? 0.001 : 1);
	return { scale, alternatives: ALL_UNITS.filter((u) => u !== scale && fits(extent, u)) };
};

/**
 * DXF ma oś Y skierowaną w górę, rzut w tej aplikacji — w dół (jak płótno).
 * Bez odbicia podkład wchodzi lustrzanie i nikt tego nie zauważa do momentu,
 * w którym drzwi wychodzą po złej stronie ściany.
 */
const flipY = (line: Vec2[]): Vec2[] =>
	// `y === 0 ? 0` zamiast samego `-p.y`, bo minus zero przechodzi do pliku
	// projektu i psuje porównania współrzędnych
	line.map((p) => ({ x: p.x, y: p.y === 0 ? 0 : -p.y }));

/**
 * Wymiar to nie nazwa pomieszczenia. Rzut ma obok opisów („KUCHNIA") łańcuchy
 * wymiarowe („12000", „2,60 m") na osobnej warstwie — jako etykieta pokoju
 * byłyby śmieciem, a rozróżnia je to, że składają się z samych liczb.
 */
const isDimension = (s: string): boolean => /^[\d\s.,+×x*/-]+(mm|cm|m)?$/i.test(s);

export function parseDxf(text: string): DxfDrawing {
	const helper = new Helper(text);
	const raw = helper
		.toPolylines()
		.polylines.map((line) => line.vertices.map(([x, y]) => ({ x, y })))
		// pojedynczy punkt nie jest linią, a wchodzi z bloków i z encji POINT
		.filter((line) => line.length > 1);

	const extent = drawingExtent(raw);
	const declared = METERS_PER_UNIT[helper.parsed.header.insUnits ?? 0];

	// Nagłówek bywa nieprawdziwy — zmierzone na pliku rysowanym w metrach
	// z `$INSUNITS = 4` (mm): mieszkanie 11×8 m wchodziło jako 11×8 mm, czyli
	// podkład znikał z rzutu i wyglądało to na pusty import. Deklaracja jest
	// metadaną, rozmiar rysunku jest faktem, więc przy sprzeczności wygrywa
	// rozmiar — ale tylko wtedy, gdy zgadywanie samo trafia w budynek, i zawsze
	// z komunikatem: cicha korekta nagłówka byłaby drugim zgadywaniem bez śladu.
	const declaredFits = declared !== undefined && fits(extent, declared);
	const guess = declaredFits ? null : guessUnit(extent);
	const guessFits = guess !== null && fits(extent, guess.scale);
	const overridden = declared !== undefined && !declaredFits && guessFits;
	const unitScale = declaredFits
		? declared
		: overridden
			? guess.scale
			: (declared ?? guess?.scale ?? 1);

	// TEXT ma `string`, MTEXT `text` — biblioteka nie ujednolica tego pola.
	const texts: { at: Vec2; text: string }[] = [];
	for (const e of helper.parsed.entities ?? []) {
		if (e.type !== "TEXT" && e.type !== "MTEXT") continue;
		const content = String(e.string ?? e.text ?? "").trim();
		if (!content || isDimension(content)) continue;
		const { x, y } = e;
		if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
		const [at] = flipY([{ x: (x as number) * unitScale, y: (y as number) * unitScale }]);
		texts.push({ at, text: content });
	}

	return {
		polylines: raw.map((line) =>
			flipY(line.map((p) => ({ x: p.x * unitScale, y: p.y * unitScale }))),
		),
		texts,
		unitScale,
		unitSource: overridden ? "header-implausible" : declared !== undefined ? "header" : "guess",
		declaredName: overridden ? (UNIT_NAMES[String(declared)] ?? String(declared)) : null,
		unitName: UNIT_NAMES[String(unitScale)] ?? `${unitScale} m/jedn.`,
		unitAlternatives: (guess?.alternatives ?? []).map((u) => UNIT_NAMES[String(u)] ?? String(u)),
	};
}
