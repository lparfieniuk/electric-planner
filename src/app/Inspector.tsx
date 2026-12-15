/**
 * Inspektor zaznaczonego elementu. Pola zatwierdzają się na `blur`, nie na
 * każdy znak — tak jak nazwa kondygnacji i krycie podkładu: inaczej jedna
 * poprawka wymiaru zjada połowę historii cofania.
 */
import { Plus, Trash2 } from "lucide-react";
import { MECHANISM_LABELS } from "@/core/boxes";
import { wallLength } from "@/core/geometry";
import {
	type Board,
	type Box,
	type Luminaire,
	type Mechanism,
	MechanismKind,
	type Opening,
	type Riser,
	STAIR_MAX_STEPS,
	type Stair,
	type Wall,
	type WetFixture,
} from "@/core/model";
import { MIN_OPENING_WIDTH, OPENING_LABELS } from "@/core/openings";
import { createMechanism, WET_FIXTURE_SIZE } from "@/core/project";
import { levelAbove, stairCaption, stairLength, stairRise } from "@/core/stairs";
import { formatMm, parseLength } from "@/core/units";
import { useCurrentLevel, useStore } from "./store";

const field = "w-full rounded bg-slate-900 px-1.5 py-1 text-xs";
const row = "flex items-center gap-1.5";
const caption = "w-20 shrink-0 text-slate-400 text-xs";

/**
 * Pole wymiaru w milimetrach — do modelu wchodzą metry, nigdy NaN.
 * `onCommit` zwraca `false`, gdy wartość jest wprawdzie liczbą, ale odrzuconą
 * (ujemna szerokość, otwór poza ścianą). Wtedy pole wraca do wartości z modelu:
 * inaczej inspektor pokazywałby −500 mm, którego w dokumencie nie ma.
 */
function MmField({
	label,
	value,
	onCommit,
}: {
	label: string;
	value: number;
	onCommit: (meters: number) => boolean;
}) {
	return (
		<label className={row}>
			<span className={caption}>{label}</span>
			<input
				type="text"
				inputMode="numeric"
				className={field}
				key={`${label}-${value}`}
				defaultValue={formatMm(value)}
				onBlur={(e) => {
					const meters = parseLength(e.target.value);
					if (meters === null || !onCommit(meters)) e.target.value = formatMm(value);
				}}
			/>
		</label>
	);
}

function WallInspector({ wall }: { wall: Wall }) {
	const { reshapeWall, removeWall } = useStore.getState();
	const length = wallLength(wall);

	return (
		<>
			<MmField
				label="Długość"
				value={length}
				onCommit={(meters) => {
					// Skracamy od końca B, kierunek zostaje — punkt A jest zwykle
					// dowiązany do narożnika, którego użytkownik nie ruszał.
					if (meters <= 0 || length === 0) return false;
					const k = meters / length;
					reshapeWall(wall.id, wall.a, {
						x: wall.a.x + (wall.b.x - wall.a.x) * k,
						y: wall.a.y + (wall.b.y - wall.a.y) * k,
					});
					return true;
				}}
			/>
			<MmField
				label="Grubość"
				value={wall.thickness}
				onCommit={(meters) => {
					if (meters <= 0) return false;
					useStore.getState().updateWall(wall.id, { thickness: meters });
					return true;
				}}
			/>
			<label className={row}>
				<span className={caption}>Nośna</span>
				<input
					type="checkbox"
					className="accent-sky-500"
					checked={wall.structural}
					onChange={(e) =>
						useStore.getState().updateWall(wall.id, { structural: e.target.checked })
					}
				/>
			</label>
			<DeleteButton label="Usuń ścianę" onClick={() => removeWall(wall.id)} />
		</>
	);
}

/**
 * Otwór edytuje się w granicach swojej ściany. Bez tego wpisane „9000" na
 * trzymetrowej ścianie zostawia otwór, który jest w pliku, ale nie robi na
 * rzucie nic: `wallSolidSpans` przytnie go do zera, a rysunek pokaże ościeżnicę
 * wiszącą za końcem ściany.
 */
