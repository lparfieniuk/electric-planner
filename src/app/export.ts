/**
 * Eksport i druk — jedyna warstwa, która dotyka DOM. Rdzeń (inventory) zostaje
 * czysty; tutaj tylko pobranie pliku i okno wydruku.
 */

import { Context } from "svgcanvas";
import { roomTitle } from "@/core/audit";
import { circuitIssues, rcdOf } from "@/core/circuits";
import { roomClearArea } from "@/core/dimensions";
import { levelToDxf } from "@/core/dxf-export";
import { boardCsv, materialList, toCsv } from "@/core/inventory";
import type { Level, Project } from "@/core/model";
import { detectRooms } from "@/core/rooms";
import { projectCircuitLengths, routeLevel } from "@/core/routing";
import { stairsOnPlan } from "@/core/stairs";
import { formatArea } from "@/core/units";
import { PRINT_PALETTE } from "./palette";
import {
	drawTitleBlock,
	planBounds,
	renderPlan,
	SHEET,
	SHEET_MM,
	sheetLayout,
	TITLE_H,
} from "./plan-render";

function download(content: string, name: string): void {
	const type = name.endsWith(".dxf") ? "image/vnd.dxf" : "text/csv;charset=utf-8";
	const url = URL.createObjectURL(new Blob([content], { type }));
	const a = document.createElement("a");
	a.href = url;
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadCsv(project: Project): void {
	download(toCsv(materialList(project)), `${project.meta.name}-zestawienie.csv`);
}

/** Tabela obwodów rozdzielnicy: trasujemy cały dokument, żeby wypełnić ΔU. */
export function downloadBoardCsv(project: Project): void {
	download(
		boardCsv(project, projectCircuitLengths(project)),
		`${project.meta.name}-rozdzielnica.csv`,
	);
}

/** Rzut kondygnacji jako PNG — to, co widać na płótnie, w rozdzielczości ekranu. */
export function downloadPng(project: Project, level: Level, canvas: HTMLCanvasElement): void {
	const a = document.createElement("a");
	a.href = canvas.toDataURL("image/png");
	a.download = `${project.meta.name}-${level.name}.png`;
	a.click();
}

/** Rzut kondygnacji jako DXF R12 — do wczytania w CAD-zie architekta. */
export function downloadDxf(project: Project, level: Level): void {
	download(levelToDxf(project, level), `${project.meta.name}-${level.name}.dxf`);
}

/** Data w strefie użytkownika — `toISOString` jest w UTC i po północy daje wczoraj. */
const localDate = (d: Date): string =>
	`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const escapeHtml = (s: string): string =>
	s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Lista obwodów do wydruku — elektryk dostaje ją razem z rzutem. */
function circuitTableHtml(project: Project): string {
	if (!project.circuits.length) return "";
	const issues = new Set(circuitIssues(project).map((i) => i.circuitId));
	const rows = [...project.circuits]
		.sort((a, b) => (a.nr || Number.MAX_SAFE_INTEGER) - (b.nr || Number.MAX_SAFE_INTEGER))
		.map(
			(c) => `<tr>
				<td>${c.nr || ""}</td>
				<td>${escapeHtml(c.name)}</td>
				<td>${c.kind === "sockets" ? "gniazda" : c.kind === "lighting" ? "oświetlenie" : "dedykowany"}</td>
				<td>${escapeHtml(c.protection)}${rcdOf(project, c) ? ` + ${escapeHtml(rcdOf(project, c)?.name ?? "")}` : ""}</td>
				<td>${c.cableMm2} mm²</td>
				${issues.has(c.id) ? '<td class="warn">sprawdź limity</td>' : "<td></td>"}
			</tr>`,
		)
		.join("");
	return `<h2>Obwody</h2><table><thead><tr><th>Nr</th><th>Nazwa</th><th>Rodzaj</th><th>Zabezpieczenie</th><th>Przekrój</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
}

