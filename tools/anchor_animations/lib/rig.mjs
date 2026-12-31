// Bones, poses and animation playback, the way the game does it.
import { readJson } from './json.mjs';
import { IDENTITY, chain, matMul, translation, scaling, fileRotation, flip, add, apply } from './math.mjs';

export class Model {
	constructor(files) {
		this.bones = new Map(); // merged skeleton of all files
		this.parts = [];        // { name, bones: [...with cubes] } one per geometry
		for (const file of [].concat(files)) {
			for (const geo of readJson(file)['minecraft:geometry']) {
				this.parts.push({ name: geo.description.identifier, size: [geo.description.texture_width, geo.description.texture_height], bones: geo.bones });
				for (const b of geo.bones) {
					const known = this.bones.get(b.name);
					if (known) { Object.assign(known.locators, b.locators); continue; }
					this.bones.set(b.name, { name: b.name, parent: b.parent, pivot: b.pivot || [0, 0, 0], rotation: b.rotation || [0, 0, 0], locators: { ...b.locators } });
				}
			}
		}
	}

	// pose: { bone: { rotation, position, scale } } in file values. Returns Map bone -> scene matrix.
	matrices(pose = {}) {
		const done = new Map();
		const visit = name => {
			if (done.has(name)) return done.get(name);
			const b = this.bones.get(name);
			const m = matMul(b.parent ? visit(b.parent) : IDENTITY, this.local(name, pose[name]));
			done.set(name, m);
			return m;
		};
		for (const name of this.bones.keys()) visit(name);
		return done;
	}

	matrix(name, pose) {
		let m = IDENTITY;
		for (let b = this.bones.get(name); b; b = this.bones.get(b.parent)) m = matMul(this.local(b.name, pose[b.name]), m);
		return m;
	}

	// Transform of one bone relative to its parent.
	local(name, p) {
		const b = this.bones.get(name), pivot = flip(b.pivot);
		const rot = p?.rotation ? add(b.rotation, p.rotation) : b.rotation;
		let m = translation(add(pivot, p?.position ? flip(p.position) : [0, 0, 0]));
		m = matMul(m, fileRotation(rot));
		if (p?.scale !== undefined) {
			const s = Array.isArray(p.scale) ? p.scale : [p.scale, p.scale, p.scale];
			if (s.some(v => v !== 1)) m = matMul(m, scaling(s));
		}
		return matMul(m, translation(pivot.map(v => -v)));
	}

	point(name, filePoint, pose) { return apply(this.matrix(name, pose), flip(filePoint)); }
	isUnder(name, ancestor) {
		for (let b = this.bones.get(name); b; b = this.bones.get(b.parent)) if (b.name === ancestor) return true;
		return false;
	}
}

// ---- Molang, enough for this pack ----
const deg = Math.PI / 180;
const MATH = {
	cos: x => Math.cos(x * deg), sin: x => Math.sin(x * deg), atan: x => Math.atan(x) / deg,
	pow: Math.pow, sqrt: Math.sqrt, abs: Math.abs, round: Math.round, exp: Math.exp, min: Math.min, max: Math.max, floor: Math.floor,
	clamp: (x, a, b) => Math.max(a, Math.min(b, x)), mod: (a, b) => a % b, lerp: (a, b, t) => a + (b - a) * t
};
const cache = new Map();
const never = () => 0;
const zeroes = o => new Proxy(o, { get: (t, k) => k in t ? t[k] : k === 'graphics_mode_is_any' ? never : 0, has: () => true });
export function molang(expr, vars = {}) {
	if (typeof expr === 'number') return expr;
	if (!cache.has(expr)) {
		const js = expr.replace(/\b(variable|query)\./gi, s => s[0].toLowerCase() + '.').replace(/\b(v|q|math)\.([a-z_]\w*)/gi, (s, a, b) => a.toLowerCase() + '.' + b.toLowerCase());
		cache.set(expr, new Function('v', 'q', 'math', 'return +(' + js + ')'));
	}
	return cache.get(expr)(zeroes(vars.v || {}), zeroes(vars.q || {}), MATH);
}

