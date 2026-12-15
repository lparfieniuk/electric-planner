/**
 * Przykładowy projekt — dom 8 × 6 m z piętrem: parter z łazienką, piętro
 * z korytarzem, sypialnią i gabinetem, jedna rozdzielnica na parterze i pion
 * kablowy na górę. Istnieje z dwóch powodów: pierwsze uruchomienie nie kończy
 * się pustym ekranem, a zrzuty do dokumentacji nie muszą pokazywać niczyjego
 * prawdziwego domu (zasada 9 z CLAUDE.md: nic prywatnego w repo). Dwie
 * kondygnacje, bo kondygnacja jest w modelu od początku (zasada 2) — przykład
 * z jedną nie pokazywał tego wcale.
 *
 * Schody: bieg prosty wzdłuż górnego muru parteru, 16 stopni po 18,75 cm,
 * wychodzi na korytarz piętra. Światło nad otworem włącza się łącznikami
 * schodowymi z dołu i z góry biegu. Pod pierwszym stopniem, w narożniku,
 * stoją rozdzielnica i pion P1 na górę.
 *
 * Rzut jest wymyślony, ale ma być POPRAWNY: obrys się domyka, gniazdo
 * w łazience stoi poza strefą 2, grupa dwupunktowa ma dwa łączniki schodowe,
 * osprzęt wisi po wewnętrznej stronie murów. Przykład, który zapala audyt na
 * czerwono, uczyłby złych nawyków.
 *
 * Strona puszki: `side` +1 to lewa normalna ściany (`wallNormal`). Obrys idzie
 * zgodnie z ruchem wskazówek zegara NA EKRANIE (oś y rzutu rośnie w dół), więc
 * dla czterech murów zewnętrznych +1 to zawsze wnętrze. Ściany nazywamy tak,
 * jak leżą na ekranie (`top`, `right`…), a nie stronami świata — rzut nie ma
 * północy.
 */

import { createCircuit, createRcd } from "./circuits";
import type { Level, Project, Wall } from "./model";
import {
	createBoard,
	createBox,
	createLevel,
	createLuminaire,
	createMechanism,
	createOpening,
	createProject,
	createRiser,
	createStair,
	createWall,
	createWetFixture,
} from "./project";

/** Grubości: mur zewnętrzny 25 cm, ścianka działowa 12 cm. */
const OUTER = 0.25;
const INNER = 0.12;

/** Rzędna piętra: 2,70 m kondygnacji + 30 cm stropu. */
const UPPER_ELEVATION = 3.0;

/**
 * Bieg schodowy: przy licu górnego muru, od kieszeni w lewym narożniku do
 * ścianki łazienki. 16 × 187,5 mm / 250 mm → 15 stopni w rzucie = 3,75 m,
 * koniec na x 4,775 — 16 cm przed licem ścianki łazienki (x 4,94).
 */
const STAIR = {
	at: { x: 1.025, y: OUTER / 2 + 0.45 },
	width: 0.9,
	steps: 16,
	going: 0.25,
};

/** Ścianka korytarza na piętrze — korytarz musi zmieścić otwór i przejście obok. */
const HALL_Y = 2.6;

/** Obrys 8 × 6 m — ten sam na obu kondygnacjach, każda ma własne ściany. */
function outline(level: Level) {
	const top = createWall({ x: 0, y: 0 }, { x: 8, y: 0 }, OUTER);
	const right = createWall({ x: 8, y: 0 }, { x: 8, y: 6 }, OUTER);
	const bottom = createWall({ x: 8, y: 6 }, { x: 0, y: 6 }, OUTER);
	const left = createWall({ x: 0, y: 6 }, { x: 0, y: 0 }, OUTER);
	level.walls.push(top, right, bottom, left);
	return { top, right, bottom, left };
}

/** Puszka na ścianie: `off` liczony od punktu A ściany, strona ±1 od normalnej. */
function wallBox(
	wall: Wall,
	off: number,
	side: 1 | -1,
	h: number,
	kinds: Parameters<typeof createMechanism>[0][],
) {
	return createBox(
		{ kind: "wall", wallId: wall.id, off, side },
		h,
		kinds.map((k) => createMechanism(k)),
	);
}

