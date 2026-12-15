/**
 * Widok 3D kondygnacji — cienka warstwa nad `core/model3d.ts`.
 *
 * Podział pracy między widokami jest celowy: **rzut 2D rysuje geometrię**
 * (ściany, otwory — tam potrzeba precyzji, wpisywanych długości i magnesów),
 * a **3D stawia osprzęt** — bo dopiero tu widać, że gniazdo jest na 30 cm,
 * łącznik na 105, a kinkiet nad łóżkiem. Klik w ścianę daje dokładnie kotwicę
 * `{wallId, off, side}` i wysokość, czyli to, co model trzyma od pierwszego dnia.
 *
 * Zero geometrii w tym pliku: wszystko liczy rdzeń, tutaj jest tylko scena.
 * Decyzje i to, czego świadomie nie ma: `docs/ADR/0011-widok-3d.md`.
 *
 * **Wyłączone reguły biome dla tego pliku** (`biome.json`, override na
 * `Scene3d.tsx`): `a11y/noStaticElementInteractions`, bo `<mesh>` i `<group>`
 * react-three-fiber nie są elementami DOM — reguła bierze je za statyczny
 * `<div>` z onClickiem, a klik w ścianę w scenie 3D nie jest przyciskiem bez
 * roli. Oraz `suspicious/noArrayIndexKey`, bo bryły ścian i aparaty jednej ramki
 * są pochodną list przeliczanych w CAŁOŚCI przy każdej zmianie — indeks jest tu
 * stabilnym kluczem, a nie zaniedbaniem.
 */
