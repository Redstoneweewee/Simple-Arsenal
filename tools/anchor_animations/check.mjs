// Plays the generated files back the way the game does and reports what is wrong with them.
//   node tools/anchor_animations/check.mjs
import path from 'node:path';
import fs from 'node:fs';
import { RP } from './lib/guns.mjs';
import { readJson } from './lib/json.mjs';
import { readPng } from './lib/png.mjs';
import { openStage, GUN_LIST } from './lib/settings.mjs';
import { reloadClips, MAGAZINE_APPEARS, SLIDE_HELD, reloadNames, SPARE_APPEARS, SPARE_GONE } from './lib/timelines.mjs';
import { loadGuns, autoRpmOf, SPRAY_POOL_SIZE } from '../guns/load.mjs';
import { extraClips, FLAVORS, FIRST_FIDGET, SHARED_FLAVORS } from './lib/extras.mjs';
import { handsOf, clipLength } from './lib/clip.mjs';
import { ARMS, FIRST_PERSON_BASE, WORLD_TO_VIEW, VIEW_TO_WORLD } from './lib/stage.mjs';
import { Model, samplePose, mixPoses, blendOf, strideAt, molang, SPRINT_HZ, WALK_HZ } from './lib/rig.mjs';
import { shortName, USUAL_SPEED } from './lib/write.mjs';
import { apply, applyDir, chain, dist, dot, fileRotation, flip, invertRigid, mul, norm, sub, translation } from './lib/math.mjs';

const cutShort = {}, problems = [], notes = {}, report = m => problems.push(m);
const worst = (key, value, where) => { if (!(notes[key]?.value >= value)) notes[key] = { value, where }; };

// 1. Names
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.json') ? [path.join(dir, e.name)] : []);
const all = {};
for (const f of walk(path.join(RP, 'animations'))) for (const [n, a] of Object.entries(readJson(f).animations || {})) { if (all[n]) report(`${n} exists twice`); all[n] = a; }
const entity = readJson(path.join(RP, 'entity/player.entity.json'))['minecraft:client_entity'].description;
const gunRenderers = readJson(path.join(RP, 'render_controllers/firearms/controller.render.firearms.json')).render_controllers;
const scopeRenderers = readJson(path.join(RP, 'render_controllers/controller.render.scopes.json')).render_controllers;
const expression = name => entity.scripts.pre_animation.find(l => l.startsWith('v.' + name + ' =')).split(' = ')[1].slice(0, -1);
const spareVisible = expression('spare_magazine_shown'), arcWidth = expression('reload_arc_width'), arcOffset = expression('reload_arc');
const controllers = Object.assign({}, ...walk(path.join(RP, 'animation_controllers')).map(f => readJson(f).animation_controllers));
const firearms = controllers['controller.animation.firearms'], layers = controllers['controller.animation.firearm_layers'], shoot = controllers['controller.animation.firearm_shoot'];
const used = new Set();
for (const [state, s] of [firearms, layers, shoot].flatMap(c => Object.entries(c.states))) for (const entry of s.animations || []) {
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
for (const m of new Set([...JSON.stringify([firearms, layers, shoot]).matchAll(/\bv\.(\w+)/g)].map(m => m[1]))) if (!set.has(m.toLowerCase()) && !['is_first_person', 'is_paperdoll'].includes(m)) report(`the controller uses v.${m}, which nothing sets`);

// Nothing may interrupt the blend out of a reload: the game would jump to the pose it was blending to.
const guard = +text.match(/v\.reload_blend_out\s*=.*?v\.is_reloading \? ([\d.]+)/)?.[1], blendIn = blendOf(firearms.states.hold_to_reload_state), blendOut = blendOf(firearms.states.reload_state);
const guard2 = +text.match(/v\.flavor_time > [\d.]+\)\) \? ([\d.]+)/)?.[1]; // the same for the run with the gun up and the extras
for (const s of ['run_high_state', 'flavor_state']) if (!(guard2 >= blendOf(firearms.states[s]).length)) report(`v.reload_blend_out is shorter than the blend of ${s}`);
for (const s of ['reload_state', 'reload_cock_state']) if (!(guard >= blendOf(firearms.states[s]).length)) report(`v.reload_blend_out is shorter than the blend of ${s}`);