export function createDemoProject(): Project {
	const project = createProject("Przykład — dom z piętrem");
	project.docInfo.object = "Dom przykładowy: parter i piętro";
	project.docInfo.investor = "—";
	project.docInfo.wlz = "YDYżo 5×10";
	project.docInfo.mainProtection = "C25/3";
	const level = project.levels[0];

	// obrys 8 × 6 m + ścianki łazienki w rogu (5..8 × 0..2,4); górny mur
	// zajmują schody, więc nic na nim nie wisi
	const { right, bottom, left } = outline(level);
	// ścianki dobijają do LICA muru zewnętrznego, tak jak rysuje je człowiek
	const bathLeft = createWall({ x: 5, y: OUTER / 2 }, { x: 5, y: 2.4 }, INNER);
	const bathBottom = createWall({ x: 5, y: 2.4 }, { x: 8 - OUTER / 2, y: 2.4 }, INNER);
	level.walls.push(bathLeft, bathBottom);

	level.openings.push(
		// wejście w lewym murze (y 1,2..2,1) — górny mur zajmują schody
		createOpening(left.id, "door", 3.9, 0.9),
		createOpening(bottom.id, "window", 2.0, 1.6), // okno pokoju
		createOpening(left.id, "window", 2.2, 1.2), // okno kuchni
		createOpening(bathLeft.id, "door", 1.4, 0.8), // drzwi do łazienki
	);

	// Jedna etykieta na pomieszczenie: nazwą jest PIERWSZA etykieta w poligonie,
	// więc druga w tej samej przestrzeni byłaby po prostu ignorowana. Kuchnia
	// jest otwarta na pokój, czyli to jedno pomieszczenie — tak też liczy audyt.
	level.labels.push(
		{ id: "lab-pokoj", at: { x: 2.5, y: 3.5 }, text: "POKÓJ Z ANEKSEM" },
		{ id: "lab-lazienka", at: { x: 6.5, y: 1.2 }, text: "ŁAZIENKA" },
	);

	// schody na piętro; rozdzielnica i pion w kieszeni u stóp biegu
	level.stairs.push({ ...createStair(STAIR.at), ...STAIR });
	project.boards.push(createBoard(level.id, { x: 0.7, y: 0.3 }, "RG"));

	// różnicówka 30 mA typ A na kondygnację — wymagana w łazience, zalecana
	// wszędzie; osobna na piętro, żeby upływ na górze nie gasił parteru. Obwody
	// leżą na różnych fazach, więc w praktyce to aparaty czterobiegunowe — model
	// liczby biegunów nie zapisuje.
	const rcd = createRcd([]);
	project.rcds.push(rcd);

	const sockets = { ...createCircuit("sockets", []), kW: 1.5, rcdId: rcd.id, nr: 1 };
	const lights = {
		...createCircuit("lighting", [sockets]),
		kW: 0.12,
		cableMm2: 1.5,
		rcdId: rcd.id,
		nr: 2,
	};
	const bathroom = {
		...createCircuit("sockets", [sockets, lights]),
		name: "GN-ŁAZIENKA",
		kW: 0.8,
		rcdId: rcd.id,
		nr: 3,
		phase: "L3" as const,
	};
	project.circuits.push(sockets, lights, bathroom);

	const room = { id: "g-pokoj", name: "POKÓJ", color: "#7dd3fc" };
	const bath = { id: "g-lazienka", name: "ŁAZIENKA", color: "#fbbf24" };
	project.ctrlGroups.push(room, bath);

	/** Gniazda pokoju i kuchni na wysokości 0,30 m, nad blatem 1,10 m. */
	const boxes = [
		wallBox(bottom, 1.0, 1, 0.3, ["socket", "socket"]),
		wallBox(bottom, 5.6, 1, 0.3, ["socket"]),
		wallBox(left, 1.5, 1, 1.1, ["socket", "socket"]), // nad blatem
		wallBox(bathBottom, 1.5, 1, 0.3, ["socket"]), // pod ścianką łazienki
		wallBox(right, 4.4, 1, 0.3, ["socket", "data"]),
	];
	for (const box of boxes) for (const m of box.mechanisms) m.circuitId = sockets.id;

	// gniazdo łazienkowe po stronie łazienki (side −1 = prawe lico ścianki),
	// ok. 1,7 m od krawędzi wanny, czyli poza strefą 2
	const bathSocket = wallBox(bathLeft, 0.6, -1, 1.1, ["socket"]);
	for (const m of bathSocket.mechanisms) m.circuitId = bathroom.id;

	// grupa dwupunktowa: przy wejściu i przy przejściu do kuchni — dwa schodowe
	const sw1 = wallBox(left, 3.6, 1, 1.05, ["switch"]); // obok drzwi wejściowych
	// off 4.2 od punktu A dolnej ściany: okno zajmuje 2,0–3,6, więc łącznik
	// musi stanąć za jego krawędzią, inaczej puszka wypada w świetle otworu
	const sw2 = wallBox(bottom, 4.2, 1, 1.05, ["switch"]);
	for (const box of [sw1, sw2])
		for (const m of box.mechanisms) {
			m.variant = "schodowy";
			m.ctrlGroupId = room.id;
			m.circuitId = lights.id;
		}

	// łącznik łazienki NA ZEWNĄTRZ, przy drzwiach — polska praktyka i zarazem
	// jedyne miejsce, gdzie nie dotyczą go strefy
	const swBath = wallBox(bathLeft, 1.0, 1, 1.05, ["switch"]);
	for (const m of swBath.mechanisms) {
		m.ctrlGroupId = bath.id;
		m.circuitId = lights.id;
	}

	level.boxes.push(...boxes, bathSocket, sw1, sw2, swBath);

	for (const [at, group] of [
		[{ x: 2.5, y: 4 }, room.id],
		[{ x: 2.5, y: 1.5 }, room.id],
		[{ x: 6.0, y: 1.6 }, bath.id],
	] as const) {
		const lum = createLuminaire(at);
		lum.ctrlGroupId = group;
		lum.circuitId = lights.id;
		level.luminaires.push(lum);
	}

	// wanna wzdłuż prawej ściany: strefy liczą się od jej obrysu
	const tub = createWetFixture("bathtub", { x: 7.2, y: 1.2 });
	tub.rot = 90;
	level.wetFixtures.push(tub);

	addUpperFloor(project, left);
	return project;
}

