import {
	ArrowUpDown,
	Bath,
	Boxes,
	Copy,
	DoorOpen,
	Eye,
	EyeOff,
	FileUp,
	Footprints,
	Image as ImageIcon,
	Layers,
	Lightbulb,
	type LucideIcon,
	Maximize2,
	MousePointer2,
	Move,
	PanelTop,
	Plus,
	Power,
	Printer,
	Redo2,
	Ruler,
	Sheet,
	Square,
	Trash2,
	TriangleAlert,
	Undo2,
} from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { MECHANISM_LABELS } from "@/core/boxes";
import { createDemoProject } from "@/core/demo";
import { importLegacy } from "@/core/legacy-import";
import type { Underlay } from "@/core/model";
import { MechanismKind } from "@/core/model";
import { levelBelow, parseProject } from "@/core/project";
import { AuditButton } from "./app/AuditPanel";
import { Canvas } from "./app/Canvas";
import { CircuitsPanel } from "./app/CircuitsPanel";
import { downloadBoardCsv, downloadCsv, downloadDxf, downloadPng, printLevel } from "./app/export";
import { HelpButton } from "./app/HelpPanel";
import { Inspector } from "./app/Inspector";
import { Notices } from "./app/Notices";
import { loadAutosave, readSnapshots, type Snapshot, startAutosave } from "./app/persistence";
import { type Tool, useStore } from "./app/store";
import { importDxf, importImage, importPdf, orphanBlobKeys, purgeBlobKeys } from "./app/underlays";

/**
 * three.js waży kilkaset kB — dokładnie ten sam powód, dla którego `pdfjs-dist`
 * jest importowany dynamicznie: kto nie otworzy widoku 3D, nie płaci za niego
 * transferem. Widok nie jest ścieżką krytyczną, więc chwila ładowania po
 * pierwszym kliknięciu jest w porządku.
 */
const Scene3d = lazy(() => import("./app/Scene3d").then((m) => ({ default: m.Scene3d })));

const btn =
	"flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-700 disabled:opacity-40";

const TOOLS: { id: Tool; label: string; Icon: LucideIcon }[] = [
	{ id: "select", label: "Wybór", Icon: MousePointer2 },
	{ id: "wall", label: "Ściana", Icon: Layers },
	{ id: "door", label: "Drzwi", Icon: DoorOpen },
	{ id: "window", label: "Okno", Icon: Square },
	{ id: "passage", label: "Przejście", Icon: Move },
	{ id: "box", label: "Puszka", Icon: Power },
	{ id: "luminaire", label: "Oprawa", Icon: Lightbulb },
	{ id: "board", label: "Rozdzielnica", Icon: PanelTop },
	{ id: "riser", label: "Pion", Icon: ArrowUpDown },
	{ id: "wet", label: "Wanna", Icon: Bath },
	{ id: "stair", label: "Schody", Icon: Footprints },
	{ id: "measure", label: "Miarka", Icon: Ruler },
	{ id: "calib", label: "Kalibracja", Icon: Ruler },
];

function LevelRow({ levelId }: { levelId: string }) {
	const level = useStore((s) => s.doc.levels.find((l) => l.id === levelId));
	const active = useStore((s) => s.levelId === levelId);
	const { setLevel, renameLevel, setLevelElevation, removeLevel } = useStore.getState();
	if (!level) return null;
	return (
		<div
			className={`rounded border px-2 py-1.5 ${active ? "border-sky-500 bg-slate-800" : "border-transparent"}`}
		>
			<div className="flex items-center gap-1">
				<button
					type="button"
					className="flex-1 text-left text-sm"
					onClick={() => setLevel(levelId)}
				>
					{level.name}
				</button>
				<button
					type="button"
					title="Usuń kondygnację"
					className="text-slate-500 hover:text-red-400"
					onClick={() => removeLevel(levelId)}
				>
					<Trash2 size={14} />
				</button>
			</div>
			{/* Pola zatwierdzają się na blur, nie na każdy znak: inaczej jedna zmiana
			    nazwy zjada połowę historii undo, a wpisanie "-" w rzędnej daje NaN. */}
			{active && (
				<div className="mt-1.5 flex gap-1">
					<input
						type="text"
						aria-label="Nazwa kondygnacji"
						className="w-full rounded bg-slate-900 px-1.5 py-1 text-xs"
						defaultValue={level.name}
						key={`name-${levelId}-${level.name}`}
						onBlur={(e) => renameLevel(levelId, e.target.value.trim() || level.name)}
					/>
					<input
						type="number"
						aria-label="Rzędna [m]"
						step="0.05"
						className="w-20 rounded bg-slate-900 px-1.5 py-1 text-xs"
						defaultValue={level.elevation}
						key={`elev-${levelId}-${level.elevation}`}
						onBlur={(e) => {
							const v = Number(e.target.value);
							if (Number.isFinite(v)) setLevelElevation(levelId, v);
							else e.target.value = String(level.elevation);
						}}
					/>
				</div>
			)}
		</div>
	);
}

