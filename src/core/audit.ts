/**
 * Audyt planu — port reguł z poprzednika (`audit()`), z jedną różnicą jakościową:
 * pomieszczenia bierzemy z realnych poligonów (`detectRooms`), a nie z
 * heurystyki najbliższego opisu. Nazwa pomieszczenia pochodzi z pierwszej
 * etykiety leżącej w poligonie — bez etykiety audyt nadal działa, tylko mówi
 * „pomieszczenie bez nazwy".
 */

import { boxCaption, boxPoint, IS_400V, MECHANISM_LABELS } from "./boxes";
import { circuitIssues, rcdOf } from "./circuits";
import {
	boxesOverOpenings,
	duplicateBoxes,
	frameHeightMismatch,
	opposingBoxes,
} from "./collisions";
import { pointAlong, wallLength, wallNormal } from "./geometry";
import type { Box, Level, Luminaire, Project, Vec2 } from "./model";
import { boardForLevel } from "./project";
import { danglingWallEnds, detectRooms, pointInPolygon, type Room } from "./rooms";
import { GRID_MARGIN } from "./routing";
import { levelAbove, onStair, stairLength, stairPoint } from "./stairs";
import { ZONE_H, zoneAt, zonePlanAt } from "./zones";

export type Severity = "err" | "warn" | "info";

/**
 * Zasięg „światła nad schodami" wokół obrysu biegu [m]. Oprawa tuż przy biegu
 * (na ścianie obok, nad pierwszym stopniem) też go oświetla; pół metra to
 * wartość przyjęta, nie normowa.
 */
const STAIR_LIGHT_REACH = 0.5;

/** Jak daleko od lica sprawdzamy, czy po stronie puszki jest pomieszczenie [m]. */
const FACE_PROBE = 0.05;

export type AuditFinding = {
	/** Stabilny w ramach jednego przebiegu audytu — klucz listy w UI. */
	id: string;
	severity: Severity;
	rule: string;
	message: string;
	/**
	 * Miejsce na rzucie, o którym mówi uwaga — po to, żeby dało się w nią kliknąć
	 * i tam skoczyć. Reguły obwodowe i grupowe go nie mają: dotyczą całej listy,
	 * nie jednego punktu.
	 */
	at?: Vec2;
	/** Element do zaznaczenia po kliknięciu uwagi. */
	sel?: { kind: "box" | "luminaire" | "stair"; id: string };
};

/** Adres uwagi: punkt na rzucie i/albo element do zaznaczenia. */
type Ref = { at?: Vec2; sel?: AuditFinding["sel"] };

/** Środek poligonu pomieszczenia — dokąd dosunąć widok po kliknięciu uwagi. */
function polygonCenter(polygon: Vec2[]): Vec2 {
	const n = polygon.length || 1;
	return {
		x: polygon.reduce((a, p) => a + p.x, 0) / n,
		y: polygon.reduce((a, p) => a + p.y, 0) / n,
	};
}

/** Regexy nazw pomieszczeń — przeniesione 1:1 z poprzednika (źródło wtórne, 🟡). */
const WET = /[łl]az|pralni|wc/i;
const OUTDOOR = /taras|podcie|wiatro|gara/i;

/** Pierwsza etykieta w poligonie jest nazwą pomieszczenia. */
export function roomName(level: Level, room: Room): string | null {
	const label = level.labels.find((l) => pointInPolygon(l.at, room.polygon));
	return label?.text.trim() || null;
}

/**
 * Podpis pomieszczenia w uwadze audytu i na wydruku. Bez nazwy sama treść
 * „pomieszczenie bez nazwy" powtarza się tyle razy, ile jest bezimiennych
 * pokoi (na realnym rzucie 14) i nie da się odróżnić wiersza od sąsiada —
 * dlatego dochodzi punkt, w którym stoi podpis pomieszczenia na rzucie.
 * Powierzchni tu nie ma celowo: wydruk dopisuje ją do KAŻDEGO pomieszczenia,
 * więc w tytule wychodziłaby dwa razy.
 */
export function roomTitle(level: Level, room: Room): string {
	const name = roomName(level, room);
	if (name) return name;
	const { x, y } = room.center;
	return `pomieszczenie bez nazwy @ ${x.toFixed(1)} ; ${y.toFixed(1)} m`;
}

