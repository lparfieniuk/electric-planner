import { produce } from "immer";
import { create } from "zustand";
import { boxPoint } from "@/core/boxes";
import {
	balancePhases,
	circuitTakes,
	createCircuit,
	createCtrlGroup,
	createRcd,
} from "@/core/circuits";
import { wallLength } from "@/core/geometry";
import type {
	Anchor,
	Board,
	Box,
	Circuit,
	CtrlGroup,
	DocInfo,
	Label,
	Luminaire,
	MechanismKind,
	Opening,
	Project,
	Rcd,
	Riser,
	Stair,
	Underlay,
	Vec2,
	Wall,
	WetFixture,
} from "@/core/model";
import {
	createLevel,
	createProject,
	createWall,
	id,
	levelBelow,
	removeWall,
	reshapeWall,
} from "@/core/project";
import { frameCircuitFixes, frameHeightFixes, switchHeightFixes } from "@/core/tidy";

/** Narzędzia otworów są osobne, bo rodzaj otworu wybiera się razem z narzędziem. */
export type Tool =
	| "select"
	| "wall"
	| Opening["kind"]
	| "box"
	| "luminaire"
	| "board"
	| "riser"
	| "wet"
	| "stair"
	| "measure"
	| "calib";

/** Zaznaczenie: jeden element, bo inspektor pokazuje jeden zestaw pól. */
export type Selection = {
	kind: "wall" | "opening" | "box" | "luminaire" | "board" | "riser" | "wet" | "stair";
	id: string;
} | null;

/** Widok: świat (metry) → ekran (piksele). `scale` = px na metr. */
export type View = { x: number; y: number; scale: number };

type State = {
	doc: Project;
	levelId: string;
	tool: Tool;
	view: View;
	/** Pierwszy klik narzędzia ściany; null = nic nie rysujemy. */
	pending: Vec2 | null;
	selection: Selection;
	/** Rodzaj mechanizmu dla nowo stawianych puszek. */
	mechKind: MechanismKind;
	/**
	 * Podkłady, których dokument się spodziewa, ale których nie ma w IndexedDB —
	 * plik projektu przeniesiony na inny komputer. Stan sesji, nie dokumentu.
	 */
	missingUnderlays: string[];
	/** Trasy przewodów na rzucie — widok sesji, nie właściwość projektu. */
	showRoutes: boolean;
	/** Punkty kalibracji podkładu (0..2) — stan sesji narzędzia „kalibracja". */
	calibPts: Vec2[];
	/**
	 * Licznik żądań „dopasuj widok". Rośnie przy wczytaniu projektu i po
	 * kliknięciu przycisku; płótno zna swój rozmiar w pikselach, więc samo
	 * przelicza widok — store nie ma prawa wiedzieć, ile ma pikseli.
	 */
	fitRequest: number;
	/** Punkty miarki (0..2) — stan sesji, nie właściwość projektu. */
	measurePts: Vec2[];
	/**
	 * Zaznaczenie zbiorcze z ramki (Shift + przeciągnięcie). Osobne od
	 * `selection`, bo inspektor pokazuje JEDEN zestaw pól, a edycja zbiorcza
	 * ma sens tylko dla kilku pól naraz.
	 */
	multi: { kind: "box" | "luminaire"; id: string }[];
	/**
	 * Schowek osprzętu — stan sesji, nie dokumentu: kopiowanie niczego nie zmienia
	 * w projekcie. `walls` to ściany kondygnacji źródłowej; bez nich puszka
	 * wklejona na inną kondygnację nie wiedziałaby, gdzie leży w świecie.
	 */
	clipboard: { levelId: string; boxes: Box[]; luminaires: Luminaire[]; walls: Wall[] };
	/**
	 * Żądanie „pokaż to miejsce" — kliknięta uwaga audytu. Licznik `n` jest po to,
	 * żeby dwa kliknięcia w ten sam punkt też przesunęły widok; przeliczenie na
	 * piksele robi płótno, bo tylko ono zna swój rozmiar (jak `fitRequest`).
	 */
	focus: { at: Vec2; n: number } | null;
	/**
	 * Komunikat nad rzutem — zamiast `alert`. Modalne okno przeglądarki blokuje
	 * kartę, nie da się go skopiować ani cofnąć, a w automatyzacji zatrzymuje
	 * wszystko.
	 */
	notice: string | null;
	/** Pytanie o jedną wartość tekstową — zamiast `window.prompt`, z tego samego powodu. */
	ask: { question: string; initial: string; resolve: (value: string | null) => void } | null;
	past: string[];
	future: string[];
};

