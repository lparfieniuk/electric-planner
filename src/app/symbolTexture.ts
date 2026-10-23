/**
 * Symbol normowy z rzutu jako tekstura do widoku 3D.
 *
 * **Dlaczego tak, a nie własne symbole przestrzenne.** PN-EN 60617-11 opisuje
 * rysunek architektoniczny — rzut. Symbolu „gniazda w 3D" ta norma nie zna
 * i żadna inna też nie, więc narysowanie przestrzennego gniazdka byłoby
 * wymyśleniem konwencji i podaniem jej elektrykowi jako normowej
 * (`CLAUDE.md` §7, `docs/NORMY.md` §1). Zamiast tego bierzemy **ten sam symbol
 * co na rzucie** i naklejamy go na ścianę: to nie jest nowy zapis, tylko ten
 * sam znak pokazany tam, gdzie faktycznie wisi urządzenie.
 *
 * Skutek uboczny, który jest tu najważniejszy: `drawBox` zostaje JEDYNĄ
 * implementacją symboli. Poprawka kształtu w `symbols.ts` — a mamy ich jeszcze
 * kilka do zrobienia, bo część pozycji jest 🟡 — wchodzi do obu widoków naraz.
 */
import * as THREE from "three";
import type { MechanismKind } from "@/core/model";
import { drawBox, drawLuminaire } from "./symbols";

/** Bok tekstury [px]. Potęga dwójki, żeby GPU nie musiał jej skalować. */
const TEX_SIZE = 128;

/**
 * Ile pikseli tekstury przypada na jednostkę rysunku `symbols.ts`. Symbole są
 * tam liczone w pikselach ekranu rzutu (promień gniazda 5,5; łącznik krzyżowy
 * z dźwigniami sięga ~12 w każdą stronę), więc pole rysunku ma tu ~26 jednostek
 * boku. Zmierzone: przy 2,2 symbol zajmował 20% kafelka i z odległości kilku
 * metrów znikał.
 */
const SYMBOL_ZOOM = 4.6;

/**
 * Przesunięcie w dół [jednostki rysunku]. `drawBox` rysuje symbol W GÓRĘ od
 * punktu zaczepienia (bo na rzucie ściana jest nad nim), więc bez tego symbol
 * wychodziłby górą poza kafelek.
 */
const SYMBOL_LIFT = 7;

const cache = new Map<string, THREE.CanvasTexture>();
/** Proporcje plakietek podpisów — szerokość zależy od tekstu, więc nie jest stała. */
const labelAspects = new Map<string, number>();

/**
 * Tekstura z symbolem osprzętu. Wynik jest keszowany — puszek na kondygnacji
 * bywa sto, a rodzajów kilka, więc bez tego rysowalibyśmy to samo sto razy
 * przy każdym przerysowaniu sceny.
 */
export function symbolTexture(
	kind: MechanismKind,
	variant: string,
	count: number,
): THREE.CanvasTexture | null {
	const key = `${kind}|${variant}|${count}`;
	const hit = cache.get(key);
	if (hit) return hit;

	const canvas = document.createElement("canvas");
	canvas.width = TEX_SIZE;
	canvas.height = TEX_SIZE;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;

	ctx.scale(SYMBOL_ZOOM, SYMBOL_ZOOM);
	// `drawBox` rysuje symbol tak, jakby ściana była NAD punktem (kąt domyślny),
	// więc punkt zaczepienia idzie do górnej części kafelka — dokładnie tam,
	// gdzie w 3D jest lico ściany, a symbol wybrzusza się w stronę patrzącego.
	const center = {
		x: TEX_SIZE / SYMBOL_ZOOM / 2,
		y: TEX_SIZE / SYMBOL_ZOOM / 2 + SYMBOL_LIFT,
	};
	drawBox(ctx, center, kind, count, false, -Math.PI / 2, variant);

	const tex = new THREE.CanvasTexture(canvas);
	// bez tego symbol rozmywa się przy zbliżeniu do ściany
	tex.anisotropy = 4;
	tex.needsUpdate = true;
	cache.set(key, tex);
	return tex;
}

/** Tekstura z symbolem oprawy oświetleniowej — ta sama droga co dla puszek. */
export function luminaireTexture(kind: string): THREE.CanvasTexture | null {
	const key = `lum|${kind}`;
	const hit = cache.get(key);
	if (hit) return hit;

	const canvas = document.createElement("canvas");
	canvas.width = TEX_SIZE;
	canvas.height = TEX_SIZE;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	ctx.scale(SYMBOL_ZOOM, SYMBOL_ZOOM);
	const c = TEX_SIZE / SYMBOL_ZOOM / 2;
	drawLuminaire(ctx, { x: c, y: c }, kind, false);

	const tex = new THREE.CanvasTexture(canvas);
	tex.anisotropy = 4;
	tex.needsUpdate = true;
	cache.set(key, tex);
	return tex;
}

