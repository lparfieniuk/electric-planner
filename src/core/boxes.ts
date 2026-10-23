/**
 * Puszki z mechanizmami — pierwsza warstwa elektryki. Zero DOM.
 *
 * Kotwica jest parametryczna (`{wallId, off, side}`), więc przesunięcie albo
 * obrót ściany przesuwa osprzęt razem z nią bez przeliczania współrzędnych —
 * to jest cała różnica względem poprzednika, gdzie punkt miał sztywne x/y i po
 * poprawce rzutu zostawał w powietrzu.
 */
import { pointAlong, projectOnSegment, wallLength, wallNormal } from "./geometry";
import type { Anchor, Box, MechanismKind, Settings, Vec2, Wall } from "./model";

export type WallAnchor = Extract<Anchor, { kind: "wall" }>;

export const MECHANISM_LABELS: Record<MechanismKind, string> = {
	socket: "Gniazdo 230 V",
	switch: "Łącznik",
	light: "Wypust oświetleniowy",
	data: "LAN",
	tv: "RTV/SAT",
	sensor: "Czujnik",
	outlet: "Wypust siłowy",
	socket400: "Gniazdo 400 V",
	outlet400: "Wypust 400 V",
};

/**
 * Aparaty do narysowania z jednej puszki: mechanizmy zgrupowane po rodzaju
 * i wariancie, w kolejności dodania.
 *
 * Ramka wielokrotna nie istnieje na rzucie instalacyjnym — rysunek pokazuje
 * aparaty, a cyfra przy symbolu oznacza krotność JEDNEGO aparatu („gniazdo
 * potrójne", PN-EN 60617 poz. 11-13-02), nie liczbę aparatów obok siebie
 * (docs/NORMY.md §1.1). Bez tego podziału ramka „łącznik + gniazdo" wychodziła
 * na rzucie jako gniazdo z cyfrą 2, czyli podawała elektrykowi nieprawdę.
 */
export function symbolGroups(box: Box): { kind: MechanismKind; variant: string; count: number }[] {
	const groups: { kind: MechanismKind; variant: string; count: number }[] = [];
	for (const m of box.mechanisms) {
		const same = groups.find((g) => g.kind === m.kind && g.variant === m.variant);
		if (same) same.count++;
		else groups.push({ kind: m.kind, variant: m.variant, count: 1 });
	}
	return groups;
}

/** Odbiorniki 400 V — wymagają własnego obwodu 5-żyłowego (docs/NORMY.md §5). */
export const IS_400V: Partial<Record<MechanismKind, true>> = { socket400: true, outlet400: true };

/**
 * Wysokość montażu wg rodzaju mechanizmu — z ustawień projektu, nie z literałów
 * w komponencie. Wartości i ich źródła: docs/NORMY.md §3.
 *
 * `settings.heights` ma osobny klucz na każdy rodzaj, więc to jest odczyt.
 * Jedyny wyjątek to czujnik: idzie na wysokość łącznika, bo montuje się go na
 * tej samej linii — własne pole zabrałoby tę zależność projektom, w których
 * łącznik siedzi wyżej niż domyślnie.
 */
export const defaultBoxHeight = (kind: MechanismKind, heights: Settings["heights"]): number =>
	kind === "sensor" ? heights.switch : heights[kind];

/**
 * Kotwica dla kliknięcia obok ściany: `off` z rzutu na oś, strona ze znaku
 * rzutu na normalną — puszka ląduje na tym licu, po którym kliknięto.
 */
export function anchorOnWall(wall: Wall, at: Vec2): WallAnchor {
	const { t } = projectOnSegment(at, wall.a, wall.b);
	const n = wallNormal(wall);
	const sign = (at.x - wall.a.x) * n.x + (at.y - wall.a.y) * n.y;
	return {
		kind: "wall",
		wallId: wall.id,
		off: t * wallLength(wall),
		side: sign >= 0 ? 1 : -1,
	};
}

/**
 * Pozycja puszki na rzucie. Naścienna siedzi na licu ściany (połowa grubości od
 * osi), wolnostojąca ma własne współrzędne. Ściana skasowana → null, żeby
 * osierocony osprzęt nie rysował się w zerze układu.
 */
export function boxPoint(box: Box, walls: Wall[]): Vec2 | null {
	// zawężenie typu przez zmienną lokalną — wewnątrz `find` kompilator nie widzi,
	// że `box.anchor` już się nie zmieni
	const anchor = box.anchor;
	if (anchor.kind === "free") return { x: anchor.x, y: anchor.y };
	const wall = walls.find((w) => w.id === anchor.wallId);
	if (!wall) return null;
	const p = pointAlong(wall, anchor.off);
	const n = wallNormal(wall);
	const d = (anchor.side * wall.thickness) / 2;
	return { x: p.x + n.x * d, y: p.y + n.y * d };
}

/** Skrót do opisu puszki na rzucie i w inspektorze: „2× gniazdo" albo etykieta. */
export function boxCaption(box: Box): string {
	if (box.mechanisms.length === 0) return "pusta puszka";
	const labelled = box.mechanisms.find((m) => m.label);
	if (labelled) return labelled.label;
	const first = box.mechanisms[0];
	const count = box.mechanisms.length;
	return count > 1 ? `${count}× ${MECHANISM_LABELS[first.kind]}` : MECHANISM_LABELS[first.kind];
}
