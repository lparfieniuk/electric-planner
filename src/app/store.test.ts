import { beforeEach, describe, expect, it } from "vitest";
import { anchorOnWall, boxPoint } from "@/core/boxes";
import { Board, Luminaire, Riser, Underlay } from "@/core/model";
import {
	createBox,
	createLevel,
	createMechanism,
	createOpening,
	createProject,
} from "@/core/project";
import { useStore } from "./store";

const underlay = (id: string) =>
	Underlay.parse({ id, kind: "dxf", blobKey: `blob_${id}`, origin: { x: 0, y: 0 }, scale: 1 });

const reset = () => {
	const doc = createProject("Test");
	useStore.setState({
		doc,
		levelId: doc.levels[0].id,
		past: [],
		future: [],
		pending: null,
		selection: null,
		multi: [],
		clipboard: { levelId: "", boxes: [], luminaires: [], walls: [] },
	});
};

describe("historia", () => {
	beforeEach(reset);

	it("cofnięcie dodania kondygnacji nie zostawia wskaźnika na nieistniejącej", () => {
		const s = useStore.getState();
		s.addLevel();
		const added = useStore.getState().levelId;
		expect(useStore.getState().doc.levels).toHaveLength(2);

		useStore.getState().undo();
		const after = useStore.getState();
		expect(after.doc.levels).toHaveLength(1);
		expect(after.levelId).not.toBe(added);
		expect(after.doc.levels.some((l) => l.id === after.levelId)).toBe(true);
	});

	it("nie zapisuje w historii zmian, które niczego nie zmieniły", () => {
		useStore.getState().copyWallsFromBelow(); // parter — nie ma nic pod spodem
		expect(useStore.getState().past).toHaveLength(0);
	});

	it("cofnij/ponów przywraca ściany", () => {
		useStore.getState().addWall({ x: 0, y: 0 }, { x: 4, y: 0 });
		expect(useStore.getState().doc.levels[0].walls).toHaveLength(1);

		useStore.getState().undo();
		expect(useStore.getState().doc.levels[0].walls).toHaveLength(0);

		useStore.getState().redo();
		expect(useStore.getState().doc.levels[0].walls).toHaveLength(1);
	});

	it("pomija ścianę o zerowej długości", () => {
		useStore.getState().addWall({ x: 1, y: 1 }, { x: 1, y: 1 });
		expect(useStore.getState().doc.levels[0].walls).toHaveLength(0);
		expect(useStore.getState().past).toHaveLength(0);
	});

	it("historia nie rośnie w nieskończoność", () => {
		for (let i = 0; i < 60; i++) useStore.getState().addWall({ x: 0, y: 0 }, { x: i + 1, y: 0 });
		expect(useStore.getState().past).toHaveLength(50);
		// najstarsze wpisy wypadły, ale cofanie nadal działa
		useStore.getState().undo();
		expect(useStore.getState().doc.levels[0].walls).toHaveLength(59);
	});

	it("cofnięcie kasuje stos ponowienia dopiero przy nowej zmianie", () => {
		useStore.getState().addWall({ x: 0, y: 0 }, { x: 1, y: 0 });
		useStore.getState().undo();
		expect(useStore.getState().future).toHaveLength(1);
		useStore.getState().addWall({ x: 0, y: 0 }, { x: 2, y: 0 });
		expect(useStore.getState().future).toHaveLength(0);
	});

	it("cofnij i ponów na pustym stosie nic nie robią", () => {
		const before = useStore.getState().doc;
		useStore.getState().undo();
		useStore.getState().redo();
		expect(useStore.getState().doc).toBe(before);
	});

	it("wczytanie pliku czyści historię — nie da się cofnąć do cudzego projektu", () => {
		useStore.getState().addWall({ x: 0, y: 0 }, { x: 1, y: 0 });
		const loaded = createProject("Wczytany");
		loaded.levels.push(createLevel("Poddasze", 2.9));
		useStore.getState().load(loaded);

		const s = useStore.getState();
		expect(s.doc.meta.name).toBe("Wczytany");
		expect(s.levelId).toBe(loaded.levels[0].id);
		expect(s.past).toHaveLength(0);
		expect(s.future).toHaveLength(0);
	});
});

