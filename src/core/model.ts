/**
 * Model dokumentu projektu — jedyne źródło prawdy o kształcie danych.
 * Schemat Zod jest definicją, typy TS są z niego wyprowadzane (`z.infer`),
 * żeby nie dało się rozjechać walidacji z typami.
 *
 * Jednostki: metry i radiany. Wysokości montażu liczone od gotowej podłogi
 * danej kondygnacji, rzędne (`elevation`) od poziomu 0.00 budynku.
 */
import { z } from "zod";

export const SCHEMA_VERSION = 5;

export const Vec2 = z.object({ x: z.number(), y: z.number() });

/** Kotwica osprzętu: na ścianie (parametrycznie) albo wolnostojąca. */
export const Anchor = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("wall"),
		wallId: z.string(),
		/** Odległość od punktu A ściany [m]. */
		off: z.number(),
		/** Po której stronie ściany: +1 / -1 względem normalnej. */
		side: z.union([z.literal(1), z.literal(-1)]),
	}),
	z.object({ kind: z.literal("free"), x: z.number(), y: z.number() }),
]);

export const Wall = z.object({
	id: z.string(),
	a: Vec2,
	b: Vec2,
	/** Grubość [m] — potrzebna do przebić i do rysunku dwukreskowego. */
	thickness: z.number().default(0.12),
	/** Nośna / działowa — wpływa na dopuszczalne bruzdowanie. */
	structural: z.boolean().default(false),
});

export const Opening = z.object({
	id: z.string(),
	wallId: z.string(),
	kind: z.enum(["door", "window", "passage"]),
	/** Odległość krawędzi otworu od punktu A ściany [m]. */
	off: z.number(),
	width: z.number(),
	height: z.number(),
	/** Wysokość parapetu nad podłogą [m]; drzwi = 0. */
	sill: z.number().default(0),
});

export const MechanismKind = z.enum([
	"socket", // gniazdo 230 V
	"switch", // łącznik
	"light", // wypust oświetleniowy
	"data", // LAN
	"tv", // RTV/SAT
	"sensor", // czujnik ruchu, termostat
	"outlet", // wypust siłowy / puszka przyłączeniowa
	"socket400", // gniazdo 400 V (warsztat, garaż) — własny obwód 5-żyłowy
	"outlet400", // wypust 400 V pod płytę indukcyjną / piekarnik
]);

export const Mechanism = z.object({
	id: z.string(),
	kind: MechanismKind,
	/** Wariant w obrębie rodzaju: "double", "staircase", "cross", "ip44"… */
	variant: z.string().default(""),
	/** Obwód zasilający (odbiór). */
	circuitId: z.string().nullable().default(null),
	/** Grupa sterowania — wiąże łączniki z oprawami. */
	ctrlGroupId: z.string().nullable().default(null),
	label: z.string().default(""),
});

/**
 * PUSZKA, nie „urządzenie". Jedna puszka = jedna pozycja na rzucie
 * i 1..N mechanizmów w jednej ramce. Patrz BRIEF.md §3.
 */
export const Box = z.object({
	id: z.string(),
	anchor: Anchor,
	/** Wysokość montażu środka puszki nad podłogą [m]. */
	h: z.number().default(0.3),
	/** Liczba modułów ramki (1 = pojedyncza, 2 = podwójna…). */
	frameModules: z.number().int().min(1).default(1),
	mechanisms: z.array(Mechanism).default([]),
});

export const Luminaire = z.object({
	id: z.string(),
	at: Vec2,
	/** Wysokość zawieszenia nad podłogą; sufitowa = wysokość kondygnacji. */
	h: z.number().nullable().default(null),
	kind: z.string().default("ceiling"),
	ctrlGroupId: z.string().nullable().default(null),
	circuitId: z.string().nullable().default(null),
	label: z.string().default(""),
});

export const CtrlGroup = z.object({
	id: z.string(),
	name: z.string(),
	/** Kolor na rzucie — czytelność ma znaczenie przy 17 grupach. */
	color: z.string().default("#7dd3fc"),
});

export const Underlay = z.object({
	id: z.string(),
	name: z.string().default(""),
	/**
	 * Raster (obraz, strona PDF) wymaga kalibracji dwoma punktami; DXF przychodzi
	 * z jednostką w nagłówku i rysuje się jako polilinie.
	 */
	kind: z.enum(["image", "dxf"]).default("image"),
	/** Klucz danych w IndexedDB — nigdy ścieżka na dysku. */
	blobKey: z.string(),
	/** Transformacja podkład → świat, z kalibracji dwoma punktami. */
	origin: Vec2,
	/** Metry na piksel obrazu; dla DXF mnożnik już przeliczonych metrów (1 = bez korekty). */
	scale: z.number(),
	rotation: z.number().default(0),
	opacity: z.number().min(0).max(1).default(0.5),
	visible: z.boolean().default(true),
});

export const Label = z.object({
	id: z.string(),
	at: Vec2,
	text: z.string(),
});

