// Turns a timeline (who is where, when) into animation tracks.
import { add, sub, mul, norm, len, lerp, matMul, chain, apply, applyDir, translation, invertRigid, rotationOnly, aroundAxis, axis, flip, IDENTITY } from './math.mjs';
import { clamp01, ease, follow, spring, reduce } from './motion.mjs';
import { angles, armFrame, mixFrames } from './stage.mjs';

const RATE = 60;
const position = m => [m[3], m[7], m[11]];
const round = v => v.map(x => +x.toFixed(3) + 0);
export const HANDS = {
	left: { bone: 'magazine_leftArm', grip: 'grip_left' },
	right: { bone: 'charge_rightArm', grip: 'grip_right' }
};

// Hand frame in gun space. The forearm points from the palm to `shoulder` (view space). A locator that is
// turned in Blockbench turns the whole arm around the palm by the same amount.
function handFrame(stage, palm, locator, gun, shoulder, up) {
	const back = invertRigid(rotationOnly(gun));
	const frame = armFrame(palm, applyDir(back, sub(shoulder, apply(gun, palm))), applyDir(back, up));
	if (!locator?.turn) return frame;
	return chain(translation(palm), locator.turn, translation(mul(palm, -1)), frame);
}

// How the hands hold this gun whenever nothing special happens. In first person that is fixed to the gun, so
// that nothing slips while the game blends between hold, run, hipfire and aim. In third person the shoulders
// are visible, so every pose gets its own.
export function restingArms(stage, pose) {
	if (stage.person === 'first') pose = 'hipfire';
	const cache = stage.resting ??= {};
	if (cache[pose]) return cache[pose];
	const { shoulders, poses } = stage.settings, gun = stage.gunMatrix(poses[pose]), out = {};
	for (const [side, { grip }] of Object.entries(HANDS)) {
		const frame = stage.anchorMatrix(grip);
		out[side] = handFrame(stage, position(frame), { turn: stage.turnOf(grip) }, gun, shoulders[side], [0, 1, 0]);
	}
	return cache[pose] = out;
}
export function restingArmValues(stage, pose) {
	const r = restingArms(stage, pose);
	return Object.fromEntries(Object.entries(HANDS).map(([side, { bone }]) => [bone, mapValues(stage.armValues(bone, r[side]), round)]));
}
const mapValues = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));

// ---- places ----
// A magazine place is the displacement of the magazine from its seat, in gun space:
//   'seated' | { move: [right, up, back], rock: degrees } | { view: [x, y, z], turn: [yaw, pitch, roll] }
// `rock` swings the magazine around settings.magazine.hinge; `view` is a spot on the screen.
function magazineFrame(stage, place, gun) {
	if (place === 'seated') return IDENTITY;
	const grab = stage.has('magazine') ? stage.anchorInGun('magazine') : [0, 0, 0];
	if (place.view) {
		const rotation = matMul(rotationOnly(invertRigid(gun)), angles(...(place.turn || [0, 0, 0])));
		return chain(translation(apply(invertRigid(gun), place.view)), rotation, translation(mul(grab, -1)));
	}
	const hinge = flip(stage.settings.magazine.hinge || [-6, 18, -5]);
	return chain(translation(place.move || [0, 0, 0]), translation(hinge), aroundAxis([1, 0, 0], place.rock || 0), translation(mul(hinge, -1)));
}

// A hand place is the name of an anchor, optionally with an offset in gun space, or a spot on the screen:
//   'grip_left' | { on: 'smack', offset: [right, up, back] } | { view: [x, y, z] }
function handPlace(stage, place, gun, parts) {
	if (place.view) return { palm: apply(invertRigid(gun), place.view), reach: place.reach || 0, size: place.size };
	const name = place.on || place, frame = stage.anchorMatrix(name, parts);
	return { palm: place.offset ? add(position(frame), place.offset) : position(frame), reach: stage.settings.reach[name] || 0, size: stage.settings.size[name], locator: { turn: stage.turnOf(name) } };
}