describe("otwory i osprzęt w sklepie", () => {
	beforeEach(reset);

	/** Ściana ukośna, żeby kotwica nie trafiła przypadkiem przez oś. */
	const withWall = () => {
		useStore.getState().addWall({ x: 1, y: 2 }, { x: 4, y: 6 });
		return useStore.getState().doc.levels[0].walls[0];
	};

	it("otwór trafia na bieżącą kondygnację i można go cofnąć", () => {
		const wall = withWall();
		useStore.getState().addOpening(createOpening(wall.id, "door", 1, 0.9));
		expect(useStore.getState().doc.levels[0].openings).toHaveLength(1);

		useStore.getState().undo();
		expect(useStore.getState().doc.levels[0].openings).toHaveLength(0);
	});

	it("zmiana wymiaru otworu wchodzi do dokumentu", () => {
		const wall = withWall();
		const opening = createOpening(wall.id, "window", 1, 1.2);
		useStore.getState().addOpening(opening);
		useStore.getState().updateOpening(opening.id, { sill: 0.6 });
		expect(useStore.getState().doc.levels[0].openings[0].sill).toBe(0.6);
	});

	it("skrócenie ściany przez sklep przycina otwór i przesuwa puszkę", () => {
		const wall = withWall();
		useStore.getState().addOpening(createOpening(wall.id, "door", 2.05, 0.9));
		useStore.getState().addBox(createBox(anchorOnWall(wall, { x: 3.7, y: 5.6 }), 0.3));

		useStore.getState().reshapeWall(wall.id, wall.a, { x: 2.5, y: 4 });

		const level = useStore.getState().doc.levels[0];
		expect(level.openings[0].width).toBeCloseTo(0.45, 9);
		const anchor = level.boxes[0].anchor;
		expect(anchor.kind === "wall" && anchor.off).toBeCloseTo(2.5, 9);
	});

	it("zmiana ściany na te same współrzędne nie dopisuje wpisu do historii", () => {
		const wall = withWall();
		useStore.getState().undo(); // czyścimy stos ponowienia z wpisem po dodaniu ściany
		useStore.getState().redo();
		const before = useStore.getState();

		useStore.getState().reshapeWall(wall.id, wall.a, wall.b);

		const after = useStore.getState();
		expect(after.past).toHaveLength(before.past.length);
		expect(after.doc).toBe(before.doc);
	});

	it("kasowanie ściany zabiera jej otwory, osprzęt i zaznaczenie", () => {
		const wall = withWall();
		useStore.getState().addOpening(createOpening(wall.id, "door", 1, 0.9));
		useStore.getState().addBox(createBox(anchorOnWall(wall, { x: 2.5, y: 4 }), 0.3));
		useStore.getState().select({ kind: "wall", id: wall.id });

		useStore.getState().removeWall(wall.id);

		const s = useStore.getState();
		expect(s.doc.levels[0].walls).toHaveLength(0);
		expect(s.doc.levels[0].openings).toHaveLength(0);
		expect(s.doc.levels[0].boxes).toHaveLength(0);
		expect(s.selection).toBeNull();
	});

	it("grubość ściany zmienia się bez ruszania geometrii", () => {
		const wall = withWall();
		useStore.getState().updateWall(wall.id, { thickness: 0.24, structural: true });
		const after = useStore.getState().doc.levels[0].walls[0];
		expect(after.thickness).toBe(0.24);
		expect(after.structural).toBe(true);
		expect(after.a).toEqual(wall.a);
	});

	it("mechanizmy dopisuje i usuwa się przez podmianę listy w puszce", () => {
		const wall = withWall();
		const box = createBox(anchorOnWall(wall, { x: 2.5, y: 4 }), 1.05, [createMechanism("switch")]);
		useStore.getState().addBox(box);

		useStore.getState().updateBox(box.id, {
			mechanisms: [...box.mechanisms, createMechanism("socket")],
		});
		expect(useStore.getState().doc.levels[0].boxes[0].mechanisms).toHaveLength(2);

		useStore.getState().removeBox(box.id);
		expect(useStore.getState().doc.levels[0].boxes).toHaveLength(0);
	});

	it("usunięcie otworu czyści zaznaczenie", () => {
		const wall = withWall();
		const opening = createOpening(wall.id, "passage", 1, 1);
		useStore.getState().addOpening(opening);
		useStore.getState().select({ kind: "opening", id: opening.id });
		useStore.getState().removeOpening(opening.id);
		expect(useStore.getState().selection).toBeNull();
		expect(useStore.getState().doc.levels[0].openings).toHaveLength(0);
	});

	it("zmiana kondygnacji zdejmuje zaznaczenie z elementu, którego już nie widać", () => {
		const wall = withWall();
		useStore.getState().select({ kind: "wall", id: wall.id });
		useStore.getState().addLevel();
		expect(useStore.getState().selection).toBeNull();
	});
});