import { Canvas, type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import type * as THREE from "three";
import { BoxGeometry, DoubleSide, Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls.js";
import { auditLevel } from "@/core/audit";
import { MECHANISM_LABELS } from "@/core/boxes";
import { circuitColor } from "@/core/circuits";
import type { Level, MechanismKind, Vec2, Wall } from "@/core/model";
import {
	type Fixture3d,
	fixturePoints3d,
	heightGuides,
	levelBounds,
	openingParts,
	pickToAnchor,
	type Vec3,
	wallFacePose,
	wallSolids,
} from "@/core/model3d";
import { createBox, createMechanism } from "@/core/project";
import { detectRooms, type Room } from "@/core/rooms";
import {
	type PlacedStair,
	stairBlocks,
	stairLength,
	stairOutline,
	stairPoint,
	stairsOnPlan,
} from "@/core/stairs";
import { BODY_RADIUS, facingFrom, startPoint, walkSpace, walkTo } from "@/core/walk";
import { useStore } from "./store";
import {
	disposeSymbolTextures,
	labelTexture,
	luminaireTexture,
	symbolTexture,
	transientLabelTexture,
} from "./symbolTexture";

/** Kolory sceny — spójne z paletą rzutu, żeby dwa widoki nie wyglądały na dwie aplikacje. */
const C = {
	wall: "#e2e8f0",
	wallStructural: "#cbd5e1",
	edge: "#94a3b8",
	floor: "#334155",
	frame: "#a8a29e",
	leaf: "#d6d3d1",
	glass: "#7dd3fc",
	sillSlab: "#e7e5e4",
	fixture: "#f59e0b",
	selected: "#ef4444",
	ghost: "#38bdf8",
	audit: "#ef4444",
	guide: "#64748b",
	guideNear: "#38bdf8",
	stair: "#d6c7b0",
	stairwell: "#020617",
};

/** Promień kulki osprzętu [m] w widoku uproszczonym. */
const DOT_R = 0.06;

/**
 * Bok tabliczki z symbolem normowym na ścianie [m]. Symbol na rysunku
 * technicznym jest poza skalą (docs/NORMY.md §1.1) — tu też: 35 cm to nie
 * wymiar gniazdka, tylko rozmiar, przy którym znak jest czytelny z drugiego
 * końca pokoju.
 */
const SYMBOL_SIZE = 0.35;

/** Jak osprzęt ma być pokazany w 3D. */
export type SymbolStyle = "normative" | "dot";

function Walls({
	level,
	onPlace,
	onHover,
}: {
	level: Level;
	onPlace: (wallId: string, point: THREE.Vector3) => void;
	/** `null` znaczy „kursor zszedł ze ściany" — wtedy duch znika. */
	onHover: (hit: { wallId: string; point: THREE.Vector3 } | null) => void;
}) {
	const solids = useMemo(() => wallSolids(level), [level]);
	// krawędzie liczymy raz na zmianę ścian, nie na każdą klatkę
	const edges = useMemo(
		() => solids.map((s) => new BoxGeometry(s.size.length, s.size.height, s.size.thickness)),
		[solids],
	);
	useEffect(
		() => () => {
			for (const g of edges) g.dispose();
		},
		[edges],
	);

	return (
		<group>
			{solids.map((s, i) => (
				<group
					// bryły są pochodną ścian, nie bytem z własnym id — indeks jest tu
					// stabilnym kluczem, bo lista przelicza się w całości
					key={`${s.wallId}-${s.part}-${i}`}
					position={[s.center.x, s.center.y, s.center.z]}
					rotation={[0, s.rotationY, 0]}
				>
					<mesh
						castShadow
						receiveShadow
						onClick={(e: ThreeEvent<MouseEvent>) => {
							e.stopPropagation();
							onPlace(s.wallId, e.point);
						}}
						// r3f wywołuje `onPointerOut` dla brył, które wypadły z trafień,
						// ZANIM wywoła `move` dla nowych (`cancelPointer` w jego pętli
						// zdarzeń), więc przejście między dwiema ścianami nie gasi ducha.
						onPointerMove={(e: ThreeEvent<PointerEvent>) => {
							e.stopPropagation();
							onHover({ wallId: s.wallId, point: e.point });
						}}
						onPointerOut={() => onHover(null)}
					>
						<boxGeometry args={[s.size.length, s.size.height, s.size.thickness]} />
						<meshStandardMaterial
							color={s.structural ? C.wallStructural : C.wall}
							roughness={0.92}
							metalness={0}
						/>
					</mesh>
					{/* Bez krawędzi jasne ściany zlewają się w jedną plamę i nie widać,
					    gdzie kończy się jedna, a zaczyna druga. */}
					<lineSegments>
						<edgesGeometry args={[edges[i]]} />
						<lineBasicMaterial color={C.edge} />
					</lineSegments>
				</group>
			))}
		</group>
	);
}

/** Drzwi, okna i parapety — to, co odróżnia „dziurę w ścianie" od budynku. */
function Openings({ level }: { level: Level }) {
	const parts = useMemo(() => openingParts(level), [level]);
	return (
		<group>
			{parts.map((p, i) => (
				<mesh
					key={`${p.openingId}-${p.role}-${i}`}
					position={[p.center.x, p.center.y, p.center.z]}
					rotation={[0, p.rotationY, 0]}
					castShadow={p.role !== "glass"}
					receiveShadow
				>
					<boxGeometry args={[p.size.length, p.size.height, p.size.thickness]} />
					{p.role === "glass" ? (
						<meshPhysicalMaterial
							color={C.glass}
							transparent
							opacity={0.25}
							roughness={0.05}
							metalness={0}
						/>
					) : (
						<meshStandardMaterial
							color={p.role === "leaf" ? C.leaf : p.role === "sill" ? C.sillSlab : C.frame}
							roughness={0.7}
						/>
					)}
				</mesh>
			))}
		</group>
	);
}

/**
 * Tabliczka z symbolem normowym, ustawiona na licu ściany. `normal` mówi,
 * w którą stronę patrzy: poziomo dla osprzętu ściennego, w dół dla opraw.
 */
function SymbolPlate({
	fixture,
	texture,
	offset,
	selected,
	onSelect,
	backdrop,
}: {
	fixture: Fixture3d;
	texture: THREE.CanvasTexture;
	offset: number;
	selected: boolean;
	onSelect: () => void;
	/** Kolor podkładki pod symbolem — dziś kolor obwodu, `null` = bez podkładki. */
	backdrop?: string | null;
}) {
	const n = fixture.normal;
	const horizontal = Math.abs(n.y) < 0.5;
	// płaszczyzna domyślnie patrzy w +Z: obrót wokół pionu ustawia ją na ścianę,
	// a oprawę pod stropem trzeba dodatkowo położyć
	const rotation: [number, number, number] = horizontal
		? [0, Math.atan2(n.x, n.z), 0]
		: [Math.PI / 2, 0, 0];
	// kierunek „wzdłuż ściany" do rozsunięcia aparatów jednej ramki
	const along = horizontal ? { x: n.z, z: -n.x } : { x: 1, z: 0 };
	return (
		<group
			position={[
				fixture.at.x + along.x * offset + n.x * 0.006,
				fixture.at.y + n.y * 0.006,
				fixture.at.z + along.z * offset + n.z * 0.006,
			]}
			rotation={rotation}
		>
			{/* Podkładka siedzi bliżej ściany niż symbol, więc rysuje się pierwsza
			    (three sortuje przezroczyste po odległości) i symbol zostaje na wierzchu.
			    Kolorujemy podkładkę, a nie sam symbol: symbol jest bursztynowy, więc
			    przemnożenie go przez kolor obwodu dałoby błoto zamiast koloru. */}
			{backdrop ? (
				<mesh position={[0, 0, -0.0015]} raycast={() => null}>
					<planeGeometry args={[SYMBOL_SIZE * 0.9, SYMBOL_SIZE * 0.9]} />
					<meshBasicMaterial
						color={backdrop}
						transparent
						opacity={0.8}
						depthWrite={false}
						side={DoubleSide}
					/>
				</mesh>
			) : null}
			<mesh
				onClick={(e: ThreeEvent<MouseEvent>) => {
					e.stopPropagation();
					onSelect();
				}}
			>
				<planeGeometry args={[SYMBOL_SIZE, SYMBOL_SIZE]} />
				{/* DoubleSide, bo kotwica `side` decyduje, w którą stronę patrzy lico —
				    przy obrocie sceny połowa symboli byłaby inaczej niewidoczna */}
				<meshBasicMaterial
					map={texture}
					transparent
					depthWrite={false}
					side={DoubleSide}
					color={selected ? C.selected : "#ffffff"}
				/>
			</mesh>
		</group>
	);
}

/** Czym kolorować osprzęt w scenie. */
export type ColorBy = "kind" | "circuit";

function Fixtures({
	level,
	selectedId,
	style,
	colorBy,
	flagged,
}: {
	level: Level;
	selectedId?: string;
	style: SymbolStyle;
	colorBy: ColorBy;
	/** Id punktów, o których audyt ma coś do powiedzenia. */
	flagged: Set<string>;
}) {
	const points = useMemo(() => fixturePoints3d(level), [level]);
	const doc = useStore((s) => s.doc);
	const select = useStore((s) => s.select);
	useEffect(() => disposeSymbolTextures, []);

	/**
	 * Kolor punktu wg obwodu. Puszka bez obwodu nie dostaje podkładki — brak
	 * koloru czyta się jako „nieprzypisany" i to jest właściwa informacja.
	 *
	 * ponytail: ramka na dwóch obwodach dostaje kolor PIERWSZEGO. Kolor na aparat
	 * wymagałby grupowania symboli po obwodzie (`symbolGroups`), a to zmienia też
	 * rzut 2D — do zrobienia, gdy ktoś zgłosi, że myli go ramka mieszana.
	 */
	const circuitTint = (f: (typeof points)[number]) =>
		colorBy === "circuit" && f.circuitIds.length ? circuitColor(doc, f.circuitIds[0]) : null;

	return (
		<group>
			{points.map((f) => {
				const pick = () => select({ kind: f.kind === "box" ? "box" : "luminaire", id: f.id });
				const tint = circuitTint(f);
				const dot = (
					<mesh
						position={[f.at.x, f.at.y, f.at.z]}
						onClick={(e: ThreeEvent<MouseEvent>) => {
							e.stopPropagation();
							pick();
						}}
					>
						<sphereGeometry args={[DOT_R, 12, 8]} />
						<meshStandardMaterial
							color={f.id === selectedId ? C.selected : (tint ?? C.fixture)}
							emissive={f.id === selectedId ? C.selected : "#000000"}
							emissiveIntensity={0.4}
						/>
					</mesh>
				);

				const body = () => {
					if (style === "dot") return dot;
					if (f.kind === "luminaire") {
						const tex = luminaireTexture(f.luminaireKind ?? "ceiling");
						return tex ? (
							<SymbolPlate
								fixture={f}
								texture={tex}
								offset={0}
								selected={f.id === selectedId}
								onSelect={pick}
								backdrop={tint}
							/>
						) : (
							dot
						);
					}
					// pusta puszka nie ma symbolu — zostaje kropką, jak na rzucie kółkiem
					if (!f.symbols.length) return dot;
					// ramka z kilkoma aparatami: jeden symbol na aparat, rozsunięte wzdłuż
					// ściany — ta sama zasada co `FRAME_SPREAD` na rzucie (docs/NORMY.md §1.1)
					const spread = SYMBOL_SIZE * 0.8;
					const start = -((f.symbols.length - 1) * spread) / 2;
					return f.symbols.map((sym, i) => {
						const tex = symbolTexture(sym.kind, sym.variant, sym.count);
						if (!tex) return null;
						return (
							// `symbolGroups` scala aparaty po (kind, variant), więc ta para
							// jest w obrębie puszki unikalna — klucz stabilny, nie indeks
							<SymbolPlate
								key={`${f.id}-${sym.kind}-${sym.variant}`}
								fixture={f}
								texture={tex}
								offset={start + i * spread}
								selected={f.id === selectedId}
								onSelect={pick}
								backdrop={tint}
							/>
						);
					});
				};

				// Grupa jest ZAWSZE, także bez znacznika: gdyby klucz zmieniał się przy
				// pojawieniu się uwagi, React rozbierałby i budował całe poddrzewo punktu
				// przy każdym przełączeniu audytu, zamiast dołożyć jedno dziecko.
				return (
					<group key={f.id}>
						{body()}
						{flagged.has(f.id) ? <AuditMark fixture={f} onSelect={pick} /> : null}
					</group>
				);
			})}
		</group>
	);
}

/**
 * Znacznik uwagi audytu na punkcie. Kulka nad osprzętem, nie zmiana koloru
 * samego symbolu: kolor jest już zajęty przez obwód, a dwie informacje na jednym
 * kanale znaczą, że jedna z nich zniknie.
 */
function AuditMark({ fixture, onSelect }: { fixture: Fixture3d; onSelect: () => void }) {
	return (
		<mesh
			position={[fixture.at.x, fixture.at.y + SYMBOL_SIZE * 0.62, fixture.at.z]}
			onClick={(e: ThreeEvent<MouseEvent>) => {
				e.stopPropagation();
				onSelect();
			}}
		>
			<sphereGeometry args={[0.05, 12, 8]} />
			<meshStandardMaterial color={C.audit} emissive={C.audit} emissiveIntensity={0.6} />
		</mesh>
	);
}

/**
 * Wysokość plakietki podpisu w scenie [m]. Zmierzone na kondygnacji 8×6 m
 * z domyślnej odległości kamery: przy 0,11 m napis miał kilka pikseli i był
 * nie do odczytania. 0,18 m to mniej więcej naklejka na ścianie.
 */
const LABEL_M = 0.18;

/**
 * Plakietka z tekstem na licu ściany. `raycast` wyłączony: podpis wisi przed
 * ścianą, więc bez tego przejmowałby kliki i nie dałoby się postawić puszki
 * dokładnie tam, gdzie stoi duch.
 */
function Label({
	text,
	at,
	normal,
	lift = 0,
	transient = false,
}: {
	text: string;
	at: Vec3;
	normal: Vec3;
	/** Podniesienie nad punkt zaczepienia [m]. */
	lift?: number;
	/** Tekst zmienia się z ruchem myszy — nie wolno go keszować. */
	transient?: boolean;
}) {
	const label = transient ? transientLabelTexture(text) : labelTexture(text);
	if (!label) return null;
	return (
		<mesh
			position={[at.x + normal.x * 0.004, at.y + lift, at.z + normal.z * 0.004]}
			rotation={[0, Math.atan2(normal.x, normal.z), 0]}
			raycast={() => null}
		>
			<planeGeometry args={[LABEL_M * label.aspect, LABEL_M]} />
			<meshBasicMaterial map={label.texture} transparent depthWrite={false} side={DoubleSide} />
		</mesh>
	);
}

/**
 * Podgląd „duch": półprzezroczysty symbol tam, gdzie klik postawi osprzęt,
 * z podpisem wysokości. Pozycję liczy `wallFacePose` — ta sama funkcja, z której
 * korzysta postawiona puszka, więc duch nie może obiecać innego miejsca.
 */
function Ghost({
	wall,
	off,
	side,
	h,
	kind,
}: {
	wall: Wall;
	off: number;
	side: 1 | -1;
	h: number;
	kind: MechanismKind;
}) {
	const pose = wallFacePose(wall, off, side, h);
	const texture = symbolTexture(kind, "", 1);
	const rotationY = Math.atan2(pose.normal.x, pose.normal.z);
	return (
		<group>
			{texture ? (
				<mesh
					position={[
						pose.at.x + pose.normal.x * 0.006,
						pose.at.y,
						pose.at.z + pose.normal.z * 0.006,
					]}
					rotation={[0, rotationY, 0]}
					raycast={() => null}
				>
					<planeGeometry args={[SYMBOL_SIZE, SYMBOL_SIZE]} />
					<meshBasicMaterial
						map={texture}
						transparent
						opacity={0.55}
						depthWrite={false}
						side={DoubleSide}
						color={C.ghost}
					/>
				</mesh>
			) : null}
			<Label
				text={`${MECHANISM_LABELS[kind]} ${h.toFixed(2).replace(".", ",")} m`}
				at={pose.at}
				normal={pose.normal}
				lift={SYMBOL_SIZE * 0.78}
				transient
			/>
		</group>
	);
}

/**
 * Prowadnice wysokości montażu na ścianie pod kursorem. Uczą wysokości przy
 * okazji pracy: widać, czy stawiany punkt siada na linii gniazd, łączników,
 * czy między nimi. Podświetlona jest ta, na której duch faktycznie stoi.
 */
function HeightGuides({ wall, side, at }: { wall: Wall; side: 1 | -1; at: number }) {
	const heights = useStore((s) => s.doc.settings.heights);
	const guides = useMemo(() => heightGuides(wall, side, heights), [wall, side, heights]);
	return (
		<group>
			{guides.map((g) => {
				const near = Math.abs(g.h - at) < 0.02;
				return (
					<group key={g.h}>
						<mesh
							position={[g.center.x, g.center.y, g.center.z]}
							rotation={[0, g.rotationY, 0]}
							raycast={() => null}
						>
							<boxGeometry args={[g.length, near ? 0.012 : 0.006, 0.004]} />
							<meshBasicMaterial
								color={near ? C.guideNear : C.guide}
								transparent
								opacity={near ? 0.95 : 0.55}
								depthWrite={false}
							/>
						</mesh>
						<Label text={g.label} at={g.labelAt} normal={g.normal} lift={LABEL_M * 0.75} />
					</group>
				);
			})}
		</group>
	);
}

/**
 * Orbita wokół budynku. `OrbitControls` siedzi w samym `three`, więc nie ma
 * powodu dokładać `@react-three/drei` dla jednego komponentu — podpięcie to
 * dziesięć linii, a każda zależność to koszt na zawsze.
 */
function Orbit({
	target,
	home,
}: {
	target: [number, number, number];
	/** Dokąd odstawić kamerę przy wejściu w orbitę — patrz niżej. */
	home: [number, number, number];
}) {
	const { camera, gl } = useThree();
	const controls = useRef<OrbitControls | null>(null);
	// Powrót z widoku z wnętrza zostawiał kamerę tam, gdzie skończył się spacer,
	// czyli w środku budynku — orbita kręciła się wtedy wokół celu widzianego zza
	// ściany i wyglądało to na zepsuty widok. Wejście w orbitę odstawia kamerę
	// na zewnątrz, tak samo jak przy pierwszym otwarciu sceny.
	// biome-ignore lint/correctness/useExhaustiveDependencies: tylko przy wejściu w orbitę, nie przy każdej zmianie obrysu
	useEffect(() => {
		camera.position.set(...home);
	}, [camera]);
	useEffect(() => {
		const c = new OrbitControls(camera, gl.domElement);
		c.enableDamping = true;
		// pod podłogę nie schodzimy: widok od spodu myli, a niczego nie pokazuje
		c.maxPolarAngle = Math.PI / 2 - 0.05;
		controls.current = c;
		return () => c.dispose();
	}, [camera, gl]);
	useEffect(() => {
		if (!controls.current) return;
		controls.current.target.set(...target);
		controls.current.update();
	}, [target]);
	useFrame(() => controls.current?.update());
	return null;
}

/**
 * Wysokość oczu [m] i promień sylwetki [m]. Nie normowe — tyle ma dorosły
 * człowiek. Promień decyduje, jak blisko ściany wolno podejść; przy zerze
 * kamera wchodzi nosem w mur i widać wnętrze muru zamiast pokoju.
 */
const EYE_H = 1.6;
/** Prędkość chodu [m/s] — spacer, nie bieg. Shift przyspiesza dwukrotnie. */
const WALK_SPEED = 2.4;

/**
 * Widok z wnętrza pomieszczenia: kamera na wysokości oczu, mysz rozgląda,
 * WSAD chodzi. Reguła „przez mur nie przejdziesz" siedzi w rdzeniu
 * (`core/walk.ts`), tutaj jest tylko sterowanie.
 *
 * `PointerLockControls` bierzemy z `three/examples`, jak `OrbitControls` —
 * i z tego samego powodu: to jest podpięcie na kilkanaście linii, a nie powód
 * do zależności (docs/RESEARCH-PLANNERY.md §6). Ruchu NIE robimy jego
 * `moveForward`/`moveRight`, bo te przesuwają kamerę wprost i nie znają ścian;
 * kierunek bierzemy z kamery, a krok liczy `walkTo`.
 */
function Walkthrough({
	level,
	rooms,
	obstacles,
}: {
	level: Level;
	rooms: Room[];
	obstacles: Vec2[][];
}) {
	const { camera, gl } = useThree();
	const controls = useRef<PointerLockControls | null>(null);
	const keys = useRef(new Set<string>());
	const space = useMemo(() => walkSpace(level, rooms, obstacles), [level, rooms, obstacles]);

	useEffect(() => {
		const start = startPoint(space, BODY_RADIUS);
		if (start) {
			camera.position.set(start.x, EYE_H, start.y);
			const a = facingFrom(start, space);
			camera.lookAt(start.x + Math.cos(a), EYE_H, start.y + Math.sin(a));
		}
	}, [space, camera]);

	useEffect(() => {
		const c = new PointerLockControls(camera, gl.domElement);
		controls.current = c;
		const down = (e: KeyboardEvent) => keys.current.add(e.code);
		const up = (e: KeyboardEvent) => keys.current.delete(e.code);
		// Utrata focusu z wciśniętym klawiszem nie daje `keyup` — bez tego po
		// przełączeniu okna kamera szła dalej sama, aż do ponownego naciśnięcia
		// i puszczenia tego samego klawisza.
		const release = () => keys.current.clear();
		// Klik w scenę przejmuje kursor; Esc oddaje go z powrotem (robi to
		// przeglądarka). Wołamy `requestPointerLock` sami, a nie przez `c.lock()`,
		// bo `lock()` nie zwraca obietnicy (three/examples/…/PointerLockControls.js:201)
		// — a `requestPointerLock` potrafi ODRZUCIĆ (przeglądarka w ramce, tryb
		// automatyczny, odmowa użytkownika) i wtedy leci nieobsłużony wyjątek.
		const grab = () => {
			void gl.domElement.requestPointerLock({ unadjustedMovement: false })?.catch(() => {
				// przeglądarka nie dała kursora — rozglądanie nie zadziała, ale
				// chodzenie klawiszami tak, więc nie ma czego przerywać
			});
		};
		window.addEventListener("keydown", down);
		window.addEventListener("keyup", up);
		window.addEventListener("blur", release);
		document.addEventListener("visibilitychange", release);
		gl.domElement.addEventListener("click", grab);
		return () => {
			window.removeEventListener("keydown", down);
			window.removeEventListener("keyup", up);
			window.removeEventListener("blur", release);
			document.removeEventListener("visibilitychange", release);
			gl.domElement.removeEventListener("click", grab);
			keys.current.clear();
			// `dispose()` zdejmuje własne nasłuchy, ale NIE oddaje przejętego
			// kursora (three/examples/.../PointerLockControls.js:138) — bez tego
			// wyjście ze spaceru inną drogą niż Esc zostawiłoby mysz uwięzioną.
			document.exitPointerLock?.();
			c.dispose();
			controls.current = null;
		};
	}, [camera, gl]);

	useFrame((_, dt) => {
		const k = keys.current;
		const fwd =
			(k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
		const side =
			(k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) -
			(k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
		if (!fwd && !side) return;

		const dir = new Vector3();
		camera.getWorldDirection(dir);
		// chodzimy po podłodze, więc pionową składową patrzenia odrzucamy —
		// inaczej patrzenie w sufit zwalniałoby marsz do zera
		dir.y = 0;
		if (dir.lengthSq() < 1e-6) return;
		dir.normalize();
		// prawa ręka: forward × up
		const right = { x: -dir.z, z: dir.x };

		const step =
			WALK_SPEED * Math.min(dt, 0.1) * (k.has("ShiftLeft") || k.has("ShiftRight") ? 2 : 1);
		const from = { x: camera.position.x, y: camera.position.z };
		const to = {
			x: from.x + (dir.x * fwd + right.x * side) * step,
			y: from.y + (dir.z * fwd + right.z * side) * step,
		};
		const at = walkTo(from, to, space, BODY_RADIUS);
		camera.position.set(at.x, EYE_H, at.y);
	});

	return null;
}

/**
 * Schody: na kondygnacji, z której wychodzą — masywne stopnie od posadzki,
 * ostatni tuż pod posadzką piętra; na kondygnacji wyżej — ciemny otwór
 * w stropie. Bieg bez wysokości (brak kondygnacji wyżej) nie ma bryły.
 */
/** Cztery listwy obrzeża otworu [x, z, długość x, długość z], w osiach biegu. */
const RIM = 0.06;
const rim = (L: number, w: number): [number, number, number, number][] => [
	[0, -w / 2 - RIM / 2, L + 2 * RIM, RIM],
	[0, w / 2 + RIM / 2, L + 2 * RIM, RIM],
	[-L / 2 - RIM / 2, 0, RIM, w],
	[L / 2 + RIM / 2, 0, RIM, w],
];

function Stairs3d({ own, arriving }: { own: PlacedStair[]; arriving: PlacedStair[] }) {
	return (
		<group>
			{own.flatMap(({ stair, rise }) =>
				rise === null
					? []
					: stairBlocks(stair, rise).map((b, i) => (
							<mesh
								// stopnie są pochodną biegu; indeks jest stabilny w obrębie biegu
								key={`${stair.id}-${i}`}
								position={[b.center.x, b.height / 2, b.center.y]}
								rotation={[0, -b.rotRad, 0]}
								castShadow
								receiveShadow
							>
								<boxGeometry args={[b.length, b.height, b.width]} />
								<meshStandardMaterial color={C.stair} roughness={0.8} />
							</mesh>
						)),
			)}
			{arriving.map(({ stair }) => {
				const c = stairPoint(stair, stairLength(stair) / 2);
				return (
					<group
						key={stair.id}
						position={[c.x, 0.005, c.y]}
						rotation={[0, (-stair.rot * Math.PI) / 180, 0]}
					>
						<mesh rotation={[-Math.PI / 2, 0, 0]}>
							<planeGeometry args={[stairLength(stair), stair.width]} />
							<meshBasicMaterial color={C.stairwell} />
						</mesh>
						{/* obrzeże otworu — sam ciemny prostokąt ginął na ciemnej podłodze */}
						{rim(stairLength(stair), stair.width).map(([x, z, lx, lz]) => (
							<mesh key={`${x}-${z}`} position={[x, 0.03, z]} castShadow>
								<boxGeometry args={[lx, 0.06, lz]} />
								<meshStandardMaterial color={C.stair} roughness={0.8} />
							</mesh>
						))}
					</group>
				);
			})}
		</group>
	);
}

/** Podłoga kondygnacji — bez niej budynek wisi w pustce i nie widać poziomu 0. */
function Floor({ level }: { level: Level }) {
	const b = useMemo(() => levelBounds(level), [level]);
	const pad = 1;
	return (
		<mesh position={[b.center.x, -0.01, b.center.y]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
			<planeGeometry args={[b.max.x - b.min.x + pad * 2, b.max.y - b.min.y + pad * 2]} />
			<meshStandardMaterial color={C.floor} roughness={1} />
		</mesh>
	);
}

export function Scene3d({ level }: { level: Level }) {
	const selection = useStore((s) => s.selection);
	const mechKind = useStore((s) => s.mechKind);
	const heights = useStore((s) => s.doc.settings.heights);
	// Narzędzie znaczy w 3D to samo co na rzucie: „Puszka" stawia, „Wybór" tylko
	// zaznacza. Bez tego obracanie sceny sypało puszkami po ścianach, bo obrót
	// kończy się tym samym zdarzeniem co klik.
	const tool = useStore((s) => s.tool);
	// „na jakiej wysokości ma siąść klik" — domyślnie wysokość rodzaju osprzętu,
	// bo laik klika W ŚCIANĘ, nie w konkretny milimetr nad podłogą
	const [snapHeight, setSnapHeight] = useState(true);
	const [style, setStyle] = useState<SymbolStyle>("normative");
	const [colorBy, setColorBy] = useState<ColorBy>("kind");
	/** Skąd patrzymy: orbita wokół budynku czy z wnętrza pomieszczenia. */
	const [inside, setInside] = useState(false);
	const rooms = useMemo(() => detectRooms(level.walls), [level.walls]);
	// W widoku z wnętrza klik przejmuje kursor myszy, więc nie może jednocześnie
	// stawiać osprzętu — punkt lądowałby tam, gdzie kursor był przed przejęciem.
	const placing = tool === "box" && !inside;
	const [showAudit, setShowAudit] = useState(true);
	const doc = useStore((s) => s.doc);
	const stairs = useMemo(() => stairsOnPlan(doc, level.id), [doc, level.id]);
	const obstacles = useMemo(
		() => [...stairs.own, ...stairs.arriving].map(({ stair }) => stairOutline(stair)),
		[stairs],
	);
	/**
	 * Uwagi audytu przypięte do konkretnego punktu, o randze `err` albo `warn`.
	 *
	 * Dwa odsiania, oba celowe. Reguły obwodowe i grupowe nie mają `sel` — mówią
	 * o całej liście, nie o jednym gniazdku, więc w scenie nie miałyby gdzie
	 * usiąść. Uwagi rangi `info` odpadają nawet z `sel` (np. „wolny klawisz",
	 * „ramka na różnych wysokościach"): to podpowiedzi, a nie usterki, a scena
	 * najeżona znacznikami przestaje być sygnałem. Wszystkie odsiane zostają
	 * w panelu audytu, żadna nie ginie.
	 */
	const audit = useMemo(() => {
		const byId = new Map<string, string[]>();
		if (!showAudit) return byId;
		for (const f of auditLevel(doc, level.id)) {
			if (!f.sel || f.severity === "info") continue;
			byId.set(f.sel.id, [...(byId.get(f.sel.id) ?? []), f.message]);
		}
		return byId;
	}, [doc, level.id, showAudit]);
	const bounds = useMemo(() => levelBounds(level), [level]);
	/** Gdzie stanie osprzęt, gdyby teraz kliknąć — stan ducha i prowadnic. */
	const [ghost, setGhost] = useState<{
		wall: Wall;
		off: number;
		side: 1 | -1;
		h: number;
	} | null>(null);

	/** Trafienie w ścianę → kotwica i wysokość. Jedno miejsce dla ducha i kliku. */
	const toGhost = (wallId: string, point: THREE.Vector3) => {
		const wall = level.walls.find((w) => w.id === wallId);
		if (!wall) return null;
		const hit = pickToAnchor({ x: point.x, y: point.y, z: point.z }, wall, level);
		if (!hit) return null;
		return {
			wall,
			off: hit.anchor.off,
			side: hit.anchor.side,
			h: snapHeight ? (heights[mechKind as keyof typeof heights] ?? hit.h) : hit.h,
		};
	};

	// Narzędzie zmienione w trakcie — duch zostałby wiszący na ścianie po tym,
	// jak stawianie już się skończyło.
	// biome-ignore lint/correctness/useExhaustiveDependencies: czyścimy przy zmianie narzędzia i kondygnacji, nie przy każdym renderze
	useEffect(() => setGhost(null), [placing, level.id]);

	const place = (wallId: string, point: THREE.Vector3) => {
		if (!placing) return;
		// Klik bierze pozycję ducha, jeśli jest — inaczej duch obiecywałby jedno,
		// a puszka siadałaby o ułamek obok. Na dotyku ducha nie ma, stąd zapasowa
		// ścieżka z samego punktu kliknięcia.
		const at = ghost ?? toGhost(wallId, point);
		if (!at) return;
		const box = createBox({ kind: "wall", wallId: at.wall.id, off: at.off, side: at.side }, at.h, [
			createMechanism(mechKind),
		]);
		useStore.getState().addBox(box);
		useStore.getState().select({ kind: "box", id: box.id });
	};

	const camDist = bounds.span * 1.4 + 6;
	return (
		<div className="relative h-full w-full">
			{/* three 0.186 usunęło PCFSoftShadowMap (domyślne `shadows` w r3f) i samo
			    spada do PCFShadowMap — mówimy to wprost, bez ostrzeżenia w konsoli */}
			<Canvas
				shadows="percentage"
				camera={{
					position: [bounds.center.x + camDist, camDist * 0.7, bounds.center.y + camDist],
					fov: 50,
					near: 0.05,
					far: 1000,
				}}
			>
				{/* światło nieba + słońce z cieniem: bez cieni bryły są płaskie i nie
				    widać, która ściana jest bliżej */}
				<hemisphereLight args={["#e0f2fe", "#0f172a", 1.3]} />
				<directionalLight
					position={[bounds.center.x + 12, 18, bounds.center.y + 10]}
					intensity={2.1}
					castShadow
					shadow-mapSize-width={2048}
					shadow-mapSize-height={2048}
					shadow-camera-left={-bounds.span}
					shadow-camera-right={bounds.span}
					shadow-camera-top={bounds.span}
					shadow-camera-bottom={-bounds.span}
					shadow-camera-far={80}
				/>
				<Floor level={level} />
				<Walls
					level={level}
					onPlace={place}
					onHover={(hit) => setGhost(placing && hit ? toGhost(hit.wallId, hit.point) : null)}
				/>
				<Openings level={level} />
				<Stairs3d own={stairs.own} arriving={stairs.arriving} />
				<Fixtures
					level={level}
					selectedId={selection?.id}
					style={style}
					colorBy={colorBy}
					flagged={new Set(audit.keys())}
				/>
				{ghost ? (
					<>
						<HeightGuides wall={ghost.wall} side={ghost.side} at={ghost.h} />
						<Ghost
							wall={ghost.wall}
							off={ghost.off}
							side={ghost.side}
							h={ghost.h}
							kind={mechKind}
						/>
					</>
				) : null}
				{inside ? (
					<Walkthrough level={level} rooms={rooms} obstacles={obstacles} />
				) : (
					<Orbit
						target={[bounds.center.x, level.height / 2, bounds.center.y]}
						home={[bounds.center.x + camDist, camDist * 0.7, bounds.center.y + camDist]}
					/>
				)}
			</Canvas>
			<div className="pointer-events-none absolute top-2 left-2 flex flex-col gap-1">
				<div className="pointer-events-auto max-w-md rounded border border-slate-700 bg-slate-900/90 px-2 py-1.5 text-slate-300 text-xs leading-snug">
					<div className="mb-1 font-semibold">
						{inside ? (
							<>Klik przejmuje mysz, Esc oddaje. Chodzenie: WSAD, szybciej: Shift.</>
						) : placing ? (
							<>Klik w ścianę stawia: {MECHANISM_LABELS[mechKind]}</>
						) : (
							<>Klik zaznacza. Żeby stawiać osprzęt, włącz narzędzie „Puszka".</>
						)}
					</div>
					<label className={`flex items-center gap-1 ${placing ? "" : "opacity-50"}`}>
						<input
							type="checkbox"
							checked={snapHeight}
							disabled={!placing}
							onChange={(e) => setSnapHeight(e.target.checked)}
						/>
						<span>
							wysokość standardowa
							{snapHeight && heights[mechKind as keyof typeof heights] !== undefined
								? ` (${heights[mechKind as keyof typeof heights].toFixed(2)} m)`
								: " — inaczej z miejsca kliknięcia"}
						</span>
					</label>
					<div className="mt-2 flex items-center gap-1">
						<span className="mr-1 text-slate-400">Osprzęt:</span>
						{(
							[
								["normative", "symbole normowe"],
								["dot", "punkty"],
							] as const
						).map(([id, label]) => (
							<button
								key={id}
								type="button"
								className={`rounded px-1.5 py-0.5 ${
									style === id ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"
								}`}
								onClick={() => setStyle(id)}
							>
								{label}
							</button>
						))}
					</div>
					<div className="mt-1 flex items-center gap-1">
						<span className="mr-1 text-slate-400">Widok:</span>
						{(
							[
								[false, "z zewnątrz"],
								[true, "z wnętrza"],
							] as const
						).map(([id, label]) => (
							<button
								key={label}
								type="button"
								className={`rounded px-1.5 py-0.5 ${
									inside === id ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"
								}`}
								onClick={() => setInside(id)}
							>
								{label}
							</button>
						))}
					</div>
					<div className="mt-1 flex items-center gap-1">
						<span className="mr-1 text-slate-400">Kolor:</span>
						{(
							[
								["kind", "rodzaj"],
								["circuit", "obwód"],
							] as const
						).map(([id, label]) => (
							<button
								key={id}
								type="button"
								className={`rounded px-1.5 py-0.5 ${
									colorBy === id ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"
								}`}
								onClick={() => setColorBy(id)}
							>
								{label}
							</button>
						))}
					</div>
					<label className="mt-1 flex items-center gap-1">
						<input
							type="checkbox"
							checked={showAudit}
							onChange={(e) => setShowAudit(e.target.checked)}
						/>
						<span>
							uwagi audytu w scenie
							{audit.size ? ` (${audit.size})` : " — brak na tej kondygnacji"}
						</span>
					</label>
					{selection?.id && audit.get(selection.id)?.length ? (
						<ul className="mt-1 list-disc pl-4 text-red-300">
							{audit.get(selection.id)?.map((m) => (
								<li key={m}>{m}</li>
							))}
						</ul>
					) : null}
					<div className="mt-1 text-slate-500">
						Symbole są te same co na rzucie (PN-EN 60617-11) — przestrzennego odpowiednika ta norma
						nie ma, więc go nie wymyślamy.{" "}
						{inside
							? "Chodzenie omija ściany; przez drzwi i przejścia da się przejść, przez okno nie."
							: "Obrót: przeciągnięcie, przybliżenie: kółko."}
					</div>
				</div>
			</div>
		</div>
	);
}