/**
 * Wanna albo brodzik — jedyny mebel w modelu, bo od jego obrysu liczą się
 * strefy PN-HD 60364-7-701 (docs/NORMY.md §4). Reszta wyposażenia zostaje poza
 * MVP (BRIEF.md §6): audyt nie ma z niej żadnej reguły.
 *
 * `w` × `d` to obrys w metrach, `rot` w stopniach wokół `at` (środek obrysu).
 */
export const WetFixture = z.object({
	id: z.string(),
	kind: z.enum(["bathtub", "shower"]),
	at: Vec2,
	/** Szerokość obrysu [m] wzdłuż osi lokalnej X. */
	w: z.number().positive().default(1.7),
	/** Głębokość obrysu [m] wzdłuż osi lokalnej Y. */
	d: z.number().positive().default(0.75),
	/** Obrót obrysu [°], dodatni w stronę osi Y. */
	rot: z.number().default(0),
});

/**
 * Bieg schodowy prosty. Należy do kondygnacji, z której WYCHODZI, i prowadzi na
 * najbliższą kondygnację wyżej — dzięki temu nie trzyma identyfikatora innej
 * kondygnacji, który po jej usunięciu wisiałby w próżni. Wysokość podniesienia
 * nie jest zapisywana: to różnica rzędnych podzielona przez `steps`, więc zmiana
 * rzędnej piętra nie rozjeżdża się ze schodami.
 *
 * Schodów zabiegowych, dwubiegowych i spoczników model nie ma (`kind` zostawia
 * na nie miejsce); w instalacji elektrycznej liczy się, gdzie jest bieg i skąd
 * się włącza nad nim światło, a nie kształt policzka.
 */
/**
 * Górna granica liczby stopni. Bieg na jedną kondygnację ma ich kilkanaście;
 * granica jest po to, żeby literówka albo spreparowany plik nie budowały
 * kilometrowego biegu z setkami tysięcy brył w 3D.
 */
export const STAIR_MAX_STEPS = 60;

export const Stair = z.object({
	id: z.string(),
	kind: z.enum(["straight"]).default("straight"),
	/** Środek krawędzi pierwszego stopnia — tu zaczyna się wznoszenie [m]. */
	at: Vec2,
	/** Kierunek wznoszenia [°]: 0 = wzdłuż +x, dodatni w stronę osi Y (jak wanna). */
	rot: z.number().default(0),
	/** Szerokość biegu [m]. */
	width: z.number().positive().max(5).default(0.9),
	/** Liczba podniesień — stopni na całą różnicę rzędnych. */
	steps: z.number().int().min(2).max(STAIR_MAX_STEPS).default(16),
	/** Głębokość stopnia (szerokość w rzucie) [m]. */
	going: z.number().positive().max(1).default(0.26),
});

export const Level = z.object({
	id: z.string(),
	name: z.string(),
	/** Rzędna gotowej podłogi względem 0.00 budynku [m]. */
	elevation: z.number(),
	/** Wysokość w świetle [m]. */
	height: z.number().default(2.7),
	/** Wpływa na prowadzenie tras pod stropem. */
	ceilingType: z.enum(["flat", "sloped", "trusses"]).default("flat"),
	walls: z.array(Wall).default([]),
	openings: z.array(Opening).default([]),
	boxes: z.array(Box).default([]),
	luminaires: z.array(Luminaire).default([]),
	labels: z.array(Label).default([]),
	wetFixtures: z.array(WetFixture).default([]),
	stairs: z.array(Stair).default([]),
	underlays: z.array(Underlay).default([]),
});

/**
 * Wyłącznik różnicowoprądowy w rozdzielnicy. Osobny obiekt, a nie `boolean` na
 * obwodzie: bez tego nie da się powiedzieć, KTÓRE obwody wiszą na tej samej
 * różnicówce — a to jest właśnie pytanie, które elektryk zadaje przy awarii.
 */
export const Rcd = z.object({
	id: z.string(),
	name: z.string(),
	/** Prąd różnicowy znamionowy IΔn [mA]; do łazienki wymagane ≤ 30. */
	rating: z.number().default(30),
	/** Typ wg PN-EN 61008: AC, A, F, B. Do falowników i indukcji zwykle A lub B. */
	type: z.enum(["AC", "A", "F", "B"]).default("A"),
});

export const Circuit = z.object({
	id: z.string(),
	name: z.string(),
	/**
	 * Numer obwodu na wydruku dla elektryka — kolejność w rozdzielnicy, nie
	 * kolejność klikania. 0 = nienadany, sortuje się na koniec.
	 */
	nr: z.number().int().min(0).default(0),
	kind: z.enum(["sockets", "lighting", "dedicated"]),
	/** Typ i wartość zabezpieczenia, np. "B16". */
	protection: z.string().default("B16"),
	/** Różnicówka, za którą wisi obwód; `null` = brak (patrz [[Rcd]]). */
	rcdId: z.string().nullable().default(null),
	/** Przekrój żyły [mm²]. */
	cableMm2: z.number().default(2.5),
	/**
	 * Moc szczytowa obwodu [kW] — wejście do spadku napięcia i bilansu faz.
	 * 0 = nieokreślona: ΔU wtedy się NIE liczy, zamiast pokazywać liczbę
	 * wziętą z wypełniacza. Poprzednik miał tu domyślne 0,5 kW i na obwodzie
	 * oświetleniowym LED (realnie 0,05–0,15 kW) zawyżało to ΔU kilkanaście razy.
	 */
	kW: z.number().default(0),
	/** Faza obwodu; „3f" = trójfazowy (400 V). */
	phase: z.enum(["L1", "L2", "L3", "3f"]).default("L1"),
	boardId: z.string().nullable().default(null),
});