describe("kondygnacje", () => {
	beforeEach(reset);

	it("nowa kondygnacja ląduje nad najwyższą i staje się bieżącą", () => {
		useStore.getState().setLevelElevation(useStore.getState().levelId, -2.6);
		useStore.getState().addLevel();
		const s = useStore.getState();
		expect(s.doc.levels).toHaveLength(2);
		expect(s.doc.levels[1].elevation).toBeCloseTo(0.3, 9);
		expect(s.levelId).toBe(s.doc.levels[1].id);
	});

	it("usunięcie bieżącej kondygnacji przestawia wskaźnik na istniejącą", () => {
		useStore.getState().addLevel();
		const removed = useStore.getState().levelId;
		useStore.getState().removeLevel(removed);

		const s = useStore.getState();
		expect(s.doc.levels).toHaveLength(1);
		expect(s.levelId).not.toBe(removed);
		expect(s.doc.levels.some((l) => l.id === s.levelId)).toBe(true);
	});

	it("usunięcie kondygnacji innej niż bieżąca nie przestawia wskaźnika", () => {
		const ground = useStore.getState().levelId;
		useStore.getState().addLevel();
		const attic = useStore.getState().levelId;
		useStore.getState().setLevel(ground);
		useStore.getState().removeLevel(attic);

		expect(useStore.getState().levelId).toBe(ground);
		expect(useStore.getState().doc.levels).toHaveLength(1);
	});

	it("ostatniej kondygnacji nie da się usunąć", () => {
		const only = useStore.getState().levelId;
		useStore.getState().removeLevel(only);
		expect(useStore.getState().doc.levels).toHaveLength(1);
		expect(useStore.getState().past).toHaveLength(0);
	});

	it("zmiana nazwy i rzędnej trafia do dokumentu", () => {
		const lvl = useStore.getState().levelId;
		useStore.getState().renameLevel(lvl, "Piwnica");
		useStore.getState().setLevelElevation(lvl, -2.6);
		expect(useStore.getState().doc.levels[0].name).toBe("Piwnica");
		expect(useStore.getState().doc.levels[0].elevation).toBe(-2.6);
		// nieistniejąca kondygnacja nie tworzy wpisu w historii
		const past = useStore.getState().past.length;
		useStore.getState().renameLevel("nie_ma", "X");
		expect(useStore.getState().past).toHaveLength(past);
	});

	it("kopiuje ściany z kondygnacji niżej z nowymi identyfikatorami", () => {
		useStore.getState().addWall({ x: 0, y: 0 }, { x: 4, y: 0 });
		const below = useStore.getState().doc.levels[0].walls[0];

		useStore.getState().addLevel();
		useStore.getState().copyWallsFromBelow();

		const copied = useStore.getState().doc.levels[1].walls;
		expect(copied).toHaveLength(1);
		expect(copied[0].id).not.toBe(below.id);
		expect(copied[0].a).toEqual(below.a);
		// oryginał zostaje nietknięty
		expect(useStore.getState().doc.levels[0].walls).toHaveLength(1);
	});

	it("narzędzie i kondygnacja przerywają rozpoczętą ścianę", () => {
		useStore.getState().setTool("wall");
		useStore.getState().setPending({ x: 1, y: 1 });
		useStore.getState().setTool("select");
		expect(useStore.getState().pending).toBeNull();

		useStore.getState().setPending({ x: 1, y: 1 });
		useStore.getState().setLevel(useStore.getState().levelId);
		expect(useStore.getState().pending).toBeNull();
	});

	it("podkład należy do bieżącej kondygnacji", () => {
		useStore.getState().addLevel();
		useStore.getState().addUnderlay(underlay("u1"));
		expect(useStore.getState().doc.levels[0].underlays).toHaveLength(0);
		expect(useStore.getState().doc.levels[1].underlays).toHaveLength(1);
	});

	it("przełącza widoczność i krycie podkładu", () => {
		useStore.getState().addUnderlay(underlay("u1"));
		useStore.getState().updateUnderlay("u1", { visible: false, opacity: 0.25 });

		const u = useStore.getState().doc.levels[0].underlays[0];
		expect(u.visible).toBe(false);
		expect(u.opacity).toBe(0.25);
		// zmiana krycia jest cofalna jak każda inna edycja dokumentu
		useStore.getState().undo();
		expect(useStore.getState().doc.levels[0].underlays[0].opacity).toBe(0.5);
	});

	it("usuwa podkład, a nieistniejący nie zaśmieca historii", () => {
		useStore.getState().addUnderlay(underlay("u1"));
		const past = useStore.getState().past.length;

		useStore.getState().removeUnderlay("nie_ma");
		expect(useStore.getState().past).toHaveLength(past);

		useStore.getState().removeUnderlay("u1");
		expect(useStore.getState().doc.levels[0].underlays).toHaveLength(0);
	});

	it("widok jest stanem, nie polem canvasu — panorama i zoom przeżywają przerysowanie", () => {
		useStore.getState().setView({ x: 1.5, y: -2, scale: 120 });
		expect(useStore.getState().view).toEqual({ x: 1.5, y: -2, scale: 120 });
	});

	it("ściana trafia na bieżącą kondygnację, nie na pierwszą", () => {
		useStore.getState().addLevel();
		useStore.getState().addWall({ x: 0, y: 0 }, { x: 3, y: 0 });
		expect(useStore.getState().doc.levels[0].walls).toHaveLength(0);
		expect(useStore.getState().doc.levels[1].walls).toHaveLength(1);
	});
});