function OpeningInspector({ opening, wall }: { opening: Opening; wall: Wall | undefined }) {
	const { updateOpening, removeOpening } = useStore.getState();
	const length = wall ? wallLength(wall) : Number.POSITIVE_INFINITY;

	return (
		<>
			<MmField
				label="Szerokość"
				value={opening.width}
				onCommit={(width) => {
					if (width < MIN_OPENING_WIDTH || opening.off + width > length) return false;
					updateOpening(opening.id, { width });
					return true;
				}}
			/>
			<MmField
				label="Wysokość"
				value={opening.height}
				onCommit={(height) => {
					if (height <= 0) return false;
					updateOpening(opening.id, { height });
					return true;
				}}
			/>
			<MmField
				label="Parapet"
				value={opening.sill}
				onCommit={(sill) => {
					if (sill < 0) return false;
					updateOpening(opening.id, { sill });
					return true;
				}}
			/>
			<MmField
				label="Od końca A"
				value={opening.off}
				onCommit={(off) => {
					if (off < 0 || off + opening.width > length) return false;
					updateOpening(opening.id, { off });
					return true;
				}}
			/>
			<DeleteButton label="Usuń otwór" onClick={() => removeOpening(opening.id)} />
		</>
	);
}

function MechanismRow({ box, mechanism }: { box: Box; mechanism: Mechanism }) {
	const circuits = useStore((s) => s.doc.circuits);
	const ctrlGroups = useStore((s) => s.doc.ctrlGroups);
	const patch = (change: Partial<Mechanism>) =>
		useStore.getState().updateBox(box.id, {
			mechanisms: box.mechanisms.map((m) => (m.id === mechanism.id ? { ...m, ...change } : m)),
		});

	// Grupa sterowania wiąże łącznik z oprawą — dla gniazd i LAN-u nie ma sensu.
	const usesCtrlGroup =
		mechanism.kind === "switch" || mechanism.kind === "light" || mechanism.kind === "sensor";

	return (
		<div className="mt-1 rounded border border-slate-700 px-1.5 py-1">
			<div className={row}>
				<select
					className={field}
					value={mechanism.kind}
					onChange={(e) => patch({ kind: e.target.value as Mechanism["kind"] })}
				>
					{MechanismKind.options.map((k) => (
						<option key={k} value={k}>
							{MECHANISM_LABELS[k]}
						</option>
					))}
				</select>
				<button
					type="button"
					title="Usuń mechanizm"
					className="text-slate-500 hover:text-red-400"
					onClick={() =>
						useStore.getState().updateBox(box.id, {
							mechanisms: box.mechanisms.filter((m) => m.id !== mechanism.id),
						})
					}
				>
					<Trash2 size={14} />
				</button>
			</div>
			{/* Wariant jest wolnym tekstem, dopóki nie ma listy z normy — ADR 0002. */}
			<input
				type="text"
				aria-label="Wariant"
				placeholder="wariant (schodowy, IP44…)"
				className={`${field} mt-1`}
				key={`var-${mechanism.id}-${mechanism.variant}`}
				defaultValue={mechanism.variant}
				onBlur={(e) => patch({ variant: e.target.value.trim() })}
			/>
			<input
				type="text"
				aria-label="Etykieta"
				placeholder="etykieta"
				className={`${field} mt-1`}
				key={`lab-${mechanism.id}-${mechanism.label}`}
				defaultValue={mechanism.label}
				onBlur={(e) => patch({ label: e.target.value.trim() })}
			/>
			<div className="mt-1 flex gap-1">
				<select
					aria-label="Obwód"
					title="Obwód zasilający"
					className={`${field} w-full`}
					value={mechanism.circuitId ?? ""}
					onChange={(e) => patch({ circuitId: e.target.value || null })}
				>
					<option value="">obwód: —</option>
					{circuits.map((c) => (
						<option key={c.id} value={c.id}>
							{c.name}
						</option>
					))}
				</select>
				{usesCtrlGroup && (
					<select
						aria-label="Grupa sterowania"
						title="Grupa sterowania"
						className={`${field} w-full`}
						value={mechanism.ctrlGroupId ?? ""}
						onChange={(e) => patch({ ctrlGroupId: e.target.value || null })}
					>
						<option value="">grupa: —</option>
						{ctrlGroups.map((g) => (
							<option key={g.id} value={g.id}>
								{g.name}
							</option>
						))}
					</select>
				)}
			</div>
		</div>
	);
}