const commitOpacity = (underlayId: string, value: string) => {
	const opacity = Number(value);
	if (Number.isFinite(opacity)) useStore.getState().updateUnderlay(underlayId, { opacity });
};

/**
 * Automaty porządkujące. Każdy mówi, ile rzeczy ruszył — cisza po kliknięciu
 * znaczyłaby „nie wiadomo, czy zadziałało".
 */
function TidyPanel() {
	const { tidySwitchHeights, tidyFrameHeights, tidyFrameCircuits, renumberCircuits } =
		useStore.getState();
	const [note, setNote] = useState("");
	const run = (label: string, fn: () => number) => () => {
		const n = fn();
		setNote(n ? `${label}: ${n} zmian` : `${label}: nic do poprawienia`);
	};
	const action = "text-left text-slate-300 text-xs hover:text-sky-400";
	return (
		<div className="rounded border border-slate-700 px-2 py-1.5">
			<div className="mb-1 text-slate-400 text-xs uppercase tracking-wide">Porządki</div>
			<div className="flex flex-col gap-0.5">
				<button
					type="button"
					className={action}
					title="Ustawia wszystkie łączniki na standardową wysokość projektu"
					onClick={run("Wysokości łączników", tidySwitchHeights)}
				>
					Wyrównaj wysokości łączników
				</button>
				<button
					type="button"
					className={action}
					title="Puszki obok siebie dostają wspólną wysokość — jedna ramka, jedna linia"
					onClick={run("Ramki", tidyFrameHeights)}
				>
					Wyrównaj puszki w ramkach
				</button>
				<button
					type="button"
					className={action}
					title="Mechanizm bez obwodu przejmuje obwód sąsiada tego samego rodzaju"
					onClick={run("Obwody w ramkach", tidyFrameCircuits)}
				>
					Uzupełnij obwody w ramkach
				</button>
				<button
					type="button"
					className={action}
					title="Numeruje obwody od 1 w kolejności listy — porządek na wydruku"
					onClick={run("Numeracja obwodów", () => {
						renumberCircuits();
						return useStore.getState().doc.circuits.length;
					})}
				>
					Ponumeruj obwody
				</button>
			</div>
			{note && <p className="mt-1 text-[10px] text-slate-500">{note}</p>}
		</div>
	);
}

/** Metryka dokumentu — to, co na wydruku odróżnia projekt od szkicu. */
function DocInfoPanel() {
	const info = useStore((s) => s.doc.docInfo);
	const { setDocInfo } = useStore.getState();
	const field = (key: keyof typeof info, label: string, placeholder = "") => (
		<label key={key} className="flex flex-col gap-0.5 text-[10px] text-slate-400 uppercase">
			{label}
			<input
				type={key === "simultaneity" ? "number" : "text"}
				step={key === "simultaneity" ? "0.05" : undefined}
				min={key === "simultaneity" ? "0.1" : undefined}
				aria-label={label}
				placeholder={placeholder}
				className="rounded bg-slate-900 px-1.5 py-1 text-slate-200 text-xs normal-case"
				defaultValue={String(info[key] ?? "")}
				key={`di-${key}-${String(info[key])}`}
				onBlur={(e) => {
					if (key === "simultaneity") {
						const v = Number(e.target.value);
						if (Number.isFinite(v) && v > 0) setDocInfo({ simultaneity: v });
						else e.target.value = String(info.simultaneity);
						return;
					}
					setDocInfo({ [key]: e.target.value.trim() });
				}}
			/>
		</label>
	);
	return (
		<details className="rounded border border-slate-700 px-2 py-1.5">
			<summary className="cursor-pointer text-slate-400 text-xs uppercase tracking-wide">
				Metryka projektu
			</summary>
			<div className="mt-1.5 flex flex-col gap-1.5">
				{field("object", "Obiekt", "dom jednorodzinny")}
				{field("address", "Adres")}
				{field("investor", "Inwestor")}
				{field("contractor", "Wykonawca")}
				{field("wlz", "WLZ", "YKY 5×10")}
				{field("mainProtection", "Zab. przedlicznikowe", "C25/3")}
				{field("simultaneity", "Wsp. jednoczesności")}
				<p className="text-[10px] text-slate-500 leading-snug">
					Moc obliczeniowa = suma mocy obwodów × współczynnik jednoczesności. Współczynnik dobiera
					projektant — aplikacja nie zgaduje (domyślnie 1, czyli bez redukcji).
				</p>
			</div>
		</details>
	);
}

