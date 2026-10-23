/**
 * Autozapis dokumentu do IndexedDB. Zero backendu znaczy, że utrata pliku jest
 * ostateczna: zamknięta karta, odświeżenie, restart przeglądarki — bez tego
 * cała praca znika, bo „Zapisz" pobiera plik dopiero na żądanie.
 *
 * Trzymamy bieżący stan i kilka ostatnich migawek. Migawka to dokument
 * w całości: przy tej wielkości modelu (kilka tysięcy obiektów) prościej trzymać
 * dziesięć kopii niż liczyć różnice.
 */

import { del, get, set } from "idb-keyval";
import type { Project } from "@/core/model";
import { parseProject } from "@/core/project";

const DOC_KEY = "elplan:doc";
const HISTORY_KEY = "elplan:history";

/** Ile migawek trzymamy. Dziesięć × ~1 MB mieści się w każdym limicie IndexedDB. */
export const SNAPSHOT_LIMIT = 10;

/** Rzadziej niż co tyle nie zapisujemy — rysowanie ściany to setki zmian stanu. */
export const AUTOSAVE_DEBOUNCE_MS = 1000;

export type Snapshot = { savedAt: string; doc: unknown };

export async function loadAutosave(): Promise<{ doc: Project; savedAt: string } | null> {
	const raw = (await get(DOC_KEY)) as Snapshot | undefined;
	if (!raw) return null;
	// uszkodzona albo starsza migawka nie może blokować startu aplikacji
	try {
		return { doc: parseProject(raw.doc), savedAt: raw.savedAt };
	} catch {
		return null;
	}
}

export async function readSnapshots(): Promise<Snapshot[]> {
	return ((await get(HISTORY_KEY)) as Snapshot[] | undefined) ?? [];
}

/**
 * Zapisuje bieżący stan i dokłada migawkę do historii. Migawki nie zapisujemy
 * przy każdym zapisie — inaczej dziesięć kopii to dziesięć ostatnich sekund
 * pracy, czyli zero wartości przy pomyłce sprzed kwadransa.
 */
export async function writeAutosave(doc: Project, addSnapshot: boolean): Promise<void> {
	const entry: Snapshot = { savedAt: new Date().toISOString(), doc };
	await set(DOC_KEY, entry);
	if (!addSnapshot) return;
	const history = await readSnapshots();
	await set(HISTORY_KEY, [entry, ...history].slice(0, SNAPSHOT_LIMIT));
}

export async function clearAutosave(): Promise<void> {
	await del(DOC_KEY);
	await del(HISTORY_KEY);
}

/** Migawka co tyle zapisów — przy tym progu historia sięga kilkunastu minut pracy. */
export const SNAPSHOT_EVERY = 20;

/**
 * Podpina autozapis pod zmiany dokumentu. Zwraca funkcję odpinającą.
 * `subscribe` dostajemy z zewnątrz, żeby moduł nie zależał od konkretnego store
 * i dał się przetestować bez Reacta.
 */
export function startAutosave(
	subscribe: (listener: (doc: Project) => void) => () => void,
	options: { debounceMs?: number; onError?: (err: unknown) => void } = {},
): () => void {
	const debounceMs = options.debounceMs ?? AUTOSAVE_DEBOUNCE_MS;
	let timer: ReturnType<typeof setTimeout> | null = null;
	let writes = 0;
	const unsubscribe = subscribe((doc) => {
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => {
			writes++;
			writeAutosave(doc, writes % SNAPSHOT_EVERY === 1).catch(options.onError ?? (() => undefined));
		}, debounceMs);
	});
	return () => {
		if (timer) clearTimeout(timer);
		unsubscribe();
	};
}
