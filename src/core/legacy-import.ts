/**
 * Import zapisu v4 poprzednika (płaski JSON) → Electric Planner.
 *
 * Konwersje wg BRIEF §3:
 * - devices → puszki (mechanizmy), grupowanie punktów bliższych niż 6 cm
 *   w jedną puszkę; klawisze łączników (`buttons`) → osobne mechanizmy,
 * - `circuit: "GN-KUCH"` → obiekt Circuit (rodzaj zgadywany z prefiksu nazwy),
 * - `ctrl` / `buttons[].ctrl` → CtrlGroup z zachowaniem nazwy,
 * - `rz` → rozdzielnica (Board), nie puszka,
 * - `lamps` → oprawy, `labels` → etykiety, wszystko do `levels[0]`,
 * - `furniture` → tylko wanny i brodziki (`wetFixtures`), reszta mebli pomijana.
 *
 * Podkład pomijamy: w zapisie v4 to względna ścieżka na dysku autora.
 */

import { IS_400V } from "./boxes";
import { DUP_R, FRAME_DH_MAX } from "./collisions";
import { type Box, type Mechanism, type Project, SCHEMA_VERSION, WetFixture } from "./model";
import { id, parseProject } from "./project";

export type ImportReport = {
	project: Project;
	/** Mechanizmy po konwersji klawiszy (bez RZ — ta zostaje rozdzielnicą). */
	mechanisms: number;
	lamps: number;
	groups: number;
	circuits: number;
	skipped: Record<string, number>;
};

type LegacyDevice = {
	id?: number;
	type: string;
	wallId?: number | null;
	x?: number;
	y?: number;
	off?: number;
	side?: number;
	h?: number;
	label?: string;
	circuit?: string;
	ctrl?: string;
	buttons?: { label?: string; ctrl?: string; type?: string }[];
};

type LegacySave = {
	planVersion: number;
	wallHeight?: number;
	walls: { id?: number; x1: number; y1: number; x2: number; y2: number; t?: number }[];
	openings?: {
		wallId: number;
		off: number;
		type: string;
		w: number;
		sill?: number;
		h?: number;
	}[];
	devices: LegacyDevice[];
	lamps?: { x: number; y: number; label?: string; ctrl?: string; circuit?: string }[];
	labels?: { x: number; y: number; text: string }[];
	/** Meble poprzednika; bierzemy z nich WYŁĄCZNIE wanny i brodziki (strefy). */
	furniture?: { type: string; x: number; y: number; w: number; d: number; rot?: number }[];
	/** Tabela rozdzielnicy poprzednika — moce, fazy, zabezpieczenia. */
	circuits?: {
		name: string;
		kW?: number;
		faza?: string;
		mcb?: string;
		rcd?: string;
		cable?: string;
		u?: string;
	}[];
};

const MECH_TYPE: Record<string, { kind: Mechanism["kind"]; variant: string }> = {
	g1: { kind: "socket", variant: "" },
	g2: { kind: "socket", variant: "double" },
	gb: { kind: "socket", variant: "nad blatem" },
	gip: { kind: "socket", variant: "IP44" },
	l1: { kind: "switch", variant: "" },
	l2: { kind: "switch", variant: "podwójny" },
	ls: { kind: "switch", variant: "schodowy" },
	lk: { kind: "switch", variant: "krzyżowy" },
	rj: { kind: "data", variant: "" },
	tv: { kind: "tv", variant: "" },
	kk: { kind: "light", variant: "kinkiet" },
	cz: { kind: "sensor", variant: "" },
	wy: { kind: "outlet", variant: "" },
	// 400 V: gniazdo warsztatowe 16 A i wypust pod płytę/piekarnik
	g3: { kind: "socket400", variant: "16 A" },
	wy3: { kind: "outlet400", variant: "płyta/piekarnik" },
};

