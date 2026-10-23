import { ClipboardCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { auditLevel } from "@/core/audit";
import { useCurrentLevel, useStore } from "./store";

const SEV = {
	err: { icon: "⛔", color: "text-red-400", label: "błąd" },
	warn: { icon: "⚠", color: "text-amber-400", label: "do poprawy" },
	info: { icon: "ℹ", color: "text-sky-400", label: "do rozważenia" },
} as const;

export function AuditButton() {
	const [open, setOpen] = useState(false);
	const level = useCurrentLevel();
	const doc = useStore((s) => s.doc);
	// audyt jest kosztowny (pomieszczenia + punkt-w-wielokącie na każdy element),
	// więc tylko na zmianę dokumentu albo kondygnacji, nie na każdy render paska
	const findings = useMemo(() => (level ? auditLevel(doc, level.id) : []), [doc, level]);
	// Która uwaga jest właśnie pokazywana na rzucie — panel zostaje otwarty,
	// więc trzeba widzieć, gdzie się jest na liście.
	const [activeId, setActiveId] = useState<string | null>(null);

	// Escape zamyka niezależnie od fokusu. Klik w tło już nie zamyka: panel nie
	// jest modalem, tłem jest rzut i klikanie po nim ma działać normalnie.
	useEffect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [open]);

	const counts = {
		err: findings.filter((f) => f.severity === "err").length,
		warn: findings.filter((f) => f.severity === "warn").length,
		info: findings.filter((f) => f.severity === "info").length,
	};

	return (
		<>
			<button
				type="button"
				className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-700"
				onClick={() => setOpen(true)}
			>
				<ClipboardCheck size={14} /> Audyt
			</button>
			{open && (
				// Panel boczny, nie modal: przejście 26 uwag oznaczało 26 otwarć
				// audytu, bo każdy klik w uwagę zamykał okno zasłaniające rzut.
				<div className="fixed top-2 right-2 bottom-2 z-40 flex w-[28rem] max-w-[calc(100vw-2rem)] flex-col">
					<div
						className="flex min-h-0 flex-col overflow-y-auto rounded-lg border border-slate-700 bg-slate-900/95 p-4 shadow-xl"
						role="dialog"
						aria-label="Wyniki audytu"
					>
						<div className="mb-2 flex items-center justify-between">
							<h2 className="font-semibold text-sm">Audyt kondygnacji</h2>
							<button
								type="button"
								className="text-slate-400 text-sm hover:text-white"
								onClick={() => setOpen(false)}
							>
								Zamknij
							</button>
						</div>
						<p className="mb-3 text-slate-500 text-xs leading-snug">
							Sprawdzenie przed wykonaniem: osierocony osprzęt, kolizje z otworami, sterowanie,
							obwody, pomieszczenia. Reguły pomieszczeń bazują na nazwach z etykiet położonych
							wewnątrz poligonów. Uwaga wskazująca konkretne miejsce jest klikalna — rzut dosuwa się
							do niej i zaznacza element, a panel zostaje otwarty. Escape zamyka.
						</p>
						{findings.length === 0 ? (
							<p className="text-emerald-400 text-sm">
								✅ Brak uwag — plan przechodzi wszystkie kontrole.
							</p>
						) : (
							<p className="mb-2 text-xs">
								{(["err", "warn", "info"] as const)
									.filter((k) => counts[k])
									.map((k) => (
										<span key={k} className={`mr-3 ${SEV[k].color}`}>
											{SEV[k].icon} {counts[k]} {SEV[k].label}
										</span>
									))}
							</p>
						)}
						<table className="w-full text-left text-xs">
							<tbody>
								{findings.map((f) => {
									// uwagi o obwodach i grupach nie mają jednego miejsca na rzucie —
									// zostają zwykłym wierszem, żeby klik nie obiecywał skoku donikąd
									const locatable = Boolean(f.at || f.sel);
									return (
										<tr
											key={f.id}
											className={`border-slate-800 border-t align-top ${
												locatable ? "cursor-pointer hover:bg-slate-800" : ""
											} ${f.id === activeId ? "bg-slate-800" : ""}`}
											title={locatable ? "Pokaż na rzucie" : undefined}
											onClick={
												locatable
													? () => {
															useStore.getState().focusOn(f.at ?? null, f.sel ?? null);
															setActiveId(f.id);
														}
													: undefined
											}
										>
											<td className={`py-1 pr-2 ${SEV[f.severity].color}`}>
												{SEV[f.severity].icon}
											</td>
											<td className="py-1 pr-2 whitespace-nowrap">{f.rule}</td>
											<td className="py-1 text-slate-300">{f.message}</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				</div>
			)}
		</>
	);
}