// Position along a list of stays [{ on, from, to }]: at rest on each place from `from` to `to`, and on the
// way in between. Both ends of a move keep following their anchor while the hand travels.
function travel(stays, t, arcs) {
	let i = stays.findIndex(s => t <= s.to);
	if (i < 0) i = stays.length - 1;
	if (t >= stays[i].from || i === 0) return { a: stays[i], b: stays[i], f: 0 };
	const a = stays[i - 1], b = stays[i], f = (t - a.to) / (b.from - a.to);
	return { a, b, f: (ease[b.ease] || ease.smooth)(f), arc: Math.sin(Math.PI * clamp01(f)) };
}

/* timeline:
	length
	gun     [{ t, pose, ease }]       pose: name in settings.poses or [yaw, pitch, roll, x, y, z]
	kicks   [{ t, v }]                sudden pushes on the gun, same six numbers per second
	magazine [{ t, at, ease, jump }]  where the magazine is; jump: true = it is suddenly there
	hidden  [[from, to], ...]         while the magazine is not drawn
	left, right  [{ on, from, to, ease, arc }]  where the hands are; arc [x, y, z]: bulge of the path, on screen
	parts   { bone: { position|rotation: [{ t, v, ease }] } }
	base    the pose that the clip starts from and returns to, 'hold' if left out
	start, end   'hold' or 'ready'    which neighbour the arms have to match
	Returns { bone: { rotation|position|scale: track } } plus debug samples. */