/** Domyślna wysokość montażu wg typu — z tabeli DEV poprzednika. */
const TYPE_H: Record<string, number> = {
	g1: 0.3,
	g2: 0.3,
	gb: 1.1,
	gip: 1.2,
	l1: 1.05,
	l2: 1.05,
	ls: 1.05,
	lk: 1.05,
	rj: 0.3,
	tv: 0.3,
	kk: 1.8,
	cz: 2.3,
	wy: 0.3,
	g3: 1.4,
	wy3: 0.3,
};

function circuitKind(name: string): "sockets" | "lighting" | "dedicated" {
	if (/^GN/i.test(name)) return "sockets";
	if (/^(OŚ|OS|Ł)/i.test(name)) return "lighting";
	return "dedicated";
}

const circuitDefaults = (kind: "sockets" | "lighting" | "dedicated") =>
	kind === "lighting" ? { protection: "B10", cableMm2: 1.5 } : { protection: "B16", cableMm2: 2.5 };

/** Przekrój z zapisu kabla poprzednika: „YDYżo 3×1,5" → 1.5. Brak → 0 (teletechnika). */
export function cableMm2(cable: string | undefined): number {
	const m = /[×x]\s*([\d.,]+)/.exec(cable ?? "");
	return m ? Number.parseFloat(m[1].replace(",", ".")) : 0;
}

const PHASES = ["L1", "L2", "L3", "3f"] as const;
type Phase = (typeof PHASES)[number];
const phaseOf = (faza: string | undefined, u: string | undefined): Phase =>
	u === "400V" ? "3f" : (PHASES as readonly string[]).includes(faza ?? "") ? (faza as Phase) : "L1";

/**
 * Grupowanie urządzeń w puszki. Poprzednik trzyma osobne urządzenia i rysuje je
 * jako bank; u nas bank to JEDNA puszka z kilkoma mechanizmami. Ramka
 * wielokrotna ma rozstaw 6 cm na moduł, więc trzymodułowa rozciąga się na 12 cm
 * — próg 6 cm rozbijał ją z powrotem na osobne puszki i audyt zgłaszał
 * „zdublowany osprzęt". Ten sam próg co `DUP_R`: bliżej niż 15 cm to jedna ramka.
 */
const CLUSTER_R = DUP_R;

function devicePoint(d: LegacyDevice): { x: number; y: number } | null {
	if (d.wallId == null) return d.x !== undefined && d.y !== undefined ? { x: d.x, y: d.y } : null;
	return null;
}