describe("obwody i grupy sterowania", () => {
	beforeEach(reset);

	it("dodaje obwody z numeracją per rodzaj", () => {
		useStore.getState().addCircuit("sockets");
		useStore.getState().addCircuit("lighting");
		useStore.getState().addCircuit("sockets");
		expect(useStore.getState().doc.circuits.map((c) => c.name)).toEqual(["GN-1", "OŚ-1", "GN-2"]);
	});

	it("usunięcie obwodu zeruje circuitId w mechanizmach i oprawach", () => {
		const { addCircuit, addBox, removeCircuit } = useStore.getState();
		addCircuit("sockets");
		const cid = useStore.getState().doc.circuits[0].id;
		const m = createMechanism("socket");
		m.circuitId = cid;
		addBox(createBox({ kind: "free", x: 0, y: 0 }, 0.3, [m]));

		removeCircuit(cid);
		expect(useStore.getState().doc.levels[0].boxes[0].mechanisms[0].circuitId).toBeNull();
	});

	it("usunięcie grupy sterowania zeruje ctrlGroupId", () => {
		const { addCtrlGroup, addBox, removeCtrlGroup } = useStore.getState();
		addCtrlGroup();
		const gid = useStore.getState().doc.ctrlGroups[0].id;
		const m = createMechanism("switch");
		m.ctrlGroupId = gid;
		addBox(createBox({ kind: "free", x: 0, y: 0 }, 0.3, [m]));

		removeCtrlGroup(gid);
		expect(useStore.getState().doc.ctrlGroups).toHaveLength(0);
		expect(useStore.getState().doc.levels[0].boxes[0].mechanisms[0].ctrlGroupId).toBeNull();
	});

	it("zmiany obwodów są cofalne jak każda edycja", () => {
		useStore.getState().addCircuit("sockets");
		const cid = useStore.getState().doc.circuits[0].id;
		useStore.getState().updateCircuit(cid, { protection: "B20" });
		useStore.getState().undo();
		expect(useStore.getState().doc.circuits[0].protection).toBe("B16");
	});
});

