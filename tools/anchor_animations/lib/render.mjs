// A small software renderer: draws posed models from the first-person camera measured in game
// (see tools/blockbench/minecraft_first_person_view.js) or from a free camera.
import { apply, add, sub, mul, dot, cross, norm, matMul, fileRotation, translation, flip } from './math.mjs';

export const FIRST_PERSON = { eye: [0, 27.53, 0], target: [0, 27.53, 100], fov: 70 };
const LIGHT = norm([0.35, 1, -0.45]);

export class Canvas {
	constructor(width, height, bg = [120, 150, 180]) {
		this.width = width; this.height = height;
		this.data = new Uint8Array(width * height * 4); this.depth = new Float32Array(width * height).fill(Infinity);
		for (let i = 0; i < width * height; i++) this.data.set([...bg, 255], i * 4);
	}
	dotAt(x, y, color, r = 2) {
		for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const X = Math.round(x) + i, Y = Math.round(y) + j; if (X >= 0 && Y >= 0 && X < this.width && Y < this.height) this.data.set([...color, 255], (Y * this.width + X) * 4); }
	}
	blit(src, ox, oy) {
		for (let y = 0; y < src.height; y++) this.data.set(src.data.subarray(y * src.width * 4, (y + 1) * src.width * 4), ((y + oy) * this.width + ox) * 4);
	}
}

const view = cam => {
	const f = norm(sub(cam.target, cam.eye)), r = norm(cross(f, cam.up || [0, 1, 0])), u = cross(r, f);
	return p => { const d = sub(p, cam.eye); return [dot(d, r), dot(d, u), dot(d, f)]; };
};
export function project(canvas, cam, p) {
	const [x, y, z] = view(cam)(p), k = canvas.height / 2 / Math.tan(cam.fov * Math.PI / 360);
	return z > 0.01 ? [canvas.width / 2 + x / z * k, canvas.height / 2 - y / z * k, z] : null;
}

// Corners per face: top-left, top-right, bottom-right, bottom-left as seen from outside.
const FACES = {
	north: [[1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]], south: [[0, 1, 1], [1, 1, 1], [1, 0, 1], [0, 0, 1]],
	east: [[1, 1, 1], [1, 1, 0], [1, 0, 0], [1, 0, 1]], west: [[0, 1, 0], [0, 1, 1], [0, 0, 1], [0, 0, 0]],
	up: [[1, 1, 1], [0, 1, 1], [0, 1, 0], [1, 1, 0]], down: [[1, 0, 0], [0, 0, 0], [0, 0, 1], [1, 0, 1]]
};

export function drawPart(canvas, cam, part, matrices, { texture, color, hide, lit, overlay } = {}) {
	const toView = view(cam), k = canvas.height / 2 / Math.tan(cam.fov * Math.PI / 360), near = 0.3;
	for (const bone of part.bones) {
		if (!bone.cubes || hide?.(bone.name)) continue;
		const m = matrices.get(bone.name);
		if (Math.abs(m[0]) + Math.abs(m[1]) + Math.abs(m[2]) < 1e-3) continue;
		for (const c of bone.cubes) {
			const inf = c.inflate || 0, o = c.origin, s = c.size;
			const lo = [-(o[0] + s[0]) - inf, o[1] - inf, o[2] - inf], hi = [-o[0] + inf, o[1] + s[1] + inf, o[2] + s[2] + inf];
			let cm = m;
			if (c.rotation) { const p = flip(c.pivot || [0, 0, 0]); cm = matMul(m, matMul(matMul(translation(p), fileRotation(c.rotation)), translation(p.map(v => -v)))); }
			for (const [face, corners] of Object.entries(FACES)) {
				const uv = c.uv && !Array.isArray(c.uv) ? c.uv[face] : null;
				if (c.uv && !Array.isArray(c.uv) && !uv) continue;
				const world = corners.map(q => apply(cm, q.map((b, i) => b ? hi[i] : lo[i])));
				const n = norm(cross(sub(world[1], world[0]), sub(world[3], world[0])));
				const shade = lit ? 1 : 0.55 + 0.45 * Math.abs(dot(n, LIGHT));
				let poly = world.map((w, i) => {
					const t = uv ? [uv.uv[0] + (i === 1 || i === 2 ? uv.uv_size[0] : 0), uv.uv[1] + (i > 1 ? uv.uv_size[1] : 0)] : [0, 0];
					return [...toView(w), ...t];
				});
				const clipped = [];
				for (let i = 0; i < poly.length; i++) {
					const a = poly[i], b = poly[(i + 1) % poly.length];
					if (a[2] > near) clipped.push(a);
					if ((a[2] > near) !== (b[2] > near)) { const f = (near - a[2]) / (b[2] - a[2]); clipped.push(a.map((v, j) => v + (b[j] - v) * f)); }
				}
				if (clipped.length < 3) continue;
				const pts = clipped.map(p => [canvas.width / 2 + p[0] / p[2] * k, canvas.height / 2 - p[1] / p[2] * k, 1 / p[2], p[3] / p[2], p[4] / p[2]]);
				for (let i = 1; i + 1 < pts.length; i++) triangle(canvas, pts[0], pts[i], pts[i + 1], shade, texture, color, part.size, lit, overlay);
			}
		}
	}
}

function triangle(cv, a, b, c, shade, tex, color, size, lit, overlay) {
	const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
	if (Math.abs(area) < 1e-6) return;
	const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)), x1 = Math.min(cv.width - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5));
	const y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)), y1 = Math.min(cv.height - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
	for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
		const px = x + 0.5, py = y + 0.5;
		const wc = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / area, wb = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / area, wa = 1 - wb - wc;
		if (wa < 0 || wb < 0 || wc < 0) continue;
		const iz = wa * a[2] + wb * b[2] + wc * c[2], z = 1 / iz, i = y * cv.width + x;
		if (z >= cv.depth[i]) continue;
		let r = color?.[0] ?? 200, g = color?.[1] ?? 200, bl = color?.[2] ?? 200;
		if (tex) {
			const u = (wa * a[3] + wb * b[3] + wc * c[3]) * z / size[0] * tex.width, v = (wa * a[4] + wb * b[4] + wc * c[4]) * z / size[1] * tex.height;
			const ti = (Math.max(0, Math.min(tex.height - 1, Math.floor(v))) * tex.width + Math.max(0, Math.min(tex.width - 1, Math.floor(u)))) * 4;
			if (tex.data[ti + 3] < (lit ? 1 : 100)) continue;
			r = tex.data[ti]; g = tex.data[ti + 1]; bl = tex.data[ti + 2];
			if (overlay) {
				const tint = (v, channel) => v * (1 - overlay.a) + 255 * channel * overlay.a;
				r = tint(r, overlay.r); g = tint(g, overlay.g); bl = tint(bl, overlay.b);
			}
		}
		cv.depth[i] = z;
		cv.data[i * 4] = Math.min(255, r * shade); cv.data[i * 4 + 1] = Math.min(255, g * shade); cv.data[i * 4 + 2] = Math.min(255, bl * shade);
	}
}