type Actions = {
	setTool: (t: Tool) => void;
	setView: (v: View) => void;
	setLevel: (levelId: string) => void;
	setPending: (p: Vec2 | null) => void;
	addLevel: () => void;
	removeLevel: (levelId: string) => void;
	renameLevel: (levelId: string, name: string) => void;
	setLevelElevation: (levelId: string, elevation: number) => void;
	addWall: (a: Vec2, b: Vec2) => void;
	reshapeWall: (wallId: string, a: Vec2, b: Vec2) => void;
	/** Bez `a`/`b`: geometria idzie wyłącznie przez `reshapeWall`, żeby otwory nie zostały w tyle. */
	updateWall: (wallId: string, patch: Partial<Pick<Wall, "thickness" | "structural">>) => void;
	removeWall: (wallId: string) => void;
	addOpening: (opening: Opening) => void;
	updateOpening: (openingId: string, patch: Partial<Opening>) => void;
	removeOpening: (openingId: string) => void;
	addBox: (box: Box) => void;
	updateBox: (boxId: string, patch: Partial<Box>) => void;
	removeBox: (boxId: string) => void;
	addLuminaire: (luminaire: Luminaire) => void;
	updateLuminaire: (luminaireId: string, patch: Partial<Luminaire>) => void;
	removeLuminaire: (luminaireId: string) => void;
	addBoard: (board: Board) => void;
	updateBoard: (boardId: string, patch: Partial<Board>) => void;
	/** Kasuje rozdzielnicę i zeruje `boardId` w obwodach. */
	removeBoard: (boardId: string) => void;
	addWetFixture: (fixture: WetFixture) => void;
	updateWetFixture: (fixtureId: string, patch: Partial<WetFixture>) => void;
	removeWetFixture: (fixtureId: string) => void;
	addStair: (stair: Stair) => void;
	updateStair: (stairId: string, patch: Partial<Stair>) => void;
	removeStair: (stairId: string) => void;
	addRiser: (riser: Riser) => void;
	updateRiser: (riserId: string, patch: Partial<Riser>) => void;
	removeRiser: (riserId: string) => void;
	select: (selection: Selection) => void;
	setMechKind: (kind: MechanismKind) => void;
	copyWallsFromBelow: () => void;
	/**
	 * Podkład, opcjonalnie z opisami z rysunku jako etykietami kondygnacji.
	 * Jedna operacja, bo to jedno cofnięcie: import, który zostawia etykiety po
	 * cofniętym podkładzie, zostawia śmieci.
	 */
	addUnderlay: (u: Underlay, labels?: Label[]) => void;
	updateUnderlay: (underlayId: string, patch: Partial<Underlay>) => void;
	removeUnderlay: (underlayId: string) => void;
	addCircuit: (kind: Circuit["kind"]) => void;
	updateCircuit: (circuitId: string, patch: Partial<Circuit>) => void;
	/** Kasuje obwód i zeruje `circuitId` w mechanizmach oraz oprawach. */
	removeCircuit: (circuitId: string) => void;
	/** Rozkłada obwody 1-fazowe na fazy (LPT) jednym wpisem historii. */
	balanceCircuitPhases: () => void;
	addRcd: () => void;
	updateRcd: (rcdId: string, patch: Partial<Rcd>) => void;
	/** Kasuje różnicówkę i zeruje `rcdId` w obwodach, które na niej wisiały. */
	removeRcd: (rcdId: string) => void;
	setDocInfo: (patch: Partial<DocInfo>) => void;
	/** Automaty porządkujące na bieżącej kondygnacji; zwracają liczbę zmian. */
	tidySwitchHeights: () => number;
	tidyFrameHeights: () => number;
	tidyFrameCircuits: () => number;
	/** Numeruje obwody od 1 w kolejności listy — porządek na wydruku. */
	renumberCircuits: () => void;
	addCtrlGroup: () => void;
	updateCtrlGroup: (groupId: string, patch: Partial<CtrlGroup>) => void;
	/** Kasuje grupę i zeruje `ctrlGroupId` w mechanizmach oraz oprawach. */
	removeCtrlGroup: (groupId: string) => void;
	setShowRoutes: (show: boolean) => void;
	pushCalibPoint: (p: Vec2) => void;
	clearCalibPoints: () => void;
	pushMeasurePoint: (p: Vec2) => void;
	clearMeasurePoints: () => void;
	setMulti: (items: { kind: "box" | "luminaire"; id: string }[]) => void;
	/** Nadaje albo zmienia nazwę pomieszczenia — etykieta w jego środku. */
	setRoomLabel: (at: Vec2, text: string) => void;
	requestFit: () => void;
	/** Wspólna wysokość montażu dla zaznaczonych puszek i opraw. */
	setMultiHeight: (h: number) => void;
	/** Wspólny obwód dla mechanizmów w zaznaczonych puszkach i dla opraw. */
	setMultiCircuit: (circuitId: string | null) => void;
	setMultiCtrlGroup: (groupId: string | null) => void;
	removeMulti: () => void;
	/** Dosuwa widok do punktu i zaznacza element — wejście z listy audytu. */
	focusOn: (at: Vec2 | null, sel: Selection) => void;
	/** Kopiuje zaznaczony osprzęt do schowka; zwraca liczbę skopiowanych elementów. */
	copySelection: () => number;
	/** Wkleja schowek na bieżącą kondygnację; zwraca liczbę wklejonych elementów. */
	pasteClipboard: () => number;
	undo: () => void;
	redo: () => void;
	load: (doc: Project) => void;
	/** Pokazuje komunikat nad rzutem; `null` go zdejmuje. */
	notify: (text: string | null) => void;
	/** Pyta o wartość tekstową. `null` = użytkownik anulował. */
	askText: (question: string, initial?: string) => Promise<string | null>;
	/** Odpowiedź na `askText` — wołane przez okienko pytania. */
	answerAsk: (value: string | null) => void;
};

