// Plays the generated files back the way the game does and reports what is wrong with them.
//   node tools/anchor_animations/check.mjs
import path from 'node:path';
import fs from 'node:fs';
import { RP } from './lib/guns.mjs';
import { readJson } from './lib/json.mjs';
import { openStage, GUN_LIST } from './lib/settings.mjs';
import { reloadClips } from './lib/timelines.mjs';
import { extraClips, FLAVORS, FIRST_FIDGET } from './lib/extras.mjs';
import { handsOf, clipLength } from './lib/clip.mjs';
import { ARMS, FIRST_PERSON_BASE, WORLD_TO_VIEW } from './lib/stage.mjs';
import { samplePose, mixPoses, blendOf, strideAt, molang, SPRINT_HZ, WALK_HZ } from './lib/rig.mjs';
import { shortName, USUAL_SPEED } from './lib/write.mjs';
import { apply, applyDir, chain, dist, dot, fileRotation, flip, mul, norm, sub, translation } from './lib/math.mjs';

const cutShort = {}, problems = [], notes = {}, report = m => problems.push(m);
const worst = (key, value, where) => { if (!(notes[key]?.value >= value)) notes[key] = { value, where }; };

// 1. Names
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.json') ? [path.join(dir, e.name)] : []);
const all = {};
for (const f of walk(path.join(RP, 'animations'))) for (const [n, a] of Object.entries(readJson(f).animations || {})) { if (all[n]) report(`${n} exists twice`); all[n] = a; }
const entity = readJson(path.join(RP, 'entity/player.entity.json'))['minecraft:client_entity'].description;
const controllers = Object.assign({}, ...walk(path.join(RP, 'animation_controllers')).map(f => readJson(f).animation_controllers));
const firearms = controllers['controller.animation.firearms'], layers = controllers['controller.animation.firearm_layers'];
const used = new Set();
for (const [state, s] of [...Object.entries(firearms.states), ...Object.entries(layers.states)]) for (const entry of s.animations || []) {
	const name = typeof entry === 'string' ? entry : Object.keys(entry)[0];
	used.add(name);
	if (!entity.animations[name]) report(`controller state ${state}: "${name}" is not in player.entity.json`);
}
const known = /^animation\.(humanoid|player|skeleton|persona)\./; // these come with the game
for (const [n, id] of Object.entries(entity.animations)) {
	if (id.startsWith('animation.') && !all[id] && !known.test(id)) report(`player.entity.json: ${id} does not exist`);
	if (new RegExp(`^(${GUN_LIST.join('|')})_`).test(n) && !used.has(n)) report(`${n} is never played by the controller`);
}
const text = fs.readFileSync(path.join(RP, 'entity/player.entity.json'), 'utf8') + JSON.stringify(firearms);
const set = new Set([...text.matchAll(/\b(?:v|variable)\.(\w+)\s*=[^=]/gi)].map(m => m[1].toLowerCase()));
for (const m of new Set([...JSON.stringify([firearms, layers]).matchAll(/\bv\.(\w+)/g)].map(m => m[1]))) if (!set.has(m.toLowerCase()) && m !== 'is_first_person') report(`the controller uses v.${m}, which nothing sets`);

// Nothing may interrupt the blend out of a reload: the game would jump to the pose it was blending to.
const guard = +text.match(/v\.reload_blend_out\s*=\s*v\.is_reloading \? ([\d.]+)/)?.[1], blendIn = blendOf(firearms.states.hold_to_reload_state), blendOut = blendOf(firearms.states.reload_state);
const guard2 = +text.match(/v\.flavor_time > [\d.]+\)\) \? ([\d.]+)/)?.[1]; // the same for the run with the gun up and the extras
for (const s of ['run_high_state', 'flavor_state']) if (!(guard2 >= blendOf(firearms.states[s]).length)) report(`v.reload_blend_out is shorter than the blend of ${s}`);
for (const s of ['reload_state', 'reload_cock_state']) if (!(guard >= blendOf(firearms.states[s]).length)) report(`v.reload_blend_out is shorter than the blend of ${s}`);

