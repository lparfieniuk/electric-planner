import { describe, expect, it } from "vitest";
import { parseDxf } from "./dxf";
import { asciiFold, DXF_LAYERS, levelToDxf } from "./dxf-export";
import {
	createBox,
	createLevel,
	createMechanism,
	createProject,
	createStair,
	createWall,
	createWetFixture,
} from "./project";

const sample = () => {
	const p = createProject();
	const level = p.levels[0];
	level.walls.push(
		createWall({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.2),
		createWall({ x: 4, y: 0 }, { x: 4, y: 3 }, 0.2),
	);
	level.boxes.push(createBox({ kind: "free", x: 1, y: 1 }, 0.3, [createMechanism("socket")]));
	level.luminaires.push({
		id: "l1",
		at: { x: 2, y: 1.5 },
		h: null,
		kind: "ceiling",
		ctrlGroupId: null,
		circuitId: null,
		label: "",
	});
	level.wetFixtures.push(createWetFixture("bathtub", { x: 3, y: 2 }));
	level.labels.push({ id: "lab", at: { x: 2, y: 2 }, text: "ŁAZIENKA" });
	return { p, level };
};

describe("eksport DXF", () => {
	it("nasz własny import czyta ten plik i odtwarza ściany w tych samych metrach", () => {
		const { p, level } = sample();
		const drawing = parseDxf(levelToDxf(p, level));
		// jednostka bierze się z nagłówka, nie ze zgadywania rozmiaru rysunku
		expect(drawing.unitSource).toBe("header");
		expect(drawing.unitScale).toBe(1);
		const straight = drawing.polylines.find(
			(line) =>
				line.length === 2 && Math.abs(line[0].x - 0) < 1e-6 && Math.abs(line[1].x - 4) < 1e-6,
		);
		expect(straight).toBeDefined();
		// po drodze tam i z powrotem y zostaje takie samo — a nie lustrzane
		expect(straight?.[0].y).toBeCloseTo(0, 6);
	});

	it("oś Y w pliku jest odwrócona: u nas rośnie w dół, w DXF w górę", () => {
		const p = createProject();
		const level = p.levels[0];
		level.walls.push(createWall({ x: 0, y: 0 }, { x: 0, y: 3 }, 0.2));
		const lines = levelToDxf(p, level).split("\r\n");
		const i = lines.indexOf("21");
		expect(Number(lines[i + 1])).toBeCloseTo(-3, 6);
	});

	it("każda warstwa dostaje swoje elementy, a plik kończy się na EOF", () => {
		const { p, level } = sample();
		const dxf = levelToDxf(p, level);
		for (const layer of [DXF_LAYERS.walls, DXF_LAYERS.boxes, DXF_LAYERS.luminaires, DXF_LAYERS.wet])
			expect(dxf).toContain(layer);
		expect(dxf.trimEnd().endsWith("EOF")).toBe(true);
	});

	it("schody: bieg na swojej kondygnacji z opisem, na piętrze obrys otworu", () => {
		const { p, level } = sample();
		const upper = createLevel("Piętro", 3.0);
		p.levels.push(upper);
		level.stairs.push({ ...createStair({ x: 0.5, y: 0.5 }), steps: 16 });
		const own = levelToDxf(p, level);
		expect(own).toContain(DXF_LAYERS.stairs);
		// 3,00 m / 16 = 187,5 mm → 188 po zaokrągleniu
		expect(own).toContain("16 x 188 / 260");
		// otwór na piętrze: cztery boki obrysu, bez opisu
		const up = levelToDxf(p, upper).split("\r\n");
		const stairLines = up.filter((l, i) => l === DXF_LAYERS.stairs && up[i - 1] === "8");
		expect(stairLines).toHaveLength(4);
	});

	it("polskie znaki w opisach schodzą do ASCII — R12 nie gwarantuje UTF-8", () => {
		expect(asciiFold("ŁAZIENKA — żółć")).toBe("LAZIENKA - zolc");
		// znak spoza mapy nadal schodzi do "?", zamiast psuć plik
		expect(asciiFold("100 €")).toBe("100 ?");
		const { p, level } = sample();
		expect(levelToDxf(p, level)).toContain("LAZIENKA");
	});
});
