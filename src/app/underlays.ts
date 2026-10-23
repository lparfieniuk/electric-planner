/**
 * Podkłady w IndexedDB. Dokument projektu trzyma tylko klucz — geometria DXF-a
 * i obrazy rzutów nigdy nie wchodzą do pliku .elplan.json ani do repo.
 *
 * pdfjs-dist (≈600 kB) dołącza się dynamicznie, przy pierwszym imporcie PDF —
 * bez tego każdy użytkownik płaci za bibliotekę, której może nigdy nie użyć.
 */
import { del, get, keys, set } from "idb-keyval";
import { parseDxf } from "@/core/dxf";
import type { Project } from "@/core/model";
import { type Label, Underlay, type Vec2 } from "@/core/model";
import { id } from "@/core/project";
import { estimateCmPerPt, scaleFromCmPerPt } from "@/core/underlay";

export const loadPolylines = (blobKey: string) => get<Vec2[][]>(blobKey);
/** Rastrowe podkłady (obraz, strona PDF) — Blob w IndexedDB. */
export const loadImageBlob = (blobKey: string) => get<Blob>(blobKey);

/**
 * Rysunek architekta bywa odsunięty od zera układu (współrzędne geodezyjne albo
 * arkusz z ramką), więc dosuwamy jego lewy górny róg do początku świata —
 * inaczej podkład ląduje kilometr za widokiem i wygląda jak pusty import.
 */
const topLeft = (polylines: Vec2[][]): Vec2 => {
	let x = Number.POSITIVE_INFINITY;
	let y = Number.POSITIVE_INFINITY;
	for (const line of polylines) {
		for (const p of line) {
			x = Math.min(x, p.x);
			y = Math.min(y, p.y);
		}
	}
	return { x, y };
};

export type DxfImportResult = {
	underlay: Underlay;
	/** Komunikat o zgadniętej jednostce, albo `null` gdy wzięta z nagłówka. */
	notice: string | null;
	/**
	 * Opisy z rysunku jako etykiety kondygnacji, już w układzie świata (z
	 * `origin` podkładu). Nazwy pomieszczeń są na rzucie architekta i bez nich
	 * audyt nie rozpozna łazienki — patrz `WET` w `core/audit.ts`.
	 */
	labels: Label[];
};

/**
 * Rysunek bez `$INSUNITS` dostaje jednostkę z rozmiaru. To zgadywanie i musi
 * być widoczne: podkład w złej skali wygląda normalnie do chwili, w której
 * ktoś zmierzy ścianę. Stąd komunikat z nazwą jednostki i — gdy pasowała
 * więcej niż jedna — z listą pozostałych.
 */
const unitNotice = (drawing: ReturnType<typeof parseDxf>): string | null => {
	if (drawing.unitSource === "header") return null;
	const alt = drawing.unitAlternatives.length
		? ` Pasowały też: ${drawing.unitAlternatives.join(", ")} — sprawdź wymiar na rzucie i popraw skalę podkładu, jeśli się nie zgadza.`
		: " Sprawdź wymiar na rzucie, zanim zaczniesz rysować.";
	if (drawing.unitSource === "header-implausible")
		return `Nagłówek pliku deklaruje ${drawing.declaredName}, ale przy tej jednostce rysunek nie ma rozmiaru budynku. Przyjęto ${drawing.unitName} z rozmiaru rysunku.${alt}`;
	return `Rysunek nie podaje jednostki ($INSUNITS). Przyjęto ${drawing.unitName}.${alt}`;
};

export async function importDxf(file: File): Promise<DxfImportResult> {
	const drawing = parseDxf(await file.text());
	if (drawing.polylines.length === 0) throw new Error("Rysunek nie zawiera żadnych linii");

	const blobKey = id("dxf");
	await set(blobKey, drawing.polylines);
	const min = topLeft(drawing.polylines);
	const origin = { x: -min.x, y: -min.y };

	return {
		underlay: Underlay.parse({
			id: id("und"),
			name: file.name,
			kind: "dxf",
			blobKey,
			origin,
			scale: 1,
			opacity: 0.6,
		}),
		notice: unitNotice(drawing),
		// ten sam przesuw co polilinie — etykieta ma stać tam, gdzie napis na rysunku
		labels: drawing.texts.map((t) => ({
			id: id("lab"),
			at: { x: t.at.x + origin.x, y: t.at.y + origin.y },
			text: t.text,
		})),
	};
}

/**
 * Raster wchodzi z domyślną skalą „szerokość rysunku ≈ 12 m", żeby był od razu
 * widoczny obok ścian — i tak wymaga kalibracji dwoma punktami, ale klikanie
 * po podkładzie wielkim jak boisko jest bez sensu.
 */
const rasterUnderlay = async (blob: Blob, name: string, pixelWidth: number): Promise<Underlay> => {
	const blobKey = id("img");
	await set(blobKey, blob);
	return Underlay.parse({
		id: id("und"),
		name,
		kind: "image",
		blobKey,
		origin: { x: 0, y: 0 },
		scale: 12 / Math.max(1, pixelWidth),
		opacity: 0.5,
	});
};