describe("oprawy, rozdzielnice i piony", () => {
	beforeEach(reset);

	it("oprawa trafia na bieżącą kondygnację", () => {
		useStore.getState().addLevel();
		const { addLuminaire } = useStore.getState();
		addLuminaire(Luminaire.parse({ id: "l1", at: { x: 1, y: 2 }, h: null }));
		expect(useStore.getState().doc.levels[0].luminaires).toHaveLength(0);
		expect(useStore.getState().doc.levels[1].luminaires).toHaveLength(1);
	});

	it("usunięcie rozdzielnicy zeruje boardId obwodów", () => {
		const { addBoard, addCircuit, updateCircuit } = useStore.getState();
		addBoard(
			Board.parse({
				id: "brd1",
				levelId: useStore.getState().levelId,
				name: "RZ",
				at: { x: 0, y: 0 },
			}),
		);
		addCircuit("sockets");
		updateCircuit(useStore.getState().doc.circuits[0].id, { boardId: "brd1" });

		useStore.getState().removeBoard("brd1");
		expect(useStore.getState().doc.boards).toHaveLength(0);
		expect(useStore.getState().doc.circuits[0].boardId).toBeNull();
	});

	it("pion przebija wybrane kondygnacje i jest globalny", () => {
		useStore.getState().addLevel();
		const second = useStore.getState().levelId;
		const { addRiser, updateRiser } = useStore.getState();
		addRiser(Riser.parse({ id: "rsr1", at: { x: 5, y: 5 }, levelIds: [second] }));
		const riser = useStore.getState().doc.risers[0];
		updateRiser(riser.id, { kind: "wlz" });
		expect(useStore.getState().doc.risers[0].kind).toBe("wlz");
	});
});

