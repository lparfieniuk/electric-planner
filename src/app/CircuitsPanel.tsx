import { ChevronDown, ChevronRight, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import {
	boardTotals,
	CIRCUIT_PREFIX,
	circHints,
	circuitIssues,
	circuitLightPoints,
	circuitPoints,
	circuitSockets,
	PHASES,
	retuneCircuitKind,
	voltDrop,
} from "@/core/circuits";
import type { Circuit, Rcd } from "@/core/model";
import { cableEstimate, projectCircuitLengths, routeLevel } from "@/core/routing";
import { useCurrentLevel, useStore } from "./store";

const KIND_LABELS: Record<Circuit["kind"], string> = {
	sockets: "gniazda",
	lighting: "oświetlenie",
	dedicated: "dedykowany",
};

/** Do wyboru w edytorze: trzy fazy z rdzenia + praca 3-fazowa. */
const PHASE_OPTIONS: Circuit["phase"][] = [...PHASES, "3f"];

const HINT_CLASS = {
	err: "text-red-400",
	warn: "text-amber-400",
	info: "text-sky-400",
	ok: "text-slate-500",
} as const;

/**
 * Spadek napięcia i podpowiedzi dla jednego obwodu. Liczone dopiero po
 * rozwinięciu obwodu, bo trasowanie idzie przez wszystkie kondygnacje.
 * `worst` to droga do NAJDALSZEGO punktu, nie suma metrów — patrz
 * docs/NORMY.md §8.3.
 */
function CircuitDrop({ circuit }: { circuit: Circuit }) {
	const doc = useStore((s) => s.doc);
	const { worst, points, vd, hints } = useMemo(() => {
		const w = projectCircuitLengths(doc).get(circuit.id)?.worst ?? 0;
		const n = circuitPoints(doc, circuit.id);
		return { worst: w, points: n, vd: voltDrop(circuit, w), hints: circHints(circuit, w, n) };
	}, [doc, circuit]);

	return (
		<div className="mt-1 border-slate-700 border-t pt-1 text-[11px]">
			<div className="flex justify-between text-slate-400">
				<span>
					{points} pkt · {worst.toFixed(1)} m do najdalszego
				</span>
				{vd ? (
					<span className={vd.pct > vd.lim ? "text-amber-400" : "text-slate-300"}>
						ΔU {vd.pct.toFixed(2)}% / {vd.lim}% · {vd.I.toFixed(1)} A
					</span>
				) : (
					<span className="text-slate-500">ΔU: {circuit.kW ? "brak trasy" : "wpisz kW"}</span>
				)}
			</div>
			<ul className="mt-0.5 flex flex-col gap-0.5">
				{hints.map((h) => (
					<li key={h.text} className={`${HINT_CLASS[h.level]} leading-snug`}>
						{h.text}
					</li>
				))}
			</ul>
			<p className="mt-1 text-[10px] text-slate-500 leading-snug">
				ΔU szacunkowe: pełny prąd obwodu przyłożony na końcu najdłuższej trasy — wartość z zapasem,
				nie obliczenie do projektu. Jest warta tyle, co wpisane kW (docs/NORMY.md §8.3).
			</p>
		</div>
	);
}

/** Pola zatwierdzają się na blur — jak w LevelRow: każde naciśnięcie klawisza
 *  nie może zjadać wpisu historii undo. */
function CircuitEditor({ circuit }: { circuit: Circuit }) {
	const { updateCircuit, removeCircuit } = useStore.getState();
	const boards = useStore((s) => s.doc.boards);
	const rcds = useStore((s) => s.doc.rcds);
	const input = "w-full rounded bg-slate-900 px-1.5 py-1 text-xs";
	return (
		<div className="mt-1 flex flex-col gap-1">
			<input
				type="text"
				aria-label="Nazwa obwodu"
				className={input}
				defaultValue={circuit.name}
				key={`n-${circuit.id}-${circuit.name}`}
				onBlur={(e) => updateCircuit(circuit.id, { name: e.target.value.trim() || circuit.name })}
			/>
			<div className="flex gap-1">
				<select
					aria-label="Rodzaj obwodu"
					className={input}
					value={circuit.kind}
					// zabezpieczenie i przekrój idą za rodzajem, o ile nie były zmienione ręcznie
					onChange={(e) =>
						updateCircuit(circuit.id, retuneCircuitKind(circuit, e.target.value as Circuit["kind"]))
					}
				>
					{(Object.keys(KIND_LABELS) as Circuit["kind"][]).map((k) => (
						<option key={k} value={k}>
							{KIND_LABELS[k]}
						</option>
					))}
				</select>
				<input
					type="text"
					aria-label="Zabezpieczenie"
					title="Zabezpieczenie, np. B16"
					placeholder="B16"
					className={`${input} w-16 shrink-0`}
					defaultValue={circuit.protection}
					key={`p-${circuit.id}-${circuit.protection}`}
					onBlur={(e) =>
						updateCircuit(circuit.id, { protection: e.target.value.trim() || circuit.protection })
					}
				/>
			</div>
			<select
				aria-label="Rozdzielnica"
				className={input}
				value={circuit.boardId ?? ""}
				onChange={(e) => updateCircuit(circuit.id, { boardId: e.target.value || null })}
			>
				<option value="">rozdzielnica: —</option>
				{boards.map((b) => (
					<option key={b.id} value={b.id}>
						{b.name}
					</option>
				))}
			</select>
			<select
				aria-label="Różnicówka"
				title="Za którą różnicówką wisi obwód"
				className={input}
				value={circuit.rcdId ?? ""}
				onChange={(e) => updateCircuit(circuit.id, { rcdId: e.target.value || null })}
			>
				<option value="">bez RCD</option>
				{rcds.map((r) => (
					<option key={r.id} value={r.id}>
						{r.name} · {r.rating} mA · typ {r.type}
					</option>
				))}
			</select>
			<div className="flex items-center gap-2">
				<label className="flex items-center gap-1 text-xs">
					<input
						type="number"
						aria-label="Numer obwodu"
						min="0"
						step="1"
						className="w-12 rounded bg-slate-900 px-1 py-0.5 text-xs"
						defaultValue={circuit.nr}
						key={`nr-${circuit.id}-${circuit.nr}`}
						onBlur={(e) => {
							const v = Number.parseInt(e.target.value, 10);
							if (Number.isFinite(v) && v >= 0) updateCircuit(circuit.id, { nr: v });
						}}
					/>
					nr
				</label>
				<label className="flex items-center gap-1 text-xs">
					<input
						type="number"
						aria-label="Przekrój żyły [mm²]"
						step="0.5"
						min="1"
						className="w-14 rounded bg-slate-900 px-1 py-0.5 text-xs"
						defaultValue={circuit.cableMm2}
						key={`c-${circuit.id}-${circuit.cableMm2}`}
						onBlur={(e) => {
							const v = Number(e.target.value);
							if (Number.isFinite(v) && v > 0) updateCircuit(circuit.id, { cableMm2: v });
						}}
					/>
					mm²
				</label>
				<button
					type="button"
					title="Usuń obwód"
					className="ml-auto text-slate-500 hover:text-red-400"
					onClick={() => removeCircuit(circuit.id)}
				>
					<Trash2 size={14} />
				</button>
			</div>
			<div className="flex items-center gap-2">
				<label className="flex items-center gap-1 text-xs">
					<input
						type="number"
						aria-label="Moc szczytowa [kW]"
						step="0.05"
						min="0"
						className="w-14 rounded bg-slate-900 px-1 py-0.5 text-xs"
						defaultValue={circuit.kW}
						key={`k-${circuit.id}-${circuit.kW}`}
						onBlur={(e) => {
							const v = Number(e.target.value);
							if (Number.isFinite(v) && v >= 0) updateCircuit(circuit.id, { kW: v });
						}}
					/>
					kW
				</label>
				<select
					aria-label="Faza"
					title="Faza obwodu"
					className="rounded bg-slate-900 px-1 py-0.5 text-xs"
					value={circuit.phase}
					onChange={(e) => updateCircuit(circuit.id, { phase: e.target.value as Circuit["phase"] })}
				>
					{PHASE_OPTIONS.map((f) => (
						<option key={f} value={f}>
							{f}
						</option>
					))}
				</select>
			</div>
		</div>
	);
}

function CircuitRow({ circuitId }: { circuitId: string }) {
	const circuit = useStore((s) => s.doc.circuits.find((c) => c.id === circuitId));
	const issueCount = useStore(
		(s) => circuitIssues(s.doc).filter((i) => i.circuitId === circuitId).length,
	);
	const sockets = useStore((s) => circuitSockets(s.doc, circuitId));
	const lights = useStore((s) => circuitLightPoints(s.doc, circuitId));
	const [open, setOpen] = useState(false);
	if (!circuit) return null;
	return (
		<div className="rounded border border-slate-700 px-2 py-1.5">
			<button
				type="button"
				className="flex w-full items-center gap-1 text-left"
				onClick={() => setOpen(!open)}
			>
				{open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
				<span className={`flex-1 truncate text-xs ${issueCount ? "text-amber-400" : ""}`}>
					{circuit.nr > 0 && <span className="text-slate-500">{circuit.nr}. </span>}
					{circuit.name} · {KIND_LABELS[circuit.kind]}
				</span>
				<span className="text-slate-500 text-[10px]">
					{circuit.protection}
					{sockets > 0 && ` · ${sockets}G`}
					{lights > 0 && ` · ${lights}Ś`}
				</span>
			</button>
			{open && (
				<>
					<CircuitEditor circuit={circuit} />
					<CircuitDrop circuit={circuit} />
				</>
			)}
		</div>
	);
}

function CtrlGroupRow({ groupId }: { groupId: string }) {
	const group = useStore((s) => s.doc.ctrlGroups.find((g) => g.id === groupId));
	const { updateCtrlGroup, removeCtrlGroup } = useStore.getState();
	if (!group) return null;
	return (
		<div className="flex items-center gap-1 rounded border border-slate-700 px-2 py-1">
			<input
				type="color"
				aria-label="Kolor grupy sterowania"
				className="h-4 w-4 shrink-0 cursor-pointer bg-transparent"
				value={group.color}
				onChange={(e) => updateCtrlGroup(groupId, { color: e.target.value })}
			/>
			<input
				type="text"
				aria-label="Nazwa grupy sterowania"
				className="w-full bg-transparent text-xs outline-none"
				defaultValue={group.name}
				key={`g-${groupId}-${group.name}`}
				onBlur={(e) => updateCtrlGroup(groupId, { name: e.target.value.trim() || group.name })}
			/>
			<button
				type="button"
				title="Usuń grupę"
				className="text-slate-500 hover:text-red-400"
				onClick={() => removeCtrlGroup(groupId)}
			>
				<Trash2 size={14} />
			</button>
		</div>
	);
}

/** Różnicówki rozdzielnicy — osobne obiekty, bo obwody wiszą na konkretnej. */
function RcdPanel() {
	const rcds = useStore((s) => s.doc.rcds);
	const circuits = useStore((s) => s.doc.circuits);
	const { addRcd, updateRcd, removeRcd } = useStore.getState();
	return (
		<div>
			<div className="mt-2 flex items-center justify-between">
				<span className="text-slate-400 text-xs uppercase tracking-wide">Różnicówki</span>
				<button type="button" title="Dodaj różnicówkę" onClick={addRcd}>
					<Plus size={14} />
				</button>
			</div>
			{rcds.map((r) => {
				const on = circuits.filter((c) => c.rcdId === r.id).length;
				return (
					// `flex-wrap` jak w rzędach przycisków panelu: pola różnicówki mają
					// 245 px treści na 213 px miejsca, więc bez zawijania licznik i kosz
					// wyjeżdżały poza panel na płótno — czyli przestawały być klikalne
					<div
						key={r.id}
						className="mt-1 flex flex-wrap items-center gap-1 rounded border border-slate-700 px-2 py-1"
					>
						<input
							type="text"
							aria-label="Nazwa różnicówki"
							className="w-16 min-w-0 bg-transparent text-xs outline-none"
							defaultValue={r.name}
							key={`rn-${r.id}-${r.name}`}
							onBlur={(e) => updateRcd(r.id, { name: e.target.value.trim() || r.name })}
						/>
						<input
							type="number"
							aria-label="Prąd różnicowy [mA]"
							step="10"
							min="10"
							className="w-14 rounded bg-slate-900 px-1 py-0.5 text-xs"
							defaultValue={r.rating}
							key={`rr-${r.id}-${r.rating}`}
							onBlur={(e) => {
								const v = Number(e.target.value);
								if (Number.isFinite(v) && v > 0) updateRcd(r.id, { rating: v });
							}}
						/>
						<span className="text-[10px] text-slate-500">mA</span>
						<select
							aria-label="Typ różnicówki"
							className="rounded bg-slate-900 px-1 py-0.5 text-xs"
							value={r.type}
							onChange={(e) => updateRcd(r.id, { type: e.target.value as Rcd["type"] })}
						>
							{(["AC", "A", "F", "B"] as const).map((t) => (
								<option key={t} value={t}>
									{t}
								</option>
							))}
						</select>
						<span className="ml-auto text-[10px] text-slate-500">{on} obw.</span>
						<button
							type="button"
							title="Usuń różnicówkę"
							className="text-slate-500 hover:text-red-400"
							onClick={() => removeRcd(r.id)}
						>
							<Trash2 size={14} />
						</button>
					</div>
				);
			})}
			{rcds.length === 0 && (
				<p className="text-slate-500 text-xs leading-snug">
					Brak różnicówek. Obwody gniazdowe bez RCD audyt zgłasza jako błąd, a w strefach
					łazienkowych wymagane jest IΔn ≤ 30 mA.
				</p>
			)}
		</div>
	);
}

/** Bilans faz rozdzielnicy + przycisk rozkładu LPT. */
function BoardPanel() {
	const circuits = useStore((s) => s.doc.circuits);
	const { balanceCircuitPhases } = useStore.getState();
	const totals = useMemo(() => boardTotals(circuits), [circuits]);
	if (!circuits.length) return null;
	return (
		<div>
			<div className="mt-2 flex items-center justify-between">
				<span className="text-slate-400 text-xs uppercase tracking-wide">Bilans faz</span>
				<button
					type="button"
					title="Rozłóż obwody 1-fazowe na fazy (największe najpierw, na najlżej obciążoną)"
					className="text-slate-400 text-xs hover:text-sky-400"
					onClick={balanceCircuitPhases}
				>
					Rozłóż fazy
				</button>
			</div>
			<div className="rounded border border-slate-700 px-2 py-1.5 text-xs">
				<div className="text-slate-400">
					{circuits.length} obwodów ({totals.n1} × 1-faz., {totals.n3} × 3-faz.) ·{" "}
					{totals.sum.toFixed(2)} kW
				</div>
				<table className="mt-1 w-full">
					<tbody>
						{PHASES.map((p) => (
							<tr key={p}>
								<td className="py-0.5">{p}</td>
								<td className="py-0.5 text-right tabular-nums">{totals.load[p].toFixed(2)} kW</td>
								<td className="py-0.5 text-right text-slate-400 tabular-nums">
									{totals.sum > 0 ? ((totals.load[p] / totals.sum) * 100).toFixed(0) : "0"}%
								</td>
							</tr>
						))}
					</tbody>
				</table>
				<p className="mt-1 text-[10px] text-slate-500 leading-snug">
					Symetria {(totals.sym * 100).toFixed(0)}% (najmniej obciążona faza ÷ średnia). Wzór
					przeniesiony z poprzednika, ZGADNIĘTY z jednego zrzutu arkusza ZPE i niepotwierdzony w
					źródle — wskaźnik „przed / po", nie wielkość normowa (docs/NORMY.md §8.3).
				</p>
			</div>
		</div>
	);
}

/** Metraż kabli z tras A* — liczona na żądanie, gdy widok jest włączony. */
function RoutesPanel() {
	const show = useStore((s) => s.showRoutes);
	const doc = useStore((s) => s.doc);
	const level = useCurrentLevel();
	const { setShowRoutes } = useStore.getState();

	const estimate = useMemo(() => {
		if (!show || !level) return null;
		const routes = routeLevel(doc, level.id);
		return routes ? cableEstimate(routes.segs) : null;
	}, [show, doc, level]);

	const total = estimate ? Object.values(estimate).reduce((a, e) => a + e.m, 0) : 0;

	return (
		<div>
			<div className="mt-2 flex items-center justify-between">
				<span className="text-slate-400 text-xs uppercase tracking-wide">Trasy i metraż</span>
				<button
					type="button"
					title={show ? "Ukryj trasy" : "Pokaż trasy"}
					className="flex items-center gap-1 text-slate-400 hover:text-sky-400"
					onClick={() => setShowRoutes(!show)}
				>
					{show ? <Eye size={14} /> : <EyeOff size={14} />}
				</button>
			</div>
			{show && (
				<div className="rounded border border-slate-700 px-2 py-1.5 text-xs">
					{!estimate && (
						<p className="text-slate-500">Brak rozdzielnicy albo ścian — nie ma czego trasować.</p>
					)}
					{estimate && (
						<table className="w-full">
							<tbody>
								{Object.entries(estimate)
									.sort((a, b) => b[1].m - a[1].m)
									.map(([label, e]) => (
										<tr key={label}>
											<td className="truncate py-0.5" title={[...e.cables].join(", ")}>
												{label}
											</td>
											<td className="py-0.5 text-right whitespace-nowrap text-slate-400">{e.n}×</td>
											<td className="py-0.5 text-right whitespace-nowrap tabular-nums">
												{e.m.toFixed(1)} m
											</td>
										</tr>
									))}
								<tr className="border-slate-700 border-t">
									<td className="pt-1 font-medium">Razem</td>
									<td />
									<td className="pt-1 text-right font-medium tabular-nums">{total.toFixed(1)} m</td>
								</tr>
							</tbody>
						</table>
					)}
				</div>
			)}
		</div>
	);
}

export function CircuitsPanel() {
	// Selektory zwracają tablice z dokumentu wprost — .map() w selektorze tworzyłby
	// nową referencję przy każdym wywołaniu i wpędzał Reacta w pętlę nieskończoną.
	const circuits = useStore((s) => s.doc.circuits);
	const ctrlGroups = useStore((s) => s.doc.ctrlGroups);
	const doc = useStore((s) => s.doc);
	const issues = useMemo(() => circuitIssues(doc), [doc]);
	const { addCircuit, addCtrlGroup } = useStore.getState();

	return (
		<div className="flex flex-col gap-1">
			<div className="flex items-center justify-between">
				<span className="flex items-center gap-1 text-slate-400 text-xs uppercase tracking-wide">
					Obwody
					{issues.length > 0 && (
						<span title={issues.map((i) => i.message).join("\n")} className="text-amber-400">
							⚠ {issues.length}
						</span>
					)}
				</span>
				<button type="button" title="Dodaj obwód gniazd" onClick={() => addCircuit("sockets")}>
					<Plus size={14} />
				</button>
			</div>
			{circuits.map((c) => (
				<CircuitRow key={c.id} circuitId={c.id} />
			))}

			<div className="mt-2 flex items-center justify-between">
				<span className="text-slate-400 text-xs uppercase tracking-wide">Grupy sterowania</span>
				<button type="button" title="Dodaj grupę sterowania" onClick={() => addCtrlGroup()}>
					<Plus size={14} />
				</button>
			</div>
			{ctrlGroups.map((g) => (
				<CtrlGroupRow key={g.id} groupId={g.id} />
			))}

			{circuits.length === 0 && (
				<p className="mt-1 text-slate-500 text-xs leading-snug">
					Dodaj obwód ({CIRCUIT_PREFIX.sockets}, {CIRCUIT_PREFIX.lighting}…), potem przypisz go
					mechanizmom w inspektorze puszki.
				</p>
			)}

			<RcdPanel />
			<BoardPanel />
			<RoutesPanel />
		</div>
	);
}