export const SPRINT_HZ = 1.8;
export const WALK_HZ = 1.35;
// Phase is measured in full strides, the same units as run_high in preview.mjs.
export function strideAt(phase, weight = 1) {
	const a = phase * 2 * Math.PI;
	return { stride_cos: weight * Math.cos(a), stride_sin: weight * Math.sin(a), step_cos: weight * Math.cos(2 * a), step_sin: weight * Math.sin(2 * a) };
}

const vec = (v, vars) => (Array.isArray(v) ? v : [v, v, v]).map(x => molang(x, vars));
const isKeyed = t => t && typeof t === 'object' && !Array.isArray(t);

// Value of one channel at `time`, including two quirks of the game: a smooth key without "pre" is approached as if pre
// were 0, and after the last key a smooth curve runs on instead of holding the value.
export function sampleTrack(track, time, vars) {
	if (!isKeyed(track)) return vec(track, vars);
	const keys = Object.entries(track).map(([t, k]) => {
		const o = isKeyed(k);
		return { t: +t, smooth: o && k.lerp_mode === 'catmullrom', pre: o ? (k.pre ?? null) : k, post: o ? (k.post ?? k.pre) : k };
	}).sort((a, b) => a.t - b.t);
	if (time <= keys[0].t) return vec(keys[0].t === time ? keys[0].post : (keys[0].pre ?? 0), vars);
	const last = keys[keys.length - 1];
	if (time >= last.t && !(last.smooth && keys.length > 1)) return vec(last.post, vars);
	let i = 0;
	while (i < keys.length - 2 && keys[i + 1].t <= time) i++;
	const a = keys[i], b = keys[i + 1], f = (time - a.t) / (b.t - a.t);
	const A = vec(a.post, vars);
	const B = vec(b.pre ?? (b.smooth && a.smooth ? b.post : 0), vars);
	if (!a.smooth && !b.smooth) return A.map((v, k) => v + (B[k] - v) * f);
	const P = keys[i - 1] ? vec(keys[i - 1].post, vars) : A, N = keys[i + 2] ? vec(keys[i + 2].pre ?? keys[i + 2].post, vars) : B;
	return A.map((v, k) => {
		const p0 = P[k], p1 = v, p2 = B[k], p3 = N[k];
		return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
	});
}

// Pose of an animation at `time`. Later animations in a list override the same channel, or add to it
// when they don't have override_previous_animation.
export function samplePose(animations, time, vars = {}) {
	const pose = {};
	for (const anim of [].concat(animations)) {
		const env = { v: vars.v, q: { anim_time: time, ...vars.q } };
		for (const [bone, channels] of Object.entries(anim.bones || {})) {
			const out = pose[bone] ??= {};
			for (const [channel, track] of Object.entries(channels)) {
				const value = sampleTrack(track, time, env);
				out[channel] = !out[channel] || anim.override_previous_animation ? value : channel === 'scale' ? out[channel].map((v, i) => v * value[i]) : add(out[channel], value);
			}
		}
	}
	return pose;
}

// What the game shows while it blends between two poses: every channel by itself, angles the short way round.
export function mixPoses(from, to, share) {
	const out = {}, none = { rotation: [0, 0, 0], position: [0, 0, 0], scale: [1, 1, 1] };
	for (const bone of new Set([...Object.keys(from), ...Object.keys(to)])) {
		out[bone] = {};
		for (const channel of Object.keys(none)) {
			const a = from[bone]?.[channel] ?? none[channel], b = to[bone]?.[channel] ?? none[channel];
			out[bone][channel] = a.map((v, i) => {
				let d = b[i] - v;
				if (channel === 'rotation') d -= 360 * Math.round(d / 360);
				return v + d * share;
			});
		}
	}
	return out;
}
// How far the blend out of a controller state is after `time` seconds, from 0 to 1. Returns { share(time), length }.
export function blendOf(state) {
	const b = state.blend_transition ?? 0;
	if (typeof b === 'number') return { share: t => b ? Math.min(1, t / b) : 1, length: b };
	const keys = Object.entries(b).map(([t, v]) => [+t, 1 - v]), length = keys[keys.length - 1][0];
	return { length, share: t => {
		const i = keys.findIndex(k => k[0] > t);
		if (i < 0) return 1;
		const [p, q] = [keys[i - 1], keys[i]];
		return p[1] + (q[1] - p[1]) * (t - p[0]) / (q[0] - p[0]);
	} };
}
