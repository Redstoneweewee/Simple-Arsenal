// Timing helpers: easing, springs, keyframe reduction.
import { lerp, sub, len } from './math.mjs';

export const clamp01 = x => Math.max(0, Math.min(1, x));
export const ease = {
	linear: x => x,
	smooth: x => x * x * x * (x * (6 * x - 15) + 10), // starts and ends gently
	out: x => 1 - (1 - x) ** 3 * (1 + 3 * x),         // off quickly, then slower and slower
	in: x => x * x * x * (4 - 3 * x),                 // builds up speed and brakes late
	fall: x => x * x,
	fling: x => speedCurve(FLING)(x), // a quick pull, then a long swing that runs out
	spin: x => { const a = 0.22; return (x < a ? x * x / (2 * a) : x > 1 - a ? 1 - a - (1 - x) ** 2 / (2 * a) : x - a / 2) / (1 - a); }, // even speed, short start and stop
	inout: x => x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2
};

const FLING = [[0, 0], [0.1, 0.5], [0.2, 0.95], [0.3, 1], [0.45, 0.72], [0.65, 0.6], [0.85, 0.35], [1, 0]];
// Progress (0 to 1) of a move whose speed follows a drawn curve. points: [[time 0..1, speed], ...], any scale.
const curves = new Map();
export function speedCurve(points) {
	if (curves.has(points)) return curves.get(points);
	const n = 400, done = [0], speed = x => {
		const i = Math.min(points.length - 2, Math.max(0, points.findIndex(p => p[0] > x) - 1)), [a, b] = [points[i], points[i + 1]];
		const slope = j => j <= 0 || j >= points.length - 1 ? 0 : (points[j + 1][1] - points[j - 1][1]) / (points[j + 1][0] - points[j - 1][0]);
		const w = b[0] - a[0], f = (x - a[0]) / w, g = 1 - f; // smooth between the points as well
		return Math.max(0, (1 + 2 * f) * g * g * a[1] + f * g * g * w * slope(i) + f * f * (3 - 2 * f) * b[1] - f * f * g * w * slope(i + 1));
	};
	for (let i = 0; i < n; i++) done.push(done[i] + speed((i + 0.5) / n));
	const curve = x => { const f = clamp01(x) * n, i = Math.min(n - 1, Math.floor(f)); return (done[i] + (done[i + 1] - done[i]) * (f - i)) / done[n]; };
	curves.set(points, curve);
	return curve;
}

// Carry velocity through a pose when both adjacent moves continue in the same direction.
// The harmonic mean limits the faster move's influence. Reversals, holds and explicitly
// timed moves still come to rest. Only use this for the overall pose, not contact tracks.
export function flowingKeys(keys) {
	return keys.map((key, i) => {
		const prev = keys[i - 1], next = keys[i + 1];
		if (!prev || !next || key.ease || next.ease) return key;
		const velocity = key.v.map((v, j) => {
			const a = (v - prev.v[j]) / (key.t - prev.t), b = (next.v[j] - v) / (next.t - key.t);
			return a * b > 0 ? 2 * a * b / (a + b) : 0;
		});
		return { ...key, velocity };
	});
}

// Quintic Hermite tangent. Acceleration vanishes at each end, as it does in ease.smooth.
const tangent = x => x * (1 - x) ** 3 * (1 + 3 * x);

// keys: [{ t, v: number[], ease }]. The ease belongs to the move towards that key.
export function follow(keys, t) {
	if (t <= keys[0].t) return keys[0].v;
	for (let i = 1; i < keys.length; i++) if (t < keys[i].t) {
		const a = keys[i - 1], b = keys[i];
		const span = b.t - a.t, x = (t - a.t) / span;
		const value = lerp(a.v, b.v, (ease[b.ease] || ease.smooth)(x));
		if (!a.velocity && !b.velocity) return value;
		return value.map((v, j) => v + span * (tangent(x) * (a.velocity?.[j] || 0) - tangent(1 - x) * (b.velocity?.[j] || 0)));
	}
	return keys[keys.length - 1].v;
}