describe("edycja zbiorcza", () => {
	beforeEach(reset);

	const threeBoxes = () => {
		const s = useStore.getState();
		const socket = createMechanism("socket");
		const sw = createMechanism("switch");
		const boxes = [
			createBox({ kind: "free", x: 1, y: 1 }, 0.3, [socket]),
			createBox({ kind: "free", x: 2, y: 1 }, 0.3, [createMechanism("socket")]),
			createBox({ kind: "free", x: 3, y: 1 }, 1.05, [sw]),
		];
		for (const b of boxes) s.addBox(b);
		useStore.getState().setMulti(boxes.map((b) => ({ kind: "box" as const, id: b.id })));
		return boxes;
	};

	it("wspólna wysokość idzie do wszystkich zaznaczonych, jednym wpisem historii", () => {
		threeBoxes();
		const before = useStore.getState().past.length;
		useStore.getState().setMultiHeight(1.2);
		const level = useStore.getState().doc.levels[0];
		expect(level.boxes.map((b) => b.h)).toEqual([1.2, 1.2, 1.2]);
		expect(useStore.getState().past.length).toBe(before + 1);
	});

	it("wspólny obwód omija łączniki — te wiszą na obwodzie swojej grupy", () => {
		threeBoxes();
		useStore.getState().setMultiCircuit("c-gn");
		const level = useStore.getState().doc.levels[0];
		const kinds = level.boxes.flatMap((b) => b.mechanisms.map((m) => [m.kind, m.circuitId]));
		expect(kinds).toEqual([
			["socket", "c-gn"],
			["socket", "c-gn"],
			["switch", null],
		]);
	});

	it("obwód oświetleniowy bierze wypusty i oprawy, gniazdowy je omija", () => {
		const s = useStore.getState();
		s.addCircuit("sockets");
		s.addCircuit("lighting");
		const [gn, os] = useStore.getState().doc.circuits;
		const boxes = [
			createBox({ kind: "free", x: 1, y: 1 }, 0.3, [createMechanism("socket")]),
			createBox({ kind: "free", x: 2, y: 1 }, 2.6, [createMechanism("light")]),
		];
		for (const b of boxes) useStore.getState().addBox(b);
		const lamp = Luminaire.parse({ id: "lum1", at: { x: 3, y: 1 } });
		useStore.getState().addLuminaire(lamp);
		useStore
			.getState()
			.setMulti([
				...boxes.map((b) => ({ kind: "box" as const, id: b.id })),
				{ kind: "luminaire" as const, id: lamp.id },
			]);

		useStore.getState().setMultiCircuit(gn.id);
		const afterGn = useStore.getState().doc.levels[0];
		expect(afterGn.boxes.map((b) => b.mechanisms[0].circuitId)).toEqual([gn.id, null]);
		expect(afterGn.luminaires[0].circuitId).toBe(null);

		useStore.getState().setMultiCircuit(os.id);
		const afterOs = useStore.getState().doc.levels[0];
		expect(afterOs.boxes.map((b) => b.mechanisms[0].circuitId)).toEqual([gn.id, os.id]);
		expect(afterOs.luminaires[0].circuitId).toBe(os.id);
	});

	it("wspólna grupa idzie do łączników i punktów świetlnych, nie do gniazd", () => {
		threeBoxes();
		useStore.getState().setMultiCtrlGroup("g1");
		const level = useStore.getState().doc.levels[0];
		const pairs = level.boxes.flatMap((b) => b.mechanisms.map((m) => [m.kind, m.ctrlGroupId]));
		expect(pairs).toEqual([
			["socket", null],
			["socket", null],
			["switch", "g1"],
		]);
	});

	it("kasowanie zbiorcze usuwa wszystko naraz i czyści zaznaczenie", () => {
		threeBoxes();
		useStore.getState().removeMulti();
		expect(useStore.getState().doc.levels[0].boxes).toHaveLength(0);
		expect(useStore.getState().multi).toEqual([]);
		// jedno cofnięcie przywraca komplet
		useStore.getState().undo();
		expect(useStore.getState().doc.levels[0].boxes).toHaveLength(3);
	});
});

describe("nazwa pomieszczenia", () => {
	beforeEach(reset);

	it("nadaje, zmienia i kasuje etykietę w tym samym miejscu", () => {
		const s = useStore.getState();
		s.setRoomLabel({ x: 2, y: 2 }, "ŁAZIENKA");
		expect(useStore.getState().doc.levels[0].labels).toHaveLength(1);

		// drugi zapis blisko tego samego punktu NADPISUJE, nie dokłada drugiej
		useStore.getState().setRoomLabel({ x: 2.1, y: 2 }, "PRALNIA");
		const labels = useStore.getState().doc.levels[0].labels;
		expect(labels).toHaveLength(1);
		expect(labels[0].text).toBe("PRALNIA");

		// pusty tekst kasuje etykietę, zamiast zostawiać pomieszczenie bez nazwy
		useStore.getState().setRoomLabel({ x: 2, y: 2 }, "");
		expect(useStore.getState().doc.levels[0].labels).toHaveLength(0);
	});

	it("etykieta daleko od poprzedniej to nowe pomieszczenie", () => {
		const s = useStore.getState();
		s.setRoomLabel({ x: 2, y: 2 }, "KUCHNIA");
		useStore.getState().setRoomLabel({ x: 8, y: 8 }, "SYPIALNIA");
		expect(useStore.getState().doc.levels[0].labels).toHaveLength(2);
	});
});

