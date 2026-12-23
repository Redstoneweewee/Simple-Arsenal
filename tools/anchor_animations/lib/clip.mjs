// Turns a timeline (who is where, when) into animation tracks.
import { add, sub, mul, dot, cross, norm, len, lerp, matMul, chain, apply, applyDir, translation, invertRigid, rotationOnly, aroundAxis, axis, flip, toQuat, fromQuat, fileRotation, IDENTITY } from './math.mjs';
import { clamp01, ease, follow, flowingKeys, spring, speedCurve, drift, smoothKeys, holdUntil } from './motion.mjs';
import { angles, armFrame, mixFrames } from './stage.mjs';

// Every clip holds its last pose this much longer. The controller blends into the next animation after
// the action is over, and the clip has to be still playing then.
export const BUFFER = 1;
export const clipLength = line => line.length + BUFFER;
const RATE = 240; // how finely a clip is worked out before the keys are chosen
const position = m => [m[3], m[7], m[11]];
const round = v => v.map(x => +x.toFixed(3) + 0);
const HANDS = {
	left: { bone: 'magazine_leftArm', grip: 'grip_left' },
	right: { bone: 'charge_rightArm', grip: 'grip_right' }
};

const THIRD_HANDS = { ...HANDS, left: { ...HANDS.left, bone: 'body_leftArm' } };
export const handsOf = stage => stage.person === 'third' ? THIRD_HANDS : HANDS;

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
	const r = restingArms(stage, pose), gun = stage.gunMatrix(stage.settings.poses[pose || 'hipfire']);
	return Object.fromEntries(Object.entries(handsOf(stage)).map(([side, { bone }]) => [bone, mapValues(stage.armValues(bone, r[side], undefined, 1, gun), round)]));
}
// Turns around a point: [yaw, pitch, roll, right, up, back], everything seen on screen.
const around = (point, [yaw, pitch, roll, ...move]) => chain(translation(add(point, move.length ? move : [0, 0, 0])), angles(yaw, pitch, roll), translation(mul(point, -1)));