// Runs a target through a damped spring, which gives weight, overshoot and settling.
//   frequency  how fast the gun reacts (Hz)
//   damping    below 1 overshoots, 1 does not
//   pace       how much quicker or slower than `frequency` each of the numbers is. Different ones turn a straight move into an arc
//   kicks      [{ t, v, quick }] short pushes (speed per second), e.g. a magazine hitting home. They build up within
//              PUSH seconds, or within `quick` if it is there.
// The start and end of the clip are exact, so that it blends into the next animation.
const PUSH = 0.07;
const pushed = x => { x = clamp01(x); return x - Math.sin(2 * Math.PI * x) / (2 * Math.PI); };
export function spring(target, length, { frequency, damping, pace = [], kicks = [], settle = 0.18 }) {
	const step = 1 / 480, W = j => 2 * Math.PI * frequency * (pace[j] ?? 1), n = Math.round(length / step);
	let x = [...target(0)], v = x.map(() => 0);
	const out = [x];
	for (let i = 1; i <= n; i++) {
		const t = i * step, goal = target(t), before = target(t - step);
		for (const k of kicks) {
			const part = pushed((t - k.t) / (k.quick || PUSH)) - pushed((t - step - k.t) / (k.quick || PUSH));
			if (part) v = v.map((s, j) => s + (k.v[j] || 0) * part);
		}
		const a = x.map((p, j) => W(j) * W(j) * (goal[j] - p) + 2 * damping * W(j) * ((goal[j] - before[j]) / step * 0.65 - v[j]));
		v = v.map((s, j) => s + a[j] * step);
		x = x.map((p, j) => p + v[j] * step);
		out.push(x);
	}
	return t => {
		const f = Math.max(0, Math.min(n, t / step)), i = Math.floor(f), value = i >= n ? out[n] : lerp(out[i], out[i + 1], f - i);
		const s = ease.smooth(clamp01((t - length + settle) / settle));
		return s ? lerp(value, target(t), s) : value;
	};
}

// A slow wandering for things that a person holds up: they are never quite still. `size` says how far each number goes.
// Nothing at the start and the end of the clip, so that clips still fit together.
export function drift(size, length) {
	const wave = (t, j) => 0.62 * Math.sin(2 * Math.PI * (0.55 + 0.07 * j) * t + 2.1 * j) + 0.38 * Math.sin(2 * Math.PI * (1.13 - 0.09 * j) * t + 1.3 * j + 0.7);
	return t => { const part = ease.smooth(clamp01(Math.min(t, length - t) / Math.min(0.5, length / 2))); return size.map((s, j) => s * part * wave(t, j)); };
}

// Keeps only the samples needed to stay within `tolerance` when the game interpolates linearly.
// samples: [{ t, v, jump }]. `jump` holds the value before a sudden change at that time.
export function reduce(samples, tolerance) {
	const keep = new Set([0, samples.length - 1]);
	const split = (a, b) => {
		let worst = 0, at = -1;
		for (let i = a + 1; i < b; i++) {
			const f = (samples[i].t - samples[a].t) / (samples[b].t - samples[a].t);
			const e = len(sub(samples[i].v, lerp(samples[a].v, samples[b].jump || samples[b].v, f)));
			if (e > worst) { worst = e; at = i; }
		}
		if (worst > tolerance) { keep.add(at); split(a, at); split(at, b); }
	};
	const cuts = [0, ...samples.map((s, i) => s.jump ? i : -1).filter(i => i > 0), samples.length - 1];
	cuts.forEach((c, i) => { keep.add(c); if (i) split(cuts[i - 1], c); });
	return [...keep].sort((a, b) => a - b).map(i => samples[i]);
}