// Follow the actual scope clock in both directions, including an interrupted raise.
for (const [name, rc] of Object.entries(scopeRenderers)) if (name !== 'controller.render.scope_mask') {
	if (!rc.ignore_lighting) report(name + ' reticle depends on world lighting');
	// The reticle has to glow in every graphics mode: its middle is full red or green in the texture itself, not through a tint, nearly see-through (that is what glows in Fancy), and opaque in ray tracing.
	if (rc.overlay_color) report(name + ' tints its reticle: put the color into the texture');
	const files = (Object.values(rc.arrays?.textures ?? {})[0] ?? []).map(t => entity.textures[t.split('.')[1].toLowerCase()]);
	const rayTraced = files.at(-1), normal = files.slice(0, -1);
	if (normal.length < 1 || !/graphics_mode_is_any\('raytraced'\)/.test(rc.textures[0])) { report(name + ' has no texture of its own for ray tracing'); continue; }
	for (const [file, good] of [...normal.map(f => [f, a => a <= 64]), [rayTraced, a => a === 255]]) {
		const { data } = readPng(path.join(RP, file + '.png')), seen = []; for (let i = 0; i < data.length; i += 4) if (data[i + 3]) seen.push([Math.max(data[i], data[i + 1], data[i + 2]), data[i + 3]]);
		if (!seen.some(([light]) => light >= 240)) report(`${file}: no part of the reticle is bright enough to glow`);
		if (!seen.every(([, alpha]) => good(alpha))) report(`${file}: a reticle pixel has the wrong alpha to glow`);
	}
	if (/iron_sight/.test(name)) continue;
	// By day pure red, at night a little lighter, without a visible step in between. In Vibrant Visuals the picture stays red, the game makes it lighter by itself.
	const steps = normal.length - 1, white = files.map(file => { const { data } = readPng(path.join(RP, file + '.png')); let most = 0; for (let i = 0; i < data.length; i += 4) if (data[i + 3]) most = Math.max(most, data[i + 1], data[i + 2]); return most; });
	if (white[0] || white.at(-2) || white.at(-1) || !(white[steps - 1] >= 40 && white[steps - 1] <= 130)) report(`${name}: the reticle has to be pure red by day and in Vibrant Visuals, and slightly lighter at night`);
	for (let i = 1; i < steps; i++) if (!(white[i] > white[i - 1] && white[i] - white[i - 1] <= 20)) report(`${name}: the change to the color of the night jumps at step ${i}`);
	const night = entity.scripts.pre_animation.find(l => l.startsWith('v.reticle_night = ')).slice(18, -1);
	for (const [time, mode, want] of [[0.5, 'fancy', 0], [0, 'fancy', steps - 1], [0, 'simple', steps - 1], [0.5, 'vibrant_visuals', steps], [0, 'vibrant_visuals', steps], [0, 'raytraced', steps + 1]]) {
		const q = { time_of_day: time, graphics_mode_is_any: (...m) => +m.includes(mode) }, got = molang(rc.textures[0].match(/\[(.*)\]$/)[1], { q, v: { reticle_night: molang(night, { q, v: {} }) } });
		if (got !== want) report(`${name}: picture ${got} instead of ${want} in ${mode} at time ${time}`);
	}
}
// The dot of a red dot sight stays in the middle of the screen whatever the gun does. It hangs on the body, which is the camera in first person, so an animation could only move it through one of these bones, and none may.
// Only the glass may show it: the glass (scope_mask) has to be drawn right before it, and the material draws only behind something nearer.
{
	const order = entity.render_controllers.map(r => Object.keys(r)[0]), file = path.join(RP, 'models/entity/scopes/geometry.weeweejuice.red_dot_scope.json'), model = new Model([file]), dot = model.bones.get('red_dot');
	if (order.indexOf('controller.render.red_dot_scope') !== order.indexOf('controller.render.scope_mask') + 1) report('controller.render.red_dot_scope has to come right after controller.render.scope_mask, or the dot shows outside the glass');
	if (JSON.stringify(scopeRenderers['controller.render.red_dot_scope'].materials) !== '[{"*":"Material.red_dot"}]' || !/"red_dot:[^{]*\{[^}]*"depthFunc": "Greater"/.test(fs.readFileSync(path.join(RP, 'materials/entity.material'), 'utf8'))) report('the red dot needs the material red_dot with depthFunc Greater, or it shows outside the glass');
	if (model.parts[0].bones.filter(b => b.cubes?.length).map(b => b.name).join() !== 'red_dot') report('geometry.weeweejuice.red_dot_scope.json may only draw the bone red_dot: run node tools/reticles.mjs');
	const still = []; for (let b = dot; b; b = model.bones.get(b.parent)) still.push(b.name);
	if (still.join() !== 'red_dot,body,waist,root') report(`the red dot hangs on ${still.slice(1).join(' < ')}: it has to hang on the body, or an animation of the gun moves it`);
	const [x, y, z] = apply(chain(WORLD_TO_VIEW, model.matrix('red_dot', FIRST_PERSON_BASE)), flip(dot.locators.reticle_glow_red_dot.offset));
	if (Math.hypot(x, y) > 0.01 || !(z < -40)) report(`the red dot is not in the middle of the screen or not far enough away: ${[x, y, z].map(v => v.toFixed(3))}`);
	const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(f => f.isDirectory() ? walk(path.join(dir, f.name)) : f.name.endsWith('.json') ? [path.join(dir, f.name)] : []);
	const files = walk(path.join(RP, 'animations'));
	for (const f of files) for (const [id, clip] of Object.entries(readJson(f).animations)) if ((/[\\/]firearm[\\/]/.test(f) || /first_person/.test(id)) && !/third_person/.test(id) && id !== 'animation.first_person_base')
		for (const bone of Object.keys(clip.bones ?? {})) if (still.includes(bone)) report(`${id} moves the bone ${bone}, and with it the red dot: use bob_pivot or another bone of the gun`);
	const base = files.map(f => readJson(f).animations['animation.first_person_base']).find(Boolean);
	if (JSON.stringify(base.bones) !== JSON.stringify(FIRST_PERSON_BASE)) report('animation.first_person_base is not FIRST_PERSON_BASE in tools/anchor_animations/lib/stage.mjs any more: change both and run node tools/reticles.mjs');
}
// Looking around: the gun lags behind, a little, settles again, and looks the same at every frame rate.
{
	const steps = entity.scripts.pre_animation.map(l => l.match(/^v\.(turn\w*)\s*=\s*(.+);$/)).filter(Boolean);
	const swing = (fps, aiming, speed) => {
		const v = { turn: 0, turn_rate: 0, turn_aim: aiming, is_aiming: aiming, jump_dt: 1 / fps }; let most = 0;
		for (let i = 0; i < 3 * fps; i++) { const q = { property: () => i < 0.4 * fps ? speed : 0 }; for (const [, name, expr] of steps) v[name] = molang(expr, { v, q }); most = Math.max(most, Math.abs(v.turn_sway)); }
		if (!(Math.abs(v.turn_sway) < 0.01)) report(`the sway from turning does not settle at ${fps} fps`);
		return most;
	};
	for (const [aiming, low, high] of [[0, 1.5, 3.3], [1, 0.3, 0.8]]) for (const speed of [-1, 1]) for (const fps of [20, 30, 60, 144]) {
		const most = swing(fps, aiming, speed);
		if (!(most >= low && most <= high)) report(`turning sways the gun by ${most.toFixed(2)} degrees at ${fps} fps${aiming ? ' while aiming' : ''}, instead of ${low} to ${high}`);
	}
	// To the other side: a point ahead of the gun moves left on the screen when the player turns right.
	const { model } = openStage('ak47'), at = turn_sway => apply(chain(WORLD_TO_VIEW, model.matrix('bob_pivot', samplePose([{ bones: FIRST_PERSON_BASE }, all['animation.firearm_turn_first_person']], 0, { v: { turn_sway }, q: {} }))), apply(invertRigid(model.matrix('bob_pivot', FIRST_PERSON_BASE)), apply(VIEW_TO_WORLD, [0, 0, -20])))[0];
	if (!(at(1) < -0.1 && at(-1) > 0.1)) report(`the gun has to lag behind when the player turns: turning right moves it by ${at(1).toFixed(2)}`);
}
// Ray tracing: nothing drawn on the player glows there, so each reticle has a particle on top (tools/reticles.mjs). It has to exist, hang on a locator of the reticle's model, and stop by itself.
{
	const states = readJson(path.join(RP, 'animation_controllers/controller.animation.reticle_glow.json')).animation_controllers['controller.animation.reticle_glow'].states, models = { red_dot_scope: 'red_dot', sniper_scope: 'awm_scope' };
	const size = entity.scripts.pre_animation.find(l => l.startsWith('v.firearm_size = '));
	for (const [name, gun, model, bone] of [['acog', 5, 'acog', 'dot2'], ['mk13', 6, 'sniper_scope', 'glass3'], ['awm', 7, 'sniper_scope', 'glass3']]) {
		const units = readJson(path.join(RP, `models/entity/scopes/geometry.weeweejuice.${model}.json`))['minecraft:geometry'][0].bones.find(b => b.name === bone).cubes[0].size[0]; // the picture
		const own = units * 1.8 / 32 * 0.185 * molang(size.slice(17, -1), { v: { firearm_index: gun }, q: {} }), used = readJson(path.join(RP, `particles/reticle_glow_${name}.particle.json`)).particle_effect.components['minecraft:particle_appearance_billboard'].size[0];
		if (!(Math.abs(own - used) < 1e-5)) report(`the glow of the ${name} reticle does not have the size of its gun: run node tools/reticles.mjs`);
	}
	for (const [name, rc] of Object.entries(scopeRenderers)) if (name !== 'controller.render.scope_mask') {
		const reticle = name.replace('controller.render.', ''), state = states[reticle] ?? states[models[reticle]], glow = state?.particle_effects?.[0];
		if (!glow || !entity.particle_effects[glow.effect]) { report(`${reticle}: no particle that glows in ray tracing`); continue; }
		if (!readJson(path.join(RP, `models/entity/scopes/geometry.weeweejuice.${reticle}.json`))['minecraft:geometry'][0].bones.some(b => b.locators?.[glow.locator])) report(`${reticle}: the locator ${glow.locator} for the glow is missing`);
		if (!state.transitions.some(t => t.none?.startsWith('!v.reticle_glow'))) report(`${reticle}: the glow does not stop outside ray tracing or first person`);
		if (!(readJson(path.join(RP, `particles/${glow.effect}.particle.json`)).particle_effect.components['minecraft:particle_lifetime_expression'].max_lifetime <= 0.2)) report(`${glow.effect}: its particles stay after the gun is lowered or switched`);
	}
	if (!entity.scripts.pre_animation.some(l => /^v\.reticle_glow = v\.in_first_person && .*'raytraced'/.test(l))) report('the glow of the reticles is only for ray tracing in first person');
}
// Ray tracing has no scope mask, so nothing in the bone that stays may lie across the view: turrets and the mounting block belong into scope_ads_ring_sides.
for (const { id } of loadGuns()) for (const bone of readJson(path.join(RP, `models/entity/firearm/${id}/geometry.weeweejuice.${id}.json`))['minecraft:geometry'][0].bones.filter(b => b.name === 'scope_ads_ring'))
	if (bone.cubes?.some(c => !c.rotation?.some(Boolean) && [-6, 21.12].every((v, i) => c.origin[i] < v && v < c.origin[i] + c.size[i]))) report(`${id}: a part in scope_ads_ring blocks the view through the scope in ray tracing`);
// The glass of the sights, however it is named: ray tracing cuts the muzzle flash out behind it.
for (const { id } of loadGuns()) {
	const rules = gunRenderers['controller.render.' + id].part_visibility ?? [];
	for (const bone of readJson(path.join(RP, `models/entity/firearm/${id}/geometry.weeweejuice.${id}.json`))['minecraft:geometry'][0].bones.filter(b => b.poly_mesh)) {
		const rule = rules.flatMap(r => Object.entries(r)).filter(([k]) => new RegExp(`^${k.replaceAll('*', '.*')}$`).test(bone.name)).at(-1)?.[1] ?? true;
		for (const rayTraced of [0, 1]) if (!!molang(String(rule), { v: { scope_only: 0 }, q: { graphics_mode_is_any: () => rayTraced } }) === !!rayTraced) report(`${id}: the glass ${bone.name} has to be hidden in ray tracing, and only there`);
	}
}
for (const acog of [0, 1]) for (const rayTraced of [0, 1]) {
	const steps = entity.scripts.pre_animation.map(l => l.match(/^v\.(scope_\w+) = (.+);$/)).filter(Boolean);
	const v = { is_first_person: 1, in_first_person: 1, equip_live: 1, is_holding_acog_firearm: acog, is_holding_sniper_scope_firearm: 1 - acog, scope_progress: 0 };
	const advance = (aim, dt) => {
		Object.assign(v, { is_aiming: aim, stride_dt: dt });
		for (const [, key, expr] of steps) v[key] = molang(expr, { v, q: { graphics_mode_is_any: () => rayTraced } });
		const pose = samplePose([all['animation.firearm_scope_ads']], 0, { v });
		const rim = pose.scope_ads_ring, mask = pose.scope_mask_ring;
		if (rim.position[2] !== mask.position[2] || rim.scale[0] !== +(v.scope_blend > 0)) report('scope mask and rim diverged');
		return pose.scope_ads_hide.scale[0];
	};
	if (advance(1, 0.05) !== 1 || v.scope_only) report('scope vanished on the first ADS frames');
	const mid = advance(1, 0.05);
	if (!(mid > 0 && mid < 1 && advance(0, 0.01) > mid)) report('scope did not smoothly reverse');
	advance(1, 0.05);
	if (advance(1, 0.05) !== 0) report('scope housing still visible at full ADS');
	if (v.scope_only !== rayTraced) report('the gun behind the scope has to disappear in ray tracing, and only there');
	v.is_first_person = v.in_first_person = 0;
	if (advance(1, 0.01) !== 1 || v.scope_only) report('third person lost its scope housing');
}

// While aiming, neither the reticle nor the invisible panel in the ring may come up to the eye or behind it: not in a long burst, and not when the shot came from the hip. The ring itself may, the gun kicks as hard as any other.
// And the panel has to fill the ring all the time, or the gun behind it shows.
const NEAREST = 1; // pixels of the model in front of the eye
for (const gun of loadGuns().filter(g => ['sniper_scope', 'acog'].includes(g.scope))) {
	const { model, sizeLayer } = openStage(gun.id), acog = +(gun.scope === 'acog'), clips = readJson(path.join(RP, 'animations/firearm/animation.shoot.json')).animations;
	const panel = new Model([path.join(RP, 'models/entity/scopes/geometry.weeweejuice.scope_mask.json')]);
	const aim = readJson(path.join(RP, `animations/firearm/generated.${gun.id}.json`)).animations[`animation.${shortName(gun.id, 'aim', 'first')}`];
	const reticle = readJson(path.join(RP, `models/entity/scopes/geometry.weeweejuice.${gun.scope}.json`))['minecraft:geometry'][0].bones.filter(b => b.cubes?.length);
	const lens = new Model([path.join(RP, `models/entity/scopes/geometry.weeweejuice.${gun.scope}.json`)]); // the gun has bones of the same name
	if (reticle.length !== 1) report(`${gun.id}: no reticle found`);
	// The chevron points up: the far ends of its two bars are below the tip and on both sides of it.
	if (acog) {
		const ends = reticle[0].cubes.filter(c => c.rotation).map(c => {
			const tip = flip(c.pivot), far = flip([c.origin[0] + (c.origin[0] < c.pivot[0] - 1e-4 ? 0 : c.size[0]), c.pivot[1], c.pivot[2]]);
			return applyDir(fileRotation(c.rotation), sub(far, tip));
		});
		if (ends.length !== 2 || !ends.every(e => e[1] < -0.01) || !(ends[0][0] * ends[1][0] < 0)) report('the chevron of the ACOG is upside down (CENTER in tools/reticles.mjs)');
	}
	let nearest = Infinity, fill = Infinity, ring = Infinity;
	for (const name of Object.keys(clips).filter(k => new RegExp(`^animation\\.${gun.id}_shoot(_with_ammo|_out_of_ammo|_auto|_recover)?$`).test(k)))
		for (const shot_aimed of [0, 1]) for (const recoil of [gun.recoil.amountPerShot, 130]) for (const step_cos of [-1, 1]) for (let time = 0.02; time < 0.5; time += 0.03) {
			const v = { is_first_person: 1, scope_progress: 1, scope_blend: 1, scope_lens: 1, is_holding_acog_firearm: acog, scope_z: 0, shot_aimed, recoil, step_cos, stride_cos: 0, stride_sin: 0, step_sin: 0, movement_direction_value: 0 };
			const pose = samplePose([{ override_previous_animation: true, bones: FIRST_PERSON_BASE }, aim, sizeLayer, all['animation.firearm_scope_ads'], clips[name]], time, { v, q: { anim_time: time, life_time: 1 } });
			const seen = (m, bone, p) => apply(chain(WORLD_TO_VIEW, m.matrix(bone, pose)), flip(p));
			for (const bone of reticle) for (const { origin, size } of bone.cubes) for (let corner = 0; corner < 4; corner++) nearest = Math.min(nearest, -seen(lens, bone.name, origin.map((o, i) => o + (corner >> i & 1) * size[i]))[2]);
			const [middle, edge] = [[-6, 21.12, 0.07], [-5.4, 21.12, 0.07]].map(p => seen(panel, 'scope_mask_ring', p)), [hole, side] = [[-6, 21.12, 0.07], [-5.4, 21.12, 0.07]].map(p => seen(model, 'scope_ads_ring', p));
			nearest = Math.min(nearest, -middle[2]); ring = Math.min(ring, -hole[2]);
			const wide = dist(middle, edge) / -middle[2], needed = -hole[2] > 0 ? Math.min(2.1, dist(hole, side) / -hole[2]) : 2.1; // 2.1: to the corner of a 16:9 screen, with some room
			fill = Math.min(fill, wide / needed);
		}
	console.log(`  ${gun.id}: the ring of the scope comes up to ${ring.toFixed(2)} in front of the eye, the reticle and the panel stay at least ${nearest.toFixed(2)}; the panel fills at least ${(100 * fill).toFixed(0)}% of the ring`);
	if (!(nearest >= NEAREST)) report(`${gun.id}: the recoil brings the reticle or the panel in the scope to ${nearest.toFixed(2)} from the eye, ${NEAREST} is the limit (SCOPE_ROOM in tools/guns/recoil.mjs)`);
	if (!(fill >= 0.97)) report(`${gun.id}: the panel in the scope fills only ${(100 * fill).toFixed(0)}% of the ring while firing, so the gun behind it shows (scope_panel_stay in tools/guns/recoil.mjs)`);
}

// What the script plays
const bpProps = readJson(path.join(RP, '../BP/entities/player.json'))['minecraft:entity'].description.properties || {};
if (Object.keys(bpProps).length > 32) report(`player.json has ${Object.keys(bpProps).length} properties (Bedrock limit is 32)`);
const sounds = readJson(path.join(RP, 'sounds/sound_definitions.json')).sound_definitions, flavorRange = bpProps['yes:flavor']?.range;
if (!(flavorRange?.[1] >= FLAVORS.length)) report('the range of the property yes:flavor is too small');
for (const id of new Set(fs.readFileSync(path.join(RP, '../BP/scripts/3Lists/FlavorList.js'), 'utf8').match(/firearm\.\w+/g))) if (!sounds[id]) report(`sound_definitions.json has no ${id}`);
// Shots play their sounds from the shoot animations, by the short names of player.entity.json.
for (const [n, a] of Object.entries(readJson(path.join(RP, 'animations/firearm/animation.shoot.json')).animations))
	for (const effect of Object.values(a.sound_effects || {}).flat().map(s => s.effect)) if (!entity.sound_effects?.[effect]) report(`${n} plays the sound ${effect}, which player.entity.json does not map`);
for (const [name, id] of Object.entries(entity.sound_effects || {})) if (!sounds[id]) report(`player.entity.json maps the sound ${name} to ${id}, which sound_definitions.json does not have`);
// Full auto loops one clip per round without a sound: the script plays the spray, made at the exact rate with the base pitch in the file.
const poolSize = +fs.readFileSync(path.join(RP, '../BP/scripts/Utilities.js'), 'utf8').match(/static SPRAY_POOL_SIZE = (\d+)/)?.[1];
if (poolSize !== SPRAY_POOL_SIZE) report(`SoundsUtil.SPRAY_POOL_SIZE is ${poolSize}, the build makes ${SPRAY_POOL_SIZE} pooled spray sounds`);
// The sounds SoundsUtil.warmUpSprays plays when a player joins.
for (const id of JSON.parse(fs.readFileSync(path.join(RP, '../BP/scripts/3Lists/SprayEndList.js'), 'utf8').match(/SprayWarmUpSoundIds = (\[[\s\S]*?\]);/)?.[1] ?? '[]'))
	if (!sounds[id]?.sounds?.every(s => fs.existsSync(path.join(RP, s.name + '.ogg')))) report(`SprayEndList.js warms up ${id}, which sound_definitions.json or its .ogg does not have`);
// The end sounds the script picks from: one per age in SprayEndList.js, written with the sound definitions from the same plan.
const sprayEndAges = JSON.parse(fs.readFileSync(path.join(RP, '../BP/scripts/3Lists/SprayEndList.js'), 'utf8').match(/SprayEndAgesMs = (\{[\s\S]*?\});/)?.[1] ?? '{}');
for (const def of loadGuns()) {
	const rpm = autoRpmOf(def);
	if (!rpm) continue;
	const ages = sprayEndAges[def.id] ?? [];
	if (!ages.length || ages[0] !== 0 || ages.some((a, i) => i && !(a > ages[i - 1])) || !(Math.abs(ages.at(-1) - 60000 / rpm) < 1e-3))
		report(`SprayEndList.js: ${def.id} needs its end ages sorted from 0 to the period ${+(60000 / rpm).toFixed(4)} ms, has [${ages}]`);
	const loop = all[`animation.${def.id}_shoot_auto`], recover = all[`animation.${def.id}_shoot_recover`];
	if (!loop || loop.loop !== true || !(Math.abs(loop.animation_length - 60 / rpm) < 1e-4) || loop.sound_effects || loop.particle_effects) report(`animation.${def.id}_shoot_auto has to loop every ${+(60 / rpm).toFixed(5)} s without sounds and particles`);
	for (const name of ['auto_effects', 'auto_effects_fp', 'auto_flash_fp', 'auto_flash_fp_aim']) {
		const effects = all[`animation.${def.id}_shoot_${name}`];
		if (!effects?.particle_effects || effects.loop !== true || effects.animation_length !== loop?.animation_length) report(`animation.${def.id}_shoot_${name} has to loop along with _shoot_auto and carry its particles`);
	}
	if (!recover || recover.sound_effects || recover.particle_effects) report(`animation.${def.id}_shoot_recover has to exist without sounds and particles`);
	for (const key of ['spray_fp', ...ages.flatMap((_, k) => [`end_${k}_fp`, `end_${k}`]), ...Array.from({ length: SPRAY_POOL_SIZE }, (_, s) => 'spray_' + s)]) {
		const id = `firearm.${def.id}_${key}`;
		if (!sounds[id]?.sounds?.length) { report(`sound_definitions.json has no ${id}`); continue; }
		for (const s of sounds[id].sounds) {
			if (s.pitch !== 1) report(`${id} has to play at pitch 1, the base pitch is in the file`);
			if (!fs.existsSync(path.join(RP, s.name + '.ogg'))) report(`${id}: ${s.name}.ogg does not exist (python tools/build_shoot_audio.py)`);
		}
	}
}

// A phase change must never replace a controller's sprint pose, even during its blend.
for (const [state, clip] of Object.entries({ hold_run_state: 'run', run_to_run_high_state: 'run', run_high_state: 'run_high' })) {
	const s = firearms.states[state];
	if (!blendOf(s).length || !s.blend_via_shortest_path) report(state + ' must blend on exit');
	for (const [i, gun] of GUN_LIST.entries()) for (const person of ['first', 'third']) for (const phase of [0, 1, 2]) {
		const v = { firearm_index: i + 1, is_first_person: +(person === 'first'), equip_phase: phase, equip_arc: phase };
		const active = s.animations.flatMap(a => Object.keys(a).filter(k => molang(a[k], { v })));
		if (active.length !== 1 || active[0] !== shortName(gun, clip, person)) report(`${state} changes pose for ${gun} at phase ${phase}`);
	}
}

// Run the shipped state machine in script order, including duplicate and UI passes.
for (const fps of [20, 60, 144]) {
	const v = Object.fromEntries(entity.scripts.initialize.map(l => l.match(/^v\.(\w+) = ([\d.]+);$/)).filter(Boolean).map(([, n, x]) => [n, +x]));
	const steps = entity.scripts.pre_animation.map(l => l.match(/^v\.(stride_dt|stride_time|equipped_firearm_index|equip_\w+|shown_firearm_index|holster_\w+|draw_\w+|firearm_index|is_holding_firearm|run_time)\s*=\s*(.+);$/)).filter(Boolean);
	let frame = 0;
	function tick(index, count = 1, ui = 0, use = 0) {
		const q = { is_in_ui: ui === 1, is_using_item: use, property: id => id === 'yes:equip_timing' ? 28042 : 0,
			equipped_item_any_tag: (_, tag) => +(index > 0 && tag === 'yes:' + GUN_LIST[index - 1]) };
		v.is_paperdoll = +(ui === 2);
		for (let i = 0; i < Math.max(1, count); i++) {
			q.life_time = ui ? 100 : (count ? ++frame : frame) / fps;
			for (const [, key, expr] of steps) v[key] = molang(expr, { v, q });
		}
	}
	function expect(phase, shown, visible = shown) {
		if (v.equip_phase !== phase || v.shown_firearm_index !== shown || v.firearm_index !== visible || v.is_holding_firearm !== +(visible > 0))
			report('equip at ' + fps + ' fps frame ' + frame + ': expected phase ' + phase + ', shown ' + shown + ', visible ' + visible);
	}
	tick(1); expect(2, 1);
	tick(1, Math.ceil(fps * 0.42)); expect(0, 1);
	Object.assign(v, { run_time: 1, is_running: 1, uses_gun_up_run: 1, is_not_shooting_increment: 1 });
	tick(2); expect(1, 1);
	const h = v.holster_time;
	tick(2, 0); tick(0, 1, 1); expect(1, 1, 0);
	tick(2, 1, 2); expect(1, 1, 2);
	if (!v.equip_was_run_high || h !== v.holster_time) report('duplicate pass advanced holster');
	tick(1); expect(2, 1);
	if (v.equip_arc !== 1) report('cancelled holster switched arcs');
	if (Math.abs(v.draw_time + h - 1) > 1e-6) report('holster reversal jumped');
	tick(2); expect(1, 1);
	if (Math.abs(v.holster_time - h) > 1e-6) report('draw reversal jumped');
	tick(2, Math.ceil(fps * 0.28) - 1); expect(2, 2);
	if (v.equip_arc !== 2 || !v.equip_was_run_high) report('lost high sprint at handoff');
	v.is_running = 0;
	tick(2, 2);
	if (v.run_time || !v.equip_was_run_high) report('stopping sprint changed the draw arc');
	tick(2, fps);
	v.is_running = 1;
	v.run_time = 0.99;
	tick(1, Math.ceil(fps * 0.3)); expect(2, 1);
	if (v.run_time >= 1 || v.equip_was_run_high) report('lift interrupted a low swap');
	tick(1, fps);
	if (v.run_time < 1 || v.equip_reach || v.equip_arc) report('sprint did not resume cleanly');
	tick(0); expect(1, 1);
	tick(0, fps); expect(0, 0);
	for (const attack of [0, 1]) {
		tick(1, fps); v.attack_time = attack;
		tick(0, 1, 0, !attack); expect(0, 0);
	}
}

// Use deterministic stand-ins for the random draws and count actual reseeds.
{
	const steps = entity.scripts.pre_animation.map(l => l.match(/^v\.(reload_(?:new|active|rand_\w+|clip_t|jitter_env|restart_before))\s*=\s*(.+);$/)).filter(Boolean);
	const v = { equip_live: 1, is_reloading: 1, reload_swaps: 1, reload_normal_animation_multiplier: 2, reload_no_swap_animation_multiplier: 1.5, reload_clip_length: 1, frame_dt: 0.05 };
	let draws = 0;
	const frame = () => {
		for (const [, key, expr] of steps) v[key] = molang(expr.replace('math.random(-1, 1)', 'q.roll()'), { v, q: { roll: () => (++draws % 2 ? 1 : -1) } });
	};
	frame();
	if (draws !== 7 || v.reload_clip_t || v.reload_jitter_env) report('reload did not start cleanly');
	frame();
	if (draws !== 7 || v.reload_clip_t !== 0.1 || !(v.reload_jitter_env > 0)) report('reload timing or seed persistence');
	v.reload_restart = 1;
	frame();
	if (draws !== 14 || v.reload_clip_t || v.reload_jitter_env) report('shell did not restart cleanly');
	v.reload_swaps = 0;
	frame();
	if (Math.abs(v.reload_clip_t - 0.075) > 1e-6) report('wrong no_swap speed');
	v.should_start_cock = 1;
	frame();
	if (v.reload_jitter_env) report('jitter carried into cock');
	v.is_reloading = 0;
	frame();
	for (let i = 0; i < 6; i++) frame();
	if (Math.abs(v.reload_clip_t - 0.15) > 1e-6 || draws !== 14) report('outgoing reload rewound during blend');
	v.is_reloading = 1;
	frame();
	if (v.reload_clip_t || draws !== 21) report('the next reload did not rewind');
}

// Run the actual client expressions at different frame rates, including the fade after stopping.
const stride = entity.scripts.pre_animation.map(line => line.match(/^v\.((?:stride|step)_\w+)\s*=\s*(.+);$/)).filter(Boolean);
const strideSettings = Object.fromEntries(entity.scripts.initialize.map(line => line.match(/^v\.(set_\w+)\s*=\s*([\d.]+);$/)).filter(Boolean).map(([, name, value]) => [name, +value]));
for (const fps of [20, 30, 60, 144]) for (const running of [0, 1]) {
	const v = { ...strideSettings, stride_time: 0, stride_angle: 0, stride_weight: 1, is_running: running };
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
	const v = { ...strideSettings, stride_time: 1, stride_angle: 350, stride_weight: 1 };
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
	const v = { ...strideSettings, stride_time: 0, stride_angle: 0, stride_weight: 1, is_running: 1 };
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

// Vibrant Visuals and ray tracing draw a player twice per frame: first for the shadow, always as third person, one frame ahead and on the same variables.
// Every clock has to run as if there was only one view, and a shot may sound and flash in only one of them.
{
	for (const line of entity.scripts.pre_animation) if (/q\.delta_time|query\.delta_time/.test(line)) report(`pre_animation adds up q.delta_time, which runs twice as fast with a shadow view (use v.frame_dt): ${line.slice(0, 60)}`);
	const names = 'frame_dt|stride_dt|views_since_first_person|in_first_person|reload_swaps|reload_time|reload_clip_t|cock_time|movement_clamp2?|movement_direction_prop_val|stride_time|scope_\\w+|slide_open|slide_open_time|is_not_shooting_increment|flavor_time|reload_blend_out';
	const exprs = entity.scripts.pre_animation.map(line => line.match(new RegExp(`^v\\.(${names})\\s*=\\s*(.+);$`))).filter(Boolean);
	const start = Object.fromEntries(entity.scripts.initialize.map(line => line.match(/^v\.(\w+)\s*=\s*([\d.]+);$/i)).filter(Boolean).map(([, n, x]) => [n.toLowerCase(), +x]));
	const clocks = ['reload_time', 'reload_clip_t', 'cock_time', 'movement_clamp', 'scope_progress', 'slide_open_time', 'is_not_shooting_increment', 'flavor_time', 'reload_blend_out'];
	const sounds = Object.assign({}, ...shoot.states.shot_a.animations), sound = sounds.hk417_shoot_sound, soundFp = sounds.hk417_shoot_sound_fp;
	const auto = Object.assign({}, ...shoot.states.auto_shooting.animations), spray = auto.hk417_shoot_auto_effects, sprayFp = [auto.hk417_shoot_auto_flash_fp, auto.hk417_shoot_auto_flash_fp_aim];
	const shot = [sounds.hk417_shoot_sound, sounds.hk417_shoot_flash_fp, sounds.hk417_shoot_flash_fp_aim], casing = [spray, auto.hk417_shoot_auto_effects_fp];
	// Aim, let go, then reload while strafing. Returns the values of the view on screen after every frame.
	const play = (fps, first, shadow) => {
		const v = { ...start, equip_live: 1, is_holding_acog_firearm: 1, reload_swaps: 1, locks_slide_open: 1, flavor: 0, flavor_before: 0, run_time: 0, shot_gun: 5 }, seen = [];
		let wrong = 0;
		for (let i = 1; i <= 3 * fps; i++) {
			const t = i / fps, reloading = +(t > 1.5);
			let heard = 0, flashes = 0, shotFlashes = 0, casings = 0;
			for (const extra of shadow ? [1, 0] : [0]) {
				Object.assign(v, { is_first_person: +(first && !extra), is_aiming: +(t > 0.3 && t < 1), is_reloading: reloading, should_start_cock: +(t > 2.5), is_holding_offhand_magazine: 1, firearm_has_ammo: 0, reload_new: 0, equip_replace: 0,
					reload_normal_animation_multiplier: 1, reload_no_swap_animation_multiplier: 1, is_shooting: 0, movement_direction: 'right', shot_aimed: +(t > 0.3 && t < 1), shot_up_time: 1 });
				const q = { life_time: 5 + (i + extra) / fps, delta_time: 1 / fps, is_moving: 1, property: name => /cock_animation/.test(name) ? 1 : /movement_direction_value/.test(name) ? 0.01 : 0 };
				for (const [, name, expr] of exprs) v[name] = molang(expr, { v, q });
				heard += +!!molang(sound, { v, q }) + +!!molang(soundFp, { v, q });
				const playing = list => list.filter(expr => molang(expr, { v, q })).length;
				flashes += playing([spray, ...sprayFp]);
				shotFlashes += playing(shot);
				casings += playing(casing);
			}
			if (i > 5 && (heard !== 1 || flashes !== 1 || shotFlashes !== 1 || casings !== 1) && !wrong) wrong = report(`a shot plays ${heard} sounds, ${casings} casings and ${flashes} (auto) or ${shotFlashes} (single) flashes instead of one (${first ? 'first' : 'third'} person, ${shadow ? 'with' : 'no'} shadow view)`) ?? 1;
			seen.push(Object.fromEntries(clocks.map(n => [n, v[n]])));
		}
		return seen;
	};
	for (const fps of [20, 60, 240]) for (const first of [1, 0]) {
		const [alone, both] = [play(fps, first, 0), play(fps, first, 1)];
		for (const n of clocks) {
			const off = Math.max(...both.map((f, i) => Math.min(...[-2, -1, 0, 1, 2].map(d => Math.abs(f[n] - (alone[i + d] ?? alone[i])[n])))));
			if (!(off < 0.001 + 1.5 / fps)) report(`with a shadow view v.${n} is off by up to ${off.toFixed(3)} (${fps} fps, ${first ? 'first' : 'third'} person)`);
		}
		if (first && !(Math.max(...both.map(f => f.scope_progress)) > 0.99)) report(`with a shadow view the scope never zooms in (${fps} fps)`);
	}
}

// In Vibrant Visuals a flash bound to the player shows at the muzzle of the shadow's third person pose. Not bound, its script cannot see the player's properties, and it stays
// where it started: so the shooter's own flash is a row of short ones without a gap, and starts when the gun is up.
for (const [name, a] of Object.entries(all)) if (/_shoot(_|$)/.test(name) && /_fp(_aim)?$/.test(name)) {
	const own = /_flash_fp(_aim)?$/.test(name);
	for (const p of Object.values(a.particle_effects ?? {}).flat()) if (/^muzzle_flash/.test(p.effect)) {
		if (!own || p.effect !== 'muzzle_flash_own') report(`${name}: the shooter's own flash belongs in the _flash_fp clips, as muzzle_flash_own`);
		else if (p.bind_to_actor !== false || /q\.property/.test(p.pre_effect_script)) report(`${name}: the shooter's own flash may not be bound to the player or read their properties`);
	}
	if (!own) continue;
	const life = readJson(path.join(RP, 'particles/muzzle_flash_own.particle.json')).particle_effect.components['minecraft:particle_lifetime_expression'].max_lifetime;
	const times = Object.keys(a.particle_effects ?? {}).map(Number).sort((x, y) => x - y);
	if (times[0] !== 0 || times.some((t, i) => i && t - times[i - 1] > life)) report(`${name}: the row of flashes has a gap (${times.join(', ')} s, each ${life} s long)`);
}
for (const def of loadGuns()) for (const clip of ['_flash_fp', '_flash_fp_aim'])
	if (!Object.keys(all).some(n => n.startsWith(`animation.${def.id}_shoot`) && n.endsWith(clip) && JSON.stringify(all[n]).includes('muzzle_flash_own'))) report(`${def.id} has no own flash in a ${clip} clip`);
{
	const start = +shoot.states.shot_a.animations.map(a => Object.values(a)[0]).find(w => /shot_up_time/.test(w))?.match(/shot_up_time >= ([\d.]+)/)[1];
	const up = blendOf(readJson(path.join(RP, 'animation_controllers/controller.animation.firearms.json')).animation_controllers['controller.animation.firearms'].states.hipfire_fast_transition_state).length;
	if (!(start >= up)) report(`the shooter's own flash starts after ${start} s, but the gun needs ${up} s to come up`);
}

// Whatever ignores lighting is black in Vibrant Visuals unless its texture has a texture set that makes it glow. Additive particles without lighting get a pale blue core.
{
	const glow = texture => { const set = path.join(RP, texture + '.texture_set.json'); return fs.existsSync(set) ? readJson(set)['minecraft:texture_set'].metalness_emissive_roughness?.[1] ?? 0 : 0; }, glows = texture => glow(texture) === 255;
	// The reticles need much less: at night Vibrant Visuals brightens everything, and with 255 they burn out to white and the fade to black is lost. Measured in game: 20 gives pure red by day and a light red (255, 125, 125) at night.
	const RETICLE = /\/(iron_sight|red_dot_scope|acog|sniper_scope)(_night_\d+)?$/;
	for (const file of fs.readdirSync(path.join(RP, 'particles')).filter(f => f.endsWith('.json'))) {
		const { description: { basic_render_parameters: look }, components } = readJson(path.join(RP, 'particles', file)).particle_effect;
		if (look.material === 'particles_add' && !components['minecraft:particle_appearance_lighting'] && !glows(look.texture)) report(`${file}: ${look.texture} needs a .texture_set.json that glows, or it looks pale blue in Vibrant Visuals`);
	}
	const short = Object.fromEntries(Object.entries(entity.textures).map(([k, f]) => [k.toLowerCase(), f]));
	for (const file of ['controller.render.scopes', 'yes.entity.outlines', 'controller.render.custom_player_renderers'])
		for (const [name, rc] of Object.entries(readJson(path.join(RP, `render_controllers/${file}.json`)).render_controllers)) if (rc.ignore_lighting)
			for (const [, id] of JSON.stringify([rc.textures, rc.arrays ?? 0]).matchAll(/texture\.(\w+)/gi)) {
				const texture = short[id.toLowerCase()];
				if (RETICLE.test(texture)) { if (glow(texture) < 12 || glow(texture) > 30) report(`${name}: ${texture} glows with ${glow(texture)} instead of about 20, so in Vibrant Visuals it is too dark or burns out to white`); }
				else if (!glows(texture)) report(`${name}: ${short[id.toLowerCase()]} needs a .texture_set.json that glows, or it is black in Vibrant Visuals`);
			}
}

// Strafing leans the gun, and the lean is kept: standing still or aiming must not take it back, and neither must the small player.
{
	const lean = entity.scripts.pre_animation.map(line => line.match(/^v\.(movement_clamp2?)\s*=\s*(.+);$/)).filter(Boolean);
	const v = { movement_clamp: 0, movement_clamp2: 0 };
	const run = (seconds, direction, value, aiming, moving) => {
		for (let i = 0; i < seconds * 60; i++) for (const doll of [1, 0]) {
			Object.assign(v, { movement_direction: doll ? 0 : direction, movement_direction_prop_val: doll ? 0 : value * 40 / 60, frame_dt: doll ? 0 : 1 / 60, is_aiming: doll ? 0 : aiming });
			for (const [, name, expr] of lean) v[name] = molang(expr, { v, q: { is_moving: moving } });
		}
		return [v.movement_clamp, v.movement_clamp2].map(x => +x.toFixed(3)).join();
	};
	for (const [what, got, expected] of [['strafing while aiming', run(1, 'right', 0.2, 1, 1), '1,0.5'], ['standing still after it', run(2, 'center', 0, 1, 0), '1,0.5'],
		['standing still without aiming', run(2, 'center', 0, 0, 0), '1,0.5'], ['strafing to the other side', run(1, 'left', -0.2, 1, 1), '-1,-0.5'], ['walking straight on', run(2, 'center', 0, 0, 1), '0,-0.5']])
		if (got !== expected) report(`lean after ${what}: ${got} instead of ${expected}`);
}

// The magazine and the slide, for every gun. Plays what the scripts send through the real expressions, also with the small player on
// screen (while sprinting, or while the inventory is open, which is how a magazine gets into an empty gun).
{
	const exprs = entity.scripts.pre_animation.map(line => line.match(/^v\.(reload_swaps|reload_time|cock_time|magazine_shown|slide_open|slide_open_time)\s*=\s*(.+);$/)).filter(Boolean);
	const start = Object.fromEntries(entity.scripts.initialize.map(line => line.match(/^v\.(\w+)\s*=\s*([\d.]+);$/i)).filter(Boolean).map(([, n, x]) => [n.toLowerCase(), +x]));
	const LOADED = { mag: 1, ammo: 1 }, DRY = { mag: 1, ammo: 0 }, NONE = { mag: 0, ammo: 0 };
	const none = NONE, reload = { reloading: 1 }, cocking = { reloading: 1, cock: 1 };
	for (const fps of [20, 60, 240]) for (const doll of [0, 1]) for (const locks of [0, 1]) {
		const play = (what, phases) => {
			const v = { ...start, locks_slide_open: locks };
			for (const [seconds, state, expected] of phases) for (let i = 0; i < seconds * fps - 1e-9; i++) for (const ui of doll ? [1, 0] : [0]) {
				const on = x => ui ? 0 : x || 0;
				Object.assign(v, { is_paperdoll: ui, frame_dt: ui ? 0 : 1 / fps, is_holding_offhand_magazine: on(state.mag), firearm_has_ammo: on(state.ammo), is_reloading: on(state.reloading), should_start_cock: on(state.cock) });
				for (const [, name, expr] of exprs) v[name] = molang(expr, { v, q: { property: () => 1 } }); // property: the speed of the cock
				if (ui) continue;
				const time = i / fps, want = expected(time);
				for (const [name, value] of Object.entries(want)) if (value !== undefined && !!v[name] !== !!value)
					return report(`${what}: v.${name} is ${+v[name]} ${time.toFixed(2)} s into ${JSON.stringify(state)} (${fps} fps${doll ? ', small player on screen' : ''})`);
			}
		};
		const near = (t, at) => Math.abs(t - at) < 2.1 / fps; // a frame or two early or late is fine
		const slide = () => ({ magazine_shown: 1, slide_open: locks }), shut = () => ({ magazine_shown: 1, slide_open: 0 });
		const handOver = t => ({ magazine_shown: 1, slide_open: near(t, SLIDE_HELD) ? undefined : locks && t < SLIDE_HELD });
		play('reload of a dry gun', [[0.3, LOADED, shut], [0.5, DRY, slide], [1, { ...DRY, ...reload }, () => ({ ...slide(), reload_swaps: 1 })], [0.6, { ...DRY, ...cocking }, handOver], [0.5, LOADED, shut]]);
		play('magazine taken out and a new one put in', [[0.3, LOADED, shut], [0.5, NONE, () => ({ magazine_shown: 0, slide_open: locks })],
			[0.8, { ...none, ...reload }, t => ({ magazine_shown: near(t, MAGAZINE_APPEARS) ? undefined : t > MAGAZINE_APPEARS, slide_open: locks, reload_swaps: 0 })],
			[0.6, { ...none, ...cocking }, t => ({ ...handOver(t), reload_swaps: 0 })], [0.5, LOADED, () => ({ ...shut(), reload_swaps: 0 })]]);
		play('reload with rounds left', [[0.3, LOADED, shut], [1, { ...LOADED, ...reload }, shut], [0.5, LOADED, shut]]);
		play('cancelled reload', [[0.3, DRY, slide], [0.5, { ...DRY, ...reload }, slide], [0.5, NONE, () => ({ magazine_shown: 0, slide_open: locks })]]);
	}
	// Nothing else may hide a magazine (a shell of a shotgun excepted, it is a new one every time) or hold a slide.
	for (const [n, a] of Object.entries(all)) if (a.bones?.magazine?.scale !== undefined && n !== 'animation.firearm_magazine' && !/remington870_reload_swap/.test(n)) report(`${n} hides the magazine, only animation.firearm_magazine may`);
	// The hand-over between the layer and the clips.
	const open = layers.states.default.animations.map(a => Object.keys(a)[0]);
	if (open.indexOf('firearm_magazine') < 0 || open.indexOf('firearm_slide_open') < 0) report('the layers do not own the magazine and the slide');
	const place = samplePose([all['animation.firearm_slide_open']], 0.32, {});
	for (const def of loadGuns()) {
		if (!def.locksSlideOpen) continue;
		const cock = reloadClips(openStage(def.id)).cock, speed = cock.length / (def.reload.cock.ticks / 20), blend = blendOf(firearms.states.reload_state);
		// The game blends from the reload, which doesn't move the slide, into the cock. Until that is over the layer has to hold the slide.
		for (const person of ['first', 'third']) for (const [bone, c] of [['charging_handle', 'position'], ['hammer', 'rotation']]) for (let t = 0; t < blend.length + 0.1; t += 1 / 240) {
			const clip = samplePose([all[`animation.${shortName(def.id, 'cock', person)}`]], t * speed, {})[bone][c];
			const shown = t * speed < SLIDE_HELD ? place[bone][c] : clip.map(x => x * blend.share(t)), d = dist(shown, clip);
			if (d > (bone === 'hammer' ? 2 : 0.1)) { report(`${def.id} cock ${person} person: the ${bone} is ${d.toFixed(2)} away from its place ${t.toFixed(2)} s after the reload (a cock of fewer ticks needs a shorter blend)`); break; }
		}
	}
}

// Hold drop / jump animation: height triggers it (0.5-block stairs don't). Only a jump out of a sprint or a deep fall gets all of it.
{
	const start = Object.fromEntries(entity.scripts.initialize.map(line => line.match(/^v\.(jump_\w+)\s*=\s*([\d.]+);$/)).filter(Boolean).map(([, n, x]) => [n, +x]));
	const jumpExprs = entity.scripts.pre_animation.map(line => line.match(/^v\.(jump_\w+)\s*=\s*(.+);$/)).filter(Boolean);
	const simJump = ([frames, running]) => {
		const v = { ...start, jump_ground_y: frames[0].y, jump_peak_y: frames[0].y, stride_dt: 1 / 60, is_aiming: 0, is_paperdoll: 0, is_running: running };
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
	const moving = vx => standJump.map(f => ({ ...f, vx }));
	const fall = [{ g: 1, y: 20, vy: 0, vx: 1 }];
	for (let i = 0, y = 20, vy = 0; y > 10; i++) { y += vy / 60; vy -= 32 / 60; fall.push({ g: 0, y: Math.max(10, y), vy, vx: 1 }); }
	for (let i = 0; i < 30; i++) fall.push({ g: 1, y: 10, vy: 0, vx: 1 });
	const [sStair, sStand, sWalk, sSprint, sFall] = [[stair, 0], [standJump, 0], [moving(4.3), 0], [moving(7.1), 1], [fall, 0]].map(simJump);
	worst('jump, part of the movement of a sprint jump that a standing jump gets', sStand / sSprint, `${sStand.toFixed(2)} of ${sSprint.toFixed(2)}`);
	worst('jump, part of the movement of a sprint jump that a walking jump gets', sWalk / sSprint, `${sWalk.toFixed(2)} of ${sSprint.toFixed(2)}`);
	if (sStair !== 0) report(`jump animation triggered on 0.5-block step (${sStair.toFixed(3)})`);
	if (!(sStand > 0 && sStand <= sWalk && sWalk < 0.4 * sSprint && sSprint <= 3.0 && sFall > sSprint * 0.8)) report(`jump strength out of order: stand=${sStand.toFixed(3)}, walk=${sWalk.toFixed(3)}, sprint=${sSprint.toFixed(3)}, deep fall=${sFall.toFixed(3)}`);
}

// Aiming in third person: breathing, walking and the recoil of the body. Plays shots the way the script sends them.
{
	const start = Object.fromEntries(entity.scripts.initialize.map(line => line.match(/^v\.(ads_\w+)\s*=\s*([\d.]+);$/)).filter(Boolean).map(([, n, x]) => [n, +x]));
	const exprs = entity.scripts.pre_animation.map(line => line.match(/^v\.(ads_\w+)\s*=\s*(.+);$/)).filter(Boolean), layer = all['animation.firearm_ads_third_person'];
	for (const entry of layers.states.default.animations) if (entry.firearm_ads_third_person && !/^!v\.is_first_person && /.test(entry.firearm_ads_third_person)) report('the aiming layer is active in first person');
	for (const [, name] of exprs) if (!(name in start)) report(`v.${name} has no start value`);
	const peaks = {};
	for (const [index, def] of loadGuns().entries()) for (const fps of [20, 60, 240]) for (const first of [0, 1]) for (const doll of first ? [0] : [0, 1]) {
		const v = { ...start, is_first_person: first, is_holding_firearm: 1, firearm_index: index + 1, is_reloading: 0 }, gap = 60 / (def.combat.firingRate || 60), what = `aiming with ${def.id} at ${fps} fps`;
		let peak = 0, low = 0, rest = 0;
		for (let i = 0; i < 9 * fps; i++) { // 1 s of aiming, 4 s of fire, 4 s of rest
			const time = i / fps, fire = time >= 1 && time < 5, shots = fire ? Math.floor((time - 1) / gap + 1e-9) + 1 : 0;
			for (const ui of doll ? [1, 0] : [0]) {
				Object.assign(v, { is_paperdoll: ui, is_aiming: ui ? 0 : 1, is_shooting: ui || !fire ? 0 : 1, recoil: ui ? 0 : Math.min(130, shots * def.recoil.amountPerShot), stride_dt: ui ? 0 : 1 / fps });
				for (const [, name, expr] of exprs) v[name] = molang(expr, { v, q: { life_time: 50 + time, is_in_ui: 0 } });
			}
			peak = Math.max(peak, v.ads_recoil); low = Math.min(low, v.ads_recoil);
			if (time > 8) rest = Math.max(rest, Math.abs(v.ads_recoil));
		}
		if (first) { if (peak || low || v.ads_weight) report(`${what}: something moves in first person`); continue; }
		(peaks[def.id] ??= []).push(peak);
		if (!(peak > 0.05 && peak <= 1.15 && low > -0.2)) report(`${what}: the body moves from ${low.toFixed(2)} to ${peak.toFixed(2)} in the recoil`);
		if (!(rest < 0.01)) report(`${what}: the body isn't at rest again 3 s after the last shot (${rest.toFixed(3)})`);
		const pose = samplePose([layer], 0, { v: { ...v, ads_recoil: 0, step_sin: 0, step_cos: 0, stride_sin: 0, stride_cos: 0 } });
		if (Math.hypot(...pose.waist.rotation) > 1) report(`${what}: standing still the muzzle wanders more than one degree`);
	}
	for (const [gun, list] of Object.entries(peaks)) {
		worst('aiming, recoil of the body (1 is the limit, 3.6 degrees at the waist)', Math.max(...list), gun);
		if (Math.max(...list) - Math.min(...list) > 0.25) report(`${gun}: the recoil of the body depends on the frame rate (${list.map(x => x.toFixed(2)).join(', ')})`);
	}
}

// The shot clock of the shoot controller. Auto fire holds v.shot_is_auto while the trigger is down (the looping clip keeps the rate),
// semi-auto shots and the last round of an auto gun arrive through yes:shot_seq. Every frame is also run a second time and once for the
// small player: those passes must never change it.
{
	const start = Object.fromEntries(entity.scripts.initialize.map(line => line.match(/^v\.(shot_\w+) = ([\d.]+);$/)).filter(Boolean).map(([, n, x]) => [n, +x]));
	const exprs = entity.scripts.pre_animation.map(line => line.match(/^v\.(shot_\w+)\s*=\s*(.+);$/)).filter(Boolean);
	for (const [, name] of exprs) if (!(name in start)) report(`v.${name} has no start value`);
	const defs = loadGuns();
	for (const fps of [20, 60, 144]) {
		const dt = 1 / fps, eps = 1e-4;
		// Plays [frames, { fire, auto, rate, seq, ammo }] and returns the state after every real pass.
		const play = (index, phases, what) => {
			const v = { ...start }, frames = [];
			let frame = 0;
			for (const [count, { fire = 0, auto = 0, rate = 0, seq = 0, ammo = 1, phase = 0, drawn = 1 }] of phases) for (let i = 0; i < count; i++, frame++) for (const pass of ['real', 'duplicate', 'ui']) {
				const live = pass !== 'ui', props = { 'yes:firearm_fire_rate': rate, 'yes:firearm_firing_mode': auto ? 'auto' : 'semi', 'yes:shot_seq': seq };
				const state = () => [v.shot_is_auto, v.shot_toggle, v.shot_gun, v.shot_had_ammo].map(Number).join(), before = state(), toggle = +v.shot_toggle;
				Object.assign(v, { equip_live: +live, stride_dt: pass === 'real' ? dt : 0, firearm_index: index, is_holding_firearm: 1, is_reloading: 0, equip_phase: phase, draw_time: drawn, equip_changed: +(phase === 1),
					is_shooting: live ? fire : 0, firearm_has_ammo: live ? ammo : 0 });
				for (const [, name, expr] of exprs) v[name] = molang(expr, { v, q: { property: id => live ? props[id] : id === 'yes:firearm_firing_mode' ? 'semi' : 0 } });
				if (pass === 'real' && (+v.shot_toggle !== toggle) !== !!v.shot_semi_fired) report(`${what} at ${fps} fps: v.shot_toggle did not follow v.shot_semi_fired at frame ${frame}`);
				if (pass === 'real') frames.push({ t: frame * dt, auto: +v.shot_is_auto, semi: +v.shot_semi_fired, gun: v.shot_gun, ammo: +v.shot_had_ammo });
				if (pass !== 'real' && state() !== before) report(`${what} at ${fps} fps: a ${pass} pass changed the shot at frame ${frame}`);
			}
			return frames;
		};
		for (const [index, def] of defs.map((d, i) => [i + 1, d])) {
			const rpm = autoRpmOf(def);
			if (!rpm) continue;
			const what = `auto fire of ${def.id} at ${rpm} rpm`, wait = Math.ceil(fps / 2), held = fps, trigger = { fire: 1, auto: 1, rate: rpm };
			// Held, held while yes:shot_seq moves (it must not add a single shot), let go, and the last round, which comes as a single shot.
			const frames = play(index, [[wait, { rate: rpm }], [held, trigger], [held, { ...trigger, seq: 1 }], [wait, { rate: rpm, seq: 1 }], [wait, { ...trigger, seq: 2, ammo: 0 }]], what);
			const firing = frames.slice(wait, wait + 2 * held), last = frames[2 * wait + 2 * held];
			if (!frames[wait].auto || frames[wait].gun !== index) report(`${what} at ${fps} fps: the loop does not start with its gun on the first frame of the trigger`);
			if (frames.slice(0, wait).some(f => f.auto || f.semi)) report(`${what} at ${fps} fps: it fires before the trigger`);
			if (firing.some(f => !f.auto || f.semi || f.gun !== index)) report(`${what} at ${fps} fps: the loop stops or a single shot plays while the trigger is held`);
			if (frames.slice(wait + 2 * held, 2 * wait + 2 * held).some(f => f.auto || f.semi)) report(`${what} at ${fps} fps: it keeps firing after the trigger is let go`);
			if (last.auto || !last.semi || last.ammo !== 0 || last.gun !== index || frames.filter(f => f.semi).length !== 1) report(`${what} at ${fps} fps: the last round does not play once as a single shot without ammo`);
		}
		{
			const index = defs.findIndex(d => d.id === 'awm') + 1, what = 'semi-auto shots of awm', wait = Math.ceil(0.3 * fps);
			// The value it starts with, a shot, the wrap from 63 to 0, the last round, and two shots in one update.
			const frames = play(index, [[wait, { seq: 62 }], [wait, { seq: 63 }], [wait, { seq: 0 }], [wait, { seq: 1, ammo: 0 }], [wait, { seq: 3 }]], what);
			const shots = frames.filter(f => f.semi), ammo = shots.map(s => s.ammo).join();
			if (frames.some(f => f.auto)) report(`${what} at ${fps} fps: semi-auto shots started the auto loop`);
			if (shots.length !== 5 || ammo !== '1,1,0,1,1' || shots.some(s => s.gun !== index)) report(`${what} at ${fps} fps: ${shots.length} shots with ammo ${ammo} instead of 5 with 1,1,0,1,1`);
			else {
				if (shots[0].t !== wait * dt || shots[1].t !== 2 * wait * dt) report(`${what} at ${fps} fps: a shot did not play on the frame it arrived`);
				const gap = shots[4].t - shots[3].t;
				if (gap < 0.045 - eps || gap > 0.045 + dt + eps) report(`${what} at ${fps} fps: the two shots of a burst are ${gap.toFixed(4)} s apart`);
			}
			// The trigger is held through a swap: the shot may come a little before the gun is all the way up, and has to play as soon as it nearly is. While the old gun is put away nothing plays.
			for (const auto of [0, 1]) {
				const on = { auto, rate: auto ? 600 : 0, fire: auto };
				const swap = play(index, [[wait, { seq: 5 }], [2, { ...on, seq: 6, phase: 1 }], [wait, { ...on, fire: 0, seq: 6, phase: 2, drawn: 0.3 }], [2, { ...on, seq: 7 - auto, phase: 2, drawn: 0.6 }], [2, { ...on, seq: 7 - auto, phase: 2, drawn: 0.9 }], [wait, { ...on, seq: 7 - auto }]], 'a shot after a swap');
				const first = swap.findIndex(f => f.auto || f.semi);
				if (first !== 2 * wait + 4 || (!auto && swap.filter(f => f.semi).length !== 1)) report(`the ${auto ? 'auto' : 'semi-auto'} shot after a swap at ${fps} fps plays on frame ${first} instead of ${2 * wait + 4}, or more than once`);
			}
			// A counter that starts over is no shot.
			if (play(index, [[wait, { seq: 37 }], [wait, { seq: 1 }]], 'a new counter').some(f => f.semi)) report(`at ${fps} fps shots play when yes:shot_seq starts over`);
		}
	}
}

// 2. Movement
const vars = { v: { is_first_person: 1 }, q: { life_time: 1.2 } };
const base = { override_previous_animation: true, bones: FIRST_PERSON_BASE };
function corners(box) {
	const pivot = flip(box.pivot || [0, 0, 0]), inf = box.inflate || 0;
	const turn = chain(translation(pivot), fileRotation(box.rotation || [0, 0, 0]), translation(mul(pivot, -1)));
	return [0, 1, 2, 3, 4, 5, 6, 7].map(n => apply(turn, flip(box.origin.map((v, i) => v + (n >> i & 1 ? box.size[i] + inf : -inf)))));
}
for (const gun of GUN_LIST) for (const person of ['first', 'third']) {
	const stage = openStage(gun, person), { model, settings } = stage, lines = reloadClips(stage), extras = extraClips(stage);
	const firearm_index = GUN_LIST.indexOf(gun) + 1;
	for (const bone of ['magazine', 'magazine_spare']) {
		const root = model.bones.get(bone);
		if (!root && bone === 'magazine_spare' && !lines.swap.spare) continue;
		if (root?.parent !== 'leftArm_and_magazine' || root.rotation.some(Boolean) || dist(root.pivot, [-6, 17, -4]) > 0.001)
			report(gun + ': inconsistent motion bone ' + bone);
		if (!model.parts[0].bones.some(b => b.cubes?.length && model.isUnder(b.name, bone))) report(gun + ': empty ' + bone);
	}
	const HANDS = handsOf(stage);
	const sized = (animations, t, env) => samplePose([...animations, stage.sizeLayer], t, env), inGame = v => mul(v, stage.size); // settings are in units of the model
	const play = (clip, t) => sized([person === 'first' ? base : { bones: {} }, all['animation.' + shortName(gun, clip, person)]], t, vars);
	// The four corners of the far end of each arm, where the box of the arm stops.
	const ends = Object.fromEntries(Object.entries(HANDS).map(([side, { bone }]) => {
		const box = model.parts.flatMap(p => p.bones).find(b => b.name === bone && b.cubes).cubes[0], elbow = flip(ARMS[bone].elbow);
		return [side, corners(box).sort((a, b) => dot(b, elbow) - dot(a, elbow)).slice(0, 4)];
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
		return dist(sub(at, mul(elbow, (settings.reach[name] || 0) * stage.size)), apply(m, flip(a.position)));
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
		const env = { v: { ...vars.v, is_first_person: person === 'first' ? 1 : 0, recoil: 50 }, q: vars.q }, reach = (settings.reach[on] || 0) * stage.size;
		for (const clip of ['hipfire', 'aim']) for (let t = from; t <= to; t += 1 / 30) {
			const under = [person === 'first' ? base : { bones: {} }, all['animation.' + shortName(gun, clip, person)]];
			const d = gap(side, on, sized([...under, shot], t, env));
			worst(`${person} person, hand to bolt or pump after a shot (${clip})`, d, `${gun} at ${t.toFixed(2)}`);
			// in third person the arm of the aim pose is another one than the one this was made for
			if (d > (person === 'third' && clip === 'aim' ? 2.5 : 0.4)) { report(`${gun} ${clip} ${person} person: the hand is ${d.toFixed(2)} away from ${on} at ${t.toFixed(2)} s after a shot`); break; }
		}
	}
	// The run with the gun up: the right hand holds it, and the left arm must not show its end.
	for (let turn = 0; turn < 360; turn += 15) {
		const under = person === 'first' ? base : { bones: {} }, pose = sized([under, all['animation.' + shortName(gun, 'run_high', person)]], 0, { v: { ...vars.v, ...strideAt(turn / 360) }, q: vars.q });
		const d = gap('right', 'grip_right', pose);
		worst(`${person} person, right hand to grip while running with the gun up`, d, gun);
		if (d > 0.25) report(`${gun} run_high ${person} person: the right hand is ${d.toFixed(2)} away from its grip`);
		if (person === 'first' && onScreen(pose)) report(`${gun} run_high: the cut end of an arm is on screen`);
		if (person === 'third') for (const side of ['left', 'right']) {
			const shoulder = apply(model.matrix('body', pose), inGame(settings.shoulders[side]));
			const reach = dist(palm(side, pose).at, shoulder);
			worst('third person, palm to shoulder while running with the gun up', reach, `${gun} ${side}`);
			if (!(reach >= 7.5 && reach <= 8.5)) report(`${gun} run_high: ${side} arm has a reach of ${reach.toFixed(2)} at ${turn} degrees`);
		}
	}
	// While the game blends into and out of it, the hand stays on the grip too.
	for (const clip of ['run', 'hold']) for (const phase of [0, 0.25, 0.5, 0.75]) {
		const at = name => sized([person === 'first' ? base : { bones: {} }, all['animation.' + shortName(gun, name, person)]], 0, { v: { ...vars.v, ...strideAt(phase) }, q: vars.q });
		const from = at(clip), to = at('run_high');
		const frames = Array.from({ length: 9 }, (_, i) => mixPoses(from, to, (i + 1) / 10));
		if (person === 'first' && frames.some(onScreen)) report(`${gun} ${clip} > run_high: arm end visible at phase ${phase}`);
		if (person === 'third') for (const pose of frames) {
			const pivot = model.point('body_leftArm', [5, 22, 0], pose);
			const distance = dist(pivot, apply(model.matrix('body', pose), inGame(settings.shoulders.left)));
			if (!(distance < 2)) { report(`${gun} ${clip} > run_high: free arm left the shoulder`); break; }
		}
		const d = Math.max(...frames.map(pose => gap('right', 'grip_right', pose))) / stage.size; // a bigger gun in the same picture
		worst(`${person} person, right hand to grip while blending into the run with the gun up`, d, gun);
		if (d > 1) report(`${gun} ${clip} > run_high ${person} person: the right hand is ${d.toFixed(2)} away from its grip in between`);
	}
	// Both palms must follow additive layers, including the separate shoulder in third person.
	// Reject a cube only if all eight corners lie outside the same frustum plane.
	const boxes = person === 'first' ? model.parts.flatMap(p => p.bones.flatMap(b =>
		// The dot of a red dot sight only shows through the glass, so it cannot be seen without it.
		(b.name === 'red_dot' ? [] : b.cubes || []).map(c => ({ bone: b.name, points: corners(c) })))) : [];
	// A locator can be correct while the blocky forearm still passes through the stock.
	// Check the rendered arm box after the hand has left the front grip.
	if (person === 'first' && settings.reload === 'p90') {
		const arm = boxes.find(b => b.bone === HANDS.left.bone);
		const magazine = boxes.filter(b => model.isUnder(b.bone, 'magazine'));
		const solid = boxes.filter(b => model.isUnder(b.bone, 'firearm') && !model.isUnder(b.bone, 'magazine')
			&& b.bone !== HANDS.left.bone && b.bone !== HANDS.right.bone);
		for (const [clip, line] of Object.entries(lines)) {
			const start = line.left.find(stay => stay.on === 'magazine' || stay.on === 'smack').from;
			const release = line.left.findLast(stay => stay.on === 'magazine')?.to;
			for (let t = start; t <= line.length; t += 1 / 40) {
				const pose = model.matrices(play(clip, t));
				const hand = arm.points.map(p => apply(pose.get(arm.bone), p));
				const axes = [1, 2, 4].map(i => norm(sub(hand[i], hand[0])));
				const inside = p => axes.every(n => dot(sub(p, hand[0]), n) > 0.1 && dot(sub(hand[7], p), n) > 0.1);
				const hit = solid.find(b => b.points.some(p => inside(apply(pose.get(b.bone), p))));
				if (hit) { report(`${gun} ${clip}: left arm overlaps ${hit.bone} at ${t.toFixed(2)} s`); break; }
				// Follow the entire grip, including the turns between shoulder targets.
				if (t <= release && !magazine.some(b => {
					const points = b.points.map(p => apply(pose.get(b.bone), p));
					return axes.every(n => points.some(p => dot(sub(p, hand[0]), n) >= -0.05)
						&& points.some(p => dot(sub(hand[7], p), n) >= -0.05));
				})) { report(`${gun} ${clip}: left hand floats off magazine at ${t.toFixed(2)} s`); break; }
			}
		}
	}
	const visible = (pose, fov) => {
		const matrices = model.matrices(pose), k = Math.tan(fov * Math.PI / 360);
		return boxes.find(({ bone, points }) => {
			const m = matrices.get(bone);
			if (Math.hypot(...m.slice(0, 3)) < 0.001) return false;
			const p = points.map(c => apply(WORLD_TO_VIEW, apply(m, c)));
			return p.some(v => v[2] < -0.1) && [-1, 1].every(s =>
				p.some(v => s * v[0] < -v[2] * k * 16 / 9) && p.some(v => s * v[1] < -v[2] * k));
		});
	};
	for (const [action, length] of Object.entries({ draw: 1, holster: 1, draw_run_high: 1, holster_run_high: 1, flinch: 0.6, fidget_lift: 1.8, fidget_look: 2.1 })) {
		const id = 'firearm_' + action + '_' + person + '_person', layer = all['animation.' + id];
		if (!used.has(id) || layer?.animation_length !== length || layer.override_previous_animation) { report('invalid layer ' + id); continue; }
		if (all['animation.' + gun + '_' + action + '_' + person + '_person']) report(gun + ' still generates ' + action);
		const flavor = SHARED_FLAVORS.includes(action);
		for (const t of flavor ? [0, length] : [action.startsWith('draw') ? 1 : 0]) {
			for (const channels of Object.values(samplePose([layer], t, vars))) for (const key of ['rotation', 'position'])
				if (channels[key]?.some(x => Math.abs(x) > 0.001)) report(id + ' does not settle at ' + t);
		}
		for (const clip of flavor ? ['hold'] : ['hold', 'run', 'hipfire', 'aim', 'run_high']) {
			const under = all['animation.' + shortName(gun, clip, person)];
			const hidden = action.startsWith('draw') ? 0 : 1;
			if (!flavor && person === 'first') for (const phase of clip.startsWith('run') ? [0, 0.25, 0.5, 0.75] : [0]) {
				const env = { v: { ...vars.v, ...strideAt(phase) }, q: vars.q };
				const hit = visible(sized([base, under, layer], hidden, env), clip === 'aim' ? 65 : 70);
				if (hit) { report(`${gun} ${action} over ${clip}: ${hit.bone} visible at handoff, stride ${phase}`); break; }
				// The handoff can happen partway through raising or lowering the sprint pose.
				if (clip === 'run_high') for (const low of ['hold', 'run']) {
					const other = all['animation.' + shortName(gun, low, person)];
					for (let i = 0; i <= 12; i++) {
						const t = i / 12, a = sized([base, other, layer], t, env), b = sized([base, under, layer], t, env);
						const frames = [0, 0.25, 0.5, 0.75, 1].map(f => mixPoses(a, b, f));
						if (frames.some(p => onScreen(p) || (t === hidden && visible(p, 70)))) {
							report(`${gun} ${action} during ${low} / run_high blend: exposed geometry at ${t}, stride ${phase}`);
							break;
						}
					}
				}
			}
			for (let i = 0; i <= 50; i++) {
				const t = length * i / 50, progress = hidden ? t : 1 - t;
				const reach = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, progress * 2));
				const env = clip === 'run_high' ? { v: { ...vars.v, equip_reach: reach, ...strideAt(t) }, q: vars.q } : vars;
				const pose = sized([person === 'first' ? base : { bones: {} }, under, layer], t, env);
				if (person === 'first' && onScreen(pose)) { report(gun + ' ' + action + ' over ' + clip + ': arm cut at ' + t); break; }
				// Only the raised sprint has a swinging free hand.
				const swinging = clip === 'run_high' && (person === 'first' || reach < 1);
				if (Object.entries(HANDS).some(([side, h]) => !(swinging && side === 'left') && gap(side, h.grip, pose) > 0.1)) { report(gun + ' ' + id + ' over ' + clip + ': grip at ' + t); break; }

			}
		}
	}
	// Every reload of the library still builds for this gun, not only the one it plays.
	for (const name of reloadNames(settings.reload)) {
		const { swap } = reloadClips(Object.assign(Object.create(stage), { settings: { ...settings, reloadAnimation: name } })), ticks = swap.length * 20;
		if (Math.abs(ticks - Math.round(ticks)) > 1e-6) report(`${gun} reload "${name}": the length is not a whole number of ticks`);
		if (swap.cues.some((t, n, all) => t <= (all[n - 1] ?? 0) || t >= swap.length)) report(`${gun} reload "${name}": the cues are out of order`);
	}
	// The spare magazine: it shows up below the screen, and the bone of the old one takes its place without a jump.
	for (const [clip, line] of Object.entries(lines)) {
		const has = Array.isArray(line.spare), name = shortName(gun, clip, person);
		if (!has) continue;
		const jump = line.magazine.find(k => k.jump).t, at = (bone, t) => apply(model.matrix(bone, play(clip, t)), stage.anchorInGun('magazine'));
		const speed = line.length / (loadGuns().find(g => g.id === gun).reload.swap.ticks / 20);
		const rules = Object.assign({}, ...gunRenderers['controller.render.' + gun].part_visibility || []);
		const shown = (t, swaps = 1) => molang(spareVisible, { v: { equip_live: 1, firearm_index, is_reloading: 1,
			reload_swaps: swaps, reload_time: t / speed, reload_clip_t: t } });
		if (rules['*_spare'] !== undefined || !shown(line.cues[0] - 0.1) || !shown(jump - 0.01)
			|| shown(line.cues[0], 0) || shown(jump + SPARE_GONE + 0.01)) report(name + ': incorrect spare visibility during handoff');
		// Play the same layer as the client, including the mesh under the animated root.
		for (const [time, visible] of [[0, false], [line.cues[0] - 0.08, true], [jump - 0.01, true], [jump + SPARE_GONE + 0.01, false]]) {
			const pose = sized([all['animation.' + name], all['animation.firearm_magazine']], time,
				{ v: { ...vars.v, magazine_shown: 1, spare_magazine_shown: shown(time) } });
			const mesh = model.matrix('magazine_mesh_spare', pose);
			if ((Math.hypot(...mesh.slice(0, 3)) > 0.01) !== visible) report(`${name}: spare mesh visibility at ${time} s`);
		}
		for (const t of [jump, jump + SPARE_GONE / 2, jump + SPARE_GONE]) {
			const d = dist(at('magazine', t), at('magazine_spare', t));
			worst(`${person} person, spare magazine beside the one that takes its place`, d, `${name} at ${t.toFixed(2)}`);
			if (d > 0.08) report(`${name}: the spare magazine is ${d.toFixed(2)} beside the one that takes its place at ${t.toFixed(2)} s`);
		}
		const t = SPARE_APPEARS * speed, p = apply(WORLD_TO_VIEW, at('magazine_spare', t)), low = p[1] / -p[2] / Math.tan(35 * Math.PI / 180);
		if (person === 'first' && low > -1) report(`${name}: the spare magazine pops up on screen at ${t.toFixed(2)} s`);
		if (person === 'first') {
			const matrices = model.matrices(play(clip, t));
			for (const { bone, points } of boxes) if (model.isUnder(bone, 'magazine_spare')) {
				const view = chain(WORLD_TO_VIEW, matrices.get(bone));
				if (points.some(c => { const [, y, z] = apply(view, c); return y >= z * Math.tan(35 * Math.PI / 180); })) {
					report(`${name}: top of spare visible when it appears`);
					break;
				}
			}
		}
		if (jump < t) report(`${name}: the spare magazine is gone before it shows up`);
		if (person === 'first' && settings.reloadAnimation === 'knock_away') {
			// Contact has to happen in depth as well as on screen. Check the actual
			// meshes at the sound cue, allowing for quantized animation keys.
			const hit = line.cues[0], matrices = model.matrices(play(clip, hit));
			const mesh = root => boxes.filter(b => model.isUnder(b.bone, root))
				.map(b => b.points.map(p => apply(matrices.get(b.bone), p)));
			const old = mesh('magazine'), fresh = mesh('magazine_spare');
			const touches = (a, b) => a.some(box => {
				const axes = [1, 2, 4].map(i => norm(sub(box[i], box[0])));
				return b.some(other => other.some(p => axes.every(n =>
					dot(sub(p, box[0]), n) >= -0.15 && dot(sub(box[7], p), n) >= -0.15)));
			});
			if (!touches(old, fresh) && !touches(fresh, old)) report(name + ': spare misses the old magazine at impact');
			const pos = (bone, time) => apply(WORLD_TO_VIEW, at(bone, time));
			const hand = pos('magazine_spare', hit), follow = pos('magazine_spare', hit + 0.12);
			const lifted = pos('magazine', hit + 0.12);
			if (follow[0] >= hand[0] || lifted[1] <= follow[1] || lifted[0] <= follow[0])
				report(name + ': expected a leftward sweep with the old magazine tumbling above it');
		}
	}
	const visual = pose => ({ ...Object.fromEntries(Object.keys(HANDS).map(s => [s, palm(s, pose).at])), muzzle: apply(model.matrix('firearm', pose), flip([-6, 19, -15])) });
	const step = (a, b) => Math.max(...Object.keys(a).map(k => dist(a[k], b[k])));
	if (person === 'first' && lines.no_swap) { // a new magazine must not pop up in view
		const t = MAGAZINE_APPEARS * lines.no_swap.length / (loadGuns().find(g => g.id === gun).reload.noSwap.ticks / 20);
		const p = apply(WORLD_TO_VIEW, apply(model.matrix('magazine', play('no_swap', t)), stage.anchorInGun('magazine'))), low = p[1] / -p[2] / Math.tan(35 * Math.PI / 180);
		worst('new magazine, height on screen when it shows up (-1 is the lower edge)', low, `${gun} at ${t.toFixed(2)}`);
		if (low > -1) report(`${gun} no_swap: the magazine pops up on screen at ${t.toFixed(2)} s`);
	}
	for (const [clip, line] of Object.entries({ ...lines, ...extras })) {
		const extra = clip in extras, spins = clip === 'inspect' && settings.class === 'pistol';
		const name = shortName(gun, clip, person), a = all['animation.' + name];
		if (!a) { report(`${name} does not exist`); continue; }
		if (line.cues) for (const seed of [-1, 1]) {
			const clock = t => molang(a.anim_time_update, { v: { reload_rand_t: seed, reload_clip_t: t, reload_normal_animation_multiplier: 2 }, q: { life_time: t / 2 } });
			for (const t of [0, ...line.cues, line.length, line.length + 0.2])
				if (Math.abs(clock(t) - t) > 1e-6) report(name + ' timing drift at ' + t);
			if (Math.abs(clock(0.2) - 0.2) < 1e-5) report(name + ' missing timing variation');
		}
		if (a.animation_length !== clipLength(line)) report(`${name}: wrong length`);
		for (const [bone, channels] of Object.entries(a.bones)) for (const [c, track] of Object.entries(channels)) {
			if (!model.bones.has(bone) && bone !== 'head') report(`${name}: the models have no bone ${bone}`);
			const keys = track && typeof track === 'object' && !Array.isArray(track) ? Object.values(track) : [];
			keys.forEach((k, i) => { // what the game gets wrong, see README
				if (k.lerp_mode !== 'catmullrom') return;
				if (!k.pre && (line.explicitKeys || keys[i - 1]?.lerp_mode !== 'catmullrom')) report(`${name} ${bone} ${c}: smooth key ${i} needs "pre"`);
				if (/"[^"]*[vq]\./.test(JSON.stringify([keys[i - 1], k, keys[i + 1]]))) report(`${name} ${bone} ${c}: formula next to a smooth key`);
			});
			const times = Object.keys(keys.length ? track : {}).map(Number);
			if (keys.at(-1)?.lerp_mode === 'catmullrom' && Math.max(...times) < a.animation_length) report(`${name} ${bone} ${c}: the curve runs on after the last key`);
			if (track && typeof track === 'object' && !Array.isArray(track) && !('0.0' in track)) report(`${name} ${bone} ${c}: no key at 0.0`);
			if (/NaN|null/.test(JSON.stringify(track))) report(`${name} ${bone} ${c}: not a number`);
		}
		// The last frame before the bone is reused must show the old magazine clear of the screen or down at the feet.
		for (const [i, key] of (line.magazine || []).entries()) if (key.fall) {
			const jump = line.magazine[i + 1];
			if (!jump?.jump) { report(`${name}: a falling magazine needs a jump to the new one`); continue; }
			const pose = play(clip, jump.t - 1e-6), m = model.matrix('magazine', pose);
			if (person === 'first') {
				const matrices = model.matrices(pose);
				const vertices = boxes.filter(b => model.isUnder(b.bone, 'magazine')).flatMap(({ bone, points }) => {
					const view = chain(WORLD_TO_VIEW, matrices.get(bone));
					return points.map(c => apply(view, c));
				});
				const k = Math.tan(35 * Math.PI / 180);
				if (!vertices.length || ![1, -1].some(sign => vertices.every(([x, y, z]) => sign * y < z * k)
					|| vertices.every(([x, y, z]) => sign * x < z * k * 16 / 9)))
					report(`${name}: part of the falling magazine is still on screen at ${jump.t} s`);
			} else {
				const rest = chain(stage.toGun, stage.rest.get('magazine'));
				const y = apply(chain(invertRigid(model.matrix('body', pose)), m, invertRigid(rest)), key.fall.center)[1];
				if (!(y >= 0 && y <= 2)) report(`${name}: falling magazine at height ${y.toFixed(2)} at ${jump.t} s`);
			}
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
			frames.push({ ...visual(pose), ...(hidden ? {} : { magazine: apply(model.matrix('magazine', pose), stage.anchorInGun('magazine')) }) });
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
			const still = pose => ({ ...visual(pose), ...(stage.has('magazine') ? { magazine: apply(model.matrix('magazine', pose), stage.anchorInGun('magazine')) } : {}) });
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
				if (onScreen(sized([base, all['animation.' + name], all['animation.firearm_nudge_first_person']], t, env))) { report(`${name}: with the random drift the cut end of an arm is on screen at ${t.toFixed(2)} s`); break drift; }
			}
			// Something more important can interrupt it at any moment, and then the cut end may show for a moment.
			const { share, length } = blendOf(firearms.states.flavor_state);
			for (const other of ['run', 'hipfire', 'aim', 'swap']) for (let t = 0; person === 'first' && t <= line.length; t += 0.1)
				if ([0.25, 0.5, 0.75].some(f => onScreen(mixPoses(play(clip, t), play(other, other === 'swap' ? f * length * USUAL_SPEED : 0), share(f * length))))) { (cutShort[other] ??= []).push(`${gun} ${clip}`); break; }
			continue;
		}
		if (lines.cock && clip !== 'cock') {
			const still = pose => ({ ...visual(pose), ...(stage.has('magazine') ? { magazine: apply(model.matrix('magazine', pose), stage.anchorInGun('magazine')) } : {}) });
			join('end of the swap and start of the cock', still(play(clip, line.length)), still(play('cock', 0)), 0.05);
		}
		// Blends into and out of the reload, as the game draws them.
		if (person === 'first') {
			const angles = pose => pose.magazine_leftArm.rotation, hold = angles(play('hold', 0));
			if (angles(play(clip, line.length)).some((x, i) => Math.abs((x - hold[i] + 900) % 360 - 180) > 120))
				report(name + ': long rotation back to the holding pose');
		}
		for (const other of ['hold', 'run', 'hipfire', 'aim']) for (const way of ['into', 'out of']) {
			if (way === 'into' && clip === 'cock') continue;
			const { share, length } = way === 'into' ? blendIn : blendOut;
			const at = t => {
				if (way === 'into') return mixPoses(play(other, 0), play(clip, t * USUAL_SPEED), share(t));
				const pose = mixPoses(play(clip, line.length), play(other, 0), share(t));
				const v = { firearm_index, is_first_person: +(person === 'first'), equip_live: 1, reload_return: Math.max(0, length - t) };
				v.reload_arc_width = molang(arcWidth, { v });
				if (v.is_first_person) pose.magazine_leftArm.position[0] += molang(arcOffset, { v });
				return pose;
			};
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
