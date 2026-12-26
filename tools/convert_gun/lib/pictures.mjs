// Pictures for whoever has to decide which cube is what: views from fixed sides with a ruler in the model's own coordinates.
import { Canvas, drawPart, project } from '../../anchor_animations/lib/render.mjs';
import { boxOf } from './source.mjs';
import { fileCube } from './project.mjs';

const FONT = Object.fromEntries('0:75557 1:26227 2:71747 3:71717 4:55711 5:74717 6:74757 7:71111 8:75757 9:75717 A:25755 B:65656 C:34443 D:65556 E:74647 F:74644 G:34553 H:55755 I:72227 J:11152 K:55655 L:44447 M:57755 N:65555 O:25552 P:65644 Q:25563 R:65655 S:34216 T:72222 U:55557 V:55552 W:55775 X:55255 Y:55222 Z:71247 -:00700 .:00002 _:00007 ,:00024 (:12221 ):42224 /:11244 +:02720 =:07070'.split(' ').map(s => [s[0], s.slice(2)]));
export function write(canvas, text, x, y, color = [20, 20, 20], size = 2) {
	for (const ch of String(text).toUpperCase()) {
		[...(FONT[ch] || '00000')].forEach((row, j) => { for (let i = 0; i < 3; i++) if (+row >> (2 - i) & 1) for (let a = 0; a < size; a++) for (let b = 0; b < size; b++) dot(canvas, x + i * size + a, y + j * size + b, color); });
		x += 4 * size;
	}
	return x;
}
function dot(c, x, y, color) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < c.width && y < c.height) c.data.set([...color, 255], (y * c.width + x) * 4); }
const FAR = 2000;
// Where the eye is, what is up, and which axes go across and up in the picture.
export const VIEWS = {
	right: { eye: [1, 0, 0], up: [0, 1, 0], across: 2, down: 1 }, left: { eye: [-1, 0, 0], up: [0, 1, 0], across: 2, down: 1 },
	top: { eye: [0, 1, 0], up: [-1, 0, 0], across: 2, down: 0 }, bottom: { eye: [0, -1, 0], up: [1, 0, 0], across: 2, down: 0 },
	front: { eye: [0, 0, -1], up: [0, 1, 0], across: 0, down: 1 }, back: { eye: [0, 0, 1], up: [0, 1, 0], across: 0, down: 1 }
};
const nice = v => [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].find(n => n >= v) || 200;

// textures: of the source; colorOf(cube) paints in one colour instead; points: { name: [x, y, z] }; box: what has to be in view.
export function drawView(cubes, side, { width = 1400, textures, colorOf, points = {}, box = boxOf(cubes), ruler = true, title = side, bg = [205, 212, 220], scale } = {}) {
	const v = VIEWS[side], edge = ruler ? 34 : 6, spanA = box.hi[v.across] - box.lo[v.across], spanB = box.hi[v.down] - box.lo[v.down];
	const k = scale || (width - 2 * edge) / spanA, canvas = new Canvas(Math.ceil(spanA * k) + 2 * edge, Math.ceil(spanB * k) + 2 * edge, bg);
	const cam = { eye: box.mid.map((m, i) => m + v.eye[i] * FAR), target: box.mid, up: v.up, fov: Math.atan(canvas.height / 2 / k / FAR) * 360 / Math.PI };
	const at = (a, b) => { const p = [...box.mid]; p[v.across] = a; p[v.down] = b; return project(canvas, cam, p); };
	if (ruler) {
		const step = nice(45 / k);
		for (let a = Math.ceil(box.lo[v.across] / step) * step; a <= box.hi[v.across] + 1e-6; a += step) { const [x] = at(a, box.mid[v.down]); for (let y = 14; y < canvas.height - 14; y++) dot(canvas, x, y, [180, 188, 198]); const t = String(+a.toFixed(1)); write(canvas, t, x - t.length * 4, canvas.height - 12); }
		for (let b = Math.ceil(box.lo[v.down] / step) * step; b <= box.hi[v.down] + 1e-6; b += step) { const [, y] = at(box.mid[v.across], b); for (let x = 28; x < canvas.width - 6; x++) dot(canvas, x, y, [180, 188, 198]); write(canvas, +b.toFixed(1), 1, y - 5); }
	}
	drawCubes(canvas, cam, cubes, { textures, colorOf });
	for (const [name, p] of Object.entries(points)) {
		const [x, y] = project(canvas, cam, p);
		canvas.dotAt(x, y, [255, 255, 255], 5); canvas.dotAt(x, y, [220, 0, 0], 3);
		const tx = x + 8 + name.length * 8 > canvas.width ? x - 10 - name.length * 8 : x + 8; // left of the point at the right edge
		write(canvas, name, tx + 1, y - 4, [255, 255, 255]); write(canvas, name, tx, y - 5, [170, 0, 0]);
	}
	write(canvas, `${title}  (across ${'XYZ'[v.across]}, up ${'XYZ'[v.down]})`, 34, 2);
	return canvas;
}
export function drawCubes(canvas, cam, cubes, { textures, colorOf } = {}) {
	const groups = new Map();
	for (const c of cubes) {
		const color = colorOf?.(c), sides = Object.entries(c.faces);
		for (const t of color || !textures ? [null] : new Set(sides.map(([, f]) => f.texture))) {
			const key = color ? color.join() : t;
			if (!groups.has(key)) groups.set(key, { color, texture: t === null ? null : textures[t], bones: [] });
			groups.get(key).bones.push({ name: 'c' + c.index, matrix: c.matrix, cubes: [fileCube(c, t === null ? undefined : t)] });
		}
	}
	for (const g of groups.values()) drawPart(canvas, cam, { bones: g.bones, size: g.texture ? [g.texture.width, g.texture.height] : [1, 1] }, new Map(g.bones.map(b => [b.name, b.matrix])), g.texture ? { texture: g.texture } : { color: g.color || [190, 190, 190] });
}
export function stack(pictures, columns = 1, bg = [205, 212, 220]) {
	const rows = [];
	for (let i = 0; i < pictures.length; i += columns) rows.push(pictures.slice(i, i + columns));
	const wide = r => r.reduce((s, p) => s + p.width + 6, 0), high = r => Math.max(...r.map(p => p.height)) + 6;
	const out = new Canvas(Math.max(...rows.map(wide)), rows.reduce((s, r) => s + high(r), 0), bg);
	let y = 0;
	for (const r of rows) { let x = 0; for (const p of r) { out.blit(p, x, y); x += p.width + 6; } y += high(r); }
	return out;
}
export const PALETTE = [[214, 72, 62], [46, 134, 222], [240, 160, 30], [40, 167, 100], [155, 89, 182], [22, 160, 160], [232, 100, 170], [120, 90, 40]];
