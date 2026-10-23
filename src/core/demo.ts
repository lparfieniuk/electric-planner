/**
 * Przykładowy projekt — mieszkanie 8 × 6 m z łazienką. Istnieje z dwóch
 * powodów: pierwsze uruchomienie nie kończy się pustym ekranem, a zrzuty do
 * dokumentacji nie muszą pokazywać niczyjego prawdziwego domu (zasada 9
 * z CLAUDE.md: nic prywatnego w repo).
 *
 * Rzut jest wymyślony, ale ma być POPRAWNY: obrys się domyka, gniazdo
 * w łazience stoi poza strefą 2, grupa dwupunktowa ma dwa łączniki schodowe.
 * Przykład, który zapala audyt na czerwono, uczyłby złych nawyków.
 */

import { createCircuit, createRcd } from "./circuits";
import type { Project, Wall } from "./model";
import {
	createBoard,
	createBox,
	createLuminaire,
	createMechanism,
	createOpening,
	createProject,
	createWall,
	createWetFixture,
} from "./project";

/** Grubości: mur zewnętrzny 25 cm, ścianka działowa 12 cm. */
const OUTER = 0.25;
const INNER = 0.12;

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
	const project = createProject("Przykład — mieszkanie 48 m²");
	project.docInfo.object = "Mieszkanie przykładowe 48 m²";
	project.docInfo.investor = "—";
	project.docInfo.wlz = "YDYżo 5×10";
	project.docInfo.mainProtection = "C25/3";
	const level = project.levels[0];

	// obrys 8 × 6 m + ścianki łazienki w prawym dolnym rogu (5..8 × 0..2,4)
	const south = createWall({ x: 0, y: 0 }, { x: 8, y: 0 }, OUTER);
	const east = createWall({ x: 8, y: 0 }, { x: 8, y: 6 }, OUTER);
	const north = createWall({ x: 8, y: 6 }, { x: 0, y: 6 }, OUTER);
	const west = createWall({ x: 0, y: 6 }, { x: 0, y: 0 }, OUTER);
	// ścianki dobijają do LICA muru zewnętrznego, tak jak rysuje je człowiek
	const bathWest = createWall({ x: 5, y: OUTER / 2 }, { x: 5, y: 2.4 }, INNER);
	const bathNorth = createWall({ x: 5, y: 2.4 }, { x: 8 - OUTER / 2, y: 2.4 }, INNER);
	level.walls.push(south, east, north, west, bathWest, bathNorth);

	level.openings.push(
		createOpening(south.id, "door", 1.2, 0.9), // wejście
		createOpening(north.id, "window", 2.0, 1.6), // okno pokoju
		createOpening(west.id, "window", 2.2, 1.2), // okno kuchni
		createOpening(bathWest.id, "door", 1.4, 0.8), // drzwi do łazienki
	);

	// Jedna etykieta na pomieszczenie: nazwą jest PIERWSZA etykieta w poligonie,
	// więc druga w tej samej przestrzeni byłaby po prostu ignorowana. Kuchnia
	// jest otwarta na pokój, czyli to jedno pomieszczenie — tak też liczy audyt.
	level.labels.push(
		{ id: "lab-pokoj", at: { x: 2.5, y: 3.5 }, text: "POKÓJ Z ANEKSEM" },
		{ id: "lab-lazienka", at: { x: 6.5, y: 1.2 }, text: "ŁAZIENKA" },
	);

	// rozdzielnica przy wejściu
	project.boards.push(createBoard(level.id, { x: 0.6, y: 0.6 }, "RG"));

	// jedna różnicówka 30 mA typ A — wymagana w łazience, zalecana wszędzie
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
	};
	project.circuits.push(sockets, lights, bathroom);

	const room = { id: "g-pokoj", name: "POKÓJ", color: "#7dd3fc" };
	const bath = { id: "g-lazienka", name: "ŁAZIENKA", color: "#fbbf24" };
	project.ctrlGroups.push(room, bath);

	/** Gniazda pokoju i kuchni na wysokości 0,30 m, nad blatem 1,10 m. */
	const boxes = [
		wallBox(north, 1.0, -1, 0.3, ["socket", "socket"]),
		wallBox(north, 5.6, -1, 0.3, ["socket"]),
		wallBox(west, 1.5, -1, 1.1, ["socket", "socket"]), // nad blatem
		wallBox(south, 3.2, 1, 0.3, ["socket"]),
		wallBox(east, 4.4, -1, 0.3, ["socket", "data"]),
	];
	for (const box of boxes) for (const m of box.mechanisms) m.circuitId = sockets.id;

	// gniazdo łazienkowe po stronie łazienki (side −1 = lico wschodnie ścianki),
	// metr od krawędzi wanny, czyli poza strefą 2
	const bathSocket = wallBox(bathWest, 0.6, -1, 1.1, ["socket"]);
	for (const m of bathSocket.mechanisms) m.circuitId = bathroom.id;

	// grupa dwupunktowa: przy wejściu i przy przejściu do kuchni — dwa schodowe
	const sw1 = wallBox(south, 2.3, 1, 1.05, ["switch"]);
	// off 4.2 od punktu A ściany północnej: okno zajmuje 2,0–3,6, więc łącznik
	// musi stanąć za jego krawędzią, inaczej puszka wypada w świetle otworu
	const sw2 = wallBox(north, 4.2, -1, 1.05, ["switch"]);
	for (const box of [sw1, sw2])
		for (const m of box.mechanisms) {
			m.variant = "schodowy";
			m.ctrlGroupId = room.id;
			m.circuitId = lights.id;
		}

	// łącznik łazienki NA ZEWNĄTRZ, przy drzwiach — polska praktyka i zarazem
	// jedyne miejsce, gdzie nie dotyczą go strefy
	const swBath = wallBox(bathWest, 1.0, 1, 1.05, ["switch"]);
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

	// wanna wzdłuż ściany wschodniej: strefy liczą się od jej obrysu
	const tub = createWetFixture("bathtub", { x: 7.2, y: 1.2 });
	tub.rot = 90;
	level.wetFixtures.push(tub);

	return project;
}