function BoxInspector({ box }: { box: Box }) {
	const { updateBox, removeBox } = useStore.getState();
	return (
		<>
			<MmField
				label="Wysokość"
				value={box.h}
				onCommit={(h) => {
					if (h < 0) return false;
					updateBox(box.id, { h });
					return true;
				}}
			/>
			<div className={row}>
				<span className={caption}>Moduły</span>
				<input
					type="number"
					min={1}
					className={field}
					key={`fm-${box.id}-${box.frameModules}`}
					defaultValue={box.frameModules}
					onBlur={(e) => {
						const n = Number.parseInt(e.target.value, 10);
						if (Number.isFinite(n) && n >= 1) updateBox(box.id, { frameModules: n });
						else e.target.value = String(box.frameModules);
					}}
				/>
			</div>

			<div className="mt-1 text-slate-400 text-xs uppercase tracking-wide">Mechanizmy</div>
			{box.mechanisms.map((m) => (
				<MechanismRow key={m.id} box={box} mechanism={m} />
			))}
			<button
				type="button"
				className="mt-1 flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-700"
				onClick={() => {
					const mechanisms = [...box.mechanisms, createMechanism(useStore.getState().mechKind)];
					// Ramka nie może mieć mniej modułów niż mechanizmów w puszce —
					// `createBox` trzyma to w zgodzie, dokładanie musi też.
					updateBox(box.id, {
						mechanisms,
						frameModules: Math.max(box.frameModules, mechanisms.length),
					});
				}}
			>
				<Plus size={14} /> Dodaj mechanizm
			</button>
			<DeleteButton label="Usuń puszkę" onClick={() => removeBox(box.id)} />
		</>
	);
}

const DeleteButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
	<button
		type="button"
		className="mt-2 flex w-full items-center gap-2 rounded px-2 py-1.5 text-red-400 text-sm hover:bg-slate-700"
		onClick={onClick}
	>
		<Trash2 size={14} /> {label}
	</button>
);

const LUMINAIRE_KINDS = [
	{ id: "ceiling", label: "sufitowa" },
	{ id: "wall", label: "ścienna (kinkiet)" },
	{ id: "point", label: "punktowa" },
];

function LuminaireInspector({ luminaire }: { luminaire: Luminaire }) {
	const { updateLuminaire, removeLuminaire } = useStore.getState();
	const circuits = useStore((s) => s.doc.circuits);
	const ctrlGroups = useStore((s) => s.doc.ctrlGroups);
	return (
		<>
			<div className={row}>
				<span className={caption}>Rodzaj</span>
				<select
					className={field}
					value={luminaire.kind}
					onChange={(e) => updateLuminaire(luminaire.id, { kind: e.target.value })}
				>
					{LUMINAIRE_KINDS.map((k) => (
						<option key={k.id} value={k.id}>
							{k.label}
						</option>
					))}
				</select>
			</div>
			{/* Wysokość oprawy jest opcjonalna (null = sufit), więc MmField nie pasuje. */}
			<label className={row}>
				<span className={caption}>Wysokość</span>
				<input
					type="text"
					inputMode="numeric"
					placeholder="sufit"
					className={field}
					key={`lum-h-${luminaire.id}-${luminaire.h}`}
					defaultValue={luminaire.h === null ? "" : formatMm(luminaire.h)}
					onBlur={(e) => {
						const raw = e.target.value.trim();
						if (!raw) {
							updateLuminaire(luminaire.id, { h: null });
							return;
						}
						const meters = parseLength(raw);
						if (meters !== null) updateLuminaire(luminaire.id, { h: meters });
						else e.target.value = luminaire.h === null ? "" : formatMm(luminaire.h);
					}}
				/>
			</label>
			<input
				type="text"
				aria-label="Etykieta oprawy"
				placeholder="etykieta"
				className={field}
				key={`lum-lab-${luminaire.id}-${luminaire.label}`}
				defaultValue={luminaire.label}
				onBlur={(e) => updateLuminaire(luminaire.id, { label: e.target.value.trim() })}
			/>
			<div className={row}>
				<select
					aria-label="Obwód oprawy"
					title="Obwód zasilający"
					className={`${field} w-full`}
					value={luminaire.circuitId ?? ""}
					onChange={(e) => updateLuminaire(luminaire.id, { circuitId: e.target.value || null })}
				>
					<option value="">obwód: —</option>
					{circuits.map((c) => (
						<option key={c.id} value={c.id}>
							{c.name}
						</option>
					))}
				</select>
			</div>
			<div className={row}>
				<select
					aria-label="Grupa sterowania oprawy"
					title="Grupa sterowania — czym się to włącza"
					className={`${field} w-full`}
					value={luminaire.ctrlGroupId ?? ""}
					onChange={(e) => updateLuminaire(luminaire.id, { ctrlGroupId: e.target.value || null })}
				>
					<option value="">grupa: —</option>
					{ctrlGroups.map((g) => (
						<option key={g.id} value={g.id}>
							{g.name}
						</option>
					))}
				</select>
			</div>
			<DeleteButton label="Usuń oprawę" onClick={() => removeLuminaire(luminaire.id)} />
		</>
	);
}

