// Vectors are [x, y, z]. Matrices are row-major 3x4 arrays: [r00 r01 r02 tx, r10 ... ].
//
// Two coordinate systems meet here:
//   file  - what the geometry and animation JSON contain
//   scene - real space as you see it (and as Blockbench draws it): x is the file's x negated
// All math happens in scene space. Convert only when reading or writing JSON.
// A file rotation [rx, ry, rz] is the scene rotation Rz(rz) * Ry(-ry) * Rx(-rx).
const D = Math.PI / 180;

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a, b, t) => Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * t) : a + (b - a) * t;
export const dist = (a, b) => len(sub(a, b));
export const flip = p => [-p[0], p[1], p[2]]; // file position <-> scene position

export const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export function matMul(a, b) {
	const r = new Array(12);
	for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++)
		r[i * 4 + j] = a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0);
	return r;
}
export const chain = (...m) => m.reduce(matMul);
export const apply = (m, p) => [0, 4, 8].map(i => m[i] * p[0] + m[i + 1] * p[1] + m[i + 2] * p[2] + m[i + 3]);
export const applyDir = (m, p) => [0, 4, 8].map(i => m[i] * p[0] + m[i + 1] * p[1] + m[i + 2] * p[2]);
export const translation = p => [1, 0, 0, p[0], 0, 1, 0, p[1], 0, 0, 1, p[2]];
export const scaling = s => [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0];
export const rotationOnly = m => [m[0], m[1], m[2], 0, m[4], m[5], m[6], 0, m[8], m[9], m[10], 0];

// Inverse of a rotation + translation matrix (no scale).
export function invertRigid(m) {
	const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0];
	const t = applyDir(r, [m[3], m[7], m[11]]);
	r[3] = -t[0]; r[7] = -t[1]; r[11] = -t[2];
	return r;
}

// The same with one scale in all directions.
export function invertSimilar(m) {
	const s2 = m[0] ** 2 + m[4] ** 2 + m[8] ** 2, r = invertRigid(m);
	return r.map(v => v / s2);
}

export function fileRotation([rx, ry, rz]) {
	const a = -rx * D, b = -ry * D, c = rz * D;
	const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
	return [
		cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, 0,
		sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, 0,
		-sb, cb * sa, cb * ca, 0
	];
}

// The file rotation of a scene rotation matrix. `near` picks the equal angles closest to a previous
// key, so that interpolated tracks don't spin the long way round.
export function toFileRotation(m, near) {
	const sb = Math.max(-1, Math.min(1, -m[8]));
	let a, b = Math.asin(sb), c;
	if (Math.abs(sb) < 0.99999) { a = Math.atan2(m[9], m[10]); c = Math.atan2(m[4], m[0]); }
	else { a = Math.atan2(-m[6], m[5]); c = 0; }
	const first = [-a / D, -b / D, c / D];
	if (!near) return first;
	const second = [first[0] + 180, 180 - first[1], first[2] + 180];
	const wrap = v => v.map((x, i) => x - 360 * Math.round((x - near[i]) / 360));
	const cost = v => v.reduce((s, x, i) => s + (x - near[i]) ** 2, 0);
	const [p, q] = [wrap(first), wrap(second)];
	return cost(p) <= cost(q) ? p : q;
}

// Rotation matrix whose columns are the scene axes x, y, z.
export const fromAxes = (x, y, z) => [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0];
export const axis = (m, i) => [m[i], m[4 + i], m[8 + i]];

// Rotation by `deg` around a scene axis.
export function aroundAxis(u, deg) {
	const [x, y, z] = norm(u), c = Math.cos(deg * D), s = Math.sin(deg * D), k = 1 - c;
	return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, 0,
		y * x * k + z * s, c + y * y * k, y * z * k - x * s, 0,
		z * x * k - y * s, z * y * k + x * s, c + z * z * k, 0];
}

export function toQuat(m) {
	const t = m[0] + m[5] + m[10];
	let q;
	if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m[9] - m[6]) / s, (m[2] - m[8]) / s, (m[4] - m[1]) / s, s / 4]; }
	else if (m[0] > m[5] && m[0] > m[10]) { const s = Math.sqrt(1 + m[0] - m[5] - m[10]) * 2; q = [s / 4, (m[1] + m[4]) / s, (m[2] + m[8]) / s, (m[9] - m[6]) / s]; }
	else if (m[5] > m[10]) { const s = Math.sqrt(1 + m[5] - m[0] - m[10]) * 2; q = [(m[1] + m[4]) / s, s / 4, (m[6] + m[9]) / s, (m[2] - m[8]) / s]; }
	else { const s = Math.sqrt(1 + m[10] - m[0] - m[5]) * 2; q = [(m[2] + m[8]) / s, (m[6] + m[9]) / s, s / 4, (m[4] - m[1]) / s]; }
	return q;
}
export function fromQuat([x, y, z, w]) {
	const l = Math.hypot(x, y, z, w); x /= l; y /= l; z /= l; w /= l;
	return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0,
		2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0,
		2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0];
}
export function slerp(a, b, t) {
	let d = a.reduce((s, v, i) => s + v * b[i], 0);
	if (d < 0) { b = b.map(v => -v); d = -d; }
	if (d > 0.9995) return a.map((v, i) => v + (b[i] - v) * t);
	const th = Math.acos(d), s = Math.sin(th);
	return a.map((v, i) => (v * Math.sin((1 - t) * th) + b[i] * Math.sin(t * th)) / s);
}
// Shortest angle in degrees between two rotations.
export function angleBetween(a, b) {
	const r = matMul(invertRigid(rotationOnly(a)), rotationOnly(b));
	return Math.acos(Math.max(-1, Math.min(1, (r[0] + r[5] + r[10] - 1) / 2))) / D;
}