export async function importImage(file: File): Promise<Underlay> {
	const bitmap = await createImageBitmap(file);
	const width = bitmap.width;
	bitmap.close();
	return rasterUnderlay(file, file.name, width);
}

export type PdfImportResult = {
	underlay: Underlay;
	/** Skala wyliczona z wymiarów rysunku (cm/pt), albo null gdy się nie powiodło. */
	autoCmPerPt: number | null;
	/** Która strona weszła i ile ich jest — dokumentacja projektowa ma ich dziesiątki. */
	page: number;
	pageCount: number;
};

/**
 * Strona PDF → PNG w stałym DPI → ta sama ścieżka co obraz.
 *
 * Numer strony jest parametrem, bo w realnej dokumentacji projektowej rzut
 * NIGDY nie leży na pierwszej stronie: w pięciu publicznych projektach z BIP-ów
 * (10–101 stron) rzuty były na stronach 3, 5, 31, 35 i 37, a strona 1 była
 * zawsze stroną tytułową. Import na sztywno pierwszej strony robił z tych plików
 * podkład z napisem „PROJEKT BUDOWLANY".
 */
export async function importPdf(file: File, page = 1): Promise<PdfImportResult> {
	const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([
		import("pdfjs-dist"),
		import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
	]);
	GlobalWorkerOptions.workerSrc = worker.default;
	// W pdfjs v6 destroy() należy do taska wczytywania, nie do dokumentu.
	const task = getDocument({ data: await file.arrayBuffer() });
	try {
		const doc = await task.promise;
		const pageCount = doc.numPages;
		const pageNo = Math.min(Math.max(1, Math.round(page)), pageCount);
		const pdfPage = await doc.getPage(pageNo);
		const DPI = 150;
		const viewport = pdfPage.getViewport({ scale: DPI / 72 });
		// Szerokość arkusza w PUNKTACH PDF — w tych jednostkach są pozycje tekstów
		// (`transform[4]/[5]`), więc w tych samych musi być liczona skala.
		// `viewport.width` powyżej jest już przeskalowane do pikseli rastra:
		// podanie go jako „szerokość w pt" dawało pxPerPt ≈ 1 zamiast 2,083
		// i podkład wchodził dwukrotnie za duży.
		const pageWidthPt = pdfPage.getViewport({ scale: 1 }).width;
		const canvas = document.createElement("canvas");
		canvas.width = Math.ceil(viewport.width);
		canvas.height = Math.ceil(viewport.height);
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("Brak kontekstu 2D");
		await pdfPage.render({ canvasContext: ctx, canvas, viewport }).promise;
		const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
		if (!blob) throw new Error("Nie udało się wyrenderować strony PDF");

		// Rzut architekta ma podpisy wymiarowe w cm — głosowanie par etykiet
		// daje skalę bez żadnego klikania. Gdy się nie powiedzie, zostaje
		// domyślna szerokość 12 m i kalibracja ręczna.
		const tc = await pdfPage.getTextContent();
		const textItems = tc.items.flatMap((it) =>
			"str" in it && it.str.trim() ? [{ str: it.str, x: it.transform[4], y: it.transform[5] }] : [],
		);
		// szerokość arkusza odsiewa skalę, przy której rzut wychodzi wielkości osiedla
		const cmPerPt = estimateCmPerPt(textItems, pageWidthPt);
		const underlay = await rasterUnderlay(blob, `${file.name} (s. ${pageNo})`, canvas.width);
		if (cmPerPt) underlay.scale = scaleFromCmPerPt(cmPerPt, canvas.width, pageWidthPt);
		return { underlay, autoCmPerPt: cmPerPt, page: pageNo, pageCount };
	} finally {
		task.destroy();
	}
}

/**
 * Klucze podkładów w IndexedDB, do których nie odwołuje się żaden podkład
 * w dokumencie. Biorą się stąd, że usunięcie podkładu z rzutu celowo NIE kasuje
 * danych (cofnięcie ma go przywrócić), więc po kilku sesjach zostają megabajty
 * bez właściciela.
 *
 * Sprzątanie jest ręczne, nie przy starcie: klucz osierocony w tym dokumencie
 * może należeć do innego projektu na tym samym dysku, a odzyskać skasowanego
 * rysunku się nie da.
 */
export async function orphanBlobKeys(project: Project): Promise<string[]> {
	const used = new Set(project.levels.flatMap((l) => l.underlays.map((u) => u.blobKey)));
	const all = await keys();
	return all.filter(
		(k): k is string => typeof k === "string" && /^(dxf|img)_/.test(k) && !used.has(k),
	);
}

export async function purgeBlobKeys(blobKeys: string[]): Promise<void> {
	await Promise.all(blobKeys.map((k) => del(k)));
}