function BoardInspector({ board }: { board: Board }) {
	const { updateBoard, removeBoard } = useStore.getState();
	const levelName = useStore((s) => s.doc.levels.find((l) => l.id === board.levelId)?.name ?? "—");
	return (
		<>
			<p className="text-slate-500 text-xs">Kondygnacja: {levelName}</p>
			<input
				type="text"
				aria-label="Nazwa rozdzielnicy"
				placeholder="nazwa"
				className={field}
				key={`brd-${board.id}-${board.name}`}
				defaultValue={board.name}
				onBlur={(e) => updateBoard(board.id, { name: e.target.value.trim() || board.name })}
			/>
			<DeleteButton label="Usuń rozdzielnicę" onClick={() => removeBoard(board.id)} />
		</>
	);
}

function RiserInspector({ riser }: { riser: Riser }) {
	const doc = useStore((s) => s.doc);
	const levels = doc.levels;
	const { updateRiser, removeRiser } = useStore.getState();
	const toggle = (levelId: string) => {
		const has = riser.levelIds.includes(levelId);
		updateRiser(riser.id, {
			levelIds: has
				? // pion nie może przecinać niczego, jeśli nie przebija żadnej kondygnacji
					riser.levelIds.length > 1
					? riser.levelIds.filter((x) => x !== levelId)
					: riser.levelIds
				: [...riser.levelIds, levelId],
		});
	};
	return (
		<>
			<div className={row}>
				<span className={caption}>Rodzaj</span>
				<select
					className={field}
					value={riser.kind}
					onChange={(e) => updateRiser(riser.id, { kind: e.target.value as Riser["kind"] })}
				>
					<option value="cable">przewody</option>
					<option value="wlz">WLZ</option>
					<option value="shaft">szacht instalacyjny</option>
				</select>
			</div>
			<input
				type="text"
				aria-label="Opis pionu"
				placeholder="opis"
				className={field}
				key={`rsr-${riser.id}-${riser.label}`}
				defaultValue={riser.label}
				onBlur={(e) => updateRiser(riser.id, { label: e.target.value.trim() })}
			/>
			<div className="mt-1 text-slate-400 text-xs uppercase tracking-wide">
				Przebija kondygnacje
			</div>
			{levels.map((l) => (
				<label key={l.id} className="flex items-center gap-1.5 text-xs">
					<input
						type="checkbox"
						checked={riser.levelIds.includes(l.id)}
						onChange={() => toggle(l.id)}
					/>
					{l.name}
				</label>
			))}
			<DeleteButton label="Usuń pion" onClick={() => removeRiser(riser.id)} />
		</>
	);
}