export const Board = z.object({
	id: z.string(),
	levelId: z.string(),
	name: z.string(),
	at: Vec2,
});

/** Pion: przebicie stropu wiążące kondygnacje. Jedyny element ponadpoziomowy. */
export const Riser = z.object({
	id: z.string(),
	at: Vec2,
	/** Kondygnacje, które pion przebija — od najniższej. */
	levelIds: z.array(z.string()),
	kind: z.enum(["cable", "wlz", "shaft"]).default("cable"),
	label: z.string().default(""),
});

export const Settings = z.object({
	/**
	 * Domyślne wysokości montażu [m] — patrz docs/NORMY.md §3. Klucz na KAŻDY
	 * rodzaj mechanizmu, żeby `defaultBoxHeight` był odczytem, nie drabinką ifów.
	 * Wartości domyślne odtwarzają zachowanie sprzed rozbicia pól: co brało
	 * wysokość gniazda, dalej ją bierze — zmiana domyślnej wysokości wypustu
	 * przesunęłaby granice stref w audycie, a na to trzeba źródła (`docs/NORMY.md`).
	 * Każde pole ma `.default()`, więc pliki zapisane przed zmianą wczytują się
	 * bez migracji.
	 */
	heights: z
		.object({
			socket: z.number().default(0.3),
			socketOverCounter: z.number().default(1.05),
			switch: z.number().default(1.05),
			/** Gniazdo 400 V (warsztat, garaż) — wyżej niż zwykłe. */
			socket400: z.number().default(1.4),
			data: z.number().default(0.3),
			tv: z.number().default(0.3),
			/** Wypust oświetleniowy w puszce ściennej — wartość odziedziczona po gnieździe. */
			light: z.number().default(0.3),
			outlet: z.number().default(0.3),
			outlet400: z.number().default(0.3),
		})
		.prefault({}),
	wallThicknessDefault: z.number().default(0.12),
	gridStep: z.number().default(0.1),
});

/**
 * Metryka dokumentu — to, co na wydruku odróżnia projekt od szkicu. Puste pola
 * są normalne (szkic), ale bez miejsca na nie wydruku nie da się nikomu oddać.
 */
export const DocInfo = z.object({
	object: z.string().default(""),
	address: z.string().default(""),
	investor: z.string().default(""),
	contractor: z.string().default(""),
	/** Wewnętrzna linia zasilająca, np. „YKY 5×10". */
	wlz: z.string().default(""),
	/** Zabezpieczenie przedlicznikowe, np. „C25/3". */
	mainProtection: z.string().default(""),
	/**
	 * Współczynnik jednoczesności do mocy obliczeniowej (moc suma × kj).
	 * Domyślne 1 = brak redukcji; wartość dobiera projektant, nie aplikacja.
	 */
	simultaneity: z.number().positive().default(1),
});

export const Project = z.object({
	schemaVersion: z.literal(SCHEMA_VERSION),
	meta: z.object({
		name: z.string(),
		createdAt: z.string(),
	}),
	docInfo: DocInfo.prefault({}),
	rcds: z.array(Rcd).default([]),
	levels: z.array(Level).min(1),
	circuits: z.array(Circuit).default([]),
	ctrlGroups: z.array(CtrlGroup).default([]),
	boards: z.array(Board).default([]),
	risers: z.array(Riser).default([]),
	settings: Settings.prefault({}),
});

export type Vec2 = z.infer<typeof Vec2>;
export type Anchor = z.infer<typeof Anchor>;
export type Wall = z.infer<typeof Wall>;
export type Opening = z.infer<typeof Opening>;
export type MechanismKind = z.infer<typeof MechanismKind>;
export type Mechanism = z.infer<typeof Mechanism>;
export type Box = z.infer<typeof Box>;
export type Luminaire = z.infer<typeof Luminaire>;
export type CtrlGroup = z.infer<typeof CtrlGroup>;
export type Underlay = z.infer<typeof Underlay>;
export type Label = z.infer<typeof Label>;
export type WetFixture = z.infer<typeof WetFixture>;
export type Stair = z.infer<typeof Stair>;
export type Level = z.infer<typeof Level>;
export type Circuit = z.infer<typeof Circuit>;
export type Rcd = z.infer<typeof Rcd>;
export type DocInfo = z.infer<typeof DocInfo>;
export type Board = z.infer<typeof Board>;
export type Riser = z.infer<typeof Riser>;
export type Settings = z.infer<typeof Settings>;
export type Project = z.infer<typeof Project>;
