import { useEffect, useMemo, useRef, useState } from "react";
import { roomName } from "@/core/audit";
import { anchorOnWall, boxPoint, defaultBoxHeight } from "@/core/boxes";
import {
	boundsOf,
	dist,
	fitView,
	nearestEndpoint,
	nearestWall,
	orthoSnap,
	snapPoint,
} from "@/core/geometry";
import type { Vec2 } from "@/core/model";
import { openingSegment, placeOpening } from "@/core/openings";
import {
	createBoard,
	createBox,
	createLuminaire,
	createMechanism,
	createOpening,
	createRiser,
	createStair,
	createWetFixture,
	riserPartnerLevel,
} from "@/core/project";
import { detectRooms, pointInPolygon } from "@/core/rooms";
import { routeLevel } from "@/core/routing";
import { stairOutline, stairRise, stairsOnPlan } from "@/core/stairs";
import { calibrateUnderlay } from "@/core/underlay";
import { formatLength } from "@/core/units";
import { endpointFor, openingWidth } from "./drawing";
import { boxesInRect, draggedWall, selectAt } from "./picking";
import { drawStair, renderPlan, toScreen } from "./plan-render";
import { type Tool, useCurrentLevel, useLevelBelow, useStore, type View } from "./store";
import {
	boxFacing,
	drawBoard,
	drawBox,
	drawLuminaire,
	drawOpening,
	drawRiser,
	drawWetFixture,
} from "./symbols";
import { loadImageBlob, loadPolylines } from "./underlays";

/** Promień magnetyzmu do narożników, w pikselach ekranu. */
const MAGNET_RADIUS = 12;

/** Promień trafiania klikiem w element rzutu, w pikselach ekranu. */
const PICK_RADIUS = 10;

const OPENING_TOOLS: Tool[] = ["door", "window", "passage"];
const isOpeningTool = (t: Tool): t is "door" | "window" | "passage" => OPENING_TOOLS.includes(t);

/** Narzędzia punktowe — jeden klik stawia element, bez pending/łańcucha. */
const PLACE_TOOLS: Tool[] = ["box", "luminaire", "board", "riser", "wet", "stair"];

/** Piksel ekranu na punkt rzutu. Odwrotność `toScreen` z `plan-render.ts` —
 *  zostaje tutaj, bo potrzebuje jej tylko obsługa myszy, nie rysowanie. */
const toWorld = (p: Vec2, v: View) => ({
	x: p.x / v.scale + v.x,
	y: p.y / v.scale + v.y,
});