// What the script plays
const sounds = readJson(path.join(RP, 'sounds/sound_definitions.json')).sound_definitions, flavorRange = readJson(path.join(RP, '../BP/entities/player.json'))['minecraft:entity'].description.properties['yes:flavor']?.range;
if (!(flavorRange?.[1] >= FLAVORS.length)) report('the range of the property yes:flavor is too small');
for (const id of new Set(fs.readFileSync(path.join(RP, '../BP/scripts/3Lists/FlavorList.js'), 'utf8').match(/firearm\.\w+/g))) if (!sounds[id]) report(`sound_definitions.json has no ${id}`);

// Run the actual client expressions at different frame rates, including the fade after stopping.
const stride = entity.scripts.pre_animation.map(line => line.match(/^v\.((?:stride|step)_\w+)\s*=\s*(.+);$/)).filter(Boolean);
for (const fps of [20, 30, 60, 144]) for (const running of [0, 1]) {
	const v = { stride_time: 0, stride_angle: 0, stride_weight: 1, is_running: running };
	const q = { delta_time: 1 / fps, modified_move_speed: 1 };
	const hz = running ? SPRINT_HZ : WALK_HZ;
	for (let i = 1; i <= 3 * fps; i++) {
		q.life_time = i / fps;
		if (i > 2 * fps) q.modified_move_speed = 0;
		// Evaluating a second view at the same timestamp must never advance the cycle.
		for (let pass = 0; pass < 2; pass++) {
			for (const [, name, expr] of stride) v[name] = molang(expr, { v, q });
			if (i <= 2 * fps) for (const [name, value] of Object.entries(strideAt(q.life_time * hz)))
				if (!(Math.abs(v[name] - value) < 0.001)) throw new Error(`v.${name} at ${fps} fps differs from ${hz} Hz on pass ${pass}`);
		}
	}
	if (!(v.stride_weight < 0.001)) report(`stride does not settle at ${fps} fps`);
}

// A pause, duplicate update or clock reset must not send the arms through a whole stride.
// Keep the phase continuous across walk/sprint switches, even with speed effects.
{
	const v = { stride_time: 1, stride_angle: 350, stride_weight: 1 };
	for (const [time, running, elapsed] of [[1.01, 0, 0.01], [1.02, 1, 0.01], [1.02, 1, 0], [1.4, 1, 0.05], [1.41, 1, 0.01], [0, 1, 0], [0.01, 0, 0.01]]) {
		const q = { life_time: time, delta_time: Math.max(0.01, time - v.stride_time), modified_move_speed: 2 };
		v.is_running = running;
		const expected = (v.stride_angle + elapsed * 360 * (running ? SPRINT_HZ : WALK_HZ)) % 360;
		for (const [, name, expr] of stride) v[name] = molang(expr, { v, q });
		if (!(Math.abs(v.stride_angle - expected) < 0.001)) report(`unexpected stride advance at ${time}s`);
	}
}

// While sprinting, the game also draws the small player in the corner of the screen. It runs the same expressions once more per
// frame, on the same variables but with a life_time of its own. That must neither speed up nor stop the cycle.
for (const fps of [60, 144, 240]) for (const flagged of [0, 1]) for (const offset of [0, 0.05]) {
	const v = { stride_time: 0, stride_angle: 0, stride_weight: 1, is_running: 1 };
	let turned = 0;
	for (let i = 1; i <= 5 * fps; i++) for (const doll of [0, 1]) {
		const before = v.stride_angle, life_time = doll ? Math.floor(i / fps * 20 + 1e-9) / 20 + offset : i / fps;
		v.is_paperdoll = doll && flagged;
		for (const [, name, expr] of stride) v[name] = molang(expr, { v, q: { life_time, modified_move_speed: 1 } });
		turned += (v.stride_angle - before + 360) % 360;
	}
	const hz = turned / 360 / 5;
	if (!(Math.abs(hz - SPRINT_HZ) < 0.03)) report(`with the small player on screen the sprint runs at ${hz.toFixed(2)} Hz instead of ${SPRINT_HZ} (${fps} fps${flagged ? '' : ', not flagged'})`);
}