export function buildClip(stage, line) {
	const { settings } = stage, n = Math.round(line.length * RATE);
	const pose = p => typeof p === 'string' ? settings.poses[p] : p;
	const keys = line.gun.map(k => ({ ...k, v: pose(k.pose) }));
	const gunAt = line.still ? t => follow(keys, t) : spring(t => follow(keys, t), line.length, { ...settings.spring, kicks: line.kicks });
	const times = [...new Set([...Array.from({ length: n + 1 }, (_, i) => +(i / RATE).toFixed(4)), line.length,
		// and the exact moments at which something starts or stops
		...[line.magazine || [], ...Object.values(line.parts || {}).flatMap(Object.values)].flatMap(k => Array.isArray(k) ? k.map(x => x.t) : []),
		...[...(line.left || []), ...(line.right || [])].flatMap(s => [s.from, s.to])])].filter(t => t <= line.length).sort((a, b) => a - b);

	// The arms of the hold pose, seen as shoulders on screen. They ease towards the real shoulders once the gun moves.
	const base = line.base || 'hold', rest = restingArms(stage, base), reach = 24;
	const holdGun = stage.gunMatrix(settings.poses[base]);
	const held = Object.fromEntries(Object.keys(HANDS).map(side => {
		const m = matMul(holdGun, rest[side]);
		return [side, { shoulder: add(position(m), mul(axis(m, 1), reach)), up: axis(m, 2) }];
	}));
	const loose = t => {
		if (stage.person === 'third') return 1;
		const a = line.start === 'ready' ? 1 : ease.smooth(clamp01(t / (line.loosen ?? 0.35)));
		const b = line.end === 'ready' ? 1 : ease.smooth(clamp01((line.length - t) / (line.tighten ?? 0.35)));
		return Math.min(a, b);
	};

	const tracks = {}, debug = [];
	const put = (bone, channel, t, v, jump) => ((tracks[bone] ??= {})[channel] ??= []).push({ t, v, jump });
	const near = {};
	const solve = (t, before) => {
		const gun = stage.gunMatrix(gunAt(t)), parts = {};
		for (const [bone, channels] of Object.entries(line.parts || {}))
			parts[bone] = mapValues(channels, k => typeof k === 'function' ? k(t) : follow(k, t));
		let magazine;
		if (line.magazine) {
			const list = line.magazine;
			let i = list.findIndex(k => before ? k.t >= t : k.t > t);
			if (i < 0) i = list.length;
			const a = list[Math.max(0, i - 1)], b = list[i];
			magazine = magazineFrame(stage, a.at, gun);
			if (b && !b.jump && i > 0) magazine = mixFrames(magazine, magazineFrame(stage, b.at, gun), (ease[b.ease] || ease.smooth)((t - a.t) / (b.t - a.t)));
			parts.magazine = stage.partValues('magazine', magazine, near.magazine);
		}
		const w = loose(t), hands = {};
		for (const [side, { grip }] of Object.entries(HANDS)) {
			const stays = line[side] || [{ on: grip, from: 0, to: line.length }];
			const { a, b, f, arc } = travel(stays, t);
			const A = handPlace(stage, a.on, gun, parts), B = f ? handPlace(stage, b.on, gun, parts) : A;
			let palm = lerp(A.palm, B.palm, f);
			if (arc && b.arc) palm = add(palm, mul(applyDir(invertRigid(rotationOnly(gun)), b.arc), arc));
			const from = stay => settings.shoulders[stay.on.on || stay.on] || settings.shoulders[side];
			const shoulder = lerp(held[side].shoulder, lerp(from(a), from(b), f), w), up = norm(lerp(held[side].up, [0, 1, 0], w));
			let frame = handFrame(stage, palm, A.locator, gun, shoulder, up);
			if (f) frame = mixFrames(frame, handFrame(stage, palm, B.locator, gun, shoulder, up), f);
			const reach = mul(axis(frame, 1), lerp(A.reach, B.reach, f));
			hands[side] = { frame: matMul(translation(reach), frame), size: lerp(A.size ?? 1, B.size ?? 1, f) };
		}
		return { gun, parts, magazine, hands };
	};
	for (const t of times) {
		const jump = (line.magazine || []).some(k => k.jump && k.t === t);
		const before = jump && solve(t, true), now = solve(t);
		const record = (bone, value, old) => { for (const c of ['rotation', 'position', 'scale']) if (value[c]) put(bone, c, t, value[c], old?.[c]); };
		const p = stage.moverValues(now.gun, near.mover || [20, 0, -20]); near.mover = p.rotation;
		record(stage.mover, p);
		for (const [bone, value] of Object.entries(now.parts)) record(bone, value, before && bone === 'magazine' ? before.parts.magazine : undefined);
		if (now.parts.magazine) near.magazine = now.parts.magazine.rotation;
		for (const [side, { bone }] of Object.entries(HANDS)) {
			const value = stage.armValues(bone, now.hands[side].frame, near[side], now.hands[side].size);
			near[side] = value.rotation;
			record(bone, value, before && stage.armValues(bone, before.hands[side].frame, near[side], before.hands[side].size));
		}
		debug.push({ t, ...now });
	}
	const bones = {};
	for (const [bone, channels] of Object.entries(tracks)) for (const [channel, samples] of Object.entries(channels))
		(bones[bone] ??= {})[channel] = toTrack(samples, channel === 'rotation' ? 0.35 : 0.035);
	if (line.hidden) (bones.magazine ??= {}).scale = stepTrack(line.hidden, line.length);
	return { bones, samples: tracks, debug };
}

const stamp = t => { const s = String(+t.toFixed(4)); return s.includes('.') ? s : s + '.0'; };
export function toTrack(samples, tolerance) {
	if (samples.every(s => !s.jump && len(sub(s.v, samples[0].v)) < tolerance / 4)) return round(samples[0].v);
	return Object.fromEntries(reduce(samples, tolerance).map(s => [stamp(s.t), s.jump ? { pre: round(s.jump), post: round(s.v) } : round(s.v)]));
}
// Scale 0 during the given spans and 1 elsewhere, without growing or shrinking in between.
function stepTrack(spans, length) {
	const hidden = t => spans.some(([a, b]) => t >= a && t < b) ? [0, 0, 0] : [1, 1, 1];
	const out = { '0.0': hidden(0) };
	for (const t of [...new Set(spans.flat())].sort((a, b) => a - b)) if (t > 0 && t < length) out[stamp(t)] = { pre: hidden(t - 1e-6), post: hidden(t) };
	return out;
}