export function Canvas() {
	const ref = useRef<HTMLCanvasElement>(null);
	const doc = useStore((s) => s.doc);
	const view = useStore((s) => s.view);
	const pending = useStore((s) => s.pending);
	const tool = useStore((s) => s.tool);
	const selection = useStore((s) => s.selection);
	const level = useCurrentLevel();
	const below = useLevelBelow();
	const [cursor, setCursor] = useState<Vec2 | null>(null);
	/** Wymiar wpisywany z klawiatury: długość ściany albo szerokość otworu (mm). */
	const [typed, setTyped] = useState("");
	/**
	 * Podgląd ciągniętej ściany — do dokumentu trafia dopiero po puszczeniu myszy.
	 * Ta sama wartość leży w refie, bo `pointerup` po szybkim przeciągnięciu potrafi
	 * wykonać się przed przerysowaniem i zobaczyłby w stanie jeszcze `null`.
	 */
	const [dragged, setDragged] = useState<{ a: Vec2; b: Vec2 } | null>(null);
	const draggedRef = useRef<{ a: Vec2; b: Vec2 } | null>(null);
	/**
	 * Przesuwanie podkładu rastrowego (Alt+przeciągnij, port z poprzednika). Podgląd
	 * idzie przez lokalny draft — dokument dostaje JEDNO przesunięcie na
	 * pointerup, więc całe przeciągnięcie to jeden wpis historii cofania.
	 */
	const underlayDrag = useRef<{ id: string; origin: Vec2; from: Vec2 } | null>(null);
	/** Ramka zaznaczenia (Shift + przeciągnięcie w pustkę) — stan gestu, nie modelu. */
	const marquee = useRef<{ from: Vec2; to: Vec2 } | null>(null);
	const [marqueeBox, setMarqueeBox] = useState<{ from: Vec2; to: Vec2 } | null>(null);

	const [underlayDraft, setUnderlayDraft] = useState<{ id: string; dx: number; dy: number } | null>(
		null,
	);

	/** Ostatni kierunek rysowania — gdy mysz nie drgnęła, wpisany wymiar musi wiedzieć dokąd. */
	const lastDir = useRef<Vec2>({ x: 1, y: 0 });

	const rooms = useMemo(() => (level ? detectRooms(level.walls) : []), [level]);

	const showRoutes = useStore((s) => s.showRoutes);
	const calibPts = useStore((s) => s.calibPts);
	const measurePts = useStore((s) => s.measurePts);
	const multi = useStore((s) => s.multi);
	const fitRequest = useStore((s) => s.fitRequest);
	const focus = useStore((s) => s.focus);
	/**
	 * Trasy liczą się tylko gdy są włączone: A* per punkt osprzętu to setki
	 * przeszukiwań, bez sensu przy każdym przerysowaniu rzutu.
	 */
	const routes = useMemo(
		() => (showRoutes && level ? routeLevel(doc, level.id) : null),
		[showRoutes, doc, level],
	);

	/**
	 * Geometria podkładów siedzi w IndexedDB, więc dociąga się asynchronicznie —
	 * trzymamy ją poza dokumentem i wczytujemy raz na klucz.
	 */
	const [dxfData, setDxfData] = useState<Record<string, Vec2[][]>>({});
	/**
	 * Klucze już zamówione — w refie, nie w zależnościach efektu: gdyby efekt
	 * zależał od stanu, który sam zapisuje, każde wczytanie zamawiałoby od nowa
	 * wszystkie pozostałe podkłady (i w kółko te, których nie ma w IndexedDB).
	 */
	const requested = useRef(new Set<string>());
	/** Rastrowe podkłady jako gotowe elementy <img> — klucz blobKey → element. */
	const [images, setImages] = useState<Record<string, HTMLImageElement>>({});
	useEffect(() => {
		for (const u of level?.underlays ?? []) {
			if (u.kind !== "dxf" || requested.current.has(u.blobKey)) continue;
			requested.current.add(u.blobKey);
			loadPolylines(u.blobKey).then((polylines) => {
				if (polylines) setDxfData((d) => ({ ...d, [u.blobKey]: polylines }));
				// Wpis w dokumencie jest, danych w IndexedDB nie ma — plik projektu
				// przeniesiony na inny komputer. Bez tego podkład znika bez słowa.
				else useStore.setState((s) => ({ missingUnderlays: [...s.missingUnderlays, u.blobKey] }));
			});
		}
		for (const u of level?.underlays ?? []) {
			if (u.kind !== "image" || requested.current.has(u.blobKey)) continue;
			requested.current.add(u.blobKey);
			loadImageBlob(u.blobKey).then((blob) => {
				if (!blob) {
					useStore.setState((s) => ({ missingUnderlays: [...s.missingUnderlays, u.blobKey] }));
					return;
				}
				const img = new Image();
				img.onload = () => setImages((m) => ({ ...m, [u.blobKey]: img }));
				img.src = URL.createObjectURL(blob);
			});
		}
	}, [level?.underlays]);

	// `pending` kasuje też zmiana narzędzia, zmiana kondygnacji i cofnięcie —
	// bez tego wpisana długość wisiałaby i dokleiła się do następnej ściany.
	useEffect(() => {
		if (!pending) setTyped("");
	}, [pending]);

	// zmiana narzędzia kasuje wpisany wymiar — 900 wpisane dla drzwi nie ma być
	// domyślną szerokością okna
	// biome-ignore lint/correctness/useExhaustiveDependencies: `tool` jest wyzwalaczem, nie odczytem
	useEffect(() => setTyped(""), [tool]);

	/** Koniec rysowanej ściany: albo z wpisanej długości, albo spod kursora. */
	const target = useMemo(
		() => (pending && cursor ? endpointFor(pending, cursor, typed, lastDir.current) : cursor),
		[pending, cursor, typed],
	);

	// Dopasowanie widoku do zawartości: po wczytaniu projektu i na żądanie.
	// Liczy je płótno, bo tylko ono zna swój rozmiar w pikselach.
	useEffect(() => {
		if (!fitRequest) return;
		const canvas = ref.current;
		const lvl = useStore.getState().doc.levels.find((l) => l.id === useStore.getState().levelId);
		if (!canvas || !lvl) return;
		const points = [
			...lvl.walls.flatMap((w) => [w.a, w.b]),
			...lvl.luminaires.map((l) => l.at),
			...lvl.wetFixtures.map((f) => f.at),
			...lvl.stairs.flatMap(stairOutline),
		];
		// Pierwszy krok użytkownika to wgranie rzutu, a wtedy ścian jeszcze nie ma —
		// bez tego „Dopasuj" nie robiło nic i podkład zostawał poza ekranem.
		if (!points.length) {
			for (const u of lvl.underlays) {
				const img = images[u.blobKey];
				if (!img) continue;
				points.push(u.origin, {
					x: u.origin.x + img.naturalWidth * u.scale,
					y: u.origin.y + img.naturalHeight * u.scale,
				});
			}
		}
		const bounds = boundsOf(points);
		if (!bounds) return;
		useStore.getState().setView(fitView(bounds, { w: canvas.clientWidth, h: canvas.clientHeight }));
	}, [fitRequest, images]);

	// Dosunięcie do punktu z listy audytu: środek płótna na wskazanym miejscu,
	// przybliżenie tylko gdy było oddalone — inaczej klik gubi kontekst rzutu.
	useEffect(() => {
		const canvas = ref.current;
		if (!focus || !canvas) return;
		const view = useStore.getState().view;
		const scale = Math.max(view.scale, 50);
		useStore.getState().setView({
			x: focus.at.x - canvas.clientWidth / 2 / scale,
			y: focus.at.y - canvas.clientHeight / 2 / scale,
			scale,
		});
	}, [focus]);

	useEffect(() => {
		const canvas = ref.current;
		if (!canvas || !level) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		const { clientWidth: w, clientHeight: h } = canvas;
		canvas.width = w * dpr;
		canvas.height = h * dpr;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, w, h);

		renderPlan(ctx, {
			level,
			below,
			boards: doc.boards,
			risers: doc.risers,
			rooms,
			view,
			width: w,
			height: h,
			dxfData,
			images,
			segments: routes?.segs ?? null,
			selection,
			underlayDraft,
			stairs: stairsOnPlan(doc, level.id),
		});

		if (dragged) {
			const a = toScreen(dragged.a, view);
			const b = toScreen(dragged.b, view);
			ctx.strokeStyle = "#f87171";
			ctx.lineWidth = Math.max(1, doc.settings.wallThicknessDefault * view.scale);
			ctx.beginPath();
			ctx.moveTo(a.x, a.y);
			ctx.lineTo(b.x, b.y);
			ctx.stroke();
		}

		// Podgląd wstawianego otworu albo elementu punktowego — pokazuje, gdzie
		// i jak szeroko element wyląduje, zanim klik go postawi.
		if (cursor && (isOpeningTool(tool) || PLACE_TOOLS.includes(tool))) {
			const wall = nearestWall(cursor, level.walls, PICK_RADIUS / view.scale);
			if (wall && isOpeningTool(tool)) {
				const width = openingWidth(tool, typed);
				const off = placeOpening(wall, cursor, width);
				if (off !== null) {
					const ghost = createOpening(wall.id, tool, off, width);
					const seg = openingSegment(wall, ghost);
					drawOpening(
						ctx,
						ghost,
						toScreen(seg.a, view),
						toScreen(seg.b, view),
						wall.thickness * view.scale,
						true,
					);
				}
			}
			if (tool === "box") {
				const anchor = wall
					? anchorOnWall(wall, cursor)
					: ({ kind: "free", x: cursor.x, y: cursor.y } as const);
				const at = boxPoint(createBox(anchor, 0), wall ? [wall] : []);
				if (at) {
					drawBox(
						ctx,
						toScreen(at, view),
						useStore.getState().mechKind,
						1,
						true,
						boxFacing(anchor, wall ? [wall] : []),
					);
					// Po której stronie ściany puszka usiądzie, widać dopiero po nazwie
					// pomieszczenia. Strona decyduje o przynależności, a więc o obwodzie,
					// grupie i regułach stref — na teście pięć łączników wpadło obok.
					const room = rooms.find((r) => pointInPolygon(at, r.polygon));
					const sp = toScreen(at, view);
					ctx.font = "12px system-ui";
					ctx.fillStyle = room ? "#38bdf8" : "#fbbf24";
					ctx.fillText(
						room ? (roomName(level, room) ?? "pomieszczenie bez nazwy") : "poza pomieszczeniem",
						sp.x + 12,
						sp.y + 16,
					);
				}
			}
			if (tool === "luminaire") drawLuminaire(ctx, toScreen(cursor, view), "ceiling", true);
			if (tool === "board") drawBoard(ctx, toScreen(cursor, view), true);
			if (tool === "riser") drawRiser(ctx, toScreen(cursor, view), true);
			if (tool === "wet")
				drawWetFixture(
					ctx,
					toScreen(cursor, view),
					createWetFixture("bathtub", cursor),
					view.scale,
					true,
				);
			if (tool === "stair") {
				const ghost = createStair(cursor);
				drawStair(ctx, { stair: ghost, rise: stairRise(doc, level.id, ghost) }, view, "own", true);
			}
			if (typed) {
				const c = toScreen(cursor, view);
				ctx.fillStyle = "#38bdf8";
				ctx.font = "13px system-ui";
				ctx.fillText(`${typed} mm`, c.x + 12, c.y - 12);
			}
		}

		// Ramka zaznaczenia i podświetlenie tego, co w niej siedzi
		if (marqueeBox) {
			const a = toScreen(marqueeBox.from, view);
			const b = toScreen(marqueeBox.to, view);
			ctx.strokeStyle = "#38bdf8";
			ctx.setLineDash([4, 3]);
			ctx.lineWidth = 1;
			ctx.strokeRect(
				Math.min(a.x, b.x),
				Math.min(a.y, b.y),
				Math.abs(b.x - a.x),
				Math.abs(b.y - a.y),
			);
			ctx.setLineDash([]);
		}
		for (const item of multi) {
			// bez `find` na null: element mógł zniknąć (cofnięcie wklejenia), a
			// dawny fallback na `boxes[0]` rysował kółko na cudzej puszce
			const box = item.kind === "box" ? level.boxes.find((b) => b.id === item.id) : undefined;
			const at = box
				? boxPoint(box, level.walls)
				: (level.luminaires.find((l) => l.id === item.id)?.at ?? null);
			if (!at) continue;
			const q = toScreen(at, view);
			ctx.strokeStyle = "#38bdf8";
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.arc(q.x, q.y, 10, 0, Math.PI * 2);
			ctx.stroke();
		}

		// Miarka: linia i wymiar w milimetrach. Pomiar żyje w sesji, nie w dokumencie.
		if (tool === "measure" && measurePts.length > 0) {
			const a = toScreen(measurePts[0], view);
			const b = toScreen(measurePts[1] ?? cursor ?? measurePts[0], view);
			const world = measurePts[1] ?? cursor ?? measurePts[0];
			ctx.strokeStyle = "#38bdf8";
			ctx.lineWidth = 1.5;
			ctx.setLineDash([4, 3]);
			ctx.beginPath();
			ctx.moveTo(a.x, a.y);
			ctx.lineTo(b.x, b.y);
			ctx.stroke();
			ctx.setLineDash([]);
			for (const q of [a, b]) {
				ctx.beginPath();
				ctx.arc(q.x, q.y, 3, 0, Math.PI * 2);
				ctx.fillStyle = "#38bdf8";
				ctx.fill();
			}
			const meters = Math.hypot(world.x - measurePts[0].x, world.y - measurePts[0].y);
			ctx.fillStyle = "#38bdf8";
			ctx.font = "13px system-ui";
			ctx.fillText(
				`${formatLength(meters)}  (${meters.toFixed(2)} m)`,
				(a.x + b.x) / 2 + 10,
				(a.y + b.y) / 2 - 10,
			);
		}

		// Kalibracja: linia od pierwszego kliknięcia do kursora + licznik punktów.
		if (tool === "calib" && calibPts.length > 0 && cursor) {
			const a = toScreen(calibPts[0], view);
			const b = toScreen(cursor, view);
			ctx.strokeStyle = "#f97316";
			ctx.lineWidth = 1.5;
			ctx.setLineDash([6, 4]);
			ctx.beginPath();
			ctx.moveTo(a.x, a.y);
			ctx.lineTo(b.x, b.y);
			ctx.stroke();
			ctx.setLineDash([]);
			ctx.fillStyle = "#f97316";
			ctx.font = "12px system-ui";
			ctx.fillText(calibPts.length === 1 ? "kliknij drugi punkt" : "…", b.x + 12, b.y - 12);
		}

		if (pending && target) {
			const a = toScreen(pending, view);
			const b = toScreen(target, view);
			ctx.strokeStyle = "#38bdf8";
			ctx.lineWidth = Math.max(1, doc.settings.wallThicknessDefault * view.scale);
			ctx.beginPath();
			ctx.moveTo(a.x, a.y);
			ctx.lineTo(b.x, b.y);
			ctx.stroke();

			// wpisywana długość wygrywa z odczytaną — widać, co się zatwierdzi
			ctx.fillStyle = typed ? "#38bdf8" : "#e2e8f0";
			ctx.font = "13px system-ui";
			ctx.fillText(
				typed ? `${typed} mm ⏎` : formatLength(dist(pending, target)),
				(a.x + b.x) / 2 + 10,
				(a.y + b.y) / 2 - 10,
			);
		}
	}, [
		doc,
		view,
		pending,
		target,
		typed,
		level,
		below,
		rooms,
		dxfData,
		images,
		routes,
		tool,
		selection,
		dragged,
		cursor,
		calibPts,
		measurePts,
		marqueeBox,
		multi,
		underlayDraft,
	]);

	// Rozmiar płótna zależy od okna, a rysujemy tylko w efekcie wyżej —
	// przerysowanie wymuszamy drobną zmianą stanu widoku.
	useEffect(() => {
		const onResize = () => useStore.setState((s) => ({ view: { ...s.view } }));
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, []);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			// bez tego wpisanie "w" w nazwę kondygnacji przełącza narzędzie
			const el = e.target as HTMLElement | null;
			if (el?.matches?.("input, textarea, [contenteditable]")) return;

			const s = useStore.getState();
			// Shift zmienia e.key na "Z" — bez tego redo nigdy się nie odpala
			if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
				e.preventDefault();
				if (e.shiftKey) s.redo();
				else s.undo();
				return;
			}
			if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
				s.copySelection();
				return;
			}
			if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "v") {
				e.preventDefault();
				s.pasteClipboard();
				return;
			}
			// gołe litery: Cmd+V nie ma przełączać narzędzia przy okazji wklejania
			if (e.metaKey || e.ctrlKey || e.altKey) return;

			// Wymiar z klawiatury — jak w planerze IKEA: wpisujesz milimetry, przy
			// ścianie Enter ją stawia, przy otworze wpis jest szerokością do klika.
			if (s.pending || isOpeningTool(s.tool)) {
				if (/^\d$/.test(e.key)) {
					setTyped((t) => (t + e.key).slice(0, 6));
					return;
				}
				if (e.key === "Backspace") {
					setTyped((t) => t.slice(0, -1));
					return;
				}
				if (e.key === "Enter" && s.pending) {
					commit.current?.();
					return;
				}
			}

			if ((e.key === "Delete" || e.key === "Backspace") && s.selection) {
				if (s.selection.kind === "wall") s.removeWall(s.selection.id);
				if (s.selection.kind === "opening") s.removeOpening(s.selection.id);
				if (s.selection.kind === "box") s.removeBox(s.selection.id);
				if (s.selection.kind === "luminaire") s.removeLuminaire(s.selection.id);
				if (s.selection.kind === "board") s.removeBoard(s.selection.id);
				if (s.selection.kind === "riser") s.removeRiser(s.selection.id);
				if (s.selection.kind === "wet") s.removeWetFixture(s.selection.id);
				if (s.selection.kind === "stair") s.removeStair(s.selection.id);
				return;
			}

			if (e.key === "Escape") {
				setTyped("");
				s.setPending(null);
				s.select(null);
				// bez tego panel edycji zbiorczej zostawał na wierzchu i przykrywał
				// inspektor: klikanie w elementy nie dawało żadnej reakcji
				s.setMulti([]);
				s.clearCalibPoints();
			}
			if (e.key === "w") s.setTool("wall");
			if (e.key === "v") s.setTool("select");
			if (e.key === "d") s.setTool("door");
			if (e.key === "o") s.setTool("window");
			if (e.key === "p") s.setTool("passage");
			if (e.key === "b") s.setTool("box");
			if (e.key === "l") s.setTool("luminaire");
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	/**
	 * Zatwierdzenie ściany trzymane w ref, bo obsługa klawiatury jest podpięta raz
	 * i nie widziałaby świeżego `target`.
	 */
	const commit = useRef<((at?: Vec2) => void) | null>(null);
	commit.current = (at) => {
		const s = useStore.getState();
		const to = at ?? cursor;
		if (!s.pending || !to) return;
		const end = endpointFor(s.pending, to, typed, lastDir.current);
		if (end.x === s.pending.x && end.y === s.pending.y) return; // nic nie rysujemy, wpis zostaje
		lastDir.current = { x: end.x - s.pending.x, y: end.y - s.pending.y };
		s.addWall(s.pending, end);
		s.setPending(end); // łańcuch ścian — kolejny klik ciągnie dalej
		setCursor(end);
		setTyped("");
	};

	/** Pozycja kursora w metrach, z dociąganiem właściwym dla narzędzia. */
	const worldAt = (e: React.PointerEvent | React.MouseEvent): Vec2 => {
		const r = ref.current?.getBoundingClientRect();
		const s = useStore.getState();
		const raw = toWorld({ x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) }, s.view);
		if (s.tool !== "wall") return raw;

		// Narożnik istniejącej ściany ma pierwszeństwo przed siatką — inaczej obrys
		// zaczęty ścianą o wpisanej długości nigdy nie domknie się co do milimetra.
		const walls = s.doc.levels.find((l) => l.id === s.levelId)?.walls ?? [];
		const magnet = nearestEndpoint(raw, walls, MAGNET_RADIUS / s.view.scale);
		if (magnet) return magnet;

		const snapped = snapPoint(raw, s.doc.settings.gridStep);
		return s.pending ? snapPoint(orthoSnap(s.pending, snapped), s.doc.settings.gridStep) : snapped;
	};

	/** Wstawienie otworu albo elementu punktowego w miejscu kliknięcia. */
	const place = (p: Vec2) => {
		const s = useStore.getState();
		const lvl = s.doc.levels.find((l) => l.id === s.levelId);
		if (!lvl) return;
		const wall = nearestWall(p, lvl.walls, PICK_RADIUS / s.view.scale);

		if (isOpeningTool(s.tool)) {
			// Otwór bez ściany nie istnieje — klik w pustkę nic nie robi zamiast
			// stawiać drzwi w powietrzu.
			if (!wall) return;
			const width = openingWidth(s.tool, typed);
			const off = placeOpening(wall, p, width);
			if (off === null) return;
			const opening = createOpening(wall.id, s.tool, off, width);
			s.addOpening(opening);
			s.select({ kind: "opening", id: opening.id });
			return;
		}

		if (s.tool === "box") {
			const mechanism = createMechanism(s.mechKind);
			const box = createBox(
				wall ? anchorOnWall(wall, p) : { kind: "free", x: p.x, y: p.y },
				defaultBoxHeight(s.mechKind, s.doc.settings.heights),
				[mechanism],
			);
			s.addBox(box);
			s.select({ kind: "box", id: box.id });
			return;
		}

		const snapped = snapPoint(p, s.doc.settings.gridStep);
		if (s.tool === "luminaire") {
			const luminaire = createLuminaire(snapped);
			s.addLuminaire(luminaire);
			s.select({ kind: "luminaire", id: luminaire.id });
		}
		if (s.tool === "board") {
			const board = createBoard(s.levelId, snapped);
			s.addBoard(board);
			s.select({ kind: "board", id: board.id });
		}
		if (s.tool === "riser") {
			const riser = createRiser(snapped, s.levelId);
			// pion na jednej kondygnacji nie przebija niczego — od razu łączymy go
			// z sąsiednią, żeby postawienie go coś znaczyło
			const partner = riserPartnerLevel(s.doc, s.levelId);
			if (partner) riser.levelIds.push(partner);
			s.addRiser(riser);
			s.select({ kind: "riser", id: riser.id });
		}
		// Rodzaj (wanna/brodzik) i obrót przestawia się w inspektorze — narzędzie
		// stawia najczęstszy przypadek jednym kliknięciem, jak puszka.
		if (s.tool === "wet") {
			const fixture = createWetFixture("bathtub", snapped);
			s.addWetFixture(fixture);
			s.select({ kind: "wet", id: fixture.id });
		}
		// Klik stawia początek biegu (kółko osi); kierunek, szerokość i liczbę
		// stopni przestawia inspektor — jak przy wannie.
		if (s.tool === "stair") {
			const stair = createStair(snapped);
			s.addStair(stair);
			s.select({ kind: "stair", id: stair.id });
		}
	};

	/** Nazwa pomieszczenia z pytania w panelu nad rzutem, nie z `window.prompt`. */
	const nameRoom = async (center: Vec2, current: string) => {
		const s = useStore.getState();
		const text = await s.askText("Nazwa pomieszczenia (puste = bez nazwy):", current);
		if (text === null) return;
		useStore.getState().setRoomLabel(center, text.trim());
	};

	/**
	 * Kalibracja ostatniego widocznego podkładu rastrowego — typowy przypadek to
	 * jeden rzut na kondygnację; wybór spośród wielu to przyszłość.
	 */
	const calibrate = async (a: Vec2, b: Vec2) => {
		const s = useStore.getState();
		const lvl = s.doc.levels.find((l) => l.id === s.levelId);
		const target = [...(lvl?.underlays ?? [])]
			.reverse()
			.find((u) => u.kind === "image" && u.visible);
		if (!target) {
			s.notify("Najpierw wgraj podkład obrazowy albo PDF.");
			return;
		}
		const raw = await s.askText("Rzeczywista odległość między punktami [m]:", "");
		if (raw === null) return; // anulowane — nie ma czego zgłaszać
		const real = Number.parseFloat(raw.replace(",", "."));
		const patch = Number.isFinite(real) && real > 0 ? calibrateUnderlay(target, a, b, real) : null;
		const store = useStore.getState();
		if (patch) {
			store.updateUnderlay(target.id, patch);
			store.notify(`Podkład skalibrowany: odcinek = ${real} m.`);
		} else store.notify("Podaj odległość w metrach, np. 3.65 — kalibracja pominięta.");
	};

	/** Ciągnięcie ściany narzędziem wyboru: chwyt i punkt startowy. */
	const drag = useRef<{
		wallId: string;
		mode: "a" | "b" | "move";
		a: Vec2;
		b: Vec2;
		from: Vec2;
	} | null>(null);

	const pan = useRef<{ x: number; y: number } | null>(null);

	return (
		<canvas
			ref={ref}
			className="h-full w-full touch-none"
			onContextMenu={(e) => e.preventDefault()}
			// Podwójny klik w pomieszczenie nadaje mu nazwę. Audyt mówi o „ŁAZIENCE",
			// więc musi istnieć sposób, żeby tę nazwę wpisać — inaczej nazwy mają
			// tylko rzuty zaimportowane z poprzednika.
			onDoubleClick={(e) => {
				const s = useStore.getState();
				if (s.tool !== "select") return;
				const lvl = s.doc.levels.find((l) => l.id === s.levelId);
				if (!lvl) return;
				const p = worldAt(e);
				const room = detectRooms(lvl.walls).find((r) => pointInPolygon(p, r.polygon));
				if (!room) return;
				void nameRoom(room.center, roomName(lvl, room) ?? "");
			}}
			onPointerDown={(e) => {
				const s = useStore.getState();
				const lvl = s.doc.levels.find((l) => l.id === s.levelId);
				if (e.button !== 0 || !lvl) {
					pan.current = { x: e.clientX, y: e.clientY };
					e.currentTarget.setPointerCapture(e.pointerId);
					return;
				}
				const p = worldAt(e);

				if (s.tool === "select") {
					// Shift = ramka, ZAWSZE. Wcześniej ramka startowała tylko w pustce, więc
					// Shift zaczęty na ścianie przeciągał tę ścianę przez pół rzutu — a rogi
					// pokoju to naturalny start zaznaczenia i tam ściana jest zawsze.
					if (e.shiftKey) {
						s.select(null);
						marquee.current = { from: p, to: p };
						setMarqueeBox(marquee.current);
						e.currentTarget.setPointerCapture(e.pointerId);
						return;
					}
					const { picked, grab } = selectAt(lvl, p, PICK_RADIUS / s.view.scale, {
						boards: s.doc.boards,
						risers: s.doc.risers,
					});
					s.select(picked);
					// klik pojedynczym elementem kończy zaznaczenie zbiorcze — inaczej
					// inspektor pokazuje panel hurtowy zamiast klikniętej puszki
					if (useStore.getState().multi.length) s.setMulti([]);
					const wall = grab && lvl.walls.find((w) => w.id === grab.wallId);
					// chwycona ściana idzie za myszą; poza rzutem zostaje przewijanie
					if (grab && wall) drag.current = { ...grab, a: wall.a, b: wall.b, from: p };
					else if (!picked && e.altKey) {
						// Alt+przeciągnięcie w pustkę przesuwa ostatni widoczny podkład rastrowy
						const target = [...lvl.underlays]
							.reverse()
							.find((u) => u.kind === "image" && u.visible);
						if (target) underlayDrag.current = { id: target.id, origin: target.origin, from: p };
						else pan.current = { x: e.clientX, y: e.clientY };
					} else if (!picked) pan.current = { x: e.clientX, y: e.clientY };
					e.currentTarget.setPointerCapture(e.pointerId);
					return;
				}

				if (isOpeningTool(s.tool) || PLACE_TOOLS.includes(s.tool)) {
					place(p);
					return;
				}

				if (s.tool === "measure") {
					s.pushMeasurePoint(snapPoint(p, s.doc.settings.gridStep));
					return;
				}

				if (s.tool === "calib") {
					const pts = [...s.calibPts, p];
					if (pts.length < 2) {
						s.pushCalibPoint(p);
						return;
					}
					// pytanie o odległość jest asynchroniczne — punkty zdejmujemy od razu,
					// żeby kolejny klik nie dokładał trzeciego do tej samej pary
					s.clearCalibPoints();
					void calibrate(pts[0], pts[1]);
					return;
				}

				if (!s.pending) {
					setCursor(p);
					s.setPending(p);
				} else {
					// klik zatwierdza to, co widać — czyli wpisaną długość, jeśli jest
					commit.current?.(p);
				}
			}}
			onPointerMove={(e) => {
				if (pan.current) {
					const s = useStore.getState();
					const dx = (e.clientX - pan.current.x) / s.view.scale;
					const dy = (e.clientY - pan.current.y) / s.view.scale;
					pan.current = { x: e.clientX, y: e.clientY };
					s.setView({ ...s.view, x: s.view.x - dx, y: s.view.y - dy });
					return;
				}
				if (drag.current) {
					draggedRef.current = draggedWall(drag.current, worldAt(e), doc.settings.gridStep, {
						walls: level?.walls ?? [],
						radius: MAGNET_RADIUS / view.scale,
					});
					setDragged(draggedRef.current);
					return;
				}
				if (marquee.current) {
					marquee.current = { from: marquee.current.from, to: worldAt(e) };
					setMarqueeBox(marquee.current);
					return;
				}
				if (underlayDrag.current) {
					const w = worldAt(e);
					// raster nie musi trafiać w siatkę — to obcy rysunek, nie model
					const dx = w.x - underlayDrag.current.from.x;
					const dy = w.y - underlayDrag.current.from.y;
					setUnderlayDraft({ id: underlayDrag.current.id, dx, dy });
					return;
				}
				// gumka rysuje się tylko przy rozpoczętej ścianie albo wstawianiu
				// osprzętu — bez tego każdy ruch myszy przerysowywałby całe płótno
				const s = useStore.getState();
				if (s.pending || s.tool !== "select") setCursor(worldAt(e));
			}}
			onPointerUp={(e) => {
				pan.current = null;
				if (marquee.current) {
					const s = useStore.getState();
					const lvl = s.doc.levels.find((l) => l.id === s.levelId);
					if (lvl) s.setMulti(boxesInRect(lvl, marquee.current.from, marquee.current.to));
					marquee.current = null;
					setMarqueeBox(null);
					if (e.currentTarget.hasPointerCapture(e.pointerId))
						e.currentTarget.releasePointerCapture(e.pointerId);
					return;
				}
				// Ściana trafia do dokumentu raz, po puszczeniu myszy: inaczej jedno
				// przeciągnięcie zjadłoby całą historię cofania.
				if (drag.current && draggedRef.current) {
					const { a, b } = draggedRef.current;
					useStore.getState().reshapeWall(drag.current.wallId, a, b);
				}
				drag.current = null;
				draggedRef.current = null;
				setDragged(null);
				if (underlayDrag.current) {
					const s = useStore.getState();
					const target = [...(s.doc.levels.find((l) => l.id === s.levelId)?.underlays ?? [])]
						.reverse()
						.find((u) => u.id === underlayDrag.current?.id);
					if (target && underlayDraft && (underlayDraft.dx || underlayDraft.dy))
						s.updateUnderlay(target.id, {
							origin: {
								x: target.origin.x + underlayDraft.dx,
								y: target.origin.y + underlayDraft.dy,
							},
						});
					underlayDrag.current = null;
					setUnderlayDraft(null);
				}
				// zwalniamy tylko to, co faktycznie przechwyciliśmy — inaczej NotFoundError
				if (e.currentTarget.hasPointerCapture(e.pointerId)) {
					e.currentTarget.releasePointerCapture(e.pointerId);
				}
			}}
			// Gest przerwany przez przeglądarkę (dotyk, przewijanie systemowe) daje
			// `pointercancel` zamiast `pointerup`. Bez tego ściana zostaje przyklejona
			// do kursora i pierwszy następny klik zapisuje ją tam, gdzie akurat był.
			onPointerCancel={() => {
				pan.current = null;
				marquee.current = null;
				setMarqueeBox(null);
				drag.current = null;
				draggedRef.current = null;
				setDragged(null);
			}}
			onWheel={(e) => {
				const s = useStore.getState();
				const r = ref.current?.getBoundingClientRect();
				const screen = {
					x: e.clientX - (r?.left ?? 0),
					y: e.clientY - (r?.top ?? 0),
				};
				const before = toWorld(screen, s.view);
				const scale = Math.min(400, Math.max(5, s.view.scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
				const after = toWorld(screen, { ...s.view, scale });
				// zoom trzyma punkt pod kursorem w miejscu
				s.setView({
					x: s.view.x + before.x - after.x,
					y: s.view.y + before.y - after.y,
					scale,
				});
			}}
		/>
	);
}