function StairInspector({ stair }: { stair: Stair }) {
	const { updateStair, removeStair } = useStore.getState();
	const doc = useStore((s) => s.doc);
	const levelId = useStore((s) => s.levelId);
	const rise = stairRise(doc, levelId, stair);
	const above = levelAbove(doc, levelId);
	const num = (key: "width" | "going" | "steps" | "rot", label: string, step: string) => (
		<div className={row} key={key}>
			<span className={caption}>{label}</span>
			<input
				type="number"
				aria-label={label}
				step={step}
				className={field}
				key={`stair-${stair.id}-${key}-${stair[key]}`}
				defaultValue={stair[key]}
				onBlur={(e) => {
					const v = Number(e.target.value);
					const max = { steps: STAIR_MAX_STEPS, going: 1, width: 5, rot: Infinity }[key];
					const ok =
						Number.isFinite(v) &&
						(key === "rot" || (v > 0 && v <= max)) &&
						(key !== "steps" || (Number.isInteger(v) && v >= 2));
					// odrzucona wartość nie może zostać w polu — wyglądałaby na zapisaną
					if (!ok) {
						e.target.value = String(stair[key]);
						return;
					}
					updateStair(stair.id, { [key]: key === "rot" ? ((v % 360) + 360) % 360 : v });
				}}
			/>
		</div>
	);
	return (
		<>
			{num("steps", "Liczba stopni", "1")}
			{num("going", "Głębokość stopnia [m]", "0.01")}
			{num("width", "Szerokość biegu [m]", "0.05")}
			{num("rot", "Kierunek wznoszenia [°]", "90")}
			<p className="text-[11px] text-slate-400 leading-snug">
				{above
					? `${stairCaption(stair, rise)} mm · bieg ${stairLength(stair).toFixed(2)} m · na „${above.name}"`
					: "Nad tą kondygnacją nie ma kolejnej — schody prowadzą donikąd."}
			</p>
			<p className="text-[11px] text-slate-500 leading-snug">
				Wysokość stopnia to różnica rzędnych przez liczbę stopni. Na kondygnacji wyżej bieg rysuje
				się sam, jako otwór w stropie.
			</p>
			<DeleteButton label="Usuń schody" onClick={() => removeStair(stair.id)} />
		</>
	);
}

function WetFixtureInspector({ fixture }: { fixture: WetFixture }) {
	const { updateWetFixture, removeWetFixture } = useStore.getState();
	const num = (key: "w" | "d" | "rot", label: string, step: string) => (
		<div className={row} key={key}>
			<span className={caption}>{label}</span>
			<input
				type="number"
				aria-label={label}
				step={step}
				className={field}
				key={`wet-${fixture.id}-${key}-${fixture[key]}`}
				defaultValue={fixture[key]}
				onBlur={(e) => {
					const v = Number(e.target.value);
					if (!Number.isFinite(v)) return;
					if (key !== "rot" && v <= 0) return;
					updateWetFixture(fixture.id, { [key]: v });
				}}
			/>
		</div>
	);
	return (
		<>
			<div className={row}>
				<span className={caption}>Rodzaj</span>
				<select
					className={field}
					value={fixture.kind}
					onChange={(e) => {
						const kind = e.target.value as WetFixture["kind"];
						updateWetFixture(fixture.id, { kind, ...WET_FIXTURE_SIZE[kind] });
					}}
				>
					<option value="bathtub">wanna</option>
					<option value="shower">brodzik</option>
				</select>
			</div>
			{num("w", "Szerokość [m]", "0.05")}
			{num("d", "Głębokość [m]", "0.05")}
			{num("rot", "Obrót [°]", "15")}
			<p className="text-[11px] text-slate-500 leading-snug">
				Wokół obrysu liczą się strefy PN-HD 60364-7-701: strefa 1 nad wyrobem, strefa 2 do 0,60 m w
				bok, obie do 2,25 m nad podłogą. Wymiary ze źródeł wtórnych (docs/NORMY.md §4).
			</p>
			<DeleteButton label="Usuń wannę/brodzik" onClick={() => removeWetFixture(fixture.id)} />
		</>
	);
}

/**
 * Edycja zbiorcza zaznaczenia z ramki. Pokazuje się zamiast inspektora, bo
 * pytanie „co zrobić z tymi dwudziestoma puszkami" jest inne niż „jaka jest
 * wysokość tej jednej".
 */
