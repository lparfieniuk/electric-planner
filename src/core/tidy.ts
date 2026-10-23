/**
 * Automaty porządkujące: poprawki, które człowiek klikałby po kolei w kilkunastu
 * puszkach. Każda funkcja zwraca LISTĘ ZMIAN, nie zmienia dokumentu — dzięki
 * temu UI może pokazać, ile rzeczy ruszy, zanim cokolwiek ruszy, a zapis idzie
 * jedną drogą (akcja store) i jednym wpisem historii undo.
 */

import { boxPoint } from "./boxes";
import { sameFrame } from "./collisions";
import { dist } from "./geometry";
import type { Level, Mechanism, MechanismKind } from "./model";

export type HeightFix = { boxId: string; from: number; to: number };

/** Rodzaje, dla których wysokość ustala standard projektu, a nie wybór w puszce. */
const STANDARD_HEIGHT_KINDS: MechanismKind[] = ["switch"];

/**
 * Łączniki na wysokości innej niż standard projektu. Pomijamy te niżej niż
 * 0,80 m: łącznik przy podłodze to zwykle świadoma decyzja (garaż, kotłownia),
 * a nie pomyłka — tak samo traktuje je audyt.
 */
export function switchHeightFixes(level: Level, target: number): HeightFix[] {
	const out: HeightFix[] = [];
	for (const box of level.boxes) {
		const hasSwitch = box.mechanisms.some((m) => STANDARD_HEIGHT_KINDS.includes(m.kind));
		if (!hasSwitch || box.h < 0.8) continue;
		if (Math.abs(box.h - target) > 0.005) out.push({ boxId: box.id, from: box.h, to: target });
	}
	return out;
}

/**
 * Puszki stojące obok siebie (jedna ramka) na różnych wysokościach — wyrównanie
 * do wysokości NAJCZĘSTSZEJ w skupisku, a przy remisie do najniższej. Nie do
 * średniej: średnia tworzy wysokość, której nie ma żadna puszka.
 *
 * Skupisko buduje `sameFrame`, nie sama odległość na rzucie: łącznik na 1,05 m
 * i gniazdo na 0,30 m pod nim mają ten sam punkt widziany z góry, a wyrównanie
 * ich do siebie ściągnęłoby łącznik do podłogi jednym kliknięciem.
 */
export function frameHeightFixes(level: Level): HeightFix[] {
	const points = new Map<string, ReturnType<typeof boxPoint>>();
	for (const b of level.boxes) points.set(b.id, boxPoint(b, level.walls));

	const seen = new Set<string>();
	const out: HeightFix[] = [];
	for (const box of level.boxes) {
		if (seen.has(box.id)) continue;
		const p = points.get(box.id);
		if (!p) continue;
		const cluster = level.boxes.filter((other) => {
			const q = points.get(other.id);
			return q !== null && q !== undefined && sameFrame(box, other, dist(p, q));
		});
		for (const c of cluster) seen.add(c.id);
		if (cluster.length < 2) continue;

		const counts = new Map<number, number>();
		for (const c of cluster) counts.set(c.h, (counts.get(c.h) ?? 0) + 1);
		const target = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
		for (const c of cluster)
			if (Math.abs(c.h - target) > 0.005) out.push({ boxId: c.id, from: c.h, to: target });
	}
	return out;
}

export type CircuitFix = { boxId: string; mechanismId: string; circuitId: string };

/**
 * Mechanizmy bez obwodu w puszce, w której sąsiad TEGO SAMEGO rodzaju obwód ma.
 * Typowa dziura: dołożony trzeci klawisz albo drugie gniazdo w ramce, o którym
 * łatwo zapomnieć — a punkt bez obwodu nie trafia ani do metrażu, ani do ΔU.
 */
export function frameCircuitFixes(level: Level): CircuitFix[] {
	const out: CircuitFix[] = [];
	for (const box of level.boxes) {
		const byKind = new Map<MechanismKind, Mechanism[]>();
		for (const m of box.mechanisms) byKind.set(m.kind, [...(byKind.get(m.kind) ?? []), m]);
		for (const [, mechs] of byKind) {
			const source = mechs.find((m) => m.circuitId);
			if (!source?.circuitId) continue;
			for (const m of mechs)
				if (!m.circuitId)
					out.push({ boxId: box.id, mechanismId: m.id, circuitId: source.circuitId });
		}
	}
	return out;
}
