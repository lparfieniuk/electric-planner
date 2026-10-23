import { beforeEach, describe, expect, it, vi } from "vitest";
import { createProject } from "@/core/project";
import {
	clearAutosave,
	loadAutosave,
	readSnapshots,
	SNAPSHOT_EVERY,
	SNAPSHOT_LIMIT,
	startAutosave,
	writeAutosave,
} from "./persistence";

/** IndexedDB nie istnieje w Node — magazyn to mapa w pamięci. */
const store = new Map<string, unknown>();
vi.mock("idb-keyval", () => ({
	get: vi.fn(async (key: string) => store.get(key)),
	set: vi.fn(async (key: string, value: unknown) => {
		store.set(key, value);
	}),
	del: vi.fn(async (key: string) => {
		store.delete(key);
	}),
}));

beforeEach(() => {
	store.clear();
});

describe("autozapis", () => {
	it('zapisany dokument wraca po „przeładowaniu"', async () => {
		const p = createProject();
		p.meta.name = "Dom testowy";
		await writeAutosave(p, false);

		const back = await loadAutosave();
		expect(back?.doc.meta.name).toBe("Dom testowy");
		expect(back?.savedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
	});

	it("uszkodzona migawka nie blokuje startu — wraca `null`, nie wyjątek", async () => {
		store.set("elplan:doc", { savedAt: "teraz", doc: { schemaVersion: 999 } });
		await expect(loadAutosave()).resolves.toBeNull();
	});

	it("historia trzyma najwyżej dziesięć migawek, najnowsza pierwsza", async () => {
		for (let i = 0; i < SNAPSHOT_LIMIT + 3; i++) {
			const p = createProject();
			p.meta.name = `wersja ${i}`;
			await writeAutosave(p, true);
		}
		const history = await readSnapshots();
		expect(history).toHaveLength(SNAPSHOT_LIMIT);
		expect((history[0].doc as { meta: { name: string } }).meta.name).toBe(
			`wersja ${SNAPSHOT_LIMIT + 2}`,
		);
	});

	it("czyszczenie kasuje i stan bieżący, i historię", async () => {
		await writeAutosave(createProject(), true);
		await clearAutosave();
		expect(await loadAutosave()).toBeNull();
		expect(await readSnapshots()).toEqual([]);
	});
});

describe("podpięcie autozapisu", () => {
	/** Prosty stub „store": ręcznie wywoływany listener. */
	const fakeStore = () => {
		let listener: ((doc: ReturnType<typeof createProject>) => void) | null = null;
		return {
			subscribe: (l: (doc: ReturnType<typeof createProject>) => void) => {
				listener = l;
				return () => {
					listener = null;
				};
			},
			emit: (doc: ReturnType<typeof createProject>) => listener?.(doc),
			get attached() {
				return listener !== null;
			},
		};
	};

	it("seria zmian w oknie debounce to JEDEN zapis, nie sto", async () => {
		vi.useFakeTimers();
		const s = fakeStore();
		const stop = startAutosave(s.subscribe, { debounceMs: 50 });
		const p = createProject();
		for (let i = 0; i < 100; i++) s.emit(p);
		await vi.advanceTimersByTimeAsync(60);
		stop();
		vi.useRealTimers();

		expect(await loadAutosave()).not.toBeNull();
		// migawka leci przy pierwszym zapisie, a nie przy każdej zmianie stanu
		expect(await readSnapshots()).toHaveLength(1);
	});

	it("migawka co N zapisów, żeby historia sięgała dalej niż ostatnie sekundy", async () => {
		vi.useFakeTimers();
		const s = fakeStore();
		const stop = startAutosave(s.subscribe, { debounceMs: 10 });
		const p = createProject();
		for (let i = 0; i < SNAPSHOT_EVERY + 1; i++) {
			s.emit(p);
			await vi.advanceTimersByTimeAsync(15);
		}
		stop();
		vi.useRealTimers();

		// SNAPSHOT_EVERY + 1 zapisów → migawki na 1. i (SNAPSHOT_EVERY + 1). zapisie
		expect(await readSnapshots()).toHaveLength(2);
	});

	it("odpięcie zatrzymuje zapisy", async () => {
		vi.useFakeTimers();
		const s = fakeStore();
		const stop = startAutosave(s.subscribe, { debounceMs: 10 });
		stop();
		expect(s.attached).toBe(false);
		s.emit(createProject());
		await vi.advanceTimersByTimeAsync(50);
		vi.useRealTimers();
		expect(await loadAutosave()).toBeNull();
	});
});
