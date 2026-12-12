// Timing helpers: easing, springs, keyframe reduction.
import { lerp, sub, len } from './math.mjs';

export const clamp01 = x => Math.max(0, Math.min(1, x));
export const ease = {
	linear: x => x,
	smooth: x => x * x * x * (x * (6 * x - 15) + 10), // starts and ends gently
	out: x => 1 - (1 - x) ** 3,                       // snaps away, arrives gently
	in: x => x * x * x,                               // builds up speed, hits hard
	fall: x => x * x,
	inout: x => x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2
};

// keys: [{ t, v: number[], ease }]. The ease belongs to the move towards that key.
export function follow(keys, t) {
	if (t <= keys[0].t) return keys[0].v;
	for (let i = 1; i < keys.length; i++) if (t < keys[i].t) {
		const a = keys[i - 1], b = keys[i];
		return lerp(a.v, b.v, (ease[b.ease] || ease.smooth)((t - a.t) / (b.t - a.t)));
	}
	return keys[keys.length - 1].v;
}

// Runs a target through a damped spring, which gives weight, overshoot and settling.
//   frequency  how fast the gun reacts (Hz)
//   damping    below 1 overshoots, 1 does not
//   kicks      [{ t, v }] sudden pushes (speed per second), e.g. a magazine hitting home
// The start and end of the clip are exact, so that it blends into the next animation.
export function spring(target, length, { frequency, damping, kicks = [], settle = 0.18 }) {
	const step = 1 / 480, w = 2 * Math.PI * frequency, n = Math.round(length / step);
	let x = [...target(0)], v = x.map(() => 0);
	const out = [x];
	for (let i = 1; i <= n; i++) {
		const t = i * step, goal = target(t), before = target(t - step);
		for (const k of kicks) if (k.t > t - step && k.t <= t) v = v.map((s, j) => s + (k.v[j] || 0));
		const a = x.map((p, j) => w * w * (goal[j] - p) + 2 * damping * w * ((goal[j] - before[j]) / step * 0.65 - v[j]));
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