/**
 * Piętro: korytarz wzdłuż muru z wejściem pionu, nad nim sypialnia i gabinet.
 * Zasilane z rozdzielnicy na parterze przez pion — bez niego audyt zgłasza
 * „brak pionu", a trasowanie nie ma którędy zejść do rozdzielnicy.
 * Obwody piętra na L2/L3, żeby bilans faz miał co pokazać.
 */
function addUpperFloor(project: Project, groundLeft: Wall) {
	const ground = project.levels[0];
	const level = createLevel("Piętro", UPPER_ELEVATION);
	project.levels.push(level);

	const { top, right, bottom, left } = outline(level);
	// korytarz 0..2,6 m: otwór schodów 0,9 m przy murze i ~1,5 m przejścia obok
	// (podpis pomieszczenia siada w jego środku — węższy wchodził na otwór);
	// ścianka między pokojami dobija do osi ścianki korytarza
	const hall = createWall({ x: OUTER / 2, y: HALL_Y }, { x: 8 - OUTER / 2, y: HALL_Y }, INNER);
	const split = createWall({ x: 4.5, y: HALL_Y }, { x: 4.5, y: 6 - OUTER / 2 }, INNER);
	level.walls.push(hall, split);

	level.openings.push(
		createOpening(hall.id, "door", 2.5, 0.8), // do sypialni
		createOpening(hall.id, "door", 5.5, 0.8), // do gabinetu
		createOpening(bottom.id, "window", 5.2, 1.6), // okno sypialni
		createOpening(bottom.id, "window", 1.0, 1.4), // okno gabinetu
		createOpening(top.id, "window", 5.6, 1.2), // okno korytarza, za wyjściem ze schodów
	);

	level.labels.push(
		{ id: "lab-korytarz", at: { x: 6.4, y: 1.0 }, text: "KORYTARZ" },
		{ id: "lab-sypialnia", at: { x: 2.25, y: 4.2 }, text: "SYPIALNIA" },
		{ id: "lab-gabinet", at: { x: 6.25, y: 4.2 }, text: "GABINET" },
	);

	// pion kablowy w narożniku obok rozdzielnicy: z parteru do korytarza piętra
	const riser = createRiser({ x: 0.3, y: 0.3 }, ground.id);
	riser.levelIds.push(level.id);
	riser.label = "P1";
	project.risers.push(riser);

	const rcd = createRcd(project.rcds);
	project.rcds.push(rcd);
	const rcdId = rcd.id;

	const sockets = {
		...createCircuit("sockets", project.circuits),
		name: "GN-PIĘTRO",
		kW: 1.2,
		rcdId,
		phase: "L2" as const,
	};
	const lights = {
		...createCircuit("lighting", [...project.circuits, sockets]),
		name: "OŚ-PIĘTRO",
		kW: 0.09,
		cableMm2: 1.5,
		rcdId,
		phase: "L3" as const,
	};
	project.circuits.push(sockets, lights);

	const groups = {
		hall: { id: "g-schody", name: "SCHODY", color: "#a78bfa" },
		bed: { id: "g-sypialnia", name: "SYPIALNIA", color: "#34d399" },
		study: { id: "g-gabinet", name: "GABINET", color: "#f472b6" },
	};
	project.ctrlGroups.push(groups.hall, groups.bed, groups.study);

	const boxes = [
		wallBox(top, 7.0, 1, 0.3, ["socket"]), // korytarz, poza otworem schodów
		wallBox(left, 0.8, 1, 0.3, ["socket", "socket"]), // przy łóżku
		wallBox(left, 2.8, 1, 0.3, ["socket", "socket"]), // przy łóżku
		wallBox(split, 2.5, 1, 0.3, ["socket", "tv"]), // naprzeciw łóżka
		wallBox(right, 3.6, 1, 0.3, ["socket", "socket", "data"]), // biurko
		wallBox(split, 1.0, -1, 0.3, ["socket"]), // gabinet
	];
	// TV i LAN w tej samej puszce co gniazdo — jak na parterze, puszka idzie
	// jednym obwodem, inaczej audyt liczy je jako punkty bez obwodu
	for (const box of boxes) for (const m of box.mechanisms) m.circuitId = sockets.id;

	// łączniki przy drzwiach, po stronie klamki; światło schodów i korytarza
	// z góry biegu (tu) i z dołu (parter) — układ schodowy
	const switches = [
		[wallBox(top, 5.1, 1, 1.05, ["switch"]), groups.hall.id],
		[wallBox(hall, 2.1, 1, 1.05, ["switch"]), groups.bed.id],
		[wallBox(hall, 5.1, 1, 1.05, ["switch"]), groups.study.id],
	] as const;
	for (const [box, group] of switches)
		for (const m of box.mechanisms) {
			m.ctrlGroupId = group;
			m.circuitId = lights.id;
		}

	level.boxes.push(...boxes, ...switches.map(([box]) => box));

	// drugi koniec układu schodowego: u stóp biegu na parterze. Obwód piętra,
	// bo lampy są na piętrze — przewód schodzi pionem P1 obok.
	const bottomSwitch = wallBox(groundLeft, 5.2, 1, 1.05, ["switch"]);
	ground.boxes.push(bottomSwitch);
	for (const box of [bottomSwitch, switches[0][0]])
		for (const m of box.mechanisms) {
			m.variant = "schodowy";
			m.ctrlGroupId = groups.hall.id;
			m.circuitId = lights.id;
		}

	for (const [at, group] of [
		[{ x: 2.4, y: 0.575 }, groups.hall.id], // nad otworem schodów
		[{ x: 6.4, y: 1.6 }, groups.hall.id],
		// lampy między drzwiami a podpisem pomieszczenia — przewód od łącznika
		// nie przecina wtedy nazwy i powierzchni
		[{ x: 2.25, y: 3.4 }, groups.bed.id],
		[{ x: 6.25, y: 3.4 }, groups.study.id],
	] as const) {
		const lum = createLuminaire(at);
		lum.ctrlGroupId = group;
		lum.circuitId = lights.id;
		level.luminaires.push(lum);
	}
}
