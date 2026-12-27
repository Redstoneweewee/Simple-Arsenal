// The picture of the gun in the menus: from the right side, muzzle up to the right, on a transparent background, like the icons the pack has.
import { Canvas } from '../../anchor_animations/lib/render.mjs';
import { apply, chain, norm, sub, dot, cross } from '../../anchor_animations/lib/math.mjs';
import { corners, bbRotation } from './source.mjs';
import { drawCubes } from './pictures.mjs';

// Found by comparing with the outlines of the pack's own icons.
export const ICON_VIEW = { yaw: -21, pitch: 36, roll: -30 };
const HEIGHT = 128, WIDTH = 128, SMOOTH = 4;
export function drawIcon(cubes, textures, { yaw, pitch, roll } = ICON_VIEW, height = HEIGHT, width = WIDTH) {
	const turn = bbRotation([0, yaw, 0]), rad = Math.PI / 180;
	const dir = apply(turn, [Math.cos(pitch * rad), Math.sin(pitch * rad), 0]), f = dir.map(v => -v), r0 = norm(cross(f, [0, 1, 0])), u0 = cross(r0, f);
	const c = Math.cos(roll * rad), s = Math.sin(roll * rad), up = u0.map((v, i) => v * c - r0[i] * s), right = norm(cross(f, up)), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
	for (const cube of cubes) for (const p of corners(cube)) [dot(p, right), dot(p, up)].forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); });
	const k = Math.min(height / (hi[1] - lo[1]), width / (hi[0] - lo[0])) * SMOOTH, w = Math.max(1, Math.round((hi[0] - lo[0]) * k / SMOOTH)), h = Math.max(1, Math.round((hi[1] - lo[1]) * k / SMOOTH));
	const big = new Canvas(w * SMOOTH, h * SMOOTH), target = [0, 1, 2].map(i => right[i] * (lo[0] + hi[0]) / 2 + up[i] * (lo[1] + hi[1]) / 2), FAR = 2000;
	drawCubes(big, { eye: target.map((v, i) => v + dir[i] * FAR), target, up, fov: Math.atan(big.height / 2 / k / FAR) * 360 / Math.PI }, cubes, { textures });
	// Square, because the game stretches an icon to the size of the slot.
	const side = Math.max(w, h), left = (side - w) >> 1, top = (side - h) >> 1, out = { width: side, height: side, data: new Uint8Array(side * side * 4) };
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const sum = [0, 0, 0]; let n = 0;
		for (let j = 0; j < SMOOTH; j++) for (let i = 0; i < SMOOTH; i++) { const at = (y * SMOOTH + j) * big.width + x * SMOOTH + i; if (big.depth[at] < Infinity) { n++; for (let q = 0; q < 3; q++) sum[q] += big.data[at * 4 + q]; } }
		if (n) out.data.set([...sum.map(v => Math.round(v / n)), Math.round(255 * n / SMOOTH ** 2)], ((y + top) * side + x + left) * 4);
	}
	return out;
}