function UnderlayPanel() {
	const underlays = useStore((s) => s.doc.levels.find((l) => l.id === s.levelId)?.underlays ?? []);
	const missing = useStore((s) => s.missingUnderlays);
	const input = useRef<HTMLInputElement>(null);
	const imageInput = useRef<HTMLInputElement>(null);
	const pdfInput = useRef<HTMLInputElement>(null);
	const [pdfPage, setPdfPage] = useState(1);
	// Rzut A0 ze 100 tys. kresek renderuje się ~3 s (zmierzone, BRIEF §6a P5).
	// Wątek główny nie zamarza, ale bez tego nic nie widać i użytkownik klika drugi raz.
	const [busy, setBusy] = useState(false);
	// Usunięty podkład zostawia dane w IndexedDB (cofnięcie ma go przywrócić),
	// więc po sesjach zbierają się megabajty bez właściciela. Sprzątanie jest
	// świadomym kliknięciem: klucz nieużywany TUTAJ może należeć do innego
	// projektu w tej przeglądarce.
	const doc = useStore((s) => s.doc);
	const [orphans, setOrphans] = useState<string[]>([]);
	useEffect(() => {
		let alive = true;
		orphanBlobKeys(doc).then((k) => alive && setOrphans(k));
		return () => {
			alive = false;
		};
	}, [doc]);

	const addDxf = async (file: File) => {
		setBusy(true);
		try {
			const { underlay, notice, labels } = await importDxf(file);
			useStore.getState().addUnderlay(underlay, labels);
			// jeden `notify` na import — drugi nadpisałby pierwszy (patrz `addRaster`)
			const said = [notice];
			// bez nazw pomieszczeń audyt nie rozpozna łazienki ani pomieszczenia
			// zewnętrznego, więc przeniesienie opisów z rysunku jest zmianą reguł,
			// nie kosmetyką — i ma być widoczne
			if (labels.length)
				said.push(
					`Przeniesiono ${labels.length} opisów z rysunku jako etykiety pomieszczeń. Sprawdź je: nazwa decyduje o regułach stref wilgotnych i pomieszczeń zewnętrznych.`,
				);
			const text = said.filter(Boolean).join(" ");
			if (text) useStore.getState().notify(text);
		} catch (err) {
			useStore.getState().notify(`Nie udało się wczytać podkładu: ${(err as Error).message}`);
		} finally {
			setBusy(false);
		}
	};

	const addRaster = async (make: (file: File) => Promise<unknown>, file: File) => {
		setBusy(true);
		try {
			const result = await make(file);
			// importPdf zwraca { underlay, autoCmPerPt, page, pageCount } — obraz sam Underlay
			const entry =
				result && typeof result === "object" && "underlay" in result
					? (result as {
							underlay: Underlay;
							autoCmPerPt: number | null;
							page?: number;
							pageCount?: number;
						})
					: { underlay: result as Underlay, autoCmPerPt: null };
			useStore.getState().addUnderlay(entry.underlay);
			useStore.getState().setTool(entry.autoCmPerPt ? "select" : "calib");
			// `notify` trzyma JEDEN komunikat — dwa wywołania z rzędu i użytkownik
			// widzi tylko drugie. Stąd składanie w jedną wiadomość, nie kolejka:
			// kolejka komunikatów po imporcie to okno dialogowe w przebraniu.
			const said: string[] = [];
			if (entry.pageCount !== undefined && entry.pageCount > 1)
				said.push(
					`Wczytano stronę ${entry.page} z ${entry.pageCount} — w dokumentacji projektowej rzut rzadko jest na pierwszej. Inną wczytasz wpisując numer w polu „s." obok przycisku PDF.`,
				);
			if (entry.autoCmPerPt)
				said.push(
					`Skala odczytana automatycznie z wymiarów rysunku (${entry.autoCmPerPt.toFixed(2)} cm/pt). Przesuń podkład Alt+przeciągnięciem; drobną korektę zrobisz narzędziem Kalibracja.`,
				);
			// Cisza po nieudanej kalibracji zostawiała użytkownika z przełączonym
			// narzędziem i bez powodu — a na rzucie branżowym kalibracja nie ma na
			// czym pracować, bo wymiarowanie jest na rzucie architektonicznym.
			else if (entry.pageCount !== undefined)
				said.push(
					"Nie udało się odczytać skali z podpisów wymiarowych — rysunki instalacyjne zwykle ich nie mają. Włączone narzędzie Kalibracja: kliknij dwa punkty o znanej odległości.",
				);
			if (said.length) useStore.getState().notify(said.join(" "));
		} catch (err) {
			useStore.getState().notify(`Nie udało się wczytać podkładu: ${(err as Error).message}`);
		} finally {
			setBusy(false);
		}
	};

	return (
		<div>
			<div className="mb-1 text-slate-400 text-xs uppercase tracking-wide">Podkład</div>
			<div className="flex flex-wrap gap-1">
				<button
					type="button"
					className={`${btn} flex-1`}
					disabled={busy}
					onClick={() => input.current?.click()}
				>
					<FileUp size={14} /> DXF
				</button>
				<button
					type="button"
					className={`${btn} flex-1`}
					disabled={busy}
					onClick={() => imageInput.current?.click()}
				>
					<ImageIcon size={14} /> Obraz
				</button>
				<button
					type="button"
					className={`${btn} flex-1`}
					disabled={busy}
					onClick={() => pdfInput.current?.click()}
				>
					<Square size={14} /> PDF
				</button>
				{/* Numer strony PRZED wyborem pliku: w publicznej dokumentacji z BIP-ów
				    rzuty leżały na stronach 3, 5, 31, 35 i 37, nigdy na pierwszej. */}
				<label className="flex items-center gap-1 text-slate-400 text-xs">
					<span>s.</span>
					<input
						type="number"
						min="1"
						step="1"
						aria-label="Strona PDF do wczytania"
						title="Numer strony PDF z rzutem — w dokumentacji projektowej pierwsza strona to zwykle strona tytułowa"
						className="w-12 rounded bg-slate-900 px-1 py-0.5 text-xs"
						value={pdfPage}
						onChange={(e) => setPdfPage(Math.max(1, Number(e.target.value) || 1))}
					/>
				</label>
			</div>
			{busy && <div className="mt-1 text-slate-400 text-xs">Wczytywanie podkładu…</div>}
			<input
				ref={input}
				type="file"
				accept=".dxf"
				className="hidden"
				onChange={(e) => {
					const file = e.target.files?.[0];
					e.target.value = "";
					if (file) addDxf(file);
				}}
			/>
			<input
				ref={imageInput}
				type="file"
				accept=".png,.jpg,.jpeg,.webp"
				className="hidden"
				onChange={(e) => {
					const file = e.target.files?.[0];
					e.target.value = "";
					if (file) addRaster(importImage, file);
				}}
			/>
			<input
				ref={pdfInput}
				type="file"
				accept=".pdf"
				className="hidden"
				onChange={(e) => {
					const file = e.target.files?.[0];
					e.target.value = "";
					if (file) addRaster((f) => importPdf(f, pdfPage), file);
				}}
			/>
			{underlays.map((u) => (
				<div key={u.id} className="mt-1 rounded border border-slate-700 px-2 py-1.5">
					<div className="flex items-center gap-1">
						<button
							type="button"
							title={u.visible ? "Ukryj podkład" : "Pokaż podkład"}
							className="text-slate-400 hover:text-sky-400"
							onClick={() => useStore.getState().updateUnderlay(u.id, { visible: !u.visible })}
						>
							{u.visible ? <Eye size={14} /> : <EyeOff size={14} />}
						</button>
						<span className="flex-1 truncate text-xs" title={u.name}>
							{u.name || "podkład"}
						</span>
						<button
							type="button"
							title="Usuń podkład"
							className="text-slate-500 hover:text-red-400"
							onClick={() => useStore.getState().removeUnderlay(u.id)}
						>
							<Trash2 size={14} />
						</button>
					</div>
					{/* Suwak niekontrolowany, zatwierdzany po puszczeniu myszy albo po wyjściu
					    z pola: `onChange` leci na każdą klatkę ciągnięcia i jedno przesunięcie
					    zjadłoby całą historię cofania. Klucz resynchronizuje suwak po undo —
					    dlatego zatwierdzenie z klawiatury idzie przez `blur`, a nie przez
					    `keyup`: przemontowanie w trakcie strzałek gubiłoby fokus. */}
					{/* Rysunek podkładu nigdy nie wchodzi do pliku projektu — po przeniesieniu
					    .elplan.json na inny komputer zostaje sam wpis. Bez tej informacji
					    podkład po prostu się nie rysuje i wygląda to na błąd aplikacji. */}
					{missing.includes(u.blobKey) && (
						<p className="mt-1 flex gap-1 text-amber-400 text-xs leading-snug">
							<TriangleAlert size={14} className="mt-px shrink-0" />
							<span>Brak danych rysunku na tym komputerze — wgraj plik podkładu ponownie.</span>
						</p>
					)}
					<input
						type="range"
						aria-label="Krycie podkładu"
						className="mt-1 w-full accent-sky-500"
						min={0.05}
						max={1}
						step={0.05}
						key={`${u.id}-${u.opacity}`}
						defaultValue={u.opacity}
						onPointerUp={(e) => commitOpacity(u.id, e.currentTarget.value)}
						onBlur={(e) => commitOpacity(u.id, e.target.value)}
					/>
				</div>
			))}
			{orphans.length > 0 && (
				<button
					type="button"
					className={`${btn} mt-1 w-full`}
					title="Kasuje z IndexedDB rysunki, do których nie odwołuje się ten dokument. Nieodwracalne — jeśli masz tu drugi projekt, otwórz go najpierw."
					onClick={async () => {
						await purgeBlobKeys(orphans);
						useStore.getState().notify(`Usunięto ${orphans.length} nieużywanych podkładów.`);
						setOrphans([]);
					}}
				>
					<Trash2 size={14} /> Sprzątnij nieużywane podkłady ({orphans.length})
				</button>
			)}
		</div>
	);
}