// Strafing leans the gun, and the lean is kept: standing still or aiming must not take it back, and neither must the small player.
{
	const lean = entity.scripts.pre_animation.map(line => line.match(/^v\.(movement_clamp2?)\s*=\s*(.+);$/)).filter(Boolean);
	const v = { movement_clamp: 0, movement_clamp2: 0 };
	const run = (seconds, direction, value, aiming, moving) => {
		for (let i = 0; i < seconds * 60; i++) for (const doll of [1, 0]) {
			Object.assign(v, { movement_direction: doll ? 0 : direction, movement_direction_prop_val: doll ? 0 : value * 40 / 60, is_aiming: doll ? 0 : aiming });
			for (const [, name, expr] of lean) v[name] = molang(expr, { v, q: { delta_time: 1 / 60, is_moving: moving } });
		}
		return [v.movement_clamp, v.movement_clamp2].map(x => +x.toFixed(3)).join();
	};
	for (const [what, got, expected] of [['strafing while aiming', run(1, 'right', 0.2, 1, 1), '1,0.5'], ['standing still after it', run(2, 'center', 0, 1, 0), '1,0.5'],
		['standing still without aiming', run(2, 'center', 0, 0, 0), '1,0.5'], ['strafing to the other side', run(1, 'left', -0.2, 1, 1), '-1,-0.5'], ['walking straight on', run(2, 'center', 0, 0, 1), '0,-0.5']])
		if (got !== expected) report(`lean after ${what}: ${got} instead of ${expected}`);
}

// Hold drop / jump animation: height triggers it (0.5-block stairs don't), 3D speed scales intensity up to the max.
{
	const jumpExprs = entity.scripts.pre_animation.map(line => line.match(/^v\.(jump_\w+)\s*=\s*(.+);$/)).filter(Boolean);
	const simJump = frames => {
		const v = { jump_lift: 0, jump_speed: 0, jump_fall: 0, jump_ground: 1, jump_dt: 0, jump_ground_y: frames[0].y, jump_peak_y: frames[0].y, jump_height: 0, jump_kicked: 0, jump_3d_speed: 0, jump_air_speed: 0, jump_intensity: 0, stride_dt: 1 / 60, is_aiming: 0, is_paperdoll: 0 };
		let maxAbs = 0;
		for (const f of frames) {
			const q = { is_on_ground: f.g, vertical_speed: f.vy, ground_speed: f.vx, is_in_ui: 0 };
			for (const [, name, expr] of jumpExprs) v[name] = molang(expr.replace(/q\.position\(1\)/g, String(f.y)), { v, q });
			maxAbs = Math.max(maxAbs, Math.abs(v.jump_lift));
		}
		return maxAbs;
	};
	const stair = [{ g: 1, y: 10.5, vy: 0, vx: 4.3 }, ...Array.from({ length: 10 }, (_, i) => ({ g: 0, y: 10.5 - 0.05 * (i + 1), vy: -4, vx: 4.3 })), ...Array.from({ length: 30 }, () => ({ g: 1, y: 10, vy: 0, vx: 4.3 }))];
	const standJump = [{ g: 1, y: 10, vy: 0, vx: 0 }];
	for (let i = 0, y = 10, vy = 8.4; i < 36; i++) { y += vy / 60; vy -= 32 / 60; standJump.push(y <= 10 ? { g: 1, y: 10, vy: 0, vx: 0 } : { g: 0, y, vy, vx: 0 }); }
	for (let i = 0; i < 30; i++) standJump.push({ g: 1, y: 10, vy: 0, vx: 0 });
	const sprintJump = standJump.map(f => ({ ...f, vx: 7.1 }));
	const slowFall = [{ g: 1, y: 13, vy: 0, vx: 1 }, ...Array.from({ length: 90 }, (_, i) => ({ g: 0, y: 13 - 2 * (i + 1) / 60, vy: -2, vx: 1 })), ...Array.from({ length: 30 }, () => ({ g: 1, y: 10, vy: 0, vx: 1 }))];
	const [sStair, sSlow, sStand, sSprint] = [stair, slowFall, standJump, sprintJump].map(simJump);
	if (sStair !== 0) report(`jump animation triggered on 0.5-block step (${sStair.toFixed(3)})`);
	if (!(sSlow > 0 && sSlow < sStand && sStand < sSprint && sSprint <= 3.0)) report(`jump intensity scaling out of order: slow=${sSlow.toFixed(3)}, stand=${sStand.toFixed(3)}, sprint=${sSprint.toFixed(3)}`);
}

