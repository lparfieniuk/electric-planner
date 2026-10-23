/**
 * Ściągawka skrótów. Skróty istniały od początku, ale wyłącznie w README —
 * czyli tam, gdzie nikt nie patrzy w trakcie rysowania. Otwiera ją klawisz `?`
 * albo przycisk w pasku.
 */

import { CircleQuestionMark } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const SHORTCUTS: [string, string][] = [
	["V", "narzędzie wyboru (przeciąganie = przesuwanie widoku)"],
	["W", "ściana — klik za klikiem, łańcuchem"],
	["cyfry + Enter", "długość rysowanej ściany w milimetrach, np. 4200"],
	["D / O / P", "drzwi / okno / przejście w ścianie"],
	["B / L", "puszka / oprawa"],
	["Del", "usuń zaznaczony element"],
	["Esc", "przerwij bieżącą operację"],
	["Ctrl/Cmd + Z", "cofnij (z Shift: ponów)"],
	["Shift + przeciągnięcie", "zaznaczenie ramką i edycja zbiorcza"],
	["Ctrl/Cmd + C / V", "kopiuj i wklej zaznaczony osprzęt (też na inną kondygnację)"],
	["dwuklik w pomieszczenie", "nadaj nazwę — po niej mówi audyt"],
	["Alt + przeciągnięcie", "przesuń podkład rastrowy"],
	["kółko myszy", "zoom w punkcie pod kursorem"],
	["prawy przycisk", "przesuwanie widoku w każdym narzędziu"],
	["?", "ta ściągawka"],
];

export function HelpButton() {
	const [open, setOpen] = useState(false);
	const backdrop = useRef<HTMLDivElement>(null);

	// `?` otwiera, Escape zamyka — ale nie wtedy, gdy użytkownik pisze w polu
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const target = e.target as HTMLElement | null;
			const typing = target?.matches("input, textarea, select");
			if (e.key === "Escape") setOpen(false);
			else if (e.key === "?" && !typing) setOpen((v) => !v);
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, []);

	useEffect(() => {
		if (!open) return;
		const onClick = (e: MouseEvent) => e.target === e.currentTarget && setOpen(false);
		const el = backdrop.current;
		el?.addEventListener("click", onClick);
		return () => el?.removeEventListener("click", onClick);
	}, [open]);

	return (
		<>
			<button
				type="button"
				title="Skróty klawiszowe (?)"
				className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-700"
				onClick={() => setOpen(true)}
			>
				<CircleQuestionMark size={14} /> Skróty
			</button>
			{open && (
				<div
					ref={backdrop}
					className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
				>
					<div
						className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 p-4"
						role="dialog"
						aria-modal="true"
						aria-label="Skróty klawiszowe"
					>
						<div className="mb-3 flex items-center justify-between">
							<h2 className="font-semibold text-sm">Skróty i gesty</h2>
							<button
								type="button"
								className="text-slate-400 text-sm hover:text-white"
								onClick={() => setOpen(false)}
							>
								Zamknij
							</button>
						</div>
						<table className="w-full text-xs">
							<tbody>
								{SHORTCUTS.map(([key, what]) => (
									<tr key={key} className="border-slate-800 border-b last:border-0">
										<td className="whitespace-nowrap py-1.5 pr-3 font-medium text-slate-200">
											{key}
										</td>
										<td className="py-1.5 text-slate-400">{what}</td>
									</tr>
								))}
							</tbody>
						</table>
						<p className="mt-3 text-[11px] text-slate-500 leading-snug">
							Ściany dociągają się do siatki 10 cm i prostują do poziomu albo pionu przy małej
							odchyłce. Przy wpisanej długości kierunek dociąga się do wielokrotności 45°.
						</p>
					</div>
				</div>
			)}
		</>
	);
}