export function importLegacy(data: unknown): ImportReport {
	if (typeof data !== "object" || data === null) throw new Error("Plik nie jest obiektem JSON");
	const save = data as LegacySave;
	if (save.planVersion !== 4) throw new Error(`Nieznana wersja zapisu: ${save.planVersion}`);
	if (!Array.isArray(save.walls)) throw new Error("Brak ścian w zapisie");

	/**
	 * Świat poprzednika ma oś Y w górę (rysował `screen.y = -world.y * scale`),
	 * nasz rzut rysuje Y w dół. Bez odbicia cały plan wjeżdża lustrzanie.
	 * Odbicie osi zmienia zwrot normalnej ściany, więc kotwicom odwracamy
	 * `side` — inaczej osprzęt wyszedłby po drugiej stronie ścian.
	 */
	const wallsIn = save.walls.map((w) => ({ ...w, y1: -w.y1, y2: -w.y2 }));
	const devicesIn = save.devices.map((d) => ({
		...d,
		y: d.y === undefined ? undefined : -d.y,
		side: d.side === undefined ? d.side : d.side === -1 ? 1 : -1,
	}));
	const lampsIn = (save.lamps ?? []).map((l) => ({ ...l, y: -l.y }));
	const labelsIn = (save.labels ?? []).map((l) => ({ ...l, y: -l.y }));
	// Odbicie osi Y odwraca też zwrot obrotu — bez tego wanna stanęłaby w poprzek.
	const furnIn = (save.furniture ?? []).map((f) => ({ ...f, y: -f.y, rot: -(f.rot ?? 0) }));

	const project = parseProject({
		schemaVersion: SCHEMA_VERSION,
		meta: { name: "Import z poprzednika", createdAt: new Date().toISOString() },
		levels: [
			{
				id: id("lvl"),
				name: "Parter",
				elevation: 0,
				height: save.wallHeight ?? 2.7,
			},
		],
	});
	const level = project.levels[0];
	const skipped: Record<string, number> = {};

	for (const w of wallsIn) {
		level.walls.push({
			id: id("w"),
			a: { x: w.x1, y: w.y1 },
			b: { x: w.x2, y: w.y2 },
			thickness: w.t ?? 0.25,
			structural: false,
		});
	}

	const wallIdMap = new Map<number, string>();
	wallsIn.forEach((w, i) => {
		wallIdMap.set(w.id ?? i, level.walls[i].id);
	});

	for (const o of save.openings ?? []) {
		const wallId = wallIdMap.get(o.wallId);
		if (!wallId) {
			skipped.otwory = (skipped.otwory ?? 0) + 1;
			continue;
		}
		level.openings.push({
			id: id("op"),
			wallId,
			kind: o.type === "door" ? "door" : o.type === "window" ? "window" : "passage",
			// poprzednik trzyma `off` jako ŚRODEK otworu (`a = off − w/2`), my jako
			// KRAWĘDŹ. Bez tej korekty każdy zaimportowany otwór był przesunięty
			// o pół szerokości — wychodziło to dopiero na regule „osprzęt w otworze".
			off: o.off - o.w / 2,
			width: o.w,
			height: o.h ?? 2.1,
			sill: o.sill ?? 0,
		});
	}

	// Obwody: unikalne nazwy z urządzeń i lamp. Moc, faza, zabezpieczenie i przekrój
	// biorą się z tabeli rozdzielnicy zapisu (gdy obwód tam jest) — bez nich ΔU nie
	// ma z czego się policzyć, a właśnie na ΔU i obciążalności stoi audyt bezpieczeństwa.
	const boardRows = new Map((save.circuits ?? []).map((r) => [r.name, r]));

	// Różnicówki: poprzednik trzyma w tabeli nazwę („RCD1"), nie obiekt. Tworzymy
	// po jednej na każdą nazwę z tabeli; obwody spoza tabeli lądują na pierwszej,
	// bo w zapisie v4 każdy obwód gniazdowy był oznaczony jako chroniony.
	const rcdIds = new Map<string, string>();
	const ensureRcd = (name: string): string => {
		const existing = rcdIds.get(name);
		if (existing) return existing;
		const rid = id("rcd");
		project.rcds.push({ id: rid, name, rating: 30, type: "A" });
		rcdIds.set(name, rid);
		return rid;
	};
	for (const row of save.circuits ?? []) if (row.rcd && row.rcd !== "—") ensureRcd(String(row.rcd));
	const defaultRcdId = () => ensureRcd(project.rcds[0]?.name ?? "RCD1");
	const circuitIds = new Map<string, string>();
	const ensureCircuit = (name: string): string => {
		const existing = circuitIds.get(name);
		if (existing) return existing;
		const kind = circuitKind(name);
		const defaults = circuitDefaults(kind);
		const row = boardRows.get(name);
		const mm2 = cableMm2(row?.cable);
		const cid = id("c");
		project.circuits.push({
			id: cid,
			name,
			kind,
			nr: project.circuits.length + 1,
			rcdId: row?.rcd && row.rcd !== "—" ? ensureRcd(String(row.rcd)) : defaultRcdId(),
			boardId: null,
			...defaults,
			...(row?.mcb ? { protection: row.mcb } : {}),
			...(mm2 ? { cableMm2: mm2 } : {}),
			kW: Number(row?.kW) || 0,
			phase: phaseOf(row?.faza, row?.u),
		});
		circuitIds.set(name, cid);
		return cid;
	};

	// Grupy sterowania: unikalne ctrl z zachowaniem nazw i kolorów z palety.
	const groupIds = new Map<string, string>();
	const ensureGroup = (name: string): string => {
		const existing = groupIds.get(name);
		if (existing) return existing;
		const gid = id("g");
		project.ctrlGroups.push({ id: gid, name, color: "#7dd3fc" });
		groupIds.set(name, gid);
		return gid;
	};

	let mechanisms = 0;
	let lamps = 0;

	// Rozdzielnica najpierw — trasy i audyt zakładają, że boards[0] istnieje.
	// W zapisie v4 RZ bywa naścienna: punkt liczony jak u poprzednika (off wzdłuż
	// ściany + odsunięcie na lico), żeby trasy startowały z realnego miejsca.
	for (const d of devicesIn) {
		if (d.type !== "rz") continue;
		if (d.wallId != null) {
			const wall = wallsIn.find((w, i) => (w.id ?? i) === d.wallId);
			if (!wall) {
				skipped.rz = (skipped.rz ?? 0) + 1;
				continue;
			}
			const dx = wall.x2 - wall.x1;
			const dy = wall.y2 - wall.y1;
			const len = Math.hypot(dx, dy);
			const t = len > 0 ? (d.off ?? 0) / len : 0;
			const nx = -dy / len;
			const ny = dx / len;
			const side = d.side === -1 ? -1 : 1;
			const dist = side * ((wall.t ?? 0.25) / 2 + 0.1);
			project.boards.push({
				id: id("brd"),
				levelId: level.id,
				name: "Rozdzielnica",
				at: { x: wall.x1 + dx * t + nx * dist, y: wall.y1 + dy * t + ny * dist },
			});
		} else if (d.x !== undefined && d.y !== undefined) {
			project.boards.push({
				id: id("brd"),
				levelId: level.id,
				name: "Rozdzielnica",
				at: { x: d.x, y: d.y },
			});
		}
	}

	const mechFromDevice = (d: LegacyDevice): Mechanism[] => {
		const buttons = d.buttons?.length
			? d.buttons
			: [{ label: "", ctrl: d.ctrl || "", type: d.type }];
		return buttons.map((b) => {
			const spec = MECH_TYPE[b.type ?? d.type] ?? MECH_TYPE[d.type];
			mechanisms++;
			return {
				id: id("mch"),
				kind: spec.kind,
				variant: spec.variant,
				circuitId: d.circuit ? ensureCircuit(d.circuit) : null,
				ctrlGroupId: b.ctrl ? ensureGroup(b.ctrl) : null,
				label: b.label || d.label || "",
			};
		});
	};

	/**
	 * Puszka przyjmuje mechanizmy: istniejąca w promieniu 6 cm (ta sama ściana
	 * i zbliżone `off`, albo wolnostojąca blisko punktu) dostaje je do siebie —
	 * tak bank gniazd z poprzednika staje się JEDNĄ puszką wielokrotną.
	 *
	 * Dopasowanie sprawdza też WYSOKOŚĆ (`FRAME_DH_MAX`). Poprzednik ma płaski
	 * rzut, więc łącznik na 1,05 m i gniazdo na 0,30 m pod nim mają identyczne
	 * `off` — bez tego warunku wchodziły jako jedna puszka na wysokości tego,
	 * który trafił pierwszy, i gniazdo po cichu jechało 75 cm w górę.
	 */
	const addToCluster = (
		d: LegacyDevice,
		match: (existing: Box) => boolean,
		fallbackAnchor: Box["anchor"],
	): void => {
		const mechs = mechFromDevice(d);
		const h = d.h ?? TYPE_H[d.type] ?? 0.3;
		const box = level.boxes.find((b) => match(b) && Math.abs(b.h - h) <= FRAME_DH_MAX);
		if (box) {
			box.mechanisms.push(...mechs);
			box.frameModules = Math.max(box.frameModules, box.mechanisms.length);
		} else {
			level.boxes.push({
				id: id("box"),
				anchor: fallbackAnchor,
				h,
				frameModules: mechs.length,
				mechanisms: mechs,
			});
		}
	};

	for (const d of devicesIn) {
		if (d.type === "rz") continue;
		const spec = MECH_TYPE[d.type];
		if (!spec) {
			skipped[d.type] = (skipped[d.type] ?? 0) + 1;
			continue;
		}

		// naścienny: kotwica parametryczna przenosi się 1:1, klaster po tej samej ścianie
		if (d.wallId != null && d.off !== undefined) {
			const mappedWallId = wallIdMap.get(d.wallId);
			if (!mappedWallId) {
				skipped[d.type] = (skipped[d.type] ?? 0) + 1;
				continue;
			}
			// stała lokalna zamiast `d.off!` — zwężenie typu ginie w domknięciu
			const off = d.off;
			addToCluster(
				d,
				(b) =>
					b.anchor.kind === "wall" &&
					b.anchor.wallId === mappedWallId &&
					Math.abs(b.anchor.off - off) <= CLUSTER_R,
				{ kind: "wall", wallId: mappedWallId, off, side: d.side === -1 ? -1 : 1 },
			);
			continue;
		}

		// wolnostojący: grupowanie po punkcie <6 cm
		const p = devicePoint(d);
		if (!p) {
			skipped[d.type] = (skipped[d.type] ?? 0) + 1;
			continue;
		}
		addToCluster(
			d,
			(b) => {
				if (b.anchor.kind !== "free") return false;
				return Math.hypot(b.anchor.x - p.x, b.anchor.y - p.y) <= CLUSTER_R;
			},
			{ kind: "free", x: p.x, y: p.y },
		);
	}

	for (const l of lampsIn) {
		lamps++;
		level.luminaires.push({
			id: id("lum"),
			at: { x: l.x, y: l.y },
			h: null,
			kind: "ceiling",
			ctrlGroupId: l.ctrl ? ensureGroup(l.ctrl) : null,
			circuitId: l.circuit ? ensureCircuit(l.circuit) : null,
			label: l.label ?? "",
		});
	}

	// Z całego wyposażenia interesują nas tylko wanny i brodziki — od ich obrysu
	// liczą się strefy PN-HD 60364-7-701. Reszta mebli nie ma w naszym modelu
	// żadnej reguły, więc trafia do „pominięte" zamiast puchnąć plik.
	// `prysz` to stary alias poprzednika na `prysznic`.
	const WET_TYPE: Record<string, WetFixture["kind"]> = {
		wanna: "bathtub",
		prysznic: "shower",
		prysz: "shower",
	};
	for (const f of furnIn) {
		const kind = WET_TYPE[f.type];
		if (!kind) {
			skipped[f.type] = (skipped[f.type] ?? 0) + 1;
			continue;
		}
		level.wetFixtures.push(
			WetFixture.parse({ id: id("wet"), kind, at: { x: f.x, y: f.y }, w: f.w, d: f.d, rot: f.rot }),
		);
	}

	// Obwód, który zasila WYŁĄCZNIE odbiorniki 400 V, jest trójfazowy — nawet gdy
	// nie ma go w tabeli rozdzielnicy zapisu (poprzednik trzymał tam tylko część
	// obwodów). Bez tego import zostawiał fazę L1, a metraż liczył 3 żyły zamiast 5.
	for (const circuit of project.circuits) {
		if (boardRows.has(circuit.name)) continue;
		const mine = level.boxes.flatMap((b) => b.mechanisms).filter((m) => m.circuitId === circuit.id);
		if (mine.length && mine.every((m) => IS_400V[m.kind])) circuit.phase = "3f";
	}

	for (const lab of labelsIn) {
		level.labels.push({ id: id("lab"), at: { x: lab.x, y: lab.y }, text: lab.text });
	}

	return {
		project,
		mechanisms,
		lamps,
		groups: project.ctrlGroups.length,
		circuits: project.circuits.length,
		skipped,
	};
}