function MultiInspector() {
	const multi = useStore((s) => s.multi);
	const circuits = useStore((s) => s.doc.circuits);
	const groups = useStore((s) => s.doc.ctrlGroups);
	const { setMultiHeight, setMultiCircuit, setMultiCtrlGroup, removeMulti, setMulti } =
		useStore.getState();
	const boxes = multi.filter((m) => m.kind === "box").length;
	const lamps = multi.length - boxes;
	return (
		<div className="flex flex-col gap-1.5 rounded border border-sky-700 p-2">
			<div className="flex items-center justify-between">
				<span className="text-slate-400 text-xs uppercase tracking-wide">
					Zaznaczono {multi.length}
				</span>
				<button
					type="button"
					className="text-slate-500 text-xs hover:text-slate-300"
					onClick={() => setMulti([])}
				>
					odznacz
				</button>
			</div>
			<p className="text-[10px] text-slate-500">
				{boxes} puszek, {lamps} opraw
			</p>
			<div className={row}>
				<span className={caption}>Wysokość [m]</span>
				<input
					type="number"
					aria-label="Wspólna wysokość montażu [m]"
					step="0.05"
					min="0"
					className={field}
					placeholder="np. 1.05"
					onBlur={(e) => {
						const v = Number(e.target.value);
						if (Number.isFinite(v) && v >= 0) setMultiHeight(v);
						e.target.value = "";
					}}
				/>
			</div>
			<select
				aria-label="Wspólny obwód"
				className={field}
				defaultValue=""
				onChange={(e) => {
					setMultiCircuit(e.target.value || null);
					e.target.value = "";
				}}
			>
				<option value="">przypisz obwód…</option>
				{circuits.map((c) => (
					<option key={c.id} value={c.id}>
						{c.name}
					</option>
				))}
			</select>
			<select
				aria-label="Wspólna grupa sterowania"
				className={field}
				defaultValue=""
				onChange={(e) => {
					setMultiCtrlGroup(e.target.value || null);
					e.target.value = "";
				}}
			>
				<option value="">przypisz grupę…</option>
				{groups.map((g) => (
					<option key={g.id} value={g.id}>
						{g.name}
					</option>
				))}
			</select>
			<p className="text-[10px] text-slate-500 leading-snug">
				Obwód trafia tam, gdzie pasuje jego rodzaj: oświetleniowy do wypustów i opraw, gniazdowy do
				reszty, dedykowany do wszystkiego. Łączniki nigdy nie biorą obwodu. Grupa trafia do
				łączników i punktów świetlnych.
			</p>
			<DeleteButton label={`Usuń zaznaczone (${multi.length})`} onClick={removeMulti} />
		</div>
	);
}

export function Inspector() {
	const multi = useStore((s) => s.multi);
	const selection = useStore((s) => s.selection);
	const level = useCurrentLevel();
	const board = useStore((s) =>
		selection?.kind === "board" ? s.doc.boards.find((b) => b.id === selection.id) : undefined,
	);
	const riser = useStore((s) =>
		selection?.kind === "riser" ? s.doc.risers.find((r) => r.id === selection.id) : undefined,
	);
	if (multi.length > 0) return <MultiInspector />;
	if (!selection || !level) return null;

	const wall = selection.kind === "wall" ? level.walls.find((w) => w.id === selection.id) : null;
	const opening =
		selection.kind === "opening" ? level.openings.find((o) => o.id === selection.id) : null;
	const box = selection.kind === "box" ? level.boxes.find((b) => b.id === selection.id) : null;
	const luminaire =
		selection.kind === "luminaire" ? level.luminaires.find((x) => x.id === selection.id) : null;
	const fixture =
		selection.kind === "wet" ? level.wetFixtures.find((f) => f.id === selection.id) : null;
	const stair = selection.kind === "stair" ? level.stairs.find((x) => x.id === selection.id) : null;
	if (!wall && !opening && !box && !luminaire && !board && !riser && !fixture && !stair)
		return null;

	const title = wall
		? "Ściana"
		: opening
			? OPENING_LABELS[opening.kind]
			: box
				? "Puszka"
				: luminaire
					? "Oprawa"
					: board
						? "Rozdzielnica"
						: riser
							? "Pion"
							: stair
								? "Schody"
								: fixture?.kind === "shower"
									? "Brodzik"
									: "Wanna";
	return (
		<div className="flex flex-col gap-1.5 rounded border border-slate-700 p-2">
			<div className="text-slate-400 text-xs uppercase tracking-wide">{title}</div>
			{wall && <WallInspector wall={wall} />}
			{opening && (
				<OpeningInspector
					opening={opening}
					wall={level.walls.find((w) => w.id === opening.wallId)}
				/>
			)}
			{box && <BoxInspector box={box} />}
			{luminaire && <LuminaireInspector luminaire={luminaire} />}
			{board && <BoardInspector board={board} />}
			{riser && <RiserInspector riser={riser} />}
			{fixture && <WetFixtureInspector fixture={fixture} />}
			{stair && <StairInspector stair={stair} />}
		</div>
	);
}