describe("schowek osprzętu", () => {
	beforeEach(reset);

	it("wkleja na tę samą kondygnację 30 cm dalej, z nowymi identyfikatorami", () => {
		const s = useStore.getState();
		s.addWall({ x: 0, y: 0 }, { x: 4, y: 0 });
		const wall = useStore.getState().doc.levels[0].walls[0];
		const mech = createMechanism("socket");
		s.addBox(createBox(anchorOnWall(wall, { x: 2, y: 0.5 }), 0.3, [mech]));
		const box = useStore.getState().doc.levels[0].boxes[0];

		useStore.getState().select({ kind: "box", id: box.id });
		expect(useStore.getState().copySelection()).toBe(1);
		expect(useStore.getState().pasteClipboard()).toBe(1);

		const boxes = useStore.getState().doc.levels[0].boxes;
		expect(boxes).toHaveLength(2);
		const copy = boxes[1];
		expect(copy.id).not.toBe(box.id);
		expect(copy.mechanisms[0].id).not.toBe(box.mechanisms[0].id);
		// kotwica zostaje na tej samej ścianie, przesunięta wzdłuż niej
		expect(copy.anchor).toEqual({ ...box.anchor, off: (box.anchor as { off: number }).off + 0.3 });
		// wklejone jest od razu zaznaczone jako zestaw
		expect(useStore.getState().multi).toEqual([{ kind: "box", id: copy.id }]);

		// cofnięcie kasuje kopię razem z zaznaczeniem — inaczej rzut rysowałby
		// obwódkę wokół identyfikatora, którego już nie ma
		useStore.getState().undo();
		expect(useStore.getState().doc.levels[0].boxes).toHaveLength(1);
		expect(useStore.getState().multi).toEqual([]);
	});

	it("na innej kondygnacji puszka bez swojej ściany ląduje w tym samym miejscu świata", () => {
		const s = useStore.getState();
		s.addWall({ x: 0, y: 0 }, { x: 4, y: 0 });
		const wall = useStore.getState().doc.levels[0].walls[0];
		s.addBox(createBox(anchorOnWall(wall, { x: 2, y: 0.5 }), 0.3));
		s.addLuminaire(Luminaire.parse({ id: "lum1", at: { x: 1, y: 1 } }));
		const box = useStore.getState().doc.levels[0].boxes[0];
		const at = boxPoint(box, [wall]);

		useStore.getState().setMulti([
			{ kind: "box", id: box.id },
			{ kind: "luminaire", id: "lum1" },
		]);
		expect(useStore.getState().copySelection()).toBe(2);

		useStore.getState().addLevel();
		expect(useStore.getState().pasteClipboard()).toBe(2);

		const lvl = useStore.getState().doc.levels[1];
		// ściany źródłowej tu nie ma — kotwica robi się wolnostojąca, bez przesunięcia
		expect(lvl.boxes[0].anchor).toEqual({ kind: "free", x: at?.x, y: at?.y });
		expect(lvl.luminaires[0].at).toEqual({ x: 1, y: 1 });
		expect(lvl.luminaires[0].id).not.toBe("lum1");
	});

	it("pusty schowek i puste zaznaczenie nie ruszają dokumentu", () => {
		expect(useStore.getState().copySelection()).toBe(0);
		const past = useStore.getState().past.length;
		expect(useStore.getState().pasteClipboard()).toBe(0);
		expect(useStore.getState().past).toHaveLength(past);
	});
});

describe("komunikaty i pytania", () => {
	beforeEach(() => {
		reset();
		useStore.setState({ notice: null, ask: null });
	});

	it("komunikat wchodzi i schodzi", () => {
		useStore.getState().notify("Podkład skalibrowany.");
		expect(useStore.getState().notice).toBe("Podkład skalibrowany.");
		useStore.getState().notify(null);
		expect(useStore.getState().notice).toBe(null);
	});

	it("pytanie zwraca odpowiedź, a anulowanie null", async () => {
		const answer = useStore.getState().askText("Nazwa pomieszczenia:", "Salon");
		expect(useStore.getState().ask?.initial).toBe("Salon");
		useStore.getState().answerAsk("Kuchnia");
		expect(await answer).toBe("Kuchnia");
		expect(useStore.getState().ask).toBe(null);

		const second = useStore.getState().askText("Odległość [m]:");
		useStore.getState().answerAsk(null);
		expect(await second).toBe(null);
	});

	it("drugie pytanie anuluje pierwsze — żadna obietnica nie zostaje wisząca", async () => {
		const first = useStore.getState().askText("pierwsze");
		const second = useStore.getState().askText("drugie");
		expect(await first).toBe(null);
		useStore.getState().answerAsk("3.65");
		expect(await second).toBe("3.65");
	});
});
