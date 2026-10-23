/**
 * Komunikaty i pytania bez `alert`/`prompt`. Modalne okno przeglądarki blokuje
 * kartę, nie da się z niego skopiować tekstu ani cofnąć akcji, a w automatyzacji
 * zatrzymuje wszystko — a pytania padają dokładnie tam, gdzie użytkownik patrzy
 * na rzut. Leży nad płótnem, więc `<main>` musi być `relative`.
 */
import { useEffect, useRef, useState } from "react";
import { useStore } from "./store";

/** Po tylu milisekundach komunikat znika sam — nie wymaga kliknięcia. */
const NOTICE_MS = 9000;

function NoticeBar({ text }: { text: string }) {
	const notify = useStore.getState().notify;
	useEffect(() => {
		const t = setTimeout(() => notify(null), NOTICE_MS);
		return () => clearTimeout(t);
	}, [notify]);
	return (
		<output className="pointer-events-auto max-w-xl rounded border border-sky-700 bg-slate-900/95 px-3 py-2 text-slate-200 text-xs leading-snug shadow-lg">
			<div className="flex items-start gap-3">
				<span className="flex-1">{text}</span>
				<button
					type="button"
					aria-label="Zamknij komunikat"
					className="text-slate-500 hover:text-slate-200"
					onClick={() => notify(null)}
				>
					✕
				</button>
			</div>
		</output>
	);
}

function AskBox({ question, initial }: { question: string; initial: string }) {
	const [value, setValue] = useState(initial);
	const answerAsk = useStore.getState().answerAsk;
	// kursor wchodzi do pola od razu: pytanie pada w reakcji na klik w rzut
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => input.current?.focus(), []);
	return (
		<form
			className="pointer-events-auto flex w-80 flex-col gap-2 rounded border border-sky-600 bg-slate-900/95 p-3 shadow-lg"
			onSubmit={(e) => {
				e.preventDefault();
				answerAsk(value);
			}}
		>
			<span className="text-slate-300 text-xs">{question}</span>
			<input
				ref={input}
				type="text"
				aria-label={question}
				className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-slate-100 text-sm"
				value={value}
				onChange={(e) => setValue(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Escape") answerAsk(null);
				}}
			/>
			<div className="flex justify-end gap-2 text-xs">
				<button
					type="button"
					className="rounded px-2 py-1 text-slate-400 hover:text-slate-200"
					onClick={() => answerAsk(null)}
				>
					Anuluj
				</button>
				<button type="submit" className="rounded bg-sky-700 px-3 py-1 text-slate-100">
					OK
				</button>
			</div>
		</form>
	);
}

export function Notices() {
	const notice = useStore((s) => s.notice);
	const ask = useStore((s) => s.ask);
	if (!notice && !ask) return null;
	return (
		<div className="pointer-events-none absolute top-3 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-2">
			{notice && <NoticeBar text={notice} />}
			{/* klucz na pytaniu: nowe pytanie startuje z własną wartością początkową */}
			{ask && <AskBox key={ask.question} question={ask.question} initial={ask.initial} />}
		</div>
	);
}