// ---- smooth keys ----
// The game draws a curve through `catmullrom` keys. It has no corners only if the keys are evenly spaced, because the
// speed at a key is taken from both neighbours as if they were equally far away. So a track gets one spacing, the widest
// that stays within `tolerance`. Where nothing moves the keys in between are left out, which changes nothing.
const curveAt = (keys, t) => {
	let i = 0;
	while (i < keys.length - 2 && keys[i + 1].t <= t) i++;
	const a = keys[i], b = keys[i + 1], f = (t - a.t) / (b.t - a.t), A = a.v, B = b.pre || b.v;
	if (!a.smooth && !b.smooth) return lerp(A, B, f);
	const P = keys[i - 1]?.v || A, N = keys[i + 2] ? keys[i + 2].pre || keys[i + 2].v : B;
	return A.map((p1, k) => 0.5 * (2 * p1 + (B[k] - P[k]) * f + (2 * P[k] - 5 * p1 + 4 * B[k] - N[k]) * f * f + (3 * p1 - P[k] - 3 * B[k] + N[k]) * f * f * f));
};
const STILL = 0.06, GUARD = 1 / 120; // a sudden change sits between two linear keys, so that no curve is drawn across it
// samples: [{ t, v, jump }], dense. Returns [{ t, v, pre, smooth }].
// `differ(a, b)` says how far apart two values are. Angles need one that looks at the real turn: close to 90 degrees the three
// numbers can swing a lot while the bone hardly moves.
export function smoothKeys(samples, tolerance, differ = (a, b) => len(sub(a, b))) {
	const at = (t, from, to) => {
		let i = from;
		while (i < to - 1 && samples[i + 1].t <= t) i++;
		const a = samples[i], b = samples[i + 1];
		return lerp(a.v, i + 1 === to && b.jump ? b.jump : b.v, (t - a.t) / (b.t - a.t));
	};
	// A stretch of at least STILL seconds without movement also ends a run: both sides can then have a spacing of their own.
	const stops = [], last = samples.length - 1;
	for (let a = 0; a < last;) {
		let b = a;
		while (b < last && !samples[b + 1].jump && len(sub(samples[b + 1].v, samples[a].v)) < 1e-3) b++;
		if (samples[b].t - samples[a].t >= STILL) {
			if (a > 0 && !samples[a].jump) stops.push(a + Math.round((b - a) / 4));
			if (b < last) stops.push(b - Math.round((b - a) / 4));
		}
		a = Math.max(a + 1, b);
	}
	const cuts = [...new Set([0, ...samples.map((s, i) => s.jump ? i : -1).filter(i => i > 0), ...stops, last])].sort((a, b) => a - b), out = [];
	for (let c = 1; c < cuts.length; c++) {
		const [from, to] = [cuts[c - 1], cuts[c]], jumpFrom = !!samples[from].jump, jumpTo = !!samples[to].jump;
		if (!jumpFrom && !jumpTo && samples.slice(from, to + 1).every(s => len(sub(s.v, samples[from].v)) < 1e-3)) continue; // nothing moves
		const start = samples[from].t + (jumpFrom ? GUARD : 0), end = samples[to].t - (jumpTo ? GUARD : 0);
		const span = end - start, most = Math.max(2, Math.ceil(span * 120));
		const inside = samples.slice(from, to + 1).filter(s => s.t >= start && s.t <= end);
		let keys;
		for (let n = Math.min(most, Math.max(2, Math.ceil(span * 4))); ; n = Math.min(most, n + Math.max(1, Math.round(n / 8)))) {
			keys = Array.from({ length: n + 1 }, (_, i) => ({ t: start + span * i / n, v: at(start + span * i / n, from, to), smooth: true }));
			if (n === most || inside.every(s => differ(curveAt(keys, s.t), s.v) <= tolerance)) break;
		}
		const same = (a, b) => len(sub(a.v, b.v)) < 1e-4;
		keys = keys.filter((k, i) => i < 2 || i > keys.length - 3 || ![-2, -1, 1, 2].every(d => same(k, keys[i + d])));
		if (jumpFrom) { keys[0].smooth = false; out.push({ t: samples[from].t, v: samples[from].v, pre: samples[from].jump }); }
		if (jumpTo) keys[keys.length - 1].smooth = false;
		out.push(...keys.filter((k, i) => i || !out.length || out[out.length - 1].t < k.t - 1e-6));
	}
	if (out[0].t > 0) out.unshift({ t: 0, v: samples[0].v, smooth: true });
	return out;
}
// Keeps the last value until `end`. After the last smooth key the game doesn't stop: it draws the curve on, and a magazine
// that sat in the gun comes out again. With three equal keys at the end the curve is flat, also beyond them.
export function holdUntil(keys, end) {
	const last = keys[keys.length - 1];
	if (!last.smooth || last.t >= end) return keys;
	return [...keys, ...[last.t + Math.min(0.05, (end - last.t) / 2), end].map(t => ({ t, v: last.v, smooth: true }))];
}