// Running with the gun up in the right hand while the left arm swings. The gun, the right hand and its arm are one solid piece
// that rocks around the elbow (first person) or the shoulder (third person, the player has no elbows), so the hand can't slip.
export function runHigh(stage) {
	const { shoulders, swing } = stage.settings, out = {}, rest = restingArms(stage, 'hold'), { right, left } = handsOf(stage);
	const grip = position(stage.anchorMatrix(right.grip)), turn = angles(...swing.turn);
	const middleGun = chain(translation(swing.hand), turn, translation(mul(grip, -1)));
	// The arm turns no more in the hand than it has to, or the hand would leave the gun while the game blends into this pose.
	const shoulder = shoulders.run_right || shoulders.right, arm = handFrame(stage, grip, null, middleGun, shoulder, applyDir(middleGun, axis(rest.right, 2)));
	const rightArm = stage.armValues(right.bone, arm, stage.armValues(right.bone, rest.right).rotation);
	// At the same horizontal position the arm rises on one pass and falls on the other.
	const leftRest = restingArmValues(stage, 'hold')[left.bone];
	const moment = (phase, near, catchGrip = false) => {
		const offset = swing.back.map((v, i) => v * Math.cos(phase) + swing.pass[i] * Math.sin(phase) + swing.step[i] * Math.cos(2 * phase));
		const gun = matMul(around(swing.around || shoulder, offset), middleGun);
		const f = Math.cos(phase - swing.delay * Math.PI / 180), [front, mid, rear] = swing.left;
		const hand = mid.map((m, i) => m + 0.5 * f * (front[i] - rear[i] + f * (front[i] + rear[i] - 2 * m)));
		const palm = catchGrip ? stage.anchorInGun(left.grip) : apply(invertRigid(gun), hand), up = stage.person === 'first' ? [0, 1, 0] : [0, 0.3, -1];
		return { [stage.mover]: stage.moverValues(gun, near?.[stage.mover].rotation || [20, 0, -20]),
			[left.bone]: stage.armValues(left.bone, handFrame(stage, palm, null, gun, catchGrip ? shoulders.left : shoulders.run_left || shoulders.left, up), (near?.[left.bone] || leftRest).rotation, 1, gun, catchGrip ? undefined : 1) };
	};
	// Fit two harmonics per channel. Four shared waves give continuous velocity through the seam.
	// Keep angles on the same turn before averaging.
	const centre = moment(Math.PI / 2), phases = Array.from({ length: 12 }, (_, i) => i * Math.PI / 6);
	const samples = phases.map(p => moment(p, centre));
	const waves = { stride_cos: Math.cos, stride_sin: Math.sin, step_cos: p => Math.cos(2 * p), step_sin: p => Math.sin(2 * p) };
	const n = v => +v.toFixed(4) + 0;
	out[right.bone] = mapValues(rightArm, v => v.map(n));
	const fit = (samples, bone, channels) => Object.fromEntries(channels.map(c => [c, [0, 1, 2].map(i => {
		const values = samples.map(sample => {
			const v = sample[bone][c][i];
			return c === 'rotation' ? v - 360 * Math.round((v - centre[bone][c][i]) / 360) : v;
		});
		let expression = n(values.reduce((a, b) => a + b) / values.length);
		for (const [name, wave] of Object.entries(waves)) {
			const amplitude = n(2 * values.reduce((sum, v, j) => sum + v * wave(phases[j]), 0) / values.length);
			if (amplitude) expression += (amplitude > 0 ? '+' : '') + amplitude + '*v.' + name;
		}
		return expression;
	})]));
	for (const bone of Object.keys(centre)) out[bone] = fit(samples, bone, ['rotation', 'position']);
	out[left.bone].scale = [1, 1, 1];
	// Catch the moving grip during the sweep, then release back into the stride.
	if (stage.person === 'third') {
		const grip = fit(phases.map(p => moment(p, centre, true)), left.bone, ['rotation', 'position', 'scale']);
		for (const [c, track] of Object.entries(grip)) out[left.bone][c] = track.map((to, i) => {
			const from = out[left.bone][c][i];
			return from === to ? to : `math.lerp(${from},${to},v.equip_reach)`;
		});
	}
	return out;
}
const add6 = (a, b) => a.map((v, i) => v + b[i]);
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

// The way of the magazine from one place to another `through` others, as one move. The first stretch out of the gun
// and the last one into it are straight, because the magazine would go through the gun otherwise. `share` is how much of the way is done.
function magazinePath(stage, places, gun, share) {
	// The point of the magazine that follows the path: where it is held, or its hinge if it has to be tilted on the way.
	const tilts = stage.settings.magazine.path === 'hinge';
	const grab = tilts ? flip(stage.settings.magazine.hinge) : stage.has('magazine') ? stage.anchorInGun('magazine') : [0, 0, 0];
	const frames = places.map(p => magazineFrame(stage, p, gun)), at = frames.map(f => apply(f, grab)), last = at.length - 1;
	const legs = at.slice(1).map((p, i) => len(sub(p, at[i])));
	const leaving = places[0] === 'seated';
	const heading = at.map((p, i) => i === 0 || (i < last && !leaving) ? mul(sub(at[i + 1], p), 1 / legs[i]) : mul(sub(p, at[i - 1]), 1 / legs[i - 1]));
	const spot = (i, f) => { // Hermite curve
		const g = 1 - f, a = mul(heading[i], legs[i]), b = mul(heading[i + 1], legs[i]);
		return [0, 1, 2].map(k => (1 + 2 * f) * g * g * at[i][k] + f * g * g * a[k] + f * f * (3 - 2 * f) * at[i + 1][k] - f * f * g * b[k]);
	};
	const n = 40, steps = [{ i: 0, f: 0, d: 0 }];
	let before = at[0];
	for (let i = 0; i < last; i++) for (let j = 1; j <= n; j++) {
		const p = spot(i, j / n);
		steps.push({ i, f: j / n, d: steps[steps.length - 1].d + len(sub(p, before)) });
		before = p;
	}
	const goal = share * steps[steps.length - 1].d, k = Math.max(1, steps.findIndex(s => s.d >= goal)), a = steps[k - 1], b = steps[k];
	const f0 = a.i === b.i ? a.f : 0, f = f0 + (b.f - f0) * (b.d > a.d ? (goal - a.d) / (b.d - a.d) : 1);
	// Turning: evenly along each stretch, averaged over some way before and after so that it doesn't start and stop at every place.
	const total = steps[steps.length - 1].d, ends = [0, ...legs.map((_, i) => steps[(i + 1) * n].d)];
	const turnAt = d => {
		const i = d >= total ? last - 1 : Math.max(0, ends.findIndex(e => e > d) - 1);
		return toQuat(rotationOnly(mixFrames(frames[i], frames[i + 1], Math.max(0, Math.min(1, (d - ends[i]) / (ends[i + 1] - ends[i]))))));
	};
	const wide = Math.min(total * 0.15, goal / 2, (total - goal) / 2), middle = turnAt(goal), sum = [0, 0, 0, 0];
	for (let j = -6; j <= 6; j++) {
		const q = turnAt(goal + wide * j / 6), weight = 1 + Math.cos(Math.PI * j / 6.5), sign = q.reduce((s, v, k) => s + v * middle[k], 0) < 0 ? -1 : 1;
		q.forEach((v, k) => sum[k] += sign * weight * v);
	}
	const turn = fromQuat(sum.map(v => v / Math.hypot(...sum)));
	return chain(translation(spot(b.i, f)), turn, translation(mul(grab, -1)));
}