/** Wysokość pola tekstu podpisu [px] i margines wewnętrzny plakietki. */
const LABEL_H = 64;
const LABEL_PAD = 12;

/**
 * Podpis do sceny 3D — tekst na ciemnej plakietce, jako tekstura.
 *
 * Trzy.js nie umie tekstu bez biblioteki (`troika-three-text` przez `drei`),
 * a my potrzebujemy krótkich liczb, nie typografii — kafelek z płótna kosztuje
 * dwadzieścia linii zamiast dwudziestu zależności (docs/RESEARCH-PLANNERY.md §6).
 *
 * `aspect` wraca razem z teksturą, bo plakietka musi mieć proporcje tekstu —
 * inaczej „0,30 m" i „Gniazdo 230 V" byłyby tak samo szerokie i jedno z nich
 * rozciągnięte.
 */
function makeLabel(text: string): { texture: THREE.CanvasTexture; aspect: number } | null {
	const measure = document.createElement("canvas").getContext("2d");
	if (!measure) return null;
	const font = `500 ${LABEL_H * 0.5}px system-ui, sans-serif`;
	measure.font = font;
	const width = Math.ceil(measure.measureText(text).width) + LABEL_PAD * 2;

	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = LABEL_H;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
	ctx.beginPath();
	ctx.roundRect(0, 0, width, LABEL_H, 10);
	ctx.fill();
	ctx.font = font;
	ctx.fillStyle = "#e2e8f0";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillText(text, width / 2, LABEL_H / 2);

	const tex = new THREE.CanvasTexture(canvas);
	tex.anisotropy = 4;
	tex.needsUpdate = true;
	return { texture: tex, aspect: width / LABEL_H };
}

/**
 * Podpis do sceny 3D — tekst na ciemnej plakietce, jako tekstura.
 *
 * Three.js nie umie tekstu bez biblioteki (`troika-three-text` przez `drei`),
 * a my potrzebujemy krótkich liczb, nie typografii — kafelek z płótna kosztuje
 * dwadzieścia linii zamiast dwudziestu zależności (docs/RESEARCH-PLANNERY.md §6).
 *
 * `aspect` wraca razem z teksturą, bo plakietka musi mieć proporcje tekstu —
 * inaczej „0,30 m" i „Gniazdo 230 V" byłyby tak samo szerokie i jedno z nich
 * rozciągnięte.
 *
 * **Tylko dla tekstów, które się powtarzają** — prowadnice, etykiety osprzętu.
 * Podpis zmieniający się z ruchem myszy idzie przez `transientLabelTexture`.
 */
export function labelTexture(
	text: string,
): { texture: THREE.CanvasTexture; aspect: number } | null {
	const key = `label|${text}`;
	const hit = cache.get(key);
	const cachedAspect = labelAspects.get(key);
	if (hit && cachedAspect) return { texture: hit, aspect: cachedAspect };

	const made = makeLabel(text);
	if (!made) return null;
	cache.set(key, made.texture);
	labelAspects.set(key, made.aspect);
	return made;
}

/** Jedyna żywa plakietka podpisu zmiennego — poprzednia idzie do zwolnienia. */
let transient: { text: string; texture: THREE.CanvasTexture; aspect: number } | null = null;

/**
 * Podpis, który zmienia się z każdym ruchem myszy — wysokość ducha przy
 * wyłączonej wysokości standardowej idzie za kursorem, więc co centymetr jest
 * nowy tekst. Keszowanie takiego podpisu to wyciek: kilkaset tekstur na
 * kondygnację, których nic nie zwalnia do końca sesji. Zamiast tego jedno
 * miejsce — nowa plakietka zwalnia poprzednią.
 */
export function transientLabelTexture(
	text: string,
): { texture: THREE.CanvasTexture; aspect: number } | null {
	if (transient?.text === text) return { texture: transient.texture, aspect: transient.aspect };
	const made = makeLabel(text);
	if (!made) return null;
	transient?.texture.dispose();
	transient = { text, ...made };
	return made;
}

/** Zwalnia tekstury z pamięci GPU — do wywołania przy odmontowaniu sceny. */
export function disposeSymbolTextures(): void {
	for (const tex of cache.values()) tex.dispose();
	cache.clear();
	labelAspects.clear();
	transient?.texture.dispose();
	transient = null;
}