// 2. Movement
const vars = { v: { is_first_person: 1 }, q: { life_time: 1.2 } };
const base = { override_previous_animation: true, bones: FIRST_PERSON_BASE };
for (const gun of GUN_LIST) for (const person of ['first', 'third']) {
	const stage = openStage(gun, person), { model, settings } = stage, lines = reloadClips(stage), { draw, ...extras } = extraClips(stage);
	const HANDS = handsOf(stage);
	const play = (clip, t) => samplePose([person === 'first' ? base : { bones: {} }, all['animation.' + shortName(gun, clip, person)]], t, vars);
	// The four corners of the far end of each arm, where the box of the arm stops.
	const ends = Object.fromEntries(Object.entries(HANDS).map(([side, { bone }]) => {
		const box = model.parts.flatMap(p => p.bones).find(b => b.name === bone && b.cubes).cubes[0], pivot = flip(box.pivot || [0, 0, 0]);
		const turn = chain(translation(pivot), fileRotation(box.rotation || [0, 0, 0]), translation(mul(pivot, -1))), elbow = flip(ARMS[bone].elbow);
		const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(n => apply(turn, flip(box.origin.map((v, i) => v + (n >> i & 1) * box.size[i]))));
		return [side, corners.sort((a, b) => dot(b, elbow) - dot(a, elbow)).slice(0, 4)];
	}));
	const palm = (side, pose) => {
		const { bone } = HANDS[side], arm = ARMS[bone], m = model.matrix(bone, pose);
		return { at: apply(m, flip(arm.palm)), elbow: norm(applyDir(m, flip(arm.elbow))), corners: ends[side].map(c => apply(m, c)) };
	};
	const onScreen = pose => Object.keys(HANDS).some(side => palm(side, pose).corners.map(c => apply(WORLD_TO_VIEW, c)).some(p => {
		const k = Math.tan(35 * Math.PI / 180);
		return p[2] < -0.1 && Math.abs(p[1] / p[2]) < k * 0.97 && Math.abs(p[0] / p[2]) < k * 16 / 9;
	}));
	// distance between the palm and where it should be on an anchor
	const gap = (side, on, pose) => {
		const name = on.on || on, a = stage.anchors[name], m = model.matrix(a.bone, pose), { at, elbow } = palm(side, pose);
		return dist(sub(at, mul(elbow, settings.reach[name] || 0)), apply(m, flip(a.position)));
	};
	for (const clip of ['hold', 'run', 'hipfire', 'aim']) {
		const a = all['animation.' + shortName(gun, clip, person)];
		if (!a) { report(`${gun}: no ${clip} in ${person} person`); continue; }
		const pose = play(clip, 0);
		for (const [side, { grip }] of Object.entries(HANDS)) {
			const d = gap(side, grip, pose);
			worst(`${person} person, hand to grip while holding`, d, `${gun} ${clip} ${side}`);
			if (d > 0.1) report(`${gun} ${clip} ${person} person: the ${side} hand is ${d.toFixed(2)} away from ${grip}`);
			if (person === 'third') { // the arm has to reach its shoulder
				const s = palm(side, pose), shoulder = apply(model.matrix('body', pose), [side === 'left' ? -5 : 5, 22, 0]);
				worst('third person, palm to shoulder (the arm is 10 long)', dist(s.at, shoulder), `${gun} ${clip} ${side}`);
			}
		}
		if (clip === 'aim' && person === 'first') {
			const s = stage.anchors.sight, p = apply(WORLD_TO_VIEW, apply(model.matrix(s.bone, pose), flip(s.position))), off = Math.hypot(p[0], p[1]);
			worst('sight beside the centre of the screen', off, gun);
			if (off > 0.01) report(`${gun}: the sight is ${off.toFixed(3)} beside the centre`);
		}
	}
	// The hand on the bolt or pump after a shot. This comes on top of hipfire or aim.
	const shot = all[`animation.${gun}_shoot_with_ammo`];
	if (shot && ['bolt', 'shotgun'].includes(settings.class)) {
		const [side, on, from, to] = settings.class === 'bolt' ? ['right', 'charge', ...settings.charge.after_shot] : ['left', 'grip_left', 0, 1.2];
		const env = { v: { ...vars.v, is_first_person: person === 'first' ? 1 : 0, recoil: 50 }, q: vars.q }, reach = settings.reach[on] || 0;
		for (const clip of ['hipfire', 'aim']) for (let t = from; t <= to; t += 1 / 30) {
			const under = [person === 'first' ? base : { bones: {} }, all['animation.' + shortName(gun, clip, person)]];
			const d = gap(side, on, samplePose([...under, shot], t, env));
			worst(`${person} person, hand to bolt or pump after a shot (${clip})`, d, `${gun} at ${t.toFixed(2)}`);
			// in third person the arm of the aim pose is another one than the one this was made for
			if (d > (person === 'third' && clip === 'aim' ? 2.5 : 0.4)) { report(`${gun} ${clip} ${person} person: the hand is ${d.toFixed(2)} away from ${on} at ${t.toFixed(2)} s after a shot`); break; }
		}
	}
	// The run with the gun up: the right hand holds it, and the left arm must not show its end.
	for (let turn = 0; turn < 360; turn += 15) {
		const under = person === 'first' ? base : { bones: {} }, pose = samplePose([under, all['animation.' + shortName(gun, 'run_high', person)]], 0, { v: { ...vars.v, ...strideAt(turn / 360) }, q: vars.q });
		const d = gap('right', 'grip_right', pose);
		worst(`${person} person, right hand to grip while running with the gun up`, d, gun);
		if (d > 0.25) report(`${gun} run_high ${person} person: the right hand is ${d.toFixed(2)} away from its grip`);
		if (person === 'first' && onScreen(pose)) report(`${gun} run_high: the cut end of an arm is on screen`);
		if (person === 'third') for (const side of ['left', 'right']) {
			const shoulder = apply(model.matrix('body', pose), settings.shoulders[side]);
			const reach = dist(palm(side, pose).at, shoulder);
			worst('third person, palm to shoulder while running with the gun up', reach, `${gun} ${side}`);
			if (!(reach >= 7.5 && reach <= 8.5)) report(`${gun} run_high: ${side} arm has a reach of ${reach.toFixed(2)} at ${turn} degrees`);
		}
	}
	// While the game blends into and out of it, the hand stays on the grip too.
	for (const clip of ['run', 'hold']) for (const phase of [0, 0.25, 0.5, 0.75]) {
		const at = name => samplePose([person === 'first' ? base : { bones: {} }, all['animation.' + shortName(gun, name, person)]], 0, { v: { ...vars.v, ...strideAt(phase) }, q: vars.q });
		const from = at(clip), to = at('run_high');
		const frames = Array.from({ length: 9 }, (_, i) => mixPoses(from, to, (i + 1) / 10));
		if (person === 'first' && frames.some(onScreen)) report(`${gun} ${clip} > run_high: arm end visible at phase ${phase}`);
		if (person === 'third') for (const pose of frames) {
			const pivot = model.point('body_leftArm', [5, 22, 0], pose);
			const distance = dist(pivot, apply(model.matrix('body', pose), settings.shoulders.left));
			if (!(distance < 2)) { report(`${gun} ${clip} > run_high: free arm left the shoulder`); break; }
		}
		const d = Math.max(...frames.map(pose => gap('right', 'grip_right', pose)));
		worst(`${person} person, right hand to grip while blending into the run with the gun up`, d, gun);
		if (d > 1) report(`${gun} ${clip} > run_high ${person} person: the right hand is ${d.toFixed(2)} away from its grip in between`);
	}
	// Drawing the gun: the right hand keeps its hold the whole time.
	for (let t = 0; t < draw.length; t += 0.02) {
		const d = gap('right', 'grip_right', samplePose([person === 'first' ? base : { bones: {} }, all['animation.' + shortName(gun, 'hold', person)], all['animation.' + shortName(gun, 'draw', person)]], t, { ...vars, v: { ...vars.v, draw_time: t } }));
		worst(`${person} person, right hand to grip while drawing the gun`, d, gun);
		if (d > 0.1) { report(`${gun} draw ${person} person: the right hand is ${d.toFixed(2)} away from its grip at ${t.toFixed(2)} s`); break; }
	}
	// Drawing the gun comes on top of any pose and has to add nothing once it is over.
	for (const clip of ['hold', 'run', 'hipfire', 'aim']) {
		const added = all['animation.' + shortName(gun, 'draw', person)], under = [person === 'first' ? base : { bones: {} }, all['animation.' + shortName(gun, clip, person)]], at = t => samplePose([...under, added], t, vars);
		for (const t of [draw.length, draw.length + 0.1, 0.99]) {
			const d = Math.max(...Object.entries(play(clip, 0)).flatMap(([bone, c]) => ['rotation', 'position'].flatMap(k => c[k] ? c[k].map((v, i) => Math.abs(v - at(t)[bone][k][i])) : [])));
			if (d > 0.02) report(`${gun} draw ${person} person: still adds ${d.toFixed(2)} at ${t} s`);
		}
		if (person === 'first') for (let t = 0; t < draw.length; t += 0.02) if (onScreen(at(t))) { report(`${gun} draw over ${clip}: the cut end of an arm is on screen at ${t.toFixed(2)} s`); break; }
	}
	const visual = pose => ({ ...Object.fromEntries(Object.keys(HANDS).map(s => [s, palm(s, pose).at])), muzzle: apply(model.matrix('firearm', pose), flip([-6, 19, -15])) });
	const step = (a, b) => Math.max(...Object.keys(a).map(k => dist(a[k], b[k])));
	for (const [clip, line] of Object.entries({ ...lines, ...extras })) {
		const extra = clip in extras, spins = clip === 'inspect' && settings.class === 'pistol';
		const name = shortName(gun, clip, person), a = all['animation.' + name];
		if (!a) { report(`${name} does not exist`); continue; }
		if (a.animation_length !== clipLength(line)) report(`${name}: wrong length`);
		for (const [bone, channels] of Object.entries(a.bones)) for (const [c, track] of Object.entries(channels)) {
			if (!model.bones.has(bone) && bone !== 'head') report(`${name}: the models have no bone ${bone}`);
			const keys = track && typeof track === 'object' && !Array.isArray(track) ? Object.values(track) : [];
			keys.forEach((k, i) => { // what the game gets wrong, see README
				if (k.lerp_mode !== 'catmullrom') return;
				if (!k.pre && keys[i - 1]?.lerp_mode !== 'catmullrom') report(`${name} ${bone} ${c}: smooth key ${i} needs "pre"`);
				if (/"[^"]*[vq]\./.test(JSON.stringify([keys[i - 1], k, keys[i + 1]]))) report(`${name} ${bone} ${c}: formula next to a smooth key`);
			});
			const times = Object.keys(keys.length ? track : {}).map(Number);
			if (keys.at(-1)?.lerp_mode === 'catmullrom' && Math.max(...times) < a.animation_length) report(`${name} ${bone} ${c}: the curve runs on after the last key`);
			if (track && typeof track === 'object' && !Array.isArray(track) && !('0.0' in track)) report(`${name} ${bone} ${c}: no key at 0.0`);
			if (/NaN|null/.test(JSON.stringify(track))) report(`${name} ${bone} ${c}: not a number`);
		}
		// hands on their anchors, also between the keys
		for (const side of Object.keys(HANDS)) for (const stay of line[side] || [{ on: HANDS[side].grip, from: 0, to: line.length }]) {
			if (stay.on.view || stay.on.offset || stay.on.as) continue;
			for (let i = 0; i <= 40; i++) {
				const t = stay.from + (stay.to - stay.from) * i / 40;
				if (stay.on === 'magazine' && (line.hidden || []).some(([a, b]) => t >= a && t < b)) continue;
				const d = gap(side, stay.on, play(clip, t));
				worst(`${person} person, hand to anchor during reloads`, d, `${name} ${side} on ${stay.on} at ${t.toFixed(2)}`);
				if (d > 0.25) { report(`${name}: the ${side} hand is ${d.toFixed(2)} away from ${stay.on} at ${t.toFixed(2)} s`); break; }
			}
		}
		// nothing may jump
		let last = visual(play(clip, 0));
		for (let t = 1 / 60; t <= line.length; t += 1 / 60) {
			const now = visual(play(clip, t)), d = step(last, now);
			worst(`${person} person, fastest movement per 1/60 s`, d, `${name} at ${t.toFixed(2)}`);
			if (d > (spins ? 8 : 4)) report(`${name}: something jumps by ${d.toFixed(1)} at ${t.toFixed(2)} s`);
			last = now;
		}
		// nothing may start, stop or turn abruptly: how much the speed changes within 0.01 s, in units per second
		const frames = [];
		for (let t = 0; t <= line.length; t += 0.01) {
			const pose = play(clip, t), hidden = !stage.has('magazine') || (line.hidden || []).some(([a, b]) => t >= a - 0.011 && t < b + 0.011)
				|| (line.magazine || []).some(k => k.jump && Math.abs(t - k.t) < 0.021); // the new magazine takes the place of the old one, off screen
			frames.push({ ...visual(pose), ...(hidden ? {} : { magazine: apply(model.matrix('magazine', pose), flip(stage.anchors.magazine.position)) }) });
		}
		for (let i = 1; i < frames.length - 1; i++) for (const k of Object.keys(frames[i])) {
			const [a, b, c] = [frames[i - 1][k], frames[i][k], frames[i + 1][k]];
			if (!a || !c) continue;
			const d = dist(sub(c, b), sub(b, a)) * 100;
			worst(`${person} person, change of speed within 0.01 s, ${k}`, d, `${name} at ${(i / 100).toFixed(2)}`);
			if (d > 150 && !(spins && k === 'muzzle')) report(`${name}: ${k} starts, stops or turns abruptly at ${(i / 100).toFixed(2)} s`);
		}
		// clips have to fit together
		const end = visual(play(clip, line.length)), start = visual(play(clip, 0));
		const join = (what, a, b, max) => { const d = step(a, b); worst(`${person} person, ${what}`, d, name); if (d > max) report(`${name}: ${what} differ by ${d.toFixed(2)}`); };
		{ // the extra time at the end, see clipLength
			const still = pose => ({ ...visual(pose), ...(stage.has('magazine') ? { magazine: apply(model.matrix('magazine', pose), flip(stage.anchors.magazine.position)) } : {}) });
			const first = still(play(clip, line.length));
			for (let t = line.length; t <= a.animation_length; t += 0.05) join('pose during the extra time at the end', first, still(play(clip, t)), 0.03);
		}
		if (line.repeat) join('end of one round and start of the next', start, end, 0.3);
		if (extra) {
			const hold = visual(play('hold', 0));
			join('start of an extra and hold', start, hold, 0.06);
			join('end of an extra and hold', end, hold, 0.06);
			if (person === 'first') for (let t = 0; t <= line.length; t += 0.02) if (onScreen(play(clip, t))) { report(`${name}: the cut end of an arm is on screen at ${t.toFixed(2)} s`); break; }
			// The random drift comes on top of the small movements.
			if (person === 'first' && FLAVORS.indexOf(clip) >= FIRST_FIDGET - 1) drift: for (let n = 0; n < 16; n++) for (let t = 0.1; t <= line.length; t += 0.1) {
				const [x, y, z, p] = [1, 2, 4, 8].map(b => n & b ? 1 : -1), env = { v: { ...vars.v, nudge_x: x, nudge_y: y, nudge_z: z, nudge_p: p }, q: vars.q };
				if (onScreen(samplePose([base, all['animation.' + name], all['animation.firearm_nudge_first_person']], t, env))) { report(`${name}: with the random drift the cut end of an arm is on screen at ${t.toFixed(2)} s`); break drift; }
			}
			// Something more important can interrupt it at any moment, and then the cut end may show for a moment.
			const { share, length } = blendOf(firearms.states.flavor_state);
			for (const other of ['run', 'hipfire', 'aim', 'swap']) for (let t = 0; person === 'first' && t <= line.length; t += 0.1)
				if ([0.25, 0.5, 0.75].some(f => onScreen(mixPoses(play(clip, t), play(other, other === 'swap' ? f * length * USUAL_SPEED : 0), share(f * length))))) { (cutShort[other] ??= []).push(`${gun} ${clip}`); break; }
			continue;
		}
		if (lines.cock && clip !== 'cock') {
			const still = pose => ({ ...visual(pose), ...(stage.has('magazine') ? { magazine: apply(model.matrix('magazine', pose), flip(stage.anchors.magazine.position)) } : {}) });
			join('end of the swap and start of the cock', still(play(clip, line.length)), still(play('cock', 0)), 0.05);
		}
		// Blends into and out of the reload, as the game draws them.
		for (const other of ['hold', 'run', 'hipfire', 'aim']) for (const way of ['into', 'out of']) {
			if (way === 'into' && clip === 'cock') continue;
			const { share, length } = way === 'into' ? blendIn : blendOut, at = t => way === 'into'
				? mixPoses(play(other, 0), play(clip, t * USUAL_SPEED), share(t)) : mixPoses(play(clip, line.length), play(other, 0), share(t));
			const where = `${gun} ${way === 'into' ? other + ' > ' + clip : clip + ' > ' + other}`;
			let before = visual(at(0));
			for (let t = 0.01; t <= length + 0.005; t += 0.01) {
				const pose = at(t), now = visual(pose);
				worst(`${person} person, fastest movement per 0.01 s in a blend`, step(before, now), `${where} at ${t.toFixed(2)}`);
				before = now;
				if (person === 'first' && onScreen(pose)) { report(`${where}: the cut end of an arm is on screen ${t.toFixed(2)} s into the blend`); break; }
				// A hand that keeps holding the same grip must not slide off it.
				for (const [side, { grip }] of Object.entries(HANDS)) {
					const stays = line[side], same = !stays || (way === 'into' ? stays[0].on === grip && t * USUAL_SPEED <= stays[0].to : stays[stays.length - 1].on === grip);
					if (same) worst(`${person} person, hand to grip in a blend`, gap(side, grip, pose), `${where} ${side} at ${t.toFixed(2)}`);
				}
			}
		}
		// the cut end of an arm must stay out of sight
		if (person === 'first') for (let t = clip === 'cock' ? 0 : blendIn.length * USUAL_SPEED; t <= line.length; t += 1 / 100) if (onScreen(play(clip, t))) { report(`${name}: the cut end of an arm is on screen at ${t.toFixed(2)} s`); break; }
	}
}
for (const [other, list] of Object.entries(cutShort)) console.log(`Interrupted by ${other}, the cut end of an arm can show for about 0.1 s: ${list.join(', ')}`);
for (const [k, v] of Object.entries(notes)) console.log(`${k}: at most ${v.value.toFixed(3)} (${v.where})`);
console.log(problems.length ? `\n${problems.length} problems:\n  ` + problems.join('\n  ') : '\nNo problems found.');
process.exitCode = problems.length ? 1 : 0;