// Stay in view space from release on. Only the conversion back to bone values needs the moving gun.
function freeFall(stage, { t, fall: { center, gravity, spin, impulse, land } }, heldAt) {
	const frame = heldAt(t), start = apply(frame, center), step = 0.0001;
	// Sample from the held side only, including the gun's spring and the slide out of the grip.
	const velocity = mul(sub(start, apply(heldAt(t - step), center)), 1 / step);
	if (impulse) for (let i = 0; i < 3; i++) velocity[i] += impulse[i] / stage.size;
	// In the external view the old prop reaches the floor just as its bone is reused.
	if (land && stage.person === 'third') {
		const dt = land - t;
		velocity[1] = (1 / stage.size - start[1]) / dt + gravity * dt / (2 * stage.size);
	}
	const rest = matMul(rotationOnly(frame), translation(mul(center, -1)));
	return (now, gun) => {
		const dt = now - t, p = add(start, mul(velocity, dt));
		p[1] -= gravity * dt * dt / (2 * stage.size);
		return chain(invertRigid(gun), translation(p), aroundAxis(spin, len(spin) * dt), rest);
	};
}

// A hand place is the name of an anchor, optionally with an offset in gun space, or a spot on the screen:
//   'grip_left' | { on: 'smack', offset: [right, up, back] } | { view: [x, y, z] }
//   { on: 'grip_right', as: 'spin' }  where the anchor would be if the gun were in that pose, e.g. while it spins around a finger
function handPlace(stage, place, gun, parts) {
	if (place.view) return { palm: apply(invertRigid(gun), place.view), reach: place.reach || 0, size: place.size };
	const name = place.on || place, frame = stage.anchorMatrix(name, parts);
	if (place.as) return { palm: apply(chain(invertRigid(gun), stage.gunMatrix(stage.settings.poses[place.as])), add(position(frame), place.offset || [0, 0, 0])), reach: stage.settings.reach[name] || 0, size: stage.settings.size[name] };
	return { palm: place.offset ? add(position(frame), place.offset) : position(frame), reach: stage.settings.reach[name] || 0, size: stage.settings.size[name], locator: { turn: stage.turnOf(name) } };
}