/**
 * Audyt jednej kondygnacji. Reguły globalne (obwody, grupy) są liczone na
 * całym dokumencie, bo obwód biegnie przez kondygnacje.
 */
export function auditLevel(project: Project, levelId: string): AuditFinding[] {
	const findings: AuditFinding[] = [];
	let nextId = 0;
	const add = (severity: Severity, rule: string, message: string, ref: Ref = {}) =>
		findings.push({ id: `f${nextId++}`, severity, rule, message, ...ref });

	const level = project.levels.find((l) => l.id === levelId);
	if (!level) return findings;

	const boxRef = (box: Box): Ref => ({
		at: boxPoint(box, level.walls) ?? undefined,
		sel: { kind: "box", id: box.id },
	});
	const lumRef = (lum: Luminaire): Ref => ({ at: lum.at, sel: { kind: "luminaire", id: lum.id } });

	const rooms = detectRooms(level.walls);

	// 1) osierocony osprzęt — ściana, na której wisiał, już nie istnieje.
	// Kolizje z otworami liczy `boxesOverOpenings` niżej (sekcja 6d).
	for (const box of level.boxes) {
		const anchor = box.anchor;
		if (anchor.kind !== "wall") continue;
		if (!level.walls.some((w) => w.id === anchor.wallId))
			add(
				"err",
				"osierocony osprzęt",
				`Puszka wskazuje ścianę, której nie ma (${anchor.wallId}).`,
				boxRef(box),
			);
	}

	// 3) wysokości łączników inne niż standard projektu
	const swH = project.settings.heights.switch;
	for (const box of level.boxes) {
		for (const m of box.mechanisms) {
			if (m.kind === "switch" && Math.abs(box.h - swH) > 0.005 && box.h >= 0.8)
				add(
					"info",
					"wysokość łącznika",
					`Łącznik na h=${box.h.toFixed(2)} m — standard projektu to ${swH.toFixed(2)} m.`,
					boxRef(box),
				);
		}
	}

	// 4) sterowanie: łączniki i lampy bez grup
	for (const box of level.boxes) {
		for (const m of box.mechanisms) {
			if (m.kind === "switch" && !m.ctrlGroupId)
				add("warn", "łącznik bez grupy", "Łącznik nie steruje żadnym światłem.", boxRef(box));
		}
	}
	for (const lum of level.luminaires) {
		if (!lum.ctrlGroupId)
			add(
				"warn",
				"lampa bez grupy",
				"Punkt świetlny bez grupy sterowania — nie ma czym go włączyć.",
				lumRef(lum),
			);
	}

	// 5) topologia grup: grupa bez światła / światło bez łącznika. Brakującej
	// połowy szukamy na WSZYSTKICH kondygnacjach — światło schodów ma łącznik na
	// dole i lampę pod stropem piętra, i to jest poprawna grupa. Uwaga pada tylko
	// tam, gdzie grupa ma jakiś osprzęt.
	const groupSwitches = (l: Level, groupId: string) =>
		l.boxes.some((b) => b.mechanisms.some((m) => m.kind === "switch" && m.ctrlGroupId === groupId));
	// kinkiet to mechanizm `light` w puszce, nie oprawa — bez tego grupa
	// z samymi kinkietami wychodziła jako „grupa bez światła"
	const groupLamps = (l: Level, groupId: string) =>
		l.luminaires.some((x) => x.ctrlGroupId === groupId) ||
		l.boxes.some((b) => b.mechanisms.some((m) => m.kind === "light" && m.ctrlGroupId === groupId));
	for (const group of project.ctrlGroups) {
		if (!groupSwitches(level, group.id) && !groupLamps(level, group.id)) continue;
		const switches = project.levels.some((l) => groupSwitches(l, group.id));
		const lamps = project.levels.some((l) => groupLamps(l, group.id));
		if (!lamps)
			add(
				"warn",
				"grupa bez światła",
				`Grupa „${group.name}": łącznik jest, 0 punktów świetlnych.`,
			);
		if (!switches)
			add("warn", "światło bez łącznika", `Grupa „${group.name}": punkty świetlne bez łącznika.`);
	}

	// 5b) grupa sterująca czymś, co nie jest światłem — najczęściej gniazdo
	// wpięte do grupy przez pomyłkę w inspektorze
	for (const group of project.ctrlGroups) {
		const foreign = level.boxes
			.flatMap((b) => b.mechanisms)
			.filter((m) => m.ctrlGroupId === group.id && m.kind !== "switch" && m.kind !== "light");
		if (foreign.length)
			add(
				"warn",
				"grupa nieoświetleniowa",
				`Grupa „${group.name}" steruje osprzętem, który nie jest światłem (${foreign.length} szt., m.in. ${MECHANISM_LABELS[foreign[0].kind]}).`,
			);
	}

	// 5c) kinkiet i wypust świetlny w puszce bez grupy — nie ma czym go włączyć
	for (const box of level.boxes)
		for (const m of box.mechanisms)
			if (m.kind === "light" && !m.ctrlGroupId)
				add(
					"warn",
					"kinkiet bez grupy",
					`Wypust świetlny w puszce na h=${box.h.toFixed(2)} m bez grupy sterowania — nie ma czym go włączyć.`,
					boxRef(box),
				);

	// 5d) podwójny łącznik z jedną grupą: drugi klawisz nie robi nic. W naszym
	// modelu każdy klawisz jest osobnym mechanizmem, więc „podwójny" w wariancie
	// przy jednej grupie znaczy, że drugi klawisz nigdy nie został przypisany.
	for (const box of level.boxes)
		for (const m of box.mechanisms)
			if (m.kind === "switch" && /podw[oó]jn|double/i.test(m.variant) && m.ctrlGroupId)
				add(
					"info",
					"wolny klawisz",
					`Podwójny łącznik na h=${box.h.toFixed(2)} m ma jedną grupę — drugi klawisz nie steruje niczym. Rozbij na dwa mechanizmy w jednej puszce.`,
					boxRef(box),
				);

	// 5e) puszka poza ścianą — po skróceniu ściany kotwica została na starym `off`
	for (const box of level.boxes) {
		const anchor = box.anchor;
		if (anchor.kind !== "wall") continue;
		const wall = level.walls.find((w) => w.id === anchor.wallId);
		if (!wall) continue;
		const len = wallLength(wall);
		if (anchor.off < 0 || anchor.off > len)
			add(
				"err",
				"poza ścianą",
				`Puszka zakotwiczona ${anchor.off.toFixed(2)} m od początku ściany, która ma ${len.toFixed(2)} m — wypadła poza mur.`,
				{
					at: pointAlong(wall, Math.min(Math.max(anchor.off, 0), len)),
					sel: { kind: "box", id: box.id },
				},
			);
	}

	// 5f) ramka: różne wysokości obok siebie i różne obwody w jednej puszce
	for (const f of frameHeightMismatch(level))
		add(
			"info",
			"ramka na różnych wysokościach",
			`Dwie puszki obok siebie różnią się wysokością o ${(f.dh * 100).toFixed(0)} cm — jeśli mają iść w jednej ramce, wyrównaj.`,
			boxRef(f.a),
		);
	for (const box of level.boxes) {
		// łączniki i wypusty świetlne pomijamy: łącznik w ramce z gniazdem SIEDZI
		// na obwodzie oświetleniowym z definicji i to nie jest pomyłka
		const circuits = new Set(
			box.mechanisms
				.filter((m) => m.kind !== "switch" && m.kind !== "light")
				.map((m) => m.circuitId)
				.filter((c) => c !== null),
		);
		if (circuits.size > 1)
			add(
				"info",
				"ramka z rozdzielonymi obwodami",
				`Jedna puszka na h=${box.h.toFixed(2)} m łączy gniazda z ${circuits.size} obwodów — bywa celowe (lodówka osobno), ale częściej to pomyłka.`,
				boxRef(box),
			);
	}

	// 6) obwody: rozdzielnica, przypisania, limity z circuits.ts
	if (project.boards.length === 0)
		add(
			"err",
			"brak rozdzielnicy",
			"Nie ma rozdzielnicy — bez niej nie policzysz tras ani metrów kabla.",
		);
	const unassigned = level.boxes.reduce(
		(n, b) => n + b.mechanisms.filter((m) => !m.circuitId).length,
		0,
	);
	if (unassigned)
		add(
			"info",
			"punkty bez obwodu",
			`${unassigned} mechanizm(ów) bez obwodu — zestawienie kabli liczy je zbiorczo.`,
		);

	// rozdzielnica na innej kondygnacji wymaga pionu przebijającego obie kondygnacje.
	// Jedno ustalenie na kondygnację, nie jedno na obwód — brakujący pion to jedna
	// usterka, a nie osiem, i osiem kopii pogrzebałoby resztę listy.
	const board = boardForLevel(project, levelId);
	if (
		board &&
		board.levelId !== levelId &&
		!project.risers.some((r) => r.levelIds.includes(levelId) && r.levelIds.includes(board.levelId))
	) {
		const fedHere = new Set<string>();
		for (const box of level.boxes)
			for (const m of box.mechanisms) if (m.circuitId) fedHere.add(m.circuitId);
		for (const lum of level.luminaires) if (lum.circuitId) fedHere.add(lum.circuitId);
		const names = [...fedHere]
			.map((cid) => project.circuits.find((c) => c.id === cid)?.name)
			.filter((n): n is string => n !== undefined)
			.sort();
		if (names.length)
			add(
				"err",
				"brak pionu",
				`Rozdzielnica jest na innej kondygnacji, a żaden pion nie przebija obu — ${names.length} obwód(ów) bez drogi kabla: ${names.join(", ")}.`,
			);
	}

	// mieszanie gniazd i oświetlenia na jednym obwodzie
	for (const circuit of project.circuits) {
		let hasSockets = false;
		let hasLights = false;
		for (const box of level.boxes)
			for (const m of box.mechanisms) {
				if (m.circuitId !== circuit.id) continue;
				if (m.kind === "socket") hasSockets = true;
				if (m.kind === "light") hasLights = true;
			}
		hasLights ||= level.luminaires.some((l) => l.circuitId === circuit.id);
		if (hasSockets && hasLights)
			add(
				"warn",
				"obwód mieszany",
				`Obwód ${circuit.name} łączy gniazda i oświetlenie — zwarcie w gnieździe gasi światło.`,
			);
	}

	// 6a) 400 V: własny obwód, 5 żył, zabezpieczenie 3-biegunowe. Reguły liczone
	// na CAŁYM dokumencie, bo obwód biegnie przez kondygnacje.
	const allMechs = project.levels.flatMap((l) => l.boxes.flatMap((b) => b.mechanisms));
	for (const circuit of project.circuits) {
		const mine = allMechs.filter((m) => m.circuitId === circuit.id);
		const v3 = mine.filter((m) => IS_400V[m.kind]);
		if (!v3.length) continue;
		const v1 =
			mine.length -
			v3.length +
			project.levels.flatMap((l) => l.luminaires).filter((x) => x.circuitId === circuit.id).length;
		if (v1)
			add(
				"err",
				"obwód 400 V zmieszany",
				`Obwód ${circuit.name}: odbiorniki 400 V razem z 230 V (${v1} pkt) — 400 V wymaga własnego obwodu 5-żyłowego i zabezpieczenia 3-biegunowego.`,
			);
		// dziura poprzednika: punkt 400 V dołożony do obwodu 230 V zostawiał starą
		// fazę i stary, 3-żyłowy kabel. 400 V na trzech żyłach to brak fazy albo N.
		if (circuit.phase !== "3f")
			add(
				"err",
				"obwód 400 V na jednej fazie",
				`Obwód ${circuit.name} zasila odbiornik 400 V, a w tabeli ma fazę ${circuit.phase} — ustaw 3f, inaczej metraż liczy 3 żyły zamiast 5.`,
			);
		if (v3.length > 1 && !v1)
			add(
				"info",
				"obwód 400 V wielopunktowy",
				`Obwód ${circuit.name}: ${v3.length} odbiorniki 400 V na jednym obwodzie — dla warsztatu bywa OK, płyta indukcyjna powinna mieć własny.`,
			);
	}

	// 6c) topologia grupy sterowania: sam schemat schodowy/krzyżowy wynika z liczby
	// łączników, a nie z deklaracji — pomyłka kosztuje przekucie ściany.
	for (const group of project.ctrlGroups) {
		const switches = allMechs.filter((m) => m.ctrlGroupId === group.id && m.kind === "switch");
		if (switches.length < 2) continue;
		const isStair = (m: (typeof switches)[number]) => /schod/i.test(m.variant);
		const isCross = (m: (typeof switches)[number]) => /krzyż|krzyz|cross/i.test(m.variant);
		const stair = switches.filter(isStair).length;
		const cross = switches.filter(isCross).length;
		if (switches.length === 2 && stair !== 2)
			add(
				"err",
				"zły typ łączników w grupie",
				`Grupa ${group.name}: dwa punkty sterowania wymagają 2× łącznik schodowy, a jest ${stair}. Zwykły łącznik w tym układzie nie zgasi światła z drugiego miejsca.`,
			);
		if (switches.length > 2 && (stair !== 2 || cross !== switches.length - 2))
			add(
				"err",
				"zły typ łączników w grupie",
				`Grupa ${group.name}: ${switches.length} punktów sterowania wymaga 2× schodowy na końcach i ${switches.length - 2}× krzyżowy w środku, a jest ${stair}× schodowy i ${cross}× krzyżowy.`,
			);
	}

	// 6b) szczeliny w obrysie — warunek wstępny WSZYSTKICH reguł per pomieszczenie
	for (const d of danglingWallEnds(level.walls)) {
		add(
			"warn",
			"ściana kończy się w powietrzu",
			`Koniec ściany @ ${d.at.x.toFixed(2)} ; ${d.at.y.toFixed(2)} m — do najbliższej ściany brakuje ${(d.gap * 100).toFixed(0)} cm. Jeśli to przejście, wstaw otwór zamiast luki: inaczej dwa pomieszczenia zlewają się w jedno i reguły liczone per pomieszczenie (gniazdo, światło, strefy) patrzą na złe dane.`,
			{ at: d.at },
		);
	}

	// 6c) punkty poza obrysem kondygnacji. Siatka trasowania obejmuje prostokąt
	// otaczający ściany plus `GRID_MARGIN`; dalej `cellIdx` przycina współrzędne
	// do krawędzi, więc omyłkowy klik kilkanaście metrów od budynku dostaje
	// trasę do brzegu siatki i po cichu wchodzi do metrażu kabli. Audyt mówił
	// o nim najwyżej „mechanizm bez obwodu", czyli nic.
	if (level.walls.length) {
		let x0 = Number.POSITIVE_INFINITY;
		let y0 = Number.POSITIVE_INFINITY;
		let x1 = Number.NEGATIVE_INFINITY;
		let y1 = Number.NEGATIVE_INFINITY;
		for (const w of level.walls) {
			x0 = Math.min(x0, w.a.x, w.b.x);
			y0 = Math.min(y0, w.a.y, w.b.y);
			x1 = Math.max(x1, w.a.x, w.b.x);
			y1 = Math.max(y1, w.a.y, w.b.y);
		}
		const outside = (p: Vec2): number =>
			Math.max(
				x0 - GRID_MARGIN - p.x,
				p.x - (x1 + GRID_MARGIN),
				y0 - GRID_MARGIN - p.y,
				p.y - (y1 + GRID_MARGIN),
			);
		const stray = (what: string, p: Vec2 | null, ref: Ref) => {
			if (!p) return;
			const d = outside(p);
			if (d <= 0) return;
			add(
				"warn",
				"punkt poza obrysem kondygnacji",
				`${what} @ ${p.x.toFixed(2)} ; ${p.y.toFixed(2)} m leży ${d.toFixed(1)} m poza budynkiem — trasowanie nie sięga tam siatką, więc kabel do niego liczy się do krawędzi rzutu i zawyża zestawienie. Jeśli to omyłkowy klik, skasuj; jeśli punkt zewnętrzny, dociągnij ścianę.`,
				ref,
			);
		};
		for (const box of level.boxes) stray("Puszka", boxPoint(box, level.walls), boxRef(box));
		for (const lum of level.luminaires) stray("Punkt świetlny", lum.at, lumRef(lum));
	}

	// 6d) duplikaty i kolizje — usterki niewidoczne na rzucie
	for (const d of duplicateBoxes(level)) {
		add(
			"warn",
			"zdublowany osprzęt",
			`Dwie puszki z tym samym osprzętem (${MECHANISM_LABELS[d.kind]}) ${(d.gap * 100).toFixed(0)} cm od siebie — na rzucie symbole leżą na sobie. Jeśli to jedna ramka, złóż je w jedną puszkę; jeśli kopia, skasuj.`,
			boxRef(d.a),
		);
	}
	for (const o of opposingBoxes(level)) {
		add(
			"warn",
			"puszki naprzeciw siebie",
			`Puszki po dwóch stronach ściany w tej samej osi (${(o.along * 100).toFixed(0)} cm wzdłuż ściany, ${(o.dh * 100).toFixed(0)} cm różnicy wysokości) — otwory spotkają się w murze. Przesuń jedną o pół cegły.`,
			boxRef(o.a),
		);
	}
	for (const o of boxesOverOpenings(level)) {
		const opening = level.openings.find((x) => x.id === o.openingId);
		const what =
			opening?.kind === "door" ? "drzwi" : opening?.kind === "window" ? "okna" : "przejścia";
		if (o.kind === "przy ościeżnicy") {
			add(
				"warn",
				"za blisko ościeżnicy",
				`Puszka ${((o.gap ?? 0) * 100).toFixed(0)} cm od krawędzi ${what} — puszka Ø60 może nie wejść.`,
				boxRef(o.box),
			);
			continue;
		}
		add(
			o.kind === "w otworze" ? "err" : o.lightOnly ? "info" : "warn",
			`osprzęt ${o.kind}`,
			o.kind === "w otworze"
				? `Puszka na h=${o.box.h.toFixed(2)} m wypada w świetle ${what} — w tym miejscu nie ma muru.`
				: o.lightOnly
					? `Punkt świetlny na h=${o.box.h.toFixed(2)} m nad otworem — jeśli to kinkiet na podbitce, w porządku; jeśli w murze, wypada w nadprożu.`
					: `Puszka na h=${o.box.h.toFixed(2)} m stoi nad nadprożem ${what} — kucie w belce nadproża to decyzja konstruktora, nie elektryka.`,
			boxRef(o.box),
		);
	}

	// 6d) puszka na zewnętrznym licu muru. Strona ściany to jeden znak w kotwicy
	// i na rzucie różni się o grubość muru — przykład z repo przez miesiące miał
	// pół osprzętu na elewacji i nic tego nie zgłaszało. Flagujemy tylko, gdy po
	// DRUGIEJ stronie ściany jest pomieszczenie, a po stronie puszki nie ma
	// żadnego: wtedy to prawie na pewno zła strona, a nie ścianka wolnostojąca.
	// „info", nie ostrzeżenie — gniazdo ogrodowe na elewacji jest legalne.
	if (rooms.length) {
		const inRoom = (q: Vec2) => rooms.some((r) => pointInPolygon(q, r.polygon));
		for (const box of level.boxes) {
			const anchor = box.anchor;
			if (anchor.kind !== "wall" || !box.mechanisms.length) continue;
			const wall = level.walls.find((w) => w.id === anchor.wallId);
			const at = boxPoint(box, level.walls);
			if (!wall || !at) continue;
			const n = wallNormal(wall);
			const step = (d: number): Vec2 => ({
				x: at.x + n.x * anchor.side * d,
				y: at.y + n.y * anchor.side * d,
			});
			if (!inRoom(step(FACE_PROBE)) && inRoom(step(-(wall.thickness + FACE_PROBE))))
				add(
					"info",
					"puszka po zewnętrznej stronie muru",
					`${boxCaption(box)} wisi na licu od strony, gdzie nie ma pomieszczenia — po drugiej stronie ściany jest wnętrze. Jeśli to nie osprzęt zewnętrzny, postaw puszkę po wewnętrznej stronie.`,
					boxRef(box),
				);
		}
	}

	// 7) pomieszczenia na realnych poligonach: gniazdo, światło, strefa wilgotna
	const roomsWithNames = rooms.map((room) => ({
		room,
		name: roomName(level, room),
		title: roomTitle(level, room),
	}));
	const socketPoints: { p: Vec2 | null; box: (typeof level.boxes)[number] }[] = [];
	const lightPoints: Vec2[] = [];
	const switchBoxes = new Set<string>();
	for (const box of level.boxes) {
		const p = boxPoint(box, level.walls);
		for (const m of box.mechanisms) {
			if (m.kind === "socket") socketPoints.push({ p, box });
			if (m.kind === "light") lightPoints.push(p ?? { x: 0, y: 0 });
			if (m.kind === "switch") switchBoxes.add(box.id);
		}
	}
	lightPoints.push(...level.luminaires.map((l) => l.at));

	for (const { room, name, title } of roomsWithNames) {
		if (name && OUTDOOR.test(name)) continue;
		const hasSocket = socketPoints.some(({ p }) => p && pointInPolygon(p, room.polygon));
		const hasLight = lightPoints.some((p) => pointInPolygon(p, room.polygon));
		const hasSwitch = level.boxes.some((b) => {
			if (!switchBoxes.has(b.id)) return false;
			const at = boxPoint(b, level.walls);
			return at !== null && pointInPolygon(at, room.polygon);
		});
		const where = { at: polygonCenter(room.polygon) };
		if (!hasSocket)
			add("warn", "pomieszczenie bez gniazda", `${title}: ani jednego gniazda 230 V.`, where);
		if (!hasLight)
			add("warn", "pomieszczenie bez światła", `${title}: ani jednego punktu świetlnego.`, where);
		else if (!hasSwitch)
			add(
				"info",
				"światło bez łącznika w pomieszczeniu",
				`${title}: lampy są, ale łącznika brak — może być sterowane z sąsiedniego.`,
				where,
			);
		if (name && WET.test(name)) {
			const wetSockets = socketPoints.filter(({ p }) => p && pointInPolygon(p, room.polygon));
			for (const { box } of wetSockets.slice(0, 1))
				add(
					"info",
					"strefa wilgotna",
					`Gniazdo w pomieszczeniu wilgotnym (${title}, h=${box.h.toFixed(2)} m): rozważ IP44, min. 60 cm od wanny/prysznica, obwód za RCD 30 mA.`,
					boxRef(box),
				);
		}
	}

	// 7b) strefy PN-HD 60364-7-701 wokół wanien i brodzików (docs/NORMY.md §4).
	// Wymiary stref są ze źródeł wtórnych 🟡, dlatego komunikaty mówią, co
	// sprawdzić, a nie „naruszasz normę".
	if (level.wetFixtures.length) {
		const ZONE_RULE: Record<0 | 1 | 2, string> = {
			0: "strefa 0 (wnętrze wanny/brodzika): tylko SELV ≤ 12 V AC",
			1: "strefa 1: gniazda tylko SELV/PELV, osprzęt min. IPX4",
			2: "strefa 2: gniazdo wyłącznie do golarki, osprzęt min. IPX4",
		};
		for (const box of level.boxes) {
			const p = boxPoint(box, level.walls);
			if (!p) continue;
			const zone = zoneAt(level, p, box.h);
			if (zone === null) continue;
			const circuit = (m: (typeof box.mechanisms)[number]) =>
				project.circuits.find((c) => c.id === m.circuitId) ?? null;
			for (const m of box.mechanisms) {
				if (m.kind === "socket")
					add(
						zone === 2 ? "warn" : "err",
						"gniazdo w strefie",
						`Gniazdo na h=${box.h.toFixed(2)} m w strefie ${zone} — ${ZONE_RULE[zone]}.`,
						boxRef(box),
					);
				if (m.kind === "switch")
					add(
						zone === 2 ? "warn" : "err",
						"łącznik w strefie",
						`Łącznik na h=${box.h.toFixed(2)} m w strefie ${zone} — poza strefami albo sterowanie sznurkowe/SELV.`,
						boxRef(box),
					);
				if (m.kind === "light")
					add(
						"warn",
						"oprawa w strefie",
						`Punkt świetlny na h=${box.h.toFixed(2)} m w strefie ${zone} — sprawdź IP oprawy (${ZONE_RULE[zone]}).`,
						boxRef(box),
					);
				const c = circuit(m);
				const r = c ? rcdOf(project, c) : null;
				if (c && (!r || r.rating > 30))
					add(
						"err",
						"strefa bez RCD",
						r
							? `Obwód ${c.name} w strefie ${zone} wisi na ${r.name} o IΔn ${r.rating} mA — w strefach wymagane ≤ 30 mA.`
							: `Obwód ${c.name} zasila osprzęt w strefie ${zone} bez różnicówki — wymagane IΔn ≤ 30 mA.`,
						boxRef(box),
					);
			}
		}
		// Oprawa nad brodzikiem wisi zwykle wyżej niż 2,25 m, więc `zoneAt` milczy.
		// Norma stawia górną granicę strefy 1 na 2,25 m ALBO na wysokości stałej
		// głowicy natrysku, gdy ta jest wyżej — tej aplikacja nie zna, więc nie
		// orzeka o naruszeniu, tylko każe sprawdzić IP.
		for (const lum of level.luminaires) {
			const h = lum.h ?? level.height;
			if (h <= ZONE_H) continue;
			const zone = zonePlanAt(level, lum.at);
			if (zone === null) continue;
			const c = project.circuits.find((x) => x.id === lum.circuitId) ?? null;
			add(
				"info",
				"oprawa nad wanną",
				`Oprawa na h=${h.toFixed(2)} m nad rzutem strefy ${zone} — powyżej 2,25 m strefa formalnie się kończy, ale przy stałej głowicy natrysku wyżej sięga też strefa 1. Sprawdź IP (min. IPX4).`,
				lumRef(lum),
			);
			const r = c ? rcdOf(project, c) : null;
			if (c && (!r || r.rating > 30))
				add(
					"err",
					"strefa bez RCD",
					`Obwód ${c.name} zasila oprawę nad rzutem strefy ${zone} bez różnicówki ≤ 30 mA.`,
					lumRef(lum),
				);
		}
	}

	// 7c) schody (docs/NORMY.md §10). Światło nad biegiem i to, skąd się je
	// włącza: z dołu i z góry, czyli układ schodowy. To praktyka, nie przepis —
	// dlatego `info`; brak kondygnacji wyżej to błąd modelu, więc `warn`.
	for (const stair of level.stairs) {
		const where: Ref = {
			at: stairPoint(stair, stairLength(stair) / 2),
			sel: { kind: "stair", id: stair.id },
		};
		const above = levelAbove(project, level.id);
		if (!above) {
			add(
				"warn",
				"schody donikąd",
				"Schody nie mają kondygnacji wyżej — dodaj ją albo usuń bieg; bez niej nie da się policzyć wysokości stopnia.",
				where,
			);
			continue;
		}
		/** Punkty świetlne obu kondygnacji przy biegu, z grupami sterowania. */
		const near = (l: Level) => [
			...l.luminaires
				.filter((x) => onStair(x.at, stair, STAIR_LIGHT_REACH))
				.map((x) => x.ctrlGroupId),
			...l.boxes.flatMap((b) => {
				const at = boxPoint(b, l.walls);
				if (!at || !onStair(at, stair, STAIR_LIGHT_REACH)) return [];
				return b.mechanisms.filter((m) => m.kind === "light").map((m) => m.ctrlGroupId);
			}),
		];
		const groups = [...near(level), ...near(above)];
		if (!groups.length) {
			add(
				"info",
				"schody bez oświetlenia",
				`Nad schodami na „${above.name}" nie ma punktu świetlnego ani na tej kondygnacji, ani pod stropem wyżej.`,
				where,
			);
			continue;
		}
		const switchesOf = (l: Level, groupId: string) =>
			l.boxes.some((b) =>
				b.mechanisms.some((m) => m.kind === "switch" && m.ctrlGroupId === groupId),
			);
		const bothEnds = groups.some((g) => g !== null && switchesOf(level, g) && switchesOf(above, g));
		if (!bothEnds)
			add(
				"info",
				"schody sterowane z jednego końca",
				`Światło nad schodami włącza się tylko z jednej kondygnacji. Zwykle daje się łącznik schodowy na dole i na górze biegu — jedna grupa z łącznikami na „${level.name}" i „${above.name}".`,
				where,
			);
	}

	// 8) reguły obwodowe z circuits.ts (limity, RCD)
	for (const issue of circuitIssues(project)) {
		const circuit = project.circuits.find((c) => c.id === issue.circuitId);
		add("err", "reguła obwodu", `Obwód ${circuit?.name ?? "?"}: ${issue.message}.`);
	}

	const order: Record<Severity, number> = { err: 0, warn: 1, info: 2 };
	return findings.sort(
		(a, b) => order[a.severity] - order[b.severity] || a.rule.localeCompare(b.rule, "pl"),
	);
}
