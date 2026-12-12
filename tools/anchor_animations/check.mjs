// Plays the generated files back the way the game does and reports what is wrong with them.
//   node tools/anchor_animations/check.mjs
import path from 'node:path';
import fs from 'node:fs';
import { RP } from './lib/guns.mjs';
import { readJson } from './lib/json.mjs';
import { openStage, GUN_LIST } from './lib/settings.mjs';
import { reloadClips } from './lib/timelines.mjs';
import { HANDS, clipLength } from './lib/clip.mjs';
import { ARMS, FIRST_PERSON_BASE, WORLD_TO_VIEW } from './lib/stage.mjs';
import { samplePose, mixPoses, blendOf } from './lib/rig.mjs';
import { shortName, USUAL_SPEED } from './lib/write.mjs';
import { apply, applyDir, chain, dist, dot, fileRotation, flip, mul, norm, sub, translation } from './lib/math.mjs';

const problems = [], notes = {}, report = m => problems.push(m);
const worst = (key, value, where) => { if (!(notes[key]?.value >= value)) notes[key] = { value, where }; };

// 1. Names
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.json') ? [path.join(dir, e.name)] : []);
const all = {};
for (const f of walk(path.join(RP, 'animations'))) for (const [n, a] of Object.entries(readJson(f).animations || {})) { if (all[n]) report(`${n} exists twice`); all[n] = a; }
const entity = readJson(path.join(RP, 'entity/player.entity.json'))['minecraft:client_entity'].description;
const controllers = Object.assign({}, ...walk(path.join(RP, 'animation_controllers')).map(f => readJson(f).animation_controllers));
const firearms = controllers['controller.animation.firearms'];
const used = new Set();
for (const [state, s] of Object.entries(firearms.states)) for (const entry of s.animations || []) {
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
for (const m of new Set([...JSON.stringify(firearms).matchAll(/\bv\.(\w+)/g)].map(m => m[1]))) if (!set.has(m.toLowerCase()) && m !== 'is_first_person') report(`the controller uses v.${m}, which nothing sets`);

// Nothing may interrupt the blend out of a reload: the game would jump to the pose it was blending to.
const guard = +text.match(/v\.reload_blend_out\s*=\s*v\.is_reloading \? ([\d.]+)/)?.[1], blendIn = blendOf(firearms.states.hold_to_reload_state), blendOut = blendOf(firearms.states.reload_state);
for (const s of ['reload_state', 'reload_cock_state']) if (!(guard >= blendOf(firearms.states[s]).length)) report(`v.reload_blend_out is shorter than the blend of ${s}`);

// 2. Movement
const vars = { v: { is_first_person: 1 }, q: { life_time: 1.2 } };
const base = { override_previous_animation: true, bones: FIRST_PERSON_BASE };
for (const gun of GUN_LIST) for (const person of ['first', 'third']) {
	const stage = openStage(gun, person), { model, settings } = stage, lines = reloadClips(stage);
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
	const visual = pose => ({ ...Object.fromEntries(Object.keys(HANDS).map(s => [s, palm(s, pose).at])), muzzle: apply(model.matrix('firearm', pose), flip([-6, 19, -15])) });
	const step = (a, b) => Math.max(...Object.keys(a).map(k => dist(a[k], b[k])));
	for (const [clip, line] of Object.entries(lines)) {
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
			if (stay.on.view || stay.on.offset) continue;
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
			if (d > 4) report(`${name}: something jumps by ${d.toFixed(1)} at ${t.toFixed(2)} s`);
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
			if (d > 150) report(`${name}: ${k} starts, stops or turns abruptly at ${(i / 100).toFixed(2)} s`);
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
for (const [k, v] of Object.entries(notes)) console.log(`${k}: at most ${v.value.toFixed(3)} (${v.where})`);
console.log(problems.length ? `\n${problems.length} problems:\n  ` + problems.join('\n  ') : '\nNo problems found.');
process.exitCode = problems.length ? 1 : 0;