// Position along a list of stays [{ on, from, to }]: at rest on each place from `from` to `to`, and on the
// way in between. Both ends of a move keep following their anchor while the hand travels.
function travel(stays, t, arcs) {
	let i = stays.findIndex(s => t <= s.to);
	if (i < 0) i = stays.length - 1;
	if (t >= stays[i].from || i === 0) return { a: stays[i], b: stays[i], f: 0 };
	const a = stays[i - 1], b = stays[i], f = (t - a.to) / (b.from - a.to);
	return { a, b, f: (ease[b.ease] || ease.smooth)(f), arc: Math.sin(Math.PI * ease.smooth(clamp01(f))) };
}

// What a magazine does to the gun that holds it up: [yaw, pitch, roll, right, up, back] per second. It pushes the way it moves
// itself, seen from the gun, so a tilted gun is pushed at the same tilt and not straight up the screen.
function pushByMagazine(stage, pose, { t, push, lift = 0 }, magazineAt) {
	const grab = stage.anchorInGun('magazine'), turn = angles(...pose);
	const way = norm(sub(apply(magazineAt(t + 0.02), grab), apply(magazineAt(t - 0.03), grab)));
	// How yaw, pitch and roll each turn the gun around its own axes, and the mix of them that only lifts the muzzle.
	const [a, b, c] = [0, 1, 2].map(i => {
		const r = matMul(invertRigid(turn), angles(...pose.slice(0, 3).map((v, j) => v + (i === j ? 0.01 : 0))));
		return mul([r[9] - r[6], r[2] - r[8], r[4] - r[1]], 0.5 / (0.01 * Math.PI / 180));
	});
	const whole = dot(a, cross(b, c)), only = [cross(b, c), cross(c, a), cross(a, b)].map(v => v[0] * lift / whole);
	return [...only, ...mul(applyDir(turn, way), push)];
}

/* timeline:
	length
	gun     [{ t, pose, ease }]       pose: name in settings.poses or [yaw, pitch, roll, x, y, z]
	around  [right, up, back]         the gun and its poses turn around this point instead: a pose is then how far it is turned and
	                                  moved away from the `base` pose
	kicks   [{ t, v, quick }]         sudden pushes on the gun, same six numbers per second
	        [{ t, push, lift, quick }]  the same by the magazine: `push` along the way it moves at that moment, `lift` turns the
	                                  muzzle up (degrees per second)
	magazine [{ t, at, ease, jump }]  where the magazine is; jump: true = it is suddenly there;
	                                  through: [places] = one move past these, at the speed in settings.magazine_speed if there is no ease
	                                  fall: { center, gravity, spin } = let go at this key, keep falling until the next jump.
	                                  center in seated gun space; gravity down in view units/s², spin about view axes in degrees/s
	spare   [{ t, at, ease }]         a second, new magazine, as long as `magazine` is the old one (see NEEDS_SPARE in timelines.mjs). A hand holds
	                                  it with on: 'spare'. From the key of `magazine` with jump on, both are in the same place
	hidden  [[from, to], ...]         while the magazine is not drawn
	left, right  [{ on, from, to, ease, arc, shoulder }]  where the hands are; arc [x, y, z]: bulge of the path, on screen;
	                                  shoulder: another one than in the settings
	loose   how much less exact the keys may be than usual, for long clips (1 = usual)
	parts   { bone: { position|rotation: [{ t, v, ease }] } }
	raised  true: the controller blends into and out of this clip, so it doesn't have to match a resting pose at its ends
	base    without `raised`: the pose that the clip starts from and returns to, 'hold' if left out
	drift   how much the gun wanders compared to settings.drift (1 if left out)
	settle  how long before the end the spring comes to rest
	spring  { frequency, damping } if this clip needs another one than the gun has
	Returns { bone: { rotation|position|scale: track } } plus debug samples. */