/**
 * Autozapis + lista kopii. Bez tego zamknięcie karty kasuje pracę: „Zapisz"
 * pobiera plik dopiero na żądanie, a nikt nie klika go co minutę.
 */
function AutosavePanel() {
	const [savedAt, setSavedAt] = useState<string | null>(null);
	const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
	const [restoring, setRestoring] = useState(false);

	// Najpierw wczytujemy ostatni stan, DOPIERO POTEM podpinamy zapis. Odwrotna
	// kolejność zapisywała odtworzony dokument z powrotem i każde przeładowanie
	// karty wypychało z historii jedną prawdziwą kopię.
	const [ready, setReady] = useState(false);
	useEffect(() => {
		let cancelled = false;
		loadAutosave()
			.then((entry) => {
				if (cancelled) return;
				if (entry) {
					useStore.getState().load(entry.doc);
					setSavedAt(entry.savedAt);
				}
			})
			.finally(() => {
				if (!cancelled) setReady(true);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (!ready) return;
		return startAutosave(
			(listener) => useStore.subscribe((s, prev) => s.doc !== prev.doc && listener(s.doc)),
			{ onError: (err) => console.error("Autozapis nie zadziałał:", err) },
		);
	}, [ready]);

	// znacznik czasu odświeżamy leniwie: to informacja dla człowieka, nie stan
	useEffect(() => {
		const t = setInterval(() => {
			loadAutosave().then((e) => e && setSavedAt(e.savedAt));
		}, 5000);
		return () => clearInterval(t);
	}, []);

	const openHistory = async () => {
		setSnapshots(await readSnapshots());
		setRestoring(true);
	};

	return (
		<div className="rounded border border-slate-700 px-2 py-1.5 text-xs">
			<div className="flex items-center justify-between">
				<span className="text-slate-400">
					{savedAt
						? `Zapisano w przeglądarce ${new Date(savedAt).toLocaleTimeString("pl-PL")}`
						: "Autozapis czeka na pierwszą zmianę"}
				</span>
				<button type="button" className="text-slate-400 hover:text-sky-400" onClick={openHistory}>
					Kopie
				</button>
			</div>
			{restoring && (
				<div className="mt-1 flex flex-col gap-1">
					{snapshots.length === 0 && <span className="text-slate-500">Brak kopii.</span>}
					{snapshots.map((snap) => (
						<button
							key={snap.savedAt}
							type="button"
							className="text-left text-slate-300 hover:text-sky-400"
							onClick={() => {
								try {
									useStore.getState().load(parseProject(snap.doc));
									setRestoring(false);
								} catch (err) {
									useStore
										.getState()
										.notify(`Nie udało się przywrócić kopii: ${(err as Error).message}`);
								}
							}}
						>
							{new Date(snap.savedAt).toLocaleString("pl-PL")}
						</button>
					))}
					<button
						type="button"
						className="text-left text-slate-500 hover:text-slate-300"
						onClick={() => setRestoring(false)}
					>
						zamknij
					</button>
				</div>
			)}
		</div>
	);
}

export default function App() {
	const doc = useStore((s) => s.doc);
	const tool = useStore((s) => s.tool);
	const mechKind = useStore((s) => s.mechKind);
	const levelId = useStore((s) => s.levelId);
	const showRoutes = useStore((s) => s.showRoutes);
	const canUndo = useStore((s) => s.past.length > 0);
	const canRedo = useStore((s) => s.future.length > 0);
	const hasLevelBelow = levelBelow(doc, levelId) !== undefined;
	// Rzut 2D rysuje geometrię (precyzja, wpisywane długości), 3D stawia osprzęt
	// (widać wysokości). Jeden model, dwa widoki — patrz `core/model3d.ts`.
	const [view3d, setView3d] = useState(false);
	const current3d = doc.levels.find((l) => l.id === levelId) ?? doc.levels[0];
	const fileInput = useRef<HTMLInputElement>(null);

	const save = () => {
		const url = URL.createObjectURL(
			new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }),
		);
		const a = document.createElement("a");
		a.href = url;
		a.download = `${doc.meta.name}.elplan.json`;
		a.click();
		// zwolnienie w tym samym takcie ubija pobieranie w Firefoksie i Safari
		setTimeout(() => URL.revokeObjectURL(url), 0);
	};

	const open = async (file: File) => {
		try {
			useStore.getState().load(parseProject(JSON.parse(await file.text())));
		} catch (err) {
			useStore.getState().notify(`Nie udało się wczytać pliku: ${(err as Error).message}`);
		}
	};

	const openLegacy = async (file: File) => {
		try {
			const report = importLegacy(JSON.parse(await file.text()));
			useStore.getState().load(report.project);
			const boxes = report.project.levels[0].boxes.length;
			useStore
				.getState()
				.notify(
					`Zaimportowano: ${report.mechanisms} mechanizmów w ${boxes} puszkach, ${report.lamps} lamp, ${report.groups} grup, ${report.circuits} obwodów.` +
						(Object.keys(report.skipped).length
							? ` Pominięto: ${JSON.stringify(report.skipped)}.`
							: ""),
				);
		} catch (err) {
			useStore.getState().notify(`Import z poprzednika nie powiódł się: ${(err as Error).message}`);
		}
	};

	const legacyInput = useRef<HTMLInputElement>(null);

	const walls = doc.levels.find((l) => l.id === levelId)?.walls.length ?? 0;

	return (
		<div className="flex h-full">
			<aside className="flex w-60 flex-col gap-3 overflow-y-auto border-slate-700 border-r bg-slate-900 p-3">
				<h1 className="font-semibold text-sm tracking-wide">Electric Planner</h1>
				<div className="flex items-center gap-1">
					<AuditButton />
					<HelpButton />
				</div>

				{/* Rzut rysuje geometrię, 3D stawia osprzęt — dwa widoki jednego modelu */}
				<div className="grid grid-cols-2 gap-1">
					{([false, true] as const).map((is3d) => (
						<button
							key={String(is3d)}
							type="button"
							className={`${btn} ${view3d === is3d ? "bg-slate-700" : ""}`}
							title={
								is3d
									? "Widok 3D — klik w ścianę stawia osprzęt na wysokości montażu"
									: "Rzut 2D — rysowanie ścian, otworów i wymiarowanie"
							}
							onClick={() => setView3d(is3d)}
						>
							{is3d ? <Boxes size={14} /> : <Square size={14} />} {is3d ? "Widok 3D" : "Rzut 2D"}
						</button>
					))}
				</div>

				<div className="grid grid-cols-2 gap-1">
					{TOOLS.map(({ id, label, Icon }) => (
						<button
							key={id}
							type="button"
							className={`${btn} ${tool === id ? "bg-slate-700" : ""}`}
							onClick={() => useStore.getState().setTool(id)}
						>
							<Icon size={14} /> {label}
						</button>
					))}
				</div>

				{/* Rodzaj mechanizmu wybiera się przed postawieniem puszki; zmienić można
				    i tak w inspektorze, więc to skrót, nie jedyna droga. */}
				{tool === "box" && (
					<select
						aria-label="Rodzaj mechanizmu"
						className="rounded bg-slate-900 px-1.5 py-1 text-xs"
						value={mechKind}
						onChange={(e) => useStore.getState().setMechKind(e.target.value as MechanismKind)}
					>
						{MechanismKind.options.map((k) => (
							<option key={k} value={k}>
								{MECHANISM_LABELS[k]}
							</option>
						))}
					</select>
				)}

				<Inspector />

				<div className="flex flex-wrap gap-1">
					<button
						type="button"
						className={btn}
						disabled={!canUndo}
						onClick={() => useStore.getState().undo()}
					>
						<Undo2 size={14} /> Cofnij
					</button>
					<button
						type="button"
						className={btn}
						disabled={!canRedo}
						onClick={() => useStore.getState().redo()}
					>
						<Redo2 size={14} /> Ponów
					</button>
				</div>

				<div>
					<div className="mb-1 flex items-center justify-between">
						<span className="text-slate-400 text-xs uppercase tracking-wide">Kondygnacje</span>
						<button
							type="button"
							title="Dodaj kondygnację"
							onClick={() => useStore.getState().addLevel()}
						>
							<Plus size={14} />
						</button>
					</div>
					<div className="flex flex-col gap-1">
						{[...doc.levels]
							.sort((a, b) => b.elevation - a.elevation)
							.map((l) => (
								<LevelRow key={l.id} levelId={l.id} />
							))}
					</div>
					{/* Na najniższej kondygnacji nie ma czego kopiować — przycisk klikał się
					    i nie robił nic, bez słowa wyjaśnienia. */}
					<button
						type="button"
						className={`${btn} mt-1 w-full`}
						disabled={!hasLevelBelow}
						title={
							hasLevelBelow
								? "Wkleja ściany z kondygnacji niżej"
								: "To najniższa kondygnacja — nie ma z czego kopiować"
						}
						onClick={() => useStore.getState().copyWallsFromBelow()}
					>
						<Copy size={14} /> Kopiuj ściany z dołu
					</button>
				</div>

				<CircuitsPanel />

				<AutosavePanel />

				<TidyPanel />

				<DocInfoPanel />

				<UnderlayPanel />

				<div className="flex flex-wrap gap-1">
					<button
						type="button"
						className={btn}
						title="Dopasuj widok do rzutu"
						onClick={() => useStore.getState().requestFit()}
					>
						<Maximize2 size={14} /> Dopasuj
					</button>
				</div>

				<div className="flex flex-wrap gap-1">
					<button type="button" className={btn} onClick={save}>
						Zapisz
					</button>
					<button type="button" className={btn} onClick={() => fileInput.current?.click()}>
						Wczytaj
					</button>
					<button
						type="button"
						className={btn}
						title="Wczytaj przykładowe mieszkanie — do obejrzenia, jak wygląda gotowy projekt"
						onClick={() => {
							const empty =
								doc.levels.every((l) => !l.walls.length && !l.boxes.length) && !doc.circuits.length;
							if (
								empty ||
								confirm("Wczytać przykład? Bieżący projekt zostanie zastąpiony (Ctrl+Z cofa).")
							)
								useStore.getState().load(createDemoProject());
						}}
					>
						Przykład
					</button>
					<input
						ref={fileInput}
						type="file"
						accept=".json"
						className="hidden"
						onChange={(e) => {
							const file = e.target.files?.[0];
							// bez czyszczenia wybranie tego samego pliku drugi raz nic nie robi
							e.target.value = "";
							if (file) open(file);
						}}
					/>
				</div>

				<div className="flex flex-wrap gap-1">
					<button type="button" className={btn} onClick={() => legacyInput.current?.click()}>
						Import z poprzednika
					</button>
					<input
						ref={legacyInput}
						type="file"
						accept=".json"
						className="hidden"
						onChange={(e) => {
							const file = e.target.files?.[0];
							e.target.value = "";
							if (file) openLegacy(file);
						}}
					/>
				</div>

				<div className="flex flex-wrap gap-1">
					<button type="button" className={btn} onClick={() => downloadCsv(doc)}>
						<Sheet size={14} /> Zestawienie CSV
					</button>
					<button
						type="button"
						className={btn}
						title="Tabela obwodów z mocami, fazami i ΔU"
						onClick={() => downloadBoardCsv(doc)}
					>
						<Sheet size={14} /> Rozdzielnica CSV
					</button>
					<button
						type="button"
						className={btn}
						disabled={view3d}
						title={
							view3d
								? "Wróć do widoku 2D — PNG powstaje ze zrzutu rzutu, nie sceny 3D"
								: "Rzut bieżącej kondygnacji jako PNG"
						}
						onClick={() => {
							const canvas = document.querySelector("canvas");
							const current = doc.levels.find((l) => l.id === levelId);
							if (canvas && current) downloadPng(doc, current, canvas);
						}}
					>
						<ImageIcon size={14} /> PNG rzutu
					</button>
					<button
						type="button"
						className={btn}
						title="Rzut bieżącej kondygnacji jako DXF (ściany, otwory, osprzęt, opisy)"
						onClick={() => {
							const current = doc.levels.find((l) => l.id === levelId);
							if (current) downloadDxf(doc, current);
						}}
					>
						<FileUp size={14} /> DXF rzutu
					</button>
					<button
						type="button"
						className={btn}
						disabled={view3d}
						title={
							view3d
								? "Wróć do widoku 2D — drukujemy rzut, nie scenę 3D"
								: "Rzut kondygnacji, pomieszczenia i tabela obwodów w nowym oknie"
						}
						onClick={() => {
							const current = doc.levels.find((l) => l.id === levelId);
							// trasy na papier idą wtedy, kiedy są na ekranie — wydruk ma
							// pokazywać to, co użytkownik widzi, a nie własny zestaw warstw
							if (current) printLevel(doc, current, showRoutes);
						}}
					>
						<Printer size={14} /> Drukuj kondygnację
					</button>
				</div>

				<div className="mt-auto text-slate-500 text-xs leading-snug">
					<p className="mb-2">
						Ściany na kondygnacji: {walls}. Skróty: <kbd>V</kbd> wybór, <kbd>W</kbd> ściana,{" "}
						<kbd>D</kbd> drzwi, <kbd>O</kbd> okno, <kbd>P</kbd> przejście, <kbd>B</kbd> puszka,{" "}
						<kbd>L</kbd> oprawa, <kbd>Del</kbd> usuń, <kbd>Esc</kbd> przerwij. Symbole osprzętu wg
						PN-EN 60617-11 (źródła: docs/NORMY.md).
					</p>
					<p>
						Narzędzie pomocnicze. <strong>Nie zastępuje projektu branżowego</strong> ani
						uprawnionego elektryka.
					</p>
				</div>
			</aside>

			{/* `relative`: komunikaty i pytania leżą nad płótnem */}
			<main className="relative flex-1">
				{view3d ? (
					<Suspense
						fallback={
							<div className="flex h-full items-center justify-center text-slate-400 text-sm">
								Wczytywanie widoku 3D…
							</div>
						}
					>
						<Scene3d level={current3d} />
					</Suspense>
				) : (
					<Canvas />
				)}
				<Notices />
			</main>
		</div>
	);
}
