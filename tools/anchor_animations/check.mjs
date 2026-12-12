// Plays the generated files back the way the game does and reports what is wrong with them.
//   node tools/anchor_animations/check.mjs
import path from 'node:path';
import fs from 'node:fs';
import { RP } from './lib/guns.mjs';
import { readJson } from './lib/json.mjs';
import { openStage, GUN_LIST } from './lib/settings.mjs';
import { reloadClips } from './lib/timelines.mjs';
import { HANDS } from './lib/clip.mjs';
import { ARMS, FIRST_PERSON_BASE, WORLD_TO_VIEW } from './lib/stage.mjs';
import { samplePose } from './lib/rig.mjs';
import { shortName } from './lib/write.mjs';
import { apply, applyDir, flip, sub, add, mul, dist, norm } from './lib/math.mjs';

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

// 2. Movement
const vars = { v: { is_first_person: 1 }, q: { life_time: 1.2 } };
const base = { override_previous_animation: true, bones: FIRST_PERSON_BASE };
for (const gun of GUN_LIST) for (const person of ['first', 'third']) {
	const stage = openStage(gun, person), { model, settings } = stage, lines = reloadClips(stage);
	const play = (clip, t) => samplePose([person === 'first' ? base : { bones: {} }, all['animation.' + shortName(gun, clip, person)]], t, vars);
	const palm = (side, pose) => {
		const { bone } = HANDS[side], arm = ARMS[bone], m = model.matrix(bone, pose);
		return { at: apply(m, flip(arm.palm)), elbow: norm(applyDir(m, flip(arm.elbow))), end: apply(m, flip(add(arm.palm, mul(arm.elbow, 10)))) };
	};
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
		if (a.animation_length !== line.length) report(`${name}: wrong length`);
		for (const [bone, channels] of Object.entries(a.bones)) for (const [c, track] of Object.entries(channels)) {
			if (!model.bones.has(bone) && bone !== 'head') report(`${name}: the models have no bone ${bone}`);
			if (JSON.stringify(track).includes('catmullrom')) report(`${name} ${bone} ${c}: smooth keys are not safe in this game, see README`);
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
		// clips have to fit together
		const end = visual(play(clip, line.length)), start = visual(play(clip, 0)), rest = visual(play('hold', 0));
		const join = (what, a, b, max) => { const d = step(a, b); worst(`${person} person, ${what}`, d, name); if (d > max) report(`${name}: ${what} differ by ${d.toFixed(2)}`); };
		if (line.loop) join('start and end of the loop', start, end, 0.3);
		else if (line.end === 'ready') join('end of the swap and start of the cock', end, visual(play('cock', 0)), 1);
		else join('end and hold', end, rest, 0.3);
		// the cut end of an arm must stay out of sight
		if (person === 'first') for (const side of Object.keys(HANDS)) for (let t = 0; t <= line.length; t += 1 / 30) {
			const p = apply(WORLD_TO_VIEW, palm(side, play(clip, t)).end), k = Math.tan(35 * Math.PI / 180);
			const inside = p[2] < -0.1 && Math.abs(p[1] / p[2]) < k * 0.97 && Math.abs(p[0] / p[2]) < k * 16 / 9;
			if (inside) { report(`${name}: the cut end of the ${side} arm is on screen at ${t.toFixed(2)} s`); break; }
		}
	}
}
for (const [k, v] of Object.entries(notes)) console.log(`${k}: at most ${v.value.toFixed(3)} (${v.where})`);
console.log(problems.length ? `\n${problems.length} problems:\n  ` + problems.join('\n  ') : '\nNo problems found.');
process.exitCode = problems.length ? 1 : 0;