export function buildClip(stage, line) {
	const { settings } = stage, n = Math.round(line.length * RATE);
	const pose = p => typeof p === 'string' ? settings.poses[p] : p;
	const keys = flowingKeys(line.gun.map(k => ({ ...k, v: pose(k.pose) })));
	const gunMatrix = v => line.around ? matMul(around(line.around, v), stage.gunMatrix(settings.poses[line.base || 'hold'])) : stage.gunMatrix(v);
	const falls = new Map();
	const along = (list, t, gun, before) => {
		let i = list.findIndex(k => before ? k.t >= t : k.t > t);
		if (i < 0) i = list.length;
		const a = list[Math.max(0, i - 1)], b = list[i];
		if (falls.has(a)) return falls.get(a)(t, gun);
		if (b?.through && i > 0) return magazinePath(stage, [a.at, ...b.through, b.at], gun, (ease[b.ease] || speedCurve(settings.magazine_speed))((t - a.t) / (b.t - a.t)));
		const at = magazineFrame(stage, a.at, gun);
		return b && !b.jump && i > 0 ? mixFrames(at, magazineFrame(stage, b.at, gun), (ease[b.ease] || ease.smooth)((t - a.t) / (b.t - a.t))) : at;
	};
	const magazineAt = (t, gun, before) => along(line.magazine, t, gun, before);
	// The spare is the new magazine until the bone of the old one takes its place.
	const takeOver = line.spare && line.magazine.find(k => k.jump).t;
	const spareAt = (t, gun) => t >= takeOver ? magazineAt(t, gun) : along(line.spare, t, gun);
	const kicks = (line.kicks || []).map(k => k.v ? k : { ...k, v: pushByMagazine(stage, follow(keys, k.t), k, t => magazineAt(t, stage.gunMatrix(follow(keys, k.t)))) });
	const wander = drift(settings.drift.map(v => v * (line.drift ?? 1)), line.length), target = t => add6(follow(keys, t), wander(t));
	const gunAt = line.still ? t => follow(keys, t) : spring(target, line.length, { ...settings.spring, ...line.spring, settle: line.settle, kicks });
	const gunFrame = line.gunAt || (t => gunMatrix(gunAt(t)));
	for (const key of line.magazine || []) if (key.fall) falls.set(key, freeFall(stage, key, t => {
		const gun = gunFrame(t);
		return matMul(gun, magazineAt(t, gun, true));
	}));
	const times = [...new Set([...Array.from({ length: n + 1 }, (_, i) => +(i / RATE).toFixed(4)), line.length,
		// and the exact moments at which something starts or stops
		...[line.magazine || [], line.spare || [], ...Object.values(line.parts || {}).flatMap(Object.values)].flatMap(k => Array.isArray(k) ? k.map(x => x.t) : []),
		...[...(line.left || []), ...(line.right || [])].flatMap(s => [s.from, s.to])])].filter(t => t <= line.length).sort((a, b) => a - b);

	// The arms of the hold pose, seen as shoulders on screen. They ease towards the real shoulders once the gun moves.
	const base = line.base || 'hold', rest = restingArms(stage, base), reach = 24;
	const holdGun = stage.gunMatrix(settings.poses[base]);
	const held = Object.fromEntries(Object.keys(HANDS).map(side => {
		const m = matMul(holdGun, rest[side]);
		return [side, { shoulder: add(position(m), mul(axis(m, 1), reach)), up: axis(m, 2) }];
	}));
	const loose = t => stage.person === 'third' || line.raised ? 1 : ease.smooth(clamp01(Math.min(t, line.length - t) / 0.35));

	const tracks = {}, debug = [];
	const put = (bone, channel, t, v, jump) => ((tracks[bone] ??= {})[channel] ??= []).push({ t, v, jump });
	// Start on the same turn of each angle as the resting poses, so that a blend between them takes the short way.
	const arms = handsOf(stage), resting = restingArmValues(stage, base);
	const near = Object.fromEntries(Object.entries(arms).map(([side, { bone }]) => [side, resting[bone].rotation]));
	const solve = (t, before) => {
		const gun = gunFrame(t), parts = {};
		for (const [bone, channels] of Object.entries(line.parts || {}))
			parts[bone] = mapValues(channels, k => typeof k === 'function' ? k(t) : follow(k, t));
		let magazine;
		if (line.magazine) {
			magazine = magazineAt(t, gun, before);
			parts.magazine = stage.partValues('magazine', magazine, near.magazine);
			if (line.spare) parts.magazine_spare = stage.partValues('magazine_spare', spareAt(t, gun), near.spare);
		}
		const w = loose(t), hands = {};
		for (const [side, { grip }] of Object.entries(HANDS)) {
			const stays = line[side] || [{ on: grip, from: 0, to: line.length }];
			const { a, b, f, arc } = travel(stays, t);
			const A = handPlace(stage, a.on, gun, parts), B = f ? handPlace(stage, b.on, gun, parts) : A;
			let palm = lerp(A.palm, B.palm, f);
			if (arc && b.arc) palm = add(palm, mul(applyDir(invertRigid(rotationOnly(gun)), b.arc), arc));
			const from = stay => stay.shoulder || settings.shoulders[stay.on.on || stay.on] || settings.shoulders[side];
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
		if (now.parts.magazine_spare) near.spare = now.parts.magazine_spare.rotation;
		for (const [side, { bone }] of Object.entries(arms)) {
			// Additive layers cannot change scale.
			const fixed = line.still ? resting[bone].scale[1] : undefined;
			const armAt = pose => stage.armValues(bone, pose.hands[side].frame, near[side], pose.hands[side].size, pose.gun, fixed);
			const value = armAt(now);
			near[side] = value.rotation;
			record(bone, value, before && armAt(before));
		}
		debug.push({ t, ...now });
	}
	const bones = {};
	for (const [bone, channels] of Object.entries(tracks)) for (const [channel, samples] of Object.entries(channels))
		(bones[bone] ??= {})[channel] = toTrack(samples, (channel === 'rotation' ? 0.38 : channel === 'scale' ? 0.004 : 0.045) * (line.loose || 1), channel === 'rotation' ? turned(stage.model.bones.get(bone).rotation) : (bone === 'magazine' || bone === 'magazine_spare') ? nearSeat : undefined, clipLength(line), line.explicitKeys);
	if (line.hidden) (bones.magazine ??= {}).scale = stepTrack(line.hidden, line.length);
	return { bones, samples: tracks, debug };
}

const stamp = t => { const s = String(+t.toFixed(4)); return s.includes('.') ? s : s + '.0'; };
// Angle in degrees between two rotations of a bone.
const turned = rest => (a, b) => {
	const A = fileRotation(add(rest, a)), B = fileRotation(add(rest, b));
	const cos = ([0, 1, 2, 4, 5, 6, 8, 9, 10].reduce((s, i) => s + A[i] * B[i], 0) - 1) / 2;
	return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
};
// The magazine has little room on its last bit of way into the gun, so it has to be more exact there.
const nearSeat = (a, b) => len(sub(a, b)) * (len(b) < 5 ? 3 : 1);
export function toTrack(samples, tolerance, differ, end, explicitKeys = false) {
	if (samples.every(s => !s.jump && len(sub(s.v, samples[0].v)) < tolerance / 4)) return round(samples[0].v);
	const keys = holdUntil(smoothKeys(samples, tolerance, differ), end);
	// The first smooth key, and one after a linear key, needs `pre` too: the game takes 0 for it otherwise.
	return Object.fromEntries(keys.map((k, i) => [stamp(k.t), k.smooth ? { ...(!explicitKeys && keys[i - 1]?.smooth ? {} : { pre: round(k.v) }), post: round(k.v), lerp_mode: 'catmullrom' }
		: k.pre ? { pre: round(k.pre), post: round(k.v) } : round(k.v)]));
}
// Scale 0 during the given spans and 1 elsewhere, without growing or shrinking in between.
function stepTrack(spans, length) {
	const hidden = t => spans.some(([a, b]) => t >= a && t < b) ? [0, 0, 0] : [1, 1, 1];
	const out = { '0.0': hidden(0) };
	for (const t of [...new Set(spans.flat())].sort((a, b) => a - b)) if (t > 0 && t < length) out[stamp(t)] = { pre: hidden(t - 1e-6), post: hidden(t) };
	return out;
}