/** Metryka na wydruku: puste pola pomijamy, żeby nie drukować pustej tabelki. */
function docInfoHtml(project: Project): string {
	const info = project.docInfo;
	const rows: [string, string][] = [
		["Obiekt", info.object],
		["Adres", info.address],
		["Inwestor", info.investor],
		["Wykonawca", info.contractor],
		["WLZ", info.wlz],
		["Zabezpieczenie przedlicznikowe", info.mainProtection],
	];
	const filled = rows.filter(([, v]) => v.trim());
	if (!filled.length) return "";
	return `<table class="meta"><tbody>${filled
		.map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`)
		.join("")}</tbody></table>`;
}

/**
 * Rzut kondygnacji jako SVG — ten sam kod rysujący co na ekranie, tylko inny
 * kontekst i inna paleta (ADR 0012).
 *
 * Podkładu architekta na wydruku nie ma. To rysunek pomocniczy do obrysowania,
 * a nie treść projektu; dołożenie go wymagałoby wyciągnięcia wczytanych plików
 * ze stanu komponentu `Canvas` — do zrobienia, gdy ktoś tego zażąda.
 */
function levelSvg(project: Project, level: Level, withRoutes: boolean): string {
	const segments = withRoutes ? (routeLevel(project, level.id)?.segs ?? null) : null;
	const { view, scale } = sheetLayout(
		planBounds({ level, boards: project.boards, risers: project.risers, segments }),
	);
	const ctx = new Context({ width: SHEET.w, height: SHEET.h });
	// rzut nie wchodzi w pas tabelki — podkład i opisy nie są w `planBounds`
	ctx.save();
	ctx.beginPath();
	ctx.rect(0, 0, SHEET.w, SHEET.h - TITLE_H);
	ctx.clip();
	renderPlan(
		ctx,
		{
			level,
			boards: project.boards,
			risers: project.risers,
			rooms: detectRooms(level.walls),
			view,
			width: SHEET.w,
			height: SHEET.h,
			dxfData: {},
			images: {},
			segments,
			stairs: stairsOnPlan(project, level.id),
		},
		PRINT_PALETTE,
	);
	ctx.restore();
	drawTitleBlock(
		ctx,
		{
			project: project.meta.name,
			level: level.name,
			elevation: level.elevation,
			scale,
			date: localDate(new Date()),
		},
		PRINT_PALETTE,
	);
	// `svgcanvas` nie dodaje `viewBox`, a bez niego SVG nie skaluje się do
	// szerokości strony — przeglądarka pokazuje lewy górny róg rysunku w skali
	// 1:1 i ucina resztę. Kosztowało jeden zrzut ekranu, żeby to zobaczyć.
	const svg = ctx.getSvg();
	svg.setAttribute("viewBox", `0 0 ${SHEET.w} ${SHEET.h}`);
	// Rozmiar w mm, nie „100% szerokości": tylko tak wydruk jest w skali (podgląd
	// na ekranie się zwęża). Przy druku „dopasuj do strony" ratuje podziałka.
	svg.setAttribute("width", `${SHEET_MM.w}mm`);
	svg.setAttribute("height", `${SHEET_MM.h}mm`);
	return new XMLSerializer().serializeToString(svg);
}

/**
 * Wydruk kondygnacji: rzut, pomieszczenia z powierzchniami i lista obwodów.
 * Nowe okno, bo drukowanie całej aplikacji dawało sidebar na papierze.
 *
 * Rzut idzie jako SVG **w treści strony**, nie jako `data:` URL w `<img>` —
 * inaczej przeglądarka rasteryzuje go przy druku i wracamy do rozmycia,
 * od którego uciekaliśmy.
 */
export function printLevel(project: Project, level: Level, withRoutes = false): void {
	// Sam metraż dawał cztery identyczne wiersze „6,30 m²" pod rząd — wykonawca
	// nie ma jak przypisać ich do rzutu. `roomTitle` dokłada nazwę albo punkt.
	const rooms = detectRooms(level.walls)
		.map(
			(r) =>
				`<li>${escapeHtml(roomTitle(level, r))} — ${formatArea(roomClearArea(r.polygon, r.holes, level.walls))}</li>`,
		)
		.join("");
	const win = window.open("", "_blank", "width=1000,height=700");
	if (!win) return;
	win.document.write(`<!doctype html>
<html lang="pl">
<head><meta charset="utf-8"><title>${escapeHtml(project.meta.name)} — ${escapeHtml(level.name)}</title>
<style>
	body { font-family: system-ui, sans-serif; margin: 24px; color: #111; }
	h1 { font-size: 18px; } h2 { font-size: 14px; margin-top: 20px; }
	figure.plan { margin: 0; border: 1px solid #ccc; }
	figure.plan svg { display: block; max-width: 100%; height: auto; }
	table { border-collapse: collapse; width: 100%; font-size: 12px; }
	td, th { border: 1px solid #999; padding: 4px 6px; text-align: left; }
	.warn { color: #b45309; }
	table.meta { width: auto; margin-bottom: 12px; }
	table.meta th { background: #f3f4f6; }
	footer { margin-top: 24px; font-size: 10px; color: #666; }
	@media print {
		@page { size: A3 landscape; margin: 12mm; }
		body { margin: 0; }
		/* rzut sam na pierwszej stronie, w skali — reszta od następnej */
		figure.plan { border: 0; break-after: page; }
		/* pół milimetra zapasu: element równy wysokości strony potrafi wypchnąć pustą kartkę */
		figure.plan svg { max-width: none; width: ${SHEET_MM.w - 0.5}mm; height: ${SHEET_MM.h - 0.5}mm; }
	}
</style></head>
<body>
<figure class="plan">${levelSvg(project, level, withRoutes)}</figure>
<h1>${escapeHtml(project.meta.name)} — ${escapeHtml(level.name)} (${level.elevation.toFixed(2)} m)</h1>
${docInfoHtml(project)}
${rooms ? `<h2>Pomieszczenia</h2><ul>${rooms}</ul>` : ""}
${circuitTableHtml(project)}
<footer>Wydruk pomocniczy z Electric Planner. Nie zastępuje projektu branżowego ani uprawnionego elektryka.</footer>
</body></html>`);
	win.document.close();
	win.focus();
	win.print();
}
