// The side view of a gun beside the ammo count, drawn from the dropped model (muzzle to the right): a bright outline, a dark body, and thin lines where one part stands out in front of another.
// After a change: node tools/build_guns.mjs
import fs from 'node:fs';
import path from 'node:path';
import { RP, getGun } from './load.mjs';
import { groundModel } from './size.mjs';
import { Model } from '../anchor_animations/lib/rig.mjs';
import { Canvas, drawPart } from '../anchor_animations/lib/render.mjs';
import { readPng, writePng } from '../anchor_animations/lib/png.mjs';

// In interface pixels. The gun fits into GUN, the rest is room for attachments that stick out. OUTLINE_SIZE is also in tools/build_ammo_hud.py.
export const OUTLINE_SIZE = [64, 23];
const GUN = { x: 1.5, y: 3, width: 50, height: 17 };
const DETAIL = 4, SMOOTH = 4, FAR = 4000;       // picture pixels per interface pixel, samples per picture pixel in each direction
const HOLE = 24, SPECK = 16, SHORT = 14;        // smaller holes are filled, smaller spots and shorter lines inside left out, in picture pixels
const LINE = 3, EDGE = 1.5;                     // the outline around the gun and the dark edge around that, in picture pixels
const STEP = 0.004;                             // a line inside needs a step this deep, as a part of the gun's length
const WHITE = [255, 255, 255, 255], DARK = [14, 16, 22, 255], BODY = [16, 18, 25, 205], INNER = [158, 170, 190, 255];

const level = { weapon_root: { rotation: undefined } };
function pose(model) {                          // the dropped guns are tilted, by the rotation of their root
	level.weapon_root.rotation = (model.bones.get('weapon_root')?.rotation || [0, 0, 0]).map(v => -v);
	return model.matrices(level);
}
function sideView(files, texture, width, height, perUnit, [midY, midZ]) {
	const canvas = new Canvas(width, height), cam = { eye: [FAR, midY, midZ], target: [0, midY, midZ], fov: Math.atan(height / 2 / perUnit / FAR) * 360 / Math.PI };
	const model = new Model(files), matrices = pose(model);
	for (const part of model.parts) drawPart(canvas, cam, part, matrices, { texture });
	return canvas;
}
function box(canvas) {
	let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1;
	for (let i = 0; i < canvas.depth.length; i++) if (canvas.depth[i] < Infinity) {
		const x = i % canvas.width, y = (i - x) / canvas.width;
		x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
	}
	return { x0, x1: x1 + 1, y0, y1: y1 + 1 };
}
// Areas of the same value that are smaller than `size` take the other value. `corners`: pixels that only touch at a corner belong together too.
function tidy(mask, w, h, value, size, corners) {
	const seen = new Uint8Array(w * h), around = [[1, 0], [-1, 0], [0, 1], [0, -1], ...(corners ? [[1, 1], [1, -1], [-1, 1], [-1, -1]] : [])];
	for (let start = 0; start < w * h; start++) {
		if (seen[start] || mask[start] !== value) continue;
		const area = [start]; seen[start] = 1; let edge = false;
		for (let k = 0; k < area.length; k++) {
			const i = area[k], x = i % w, y = (i - x) / w;
			for (const [dx, dy] of around) {
				const X = x + dx, Y = y + dy;
				if (X < 0 || Y < 0 || X >= w || Y >= h) { edge = true; continue; }
				const j = Y * w + X; if (!seen[j] && mask[j] === value) { seen[j] = 1; area.push(j); }
			}
		}
		if (area.length < size && !edge) for (const i of area) mask[i] = 1 - value;
	}
}
// The shape in picture pixels, and how far away each of them is
function shape(big, w, h) {
	const mask = new Uint8Array(w * h), depth = new Float32Array(w * h);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const hits = [];
		for (let j = 0; j < SMOOTH; j++) for (let i = 0; i < SMOOTH; i++) { const d = big.depth[(y * SMOOTH + j) * big.width + x * SMOOTH + i]; if (d < Infinity) hits.push(d); }
		mask[y * w + x] = hits.length >= SMOOTH * SMOOTH * 0.45 ? 1 : 0;
		depth[y * w + x] = hits.sort((a, b) => a - b)[hits.length >> 1] ?? 0;
	}
	tidy(mask, w, h, 0, HOLE); tidy(mask, w, h, 1, SPECK);
	return { mask, depth, at: (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1 };
}
function near({ at }, x, y, distance) {
	const r = Math.floor(distance);
	for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= distance * distance && at(x + i, y + j)) return true;
	return false;
}
/**
 * `part`: { model, texture } of an attachment that is modeled where it sits on this gun's dropped model. Its picture lies exactly over the gun's.
 */
export function outline(gun, part) {
	const g = getGun(gun), files = [groundModel(gun)], texture = readPng(path.join(RP, g.textures.ground + '.png'));
	// First roughly, to see how big the gun is and where.
	const rough = 24, W = 40 * rough, H = 24 * rough, b = box(sideView(files, texture, W, H, rough, [8, 0]));
	const across = (b.x1 - b.x0) / rough, down = (b.y1 - b.y0) / rough, perUnit = Math.min(GUN.width / across, GUN.height / down) * DETAIL * SMOOTH;
	const [w, h] = OUTLINE_SIZE.map(v => v * DETAIL), k = DETAIL * SMOOTH;
	// The gun's left end goes to GUN.x, and it is centered between top and bottom.
	const midZ = -((b.x0 - W / 2) / rough + (w * SMOOTH / 2 - GUN.x * k) / perUnit), midY = 8 - ((b.y0 + b.y1) / 2 - H / 2) / rough + ((GUN.y + GUN.height / 2) * k - h * SMOOTH / 2) / perUnit;
	const draw = (models, picture) => shape(sideView(models, picture, w * SMOOTH, h * SMOOTH, perUnit, [midY, midZ]), w, h);
	const whole = draw(files, texture), s = part ? draw([part.model], readPng(part.texture)) : whole, { at, depth } = s;
	const lines = new Uint8Array(w * h), sides = [[1, 0], [-1, 0], [0, 1], [0, -1]];
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		if (at(x, y) && sides.every(([i, j]) => at(x + i, y + j)) && sides.some(([i, j]) => depth[(y + j) * w + x + i] - depth[y * w + x] > across * STEP)) lines[y * w + x] = 1;
	}
	tidy(lines, w, h, 1, SHORT, true);
	const out = { width: w, height: h, data: new Uint8Array(w * h * 4) };
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const color = at(x, y) ? (lines[y * w + x] ? INNER : BODY)
			: near(s, x, y, LINE) ? WHITE
			: near(s, x, y, LINE + EDGE) && !(part && near(whole, x, y, LINE)) ? DARK : null;      // the edge of an attachment doesn't cut into the gun
		if (color) out.data.set(color, (y * w + x) * 4);
	}
	return out;
}
// Writes the picture if it looks different. Returns whether it did (or with `check` would have to).
export function savePicture(file, picture, { check }) {
	const old = fs.existsSync(file) ? readPng(file) : null;
	if (old && old.width === picture.width && old.height === picture.height && Buffer.compare(Buffer.from(old.data), Buffer.from(picture.data)) === 0) return false;
	if (!check) writePng(file, picture, { alpha: true });
	return true;
}