/**
 * Undo przez snapshot JSON całego dokumentu — sprawdzone w poprzedniku, wystarcza
 * przy tej wielkości stanu. Nie ulepszać, dopóki nie zacznie zwalniać.
 */
const HISTORY_LIMIT = 50;

/** Przesunięcie kopii wklejonej na tę samą kondygnację [m]. */
const PASTE_OFFSET = 0.3;

export const useStore = create<State & Actions>()((set, get) => {
	/** Zmiana dokumentu z wpisem do historii. */
	const edit = (fn: (doc: Project) => void) =>
		set((s) => {
			const next = produce(s.doc, fn);
			// immer zwraca ten sam obiekt, gdy nic się nie zmieniło — pusty wpis w
			// historii kasowałby stos redo bez powodu
			if (next === s.doc) return s;
			return {
				doc: next,
				past: [...s.past, JSON.stringify(s.doc)].slice(-HISTORY_LIMIT),
				future: [],
			};
		});

	/**
	 * Po cofnięciu dokument może już nie mieć bieżącej kondygnacji (undo po
	 * „dodaj kondygnację"). Bez tego rzut przestaje się rysować, a edycje
	 * po cichu trafiają w próżnię.
	 */
	const validLevelId = (doc: Project, levelId: string) =>
		doc.levels.some((l) => l.id === levelId) ? levelId : doc.levels[0].id;

	/** Bieżąca kondygnacja w edytowanym dokumencie — jedyne miejsce z tym `find`. */
	const level = (d: Project) => d.levels.find((x) => x.id === get().levelId);

	const doc = createProject();
	return {
		doc,
		levelId: doc.levels[0].id,
		tool: "select",
		view: { x: -2, y: -2, scale: 60 },
		pending: null,
		selection: null,
		mechKind: "socket",
		missingUnderlays: [],
		showRoutes: false,
		calibPts: [],
		measurePts: [],
		notice: null,
		ask: null,
		multi: [],
		clipboard: { levelId: "", boxes: [], luminaires: [], walls: [] },
		focus: null,
		fitRequest: 0,
		past: [],
		future: [],

		setTool: (tool) => set({ tool, pending: null, measurePts: [], multi: [] }),
		setView: (view) => set({ view }),
		setLevel: (levelId) => set({ levelId, pending: null, selection: null, multi: [] }),
		setPending: (pending) => set({ pending }),

		addLevel: () => {
			const top = Math.max(...get().doc.levels.map((l) => l.elevation));
			const added = createLevel(`Kondygnacja ${get().doc.levels.length + 1}`, top + 2.9);
			edit((d) => {
				d.levels.push(added);
			});
			set({ levelId: added.id, selection: null });
		},

		removeLevel: (levelId) => {
			if (get().doc.levels.length < 2) return;
			edit((d) => {
				d.levels = d.levels.filter((l) => l.id !== levelId);
			});
			if (get().levelId === levelId) set({ levelId: get().doc.levels[0].id, selection: null });
		},

		renameLevel: (levelId, name) =>
			edit((d) => {
				const l = d.levels.find((x) => x.id === levelId);
				if (l) l.name = name;
			}),

		setLevelElevation: (levelId, elevation) =>
			edit((d) => {
				const l = d.levels.find((x) => x.id === levelId);
				if (l) l.elevation = elevation;
			}),

		addWall: (a, b) => {
			// dwa kliknięcia w to samo miejsce dawałyby ścianę zerowej długości
			if (a.x === b.x && a.y === b.y) return;
			edit((d) => {
				level(d)?.walls.push(createWall(a, b, d.settings.wallThicknessDefault));
			});
		},

		reshapeWall: (wallId, a, b) =>
			edit((d) => {
				const l = level(d);
				if (l) reshapeWall(l, wallId, a, b);
			}),

		updateWall: (wallId, patch) =>
			edit((d) => {
				const w = level(d)?.walls.find((x) => x.id === wallId);
				if (w) Object.assign(w, patch);
			}),

		removeWall: (wallId) => {
			edit((d) => {
				const l = level(d);
				if (l) removeWall(l, wallId);
			});
			set({ selection: null });
		},

		addOpening: (opening) =>
			edit((d) => {
				level(d)?.openings.push(opening);
			}),

		updateOpening: (openingId, patch) =>
			edit((d) => {
				const o = level(d)?.openings.find((x) => x.id === openingId);
				if (o) Object.assign(o, patch);
			}),

		removeOpening: (openingId) => {
			edit((d) => {
				const l = level(d);
				if (l) l.openings = l.openings.filter((o) => o.id !== openingId);
			});
			set({ selection: null });
		},

		addBox: (box) =>
			edit((d) => {
				level(d)?.boxes.push(box);
			}),

		updateBox: (boxId, patch) =>
			edit((d) => {
				const b = level(d)?.boxes.find((x) => x.id === boxId);
				if (b) Object.assign(b, patch);
			}),

		removeBox: (boxId) => {
			edit((d) => {
				const l = level(d);
				if (l) l.boxes = l.boxes.filter((b) => b.id !== boxId);
			});
			set({ selection: null });
		},

		addLuminaire: (luminaire) =>
			edit((d) => {
				level(d)?.luminaires.push(luminaire);
			}),

		updateLuminaire: (luminaireId, patch) =>
			edit((d) => {
				const lum = level(d)?.luminaires.find((x) => x.id === luminaireId);
				if (lum) Object.assign(lum, patch);
			}),

		removeLuminaire: (luminaireId) => {
			edit((d) => {
				const l = level(d);
				if (l) l.luminaires = l.luminaires.filter((x) => x.id !== luminaireId);
			});
			set({ selection: null });
		},

		// Rozdzielnica i pion są globalne w dokumencie (jak obwody), choć rysują
		// się na kondygnacji: rozdzielnica ma `levelId`, pion listę przebitych.
		addBoard: (board) =>
			edit((d) => {
				d.boards.push(board);
			}),

		updateBoard: (boardId, patch) =>
			edit((d) => {
				const b = d.boards.find((x) => x.id === boardId);
				if (b) Object.assign(b, patch);
			}),

		removeBoard: (boardId) =>
			edit((d) => {
				d.boards = d.boards.filter((b) => b.id !== boardId);
				for (const c of d.circuits) if (c.boardId === boardId) c.boardId = null;
			}),

		addWetFixture: (fixture) =>
			edit((d) => {
				level(d)?.wetFixtures.push(fixture);
			}),

		updateWetFixture: (fixtureId, patch) =>
			edit((d) => {
				const f = level(d)?.wetFixtures.find((x) => x.id === fixtureId);
				if (f) Object.assign(f, patch);
			}),

		removeWetFixture: (fixtureId) => {
			edit((d) => {
				const l = level(d);
				if (l) l.wetFixtures = l.wetFixtures.filter((x) => x.id !== fixtureId);
			});
			set({ selection: null });
		},

		addStair: (stair) =>
			edit((d) => {
				level(d)?.stairs.push(stair);
			}),

		updateStair: (stairId, patch) =>
			edit((d) => {
				const st = level(d)?.stairs.find((x) => x.id === stairId);
				if (st) Object.assign(st, patch);
			}),

		removeStair: (stairId) => {
			edit((d) => {
				const l = level(d);
				if (l) l.stairs = l.stairs.filter((x) => x.id !== stairId);
			});
			set({ selection: null });
		},

		addRiser: (riser) =>
			edit((d) => {
				d.risers.push(riser);
			}),

		updateRiser: (riserId, patch) =>
			edit((d) => {
				const r = d.risers.find((x) => x.id === riserId);
				if (r) Object.assign(r, patch);
			}),

		removeRiser: (riserId) => {
			edit((d) => {
				d.risers = d.risers.filter((r) => r.id !== riserId);
			});
			set({ selection: null });
		},

		select: (selection) => set({ selection }),
		setMechKind: (mechKind) => set({ mechKind }),

		// Podkład należy do kondygnacji — poddasze ma inny rzut niż parter.
		// Same dane (polilinie, obrazy) siedzą w IndexedDB pod `blobKey`.
		addUnderlay: (u, labels) =>
			edit((d) => {
				const lvl = level(d);
				if (!lvl) return;
				lvl.underlays.push(u);
				if (labels?.length) lvl.labels.push(...labels);
			}),

		updateUnderlay: (underlayId, patch) =>
			edit((d) => {
				for (const lvl of d.levels) {
					const u = lvl.underlays.find((x) => x.id === underlayId);
					if (u) Object.assign(u, patch);
				}
			}),

		// Dane w IndexedDB zostają: cofnięcie ma przywrócić podkład razem z rysunkiem,
		// a osierocony wpis kosztuje mniej niż odtwarzanie skasowanego pliku.
		removeUnderlay: (underlayId) =>
			edit((d) => {
				for (const lvl of d.levels) {
					const at = lvl.underlays.findIndex((u) => u.id === underlayId);
					if (at >= 0) lvl.underlays.splice(at, 1);
				}
			}),

		addCircuit: (kind) =>
			edit((d) => {
				d.circuits.push(createCircuit(kind, d.circuits));
			}),

		updateCircuit: (circuitId, patch) =>
			edit((d) => {
				const c = d.circuits.find((x) => x.id === circuitId);
				if (c) Object.assign(c, patch);
			}),

		// Referencje w mechanizmach i oprawach zerujemy, inaczej inspektor
		// pokazywałby nazwę obwodu, który już nie istnieje.
		removeCircuit: (circuitId) =>
			edit((d) => {
				d.circuits = d.circuits.filter((c) => c.id !== circuitId);
				for (const lvl of d.levels) {
					for (const box of lvl.boxes)
						for (const m of box.mechanisms) if (m.circuitId === circuitId) m.circuitId = null;
					for (const lum of lvl.luminaires) if (lum.circuitId === circuitId) lum.circuitId = null;
				}
			}),

		balanceCircuitPhases: () =>
			edit((d) => {
				const plan = balancePhases(d.circuits);
				for (const c of d.circuits) {
					const p = plan.get(c.id);
					if (p) c.phase = p;
				}
			}),

		addRcd: () =>
			edit((d) => {
				d.rcds.push(createRcd(d.rcds));
			}),

		updateRcd: (rcdId, patch) =>
			edit((d) => {
				const r = d.rcds.find((x) => x.id === rcdId);
				if (r) Object.assign(r, patch);
			}),

		removeRcd: (rcdId) =>
			edit((d) => {
				d.rcds = d.rcds.filter((r) => r.id !== rcdId);
				for (const c of d.circuits) if (c.rcdId === rcdId) c.rcdId = null;
			}),

		setDocInfo: (patch) =>
			edit((d) => {
				Object.assign(d.docInfo, patch);
			}),

		tidySwitchHeights: () => {
			const s = get();
			const lvl = s.doc.levels.find((l) => l.id === s.levelId);
			if (!lvl) return 0;
			const fixes = switchHeightFixes(lvl, s.doc.settings.heights.switch);
			if (!fixes.length) return 0;
			edit((d) => {
				const target = d.levels.find((l) => l.id === s.levelId);
				for (const f of fixes) {
					const box = target?.boxes.find((b) => b.id === f.boxId);
					if (box) box.h = f.to;
				}
			});
			return fixes.length;
		},

		tidyFrameHeights: () => {
			const s = get();
			const lvl = s.doc.levels.find((l) => l.id === s.levelId);
			if (!lvl) return 0;
			const fixes = frameHeightFixes(lvl);
			if (!fixes.length) return 0;
			edit((d) => {
				const target = d.levels.find((l) => l.id === s.levelId);
				for (const f of fixes) {
					const box = target?.boxes.find((b) => b.id === f.boxId);
					if (box) box.h = f.to;
				}
			});
			return fixes.length;
		},

		tidyFrameCircuits: () => {
			const s = get();
			const lvl = s.doc.levels.find((l) => l.id === s.levelId);
			if (!lvl) return 0;
			const fixes = frameCircuitFixes(lvl);
			if (!fixes.length) return 0;
			edit((d) => {
				const target = d.levels.find((l) => l.id === s.levelId);
				for (const f of fixes) {
					const m = target?.boxes
						.find((b) => b.id === f.boxId)
						?.mechanisms.find((x) => x.id === f.mechanismId);
					if (m) m.circuitId = f.circuitId;
				}
			});
			return fixes.length;
		},

		renumberCircuits: () =>
			edit((d) => {
				d.circuits.forEach((c, i) => {
					c.nr = i + 1;
				});
			}),

		addCtrlGroup: () =>
			edit((d) => {
				d.ctrlGroups.push(createCtrlGroup(d.ctrlGroups));
			}),

		updateCtrlGroup: (groupId, patch) =>
			edit((d) => {
				const g = d.ctrlGroups.find((x) => x.id === groupId);
				if (g) Object.assign(g, patch);
			}),

		removeCtrlGroup: (groupId) =>
			edit((d) => {
				d.ctrlGroups = d.ctrlGroups.filter((g) => g.id !== groupId);
				for (const lvl of d.levels) {
					for (const box of lvl.boxes)
						for (const m of box.mechanisms) if (m.ctrlGroupId === groupId) m.ctrlGroupId = null;
					for (const lum of lvl.luminaires) if (lum.ctrlGroupId === groupId) lum.ctrlGroupId = null;
				}
			}),

		setShowRoutes: (showRoutes) => set({ showRoutes }),
		pushCalibPoint: (p) => set((s) => ({ calibPts: [...s.calibPts, p].slice(-2) })),
		clearCalibPoints: () => set({ calibPts: [] }),

		// Miarka mierzy między dwoma kliknięciami; trzecie zaczyna nowy pomiar,
		// żeby nie trzeba było kasować poprzedniego.
		pushMeasurePoint: (p) =>
			set((s) => ({ measurePts: s.measurePts.length >= 2 ? [p] : [...s.measurePts, p] })),
		clearMeasurePoints: () => set({ measurePts: [] }),

		setMulti: (multi) => set({ multi }),

		// Nazwa pomieszczenia to etykieta leżąca w jego poligonie (tak czyta ją
		// audyt). Pustym tekstem kasujemy etykietę, zamiast zostawiać pustą.
		setRoomLabel: (at, text) =>
			edit((d) => {
				const lvl = d.levels.find((l) => l.id === get().levelId);
				if (!lvl) return;
				const near = lvl.labels.find((l) => Math.hypot(l.at.x - at.x, l.at.y - at.y) < 0.6);
				if (!text) {
					if (near) lvl.labels = lvl.labels.filter((l) => l.id !== near.id);
					return;
				}
				if (near) near.text = text;
				else lvl.labels.push({ id: id("lab"), at, text });
			}),

		requestFit: () => set((s) => ({ fitRequest: s.fitRequest + 1 })),

		setMultiHeight: (h) => {
			const { multi, levelId } = get();
			if (!multi.length) return;
			edit((d) => {
				const lvl = d.levels.find((l) => l.id === levelId);
				if (!lvl) return;
				for (const item of multi) {
					if (item.kind === "box") {
						const box = lvl.boxes.find((b) => b.id === item.id);
						if (box) box.h = h;
					} else {
						const lum = lvl.luminaires.find((x) => x.id === item.id);
						if (lum) lum.h = h;
					}
				}
			});
		},

		setMultiCircuit: (circuitId) => {
			const { multi, levelId, doc } = get();
			if (!multi.length) return;
			// Rodzaj obwodu decyduje, co z ramki go dostanie: obwód oświetleniowy
			// bierze wypusty i oprawy, gniazdowy resztę, łącznik nigdy. Bez tego
			// ramka na cały pokój wrzucała sufitówki na obwód gniazd.
			const kind = doc.circuits.find((c) => c.id === circuitId)?.kind ?? null;
			// czyszczenie (brak obwodu) zdejmuje przypisanie ze wszystkiego poza łącznikami
			const takes = (target: MechanismKind | "luminaire") =>
				kind === null ? target !== "switch" : circuitTakes(kind, target);
			edit((d) => {
				const lvl = d.levels.find((l) => l.id === levelId);
				if (!lvl) return;
				for (const item of multi) {
					if (item.kind === "box") {
						const box = lvl.boxes.find((b) => b.id === item.id);
						for (const m of box?.mechanisms ?? []) if (takes(m.kind)) m.circuitId = circuitId;
					} else {
						const lum = lvl.luminaires.find((x) => x.id === item.id);
						if (lum && takes("luminaire")) lum.circuitId = circuitId;
					}
				}
			});
		},

		setMultiCtrlGroup: (groupId) => {
			const { multi, levelId } = get();
			if (!multi.length) return;
			edit((d) => {
				const lvl = d.levels.find((l) => l.id === levelId);
				if (!lvl) return;
				for (const item of multi) {
					if (item.kind === "box") {
						const box = lvl.boxes.find((b) => b.id === item.id);
						for (const m of box?.mechanisms ?? [])
							if (m.kind === "switch" || m.kind === "light") m.ctrlGroupId = groupId;
					} else {
						const lum = lvl.luminaires.find((x) => x.id === item.id);
						if (lum) lum.ctrlGroupId = groupId;
					}
				}
			});
		},

		removeMulti: () => {
			const { multi, levelId } = get();
			if (!multi.length) return;
			const boxIds = new Set(multi.filter((m) => m.kind === "box").map((m) => m.id));
			const lumIds = new Set(multi.filter((m) => m.kind === "luminaire").map((m) => m.id));
			edit((d) => {
				const lvl = d.levels.find((l) => l.id === levelId);
				if (!lvl) return;
				lvl.boxes = lvl.boxes.filter((b) => !boxIds.has(b.id));
				lvl.luminaires = lvl.luminaires.filter((x) => !lumIds.has(x.id));
			});
			set({ multi: [] });
		},

		focusOn: (at, sel) =>
			set((s) => ({
				selection: sel,
				multi: [],
				focus: at ? { at, n: (s.focus?.n ?? 0) + 1 } : s.focus,
			})),

		copySelection: () => {
			const { multi, selection, doc, levelId } = get();
			const lvl = doc.levels.find((l) => l.id === levelId);
			if (!lvl) return 0;
			const items =
				multi.length > 0
					? multi
					: selection && (selection.kind === "box" || selection.kind === "luminaire")
						? [selection as { kind: "box" | "luminaire"; id: string }]
						: [];
			const ids = new Set(items.filter((i) => i.kind === "box").map((i) => i.id));
			const lumIds = new Set(items.filter((i) => i.kind === "luminaire").map((i) => i.id));
			const boxes = lvl.boxes.filter((b) => ids.has(b.id));
			const luminaires = lvl.luminaires.filter((x) => lumIds.has(x.id));
			if (!boxes.length && !luminaires.length) return 0;
			set({ clipboard: { levelId, boxes, luminaires, walls: lvl.walls } });
			return boxes.length + luminaires.length;
		},

		pasteClipboard: () => {
			const { clipboard, levelId } = get();
			const count = clipboard.boxes.length + clipboard.luminaires.length;
			if (!count) return 0;
			// Wklejenie na tę samą kondygnację przesuwamy o 30 cm — inaczej kopia
			// siada dokładnie na oryginale i audyt zgłasza duplikat osprzętu.
			const d = clipboard.levelId === levelId ? PASTE_OFFSET : 0;
			const pasted: { kind: "box" | "luminaire"; id: string }[] = [];
			edit((doc) => {
				const lvl = doc.levels.find((l) => l.id === levelId);
				if (!lvl) return;
				for (const b of clipboard.boxes) {
					// zawężenie typu przez zmienną lokalną — wewnątrz `find` kompilator
					// nie widzi, że `b.anchor` już się nie zmieni
					const src = b.anchor;
					const wall = src.kind === "wall" ? lvl.walls.find((w) => w.id === src.wallId) : undefined;
					let anchor: Anchor;
					if (src.kind === "wall" && wall) {
						anchor = { ...src, off: Math.min(Math.max(src.off + d, 0), wallLength(wall)) };
					} else {
						// ściany źródłowej nie ma na tej kondygnacji — puszka staje się
						// wolnostojąca w tym samym miejscu świata, zamiast zniknąć
						const at = boxPoint(b, clipboard.walls);
						if (!at) continue;
						anchor = { kind: "free", x: at.x + d, y: at.y + d };
					}
					const copy: Box = {
						...b,
						id: id("box"),
						anchor,
						mechanisms: b.mechanisms.map((m) => ({ ...m, id: id("mch") })),
					};
					lvl.boxes.push(copy);
					pasted.push({ kind: "box", id: copy.id });
				}
				for (const l of clipboard.luminaires) {
					const copy: Luminaire = {
						...l,
						id: id("lum"),
						at: { x: l.at.x + d, y: l.at.y + d },
					};
					lvl.luminaires.push(copy);
					pasted.push({ kind: "luminaire", id: copy.id });
				}
			});
			// wklejone od razu zaznaczone: widać, co przyszło, i można je hurtem
			// poprawić albo skasować jednym Del
			set({ multi: pasted, selection: null });
			return pasted.length;
		},

		copyWallsFromBelow: () =>
			edit((d) => {
				const cur = level(d);
				const below = levelBelow(d, get().levelId);
				if (!cur || !below) return;
				for (const w of below.walls) cur.walls.push({ ...w, id: id("w") });
			}),

		undo: () =>
			set((s) => {
				const prev = s.past.at(-1);
				if (!prev) return s;
				const doc: Project = JSON.parse(prev);
				return {
					doc,
					levelId: validLevelId(doc, s.levelId),
					pending: null,
					selection: null,
					// po cofnięciu identyfikatory z zaznaczenia zbiorczego mogą już nie istnieć
					multi: [],
					past: s.past.slice(0, -1),
					future: [...s.future, JSON.stringify(s.doc)],
				};
			}),

		redo: () =>
			set((s) => {
				const next = s.future.at(-1);
				if (!next) return s;
				const doc: Project = JSON.parse(next);
				return {
					doc,
					levelId: validLevelId(doc, s.levelId),
					pending: null,
					selection: null,
					// po cofnięciu identyfikatory z zaznaczenia zbiorczego mogą już nie istnieć
					multi: [],
					future: s.future.slice(0, -1),
					past: [...s.past, JSON.stringify(s.doc)],
				};
			}),

		load: (loaded) =>
			set((s) => ({
				doc: loaded,
				levelId: loaded.levels[0].id,
				selection: null,
				multi: [],
				past: [],
				future: [],
				// wczytany rzut potrafi leżeć poza bieżącym widokiem — bez tego
				// użytkownik widzi puste płótno i myśli, że plik się nie wczytał
				fitRequest: s.fitRequest + 1,
			})),

		notify: (text) => set({ notice: text }),

		askText: (question, initial = "") => {
			// drugie pytanie anuluje pierwsze — inaczej zostaje wisząca obietnica
			get().ask?.resolve(null);
			return new Promise<string | null>((resolve) => set({ ask: { question, initial, resolve } }));
		},

		answerAsk: (value) => {
			const pending = get().ask;
			if (!pending) return;
			set({ ask: null });
			pending.resolve(value);
		},
	};
});

export const useCurrentLevel = () => useStore((s) => s.doc.levels.find((l) => l.id === s.levelId));

/** Kondygnacja pod bieżącą — rysowana jako „kalka". */
export const useLevelBelow = () => useStore((s) => levelBelow(s.doc, s.levelId));
