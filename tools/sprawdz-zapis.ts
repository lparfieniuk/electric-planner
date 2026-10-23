#!/usr/bin/env node
/**
 * Sprawdza PRAWDZIWY zapis bez otwierania przeglądarki: trasuje (A*), liczy
 * metry kabla per obwód i uruchamia audyt każdej kondygnacji. Rdzeń jest bez
 * DOM (zasada 1 z CLAUDE.md), więc CLI to samo sklejenie funkcji rdzenia —
 * wynik jest ten sam, co w aplikacji.
 *
 *   pnpm sprawdz "save/dom.elplan.json"
 *   pnpm sprawdz <plik> --filtr GN-KUCH      # tylko pasujące etykiety
 *
 * Wejście: nasz format albo zapis v4 poprzednika (importowany w locie).
 * Kod wyjścia 1 = trasowanie się nie udało (brak ścian albo rozdzielnicy).
 */
import { readFileSync } from "node:fs";
import { auditLevel, type Severity } from "../src/core/audit";
import { circHints, circuitPoints, voltDrop } from "../src/core/circuits";
import { importLegacy } from "../src/core/legacy-import";
import type { Project } from "../src/core/model";
import { parseProject } from "../src/core/project";
import { cableEstimate, circuitLengths, routeLevel, type Segment } from "../src/core/routing";

const [, , path, ...rest] = process.argv;
if (!path) {
	console.error("użycie: sprawdz-zapis.ts <zapis.json> [--filtr fraza]");
	process.exit(2);
}
const fi = rest.indexOf("--filtr");
const filtr = fi >= 0 ? (rest[fi + 1]?.toLowerCase() ?? null) : null;

const data: unknown = JSON.parse(readFileSync(path, "utf8"));
const isLegacy = (data as { planVersion?: number })?.planVersion === 4;
const project: Project = isLegacy ? importLegacy(data).project : parseProject(data);

const boxes = project.levels.reduce((n, l) => n + l.boxes.length, 0);
const lamps = project.levels.reduce((n, l) => n + l.luminaires.length, 0);
console.log(
	`plan: ${project.meta.name} — ${project.levels.length} kondygnacji, ${boxes} puszek, ` +
		`${lamps} opraw, ${project.circuits.length} obwodów, ${project.ctrlGroups.length} grup` +
		(isLegacy ? "  (import v4)" : ""),
);

const SEV: Record<Severity, string> = { err: "⛔", warn: "⚠", info: "ℹ" };
const HINT = { err: "⛔", warn: "⚠", info: "ℹ", ok: "  " };
let failed = false;
const allSegs: Segment[] = [];

for (const level of project.levels) {
	console.log(`\n── ${level.name} ──`);
	const routed = routeLevel(project, level.id);
	if (!routed) {
		console.error("BŁĄD: routeLevel() zwróciło null (brak ścian albo rozdzielnicy)");
		failed = true;
	} else {
		const per = Object.entries(cableEstimate(routed.segs))
			.sort((a, b) => b[1].m - a[1].m)
			.filter(([label]) => !filtr || label.toLowerCase().includes(filtr));
		console.log(`${"obwód".padEnd(24)}${"odc.".padStart(5)}${"metry".padStart(9)}  kable`);
		for (const [label, v] of per) {
			console.log(
				label.padEnd(24) +
					String(v.n).padStart(5) +
					v.m.toFixed(1).padStart(9) +
					"  " +
					[...v.cables].join(", "),
			);
		}
		// przy --filtr sumujemy TYLKO pokazane wiersze, żeby liczba pod tabelą
		// zgadzała się z tym, co widać nad nią
		const total = per.reduce((a, [, v]) => a + v.m, 0);
		const count = per.reduce((a, [, v]) => a + v.n, 0);
		console.log(`RAZEM ${count} odcinków, ${total.toFixed(0)} m kabla`);
		allSegs.push(...routed.segs);
	}

	const findings = auditLevel(project, level.id);
	const bySev = { err: 0, warn: 0, info: 0 };
	for (const f of findings) bySev[f.severity]++;
	console.log(
		`audyt: ${findings.length} uwag  (${SEV.err} ${bySev.err}  ${SEV.warn} ${bySev.warn}  ${SEV.info} ${bySev.info})`,
	);
	for (const severity of ["err", "warn", "info"] as Severity[]) {
		const arr = findings.filter((f) => f.severity === severity);
		for (const f of arr.slice(0, 40)) console.log(`  ${SEV[severity]} [${f.rule}] ${f.message}`);
		if (arr.length > 40) console.log(`  … i jeszcze ${arr.length - 40} o tej samej wadze`);
	}
}

/* ---- rozdzielnica: ΔU i podpowiedzi ----
 * `worst` to droga do NAJDALSZEGO punktu, nie suma metrów obwodu.
 * ΔU liczy pełny prąd przyłożony na końcu trasy — wartość z zapasem,
 * czerwona lampka „za cienki przewód", nie obliczenie do projektu. */
const lengths = circuitLengths(allSegs);
console.log(`\n── rozdzielnica ──`);
console.log(
	`${"obwód".padEnd(24)}${"kW".padStart(6)}${"mm²".padStart(6)}${"zab.".padStart(7)}` +
		`${"kabel".padStart(8)}${"max".padStart(7)}${"ΔU".padStart(8)}`,
);
for (const c of project.circuits) {
	const L = lengths.get(c.id) ?? { total: 0, worst: 0 };
	const vd = voltDrop(c, L.worst);
	const over = vd && vd.pct > vd.lim ? " ⚠" : "";
	console.log(
		c.name.padEnd(24) +
			c.kW.toFixed(2).padStart(6) +
			String(c.cableMm2).padStart(6) +
			c.protection.padStart(7) +
			L.total.toFixed(0).padStart(8) +
			L.worst.toFixed(0).padStart(7) +
			(vd ? `${vd.pct.toFixed(2)}%${over}` : "—").padStart(8),
	);
	for (const h of circHints(c, L.worst, circuitPoints(project, c.id))) {
		if (h.level !== "ok") console.log(`    ${HINT[h.level]} ${h.text}`);
	}
}

if (failed) process.exit(1);
