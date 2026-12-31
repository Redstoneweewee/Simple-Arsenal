// Draws generated animations as they look in first person, as a sheet of pictures.
//   node tools/anchor_animations/preview.mjs out.png ak47:swap ak47:cock        12 moments of each clip
//   node tools/anchor_animations/preview.mjs out.png ak47:swap:0.4,0.5,1.55     these moments (seconds)
//   node tools/anchor_animations/preview.mjs out.png m4a1:swap:0.95-1.65       a picture every 0.01 s, smaller
//   node tools/anchor_animations/preview.mjs out.png all:hold:0 all:aim:0       every gun
//   node tools/anchor_animations/preview.mjs out.png 'akm:hipfire>swap' 'akm:cock>aim'   the blend into or out of a reload, in real seconds
//   node tools/anchor_animations/preview.mjs out.png 'akm:inspect@1.2>swap'   the same when something interrupts an extra at that time
//   node tools/anchor_animations/preview.mjs out.png third:ak47:run_high third-front:ak47:draw   the whole player, seen from the side or from the front
//   node tools/anchor_animations/preview.mjs out.png ak47:swap=fling            another reload than the one the gun plays (names: LIBRARY in lib/timelines.mjs)
//   node tools/anchor_animations/preview.mjs out.png ak47:draw+aim ak47:holster+run   choose the pose under an equip layer
// Clips: hold run run_high hipfire aim swap no_swap cock inspect check fidget_grip fidget_tap fidget_lift fidget_look fidget_shake draw holster draw_run_high holster_run_high, and shoot for
// pump and bolt guns. Times of run and run_high are parts of one swing of the arm.
import path from 'node:path';
import { getGun } from '../guns/load.mjs';
import { RP } from './lib/guns.mjs';
import { readJson } from './lib/json.mjs';
import { samplePose, mixPoses, blendOf, strideAt, molang, SPRINT_HZ, WALK_HZ } from './lib/rig.mjs';
import { Canvas, drawPart, FIRST_PERSON } from './lib/render.mjs';
import { writePng } from './lib/png.mjs';
import { BUFFER } from './lib/clip.mjs';
import { clipsOf } from './lib/build.mjs';
import { reloadClips, SPARE_APPEARS, SPARE_GONE } from './lib/timelines.mjs';
import { FIRST_PERSON_BASE } from './lib/stage.mjs';
import { flip } from './lib/math.mjs';
import { GUN_LIST, openStage } from './lib/settings.mjs';
import { generatedFile, shortName, SHOOT, controllerStates, USUAL_SPEED } from './lib/write.mjs';

const [out, ...jobs] = process.argv.slice(2), dense = jobs.some(j => /:[\d.]+-[\d.]+$/.test(j));
const shared = Object.assign({}, ...['equip', 'flavors', 'parts'].map(name =>
	readJson(path.join(RP, 'animations/firearm/animation.firearm_' + name + '.json')).animations));
const expressions = readJson(path.join(RP, 'entity/player.entity.json'))['minecraft:client_entity'].description.scripts.pre_animation
	.map(l => l.match(/^v\.(scope_active|scope_phase|scope_blend|scope_z|scope_lens|reload_arc_width|reload_arc)\s*=\s*(.+);$/)).filter(Boolean);
const mask = readJson(path.join(RP, 'models/entity/scopes/geometry.weeweejuice.scope_mask.json'))['minecraft:geometry'][0];
const scopes = readJson(path.join(RP, 'render_controllers/controller.render.scopes.json')).render_controllers;
const pairs = jobs.length === 8 && jobs.every(j => j.startsWith('third'));
const WIDTH = dense ? 240 : pairs ? 560 : 384, HEIGHT = dense ? 135 : pairs ? 315 : 216, COLUMNS = dense ? 10 : pairs ? 2 : 6;
if (!out || !jobs.length) { console.error('Usage: preview.mjs out.png gun:clip[:times] ...'); process.exit(1); }
const magazineLayer = shared['animation.firearm_magazine'];
const base = { override_previous_animation: true, bones: FIRST_PERSON_BASE };
const pictures = [];
// The rest of the player in third person: the head, the body and the legs, which no gun model has.
const PLAYER = [
	[[222, 170, 140], { name: 'head', cubes: [{ origin: [-4, 24, -4], size: [8, 8, 8] }] }],
	[[73, 47, 38], { name: 'head', cubes: [{ origin: [-4, 30, -4], size: [8, 2, 8], inflate: 0.04 }, { origin: [-4, 26, -2], size: [8, 4, 6], inflate: 0.03 }] }],
	[[255, 255, 255], { name: 'head', cubes: [-3, 1].map(x => ({ origin: [x, 27, -4.02], size: [2, 1, 0.03] })) }],
	[[40, 44, 78], { name: 'head', cubes: [-2, 1].map(x => ({ origin: [x, 27, -4.04], size: [1, 1, 0.03] })) }],
	[[0, 150, 150], { name: 'body', cubes: [{ origin: [-4, 12, -2], size: [8, 12, 4] }] }],
	[[70, 60, 150], { name: 'root', cubes: [{ origin: [-4, 0, -2], size: [8, 12, 4] }] }]
];
const CAMERAS = { third: [60, 26, -22], 'third-right': [-60, 26, -22], 'third-front': [8, 26, -68] };
function draw(model, pose, fov, done, from, gun, aim, returning = 0) {
	const { scope } = getGun(gun);
	const v = { is_first_person: +!from, in_first_person: +!from, equip_live: 1, firearm_index: GUN_LIST.indexOf(gun) + 1,
		scope_progress: aim, is_holding_acog_firearm: +(scope === 'acog'), is_holding_sniper_scope_firearm: +(scope === 'sniper_scope'), reload_return: returning };
	for (const [, name, expr] of expressions) v[name] = molang(expr, { v });
	Object.assign(pose, samplePose([shared['animation.firearm_scope_ads']], 0, { v }));
	if (v.reload_arc) pose.magazine_leftArm.position[0] += v.reload_arc;
	const matrices = model.matrices(pose), picture = new Canvas(WIDTH, HEIGHT);
	const cam = from ? { eye: flip(CAMERAS[from]), target: [0, 17, from === 'third-front' ? 0 : -9], fov: 34 } : { ...FIRST_PERSON, fov };
	if (from) for (const [color, bone] of PLAYER) drawPart(picture, cam, { bones: [bone] }, matrices, { color });
	if (v.scope_blend > 0) {
		matrices.set('scope_mask_ring', matrices.get('scope_ads_ring'));
		drawPart(picture, cam, mask, matrices, { hide: n => n !== 'scope_mask_ring', color: [120, 150, 180], lit: true });
	}
	for (const [index, part] of model.parts.entries()) {
		const rc = index === 2 && scopes['controller.render.' + part.name.split('.').at(-1)];
		drawPart(picture, cam, part, matrices, { texture: part.texture, color: part.texture ? undefined : [222, 170, 140],
			lit: rc?.ignore_lighting, overlay: rc?.overlay_color,
			hide: name => index === 0 && (/^dot/.test(name) || (name === 'FrontSight' && scope === 'm4a1_iron_sight')) });
	}
	if (!from && !aim) picture.dotAt(WIDTH / 2, HEIGHT / 2, [255, 0, 0], 1);
	for (let x = 0; x < done * WIDTH; x++) picture.dotAt(x, HEIGHT - 2, [255, 255, 0], 1);
	for (let y = 0; y < HEIGHT; y++) picture.dotAt(WIDTH - 1, y, [40, 40, 40], 0);
	for (let x = 0; x < WIDTH; x++) picture.dotAt(x, 0, [40, 40, 40], 0);
	pictures.push(picture);
}
for (const job of jobs.flatMap(j => /^(third(?:-front|-right)?:)?all:/.test(j) ? GUN_LIST.map(g => j.replace('all:', g + ':')) : [j])) {
	const person = job.match(/^(third(?:-front|-right)?):/)?.[1], [gun, wanted, at] = job.slice(person ? person.length + 1 : 0).split(':'), [spec, other] = wanted.split('=');
	const [clip, over = clip.endsWith('_run_high') ? 'run_high' : 'hold'] = spec.split('+');
	const stage = openStage(gun, person ? 'third' : 'first', { textures: true }), { model, sizeLayer } = stage;
	if (other) stage.settings.reloadAnimation = other;
	const file = other ? {} : readJson(generatedFile(gun)).animations, { equip, reload } = getGun(gun);
	if (other) for (const [name, a] of Object.entries(clipsOf(stage))) file['animation.' + shortName(gun, name, person ? 'third' : 'first')] = a;
	const layer = c => shared['animation.firearm_' + c + (person ? '_third_person' : '_first_person')];
	const underLayer = c => layer(c) ? [of(over)] : [];
	const of = c => layer(c) || file['animation.' + shortName(gun, c, person ? 'third' : 'first')];
	const [begin, to] = clip.split('>'), [from, moment] = begin.split('@');
	const under = person ? { bones: {} } : base;
	if (to) {
		if (!of(from) || !of(to)) { console.error(`${gun} has no "${of(from) ? to : from}"`); process.exitCode = 1; continue; }
		const states = controllerStates(), out = of(from).animation_length;
		const sprint = to === 'run_high' || from === 'run_high';
		const state = to === 'run_high' ? states.run_to_run_high_state : from === 'run_high' ? states.run_high_state
			: moment ? states.flavor_state : out ? states.reload_state : from === 'aim' ? states.aim_state
			: to === 'aim' ? states.hold_state : states.hold_to_reload_state;
		const { share, length } = blendOf(state), total = out || sprint ? length : length + 0.1;
		for (const t of at ? at.split(',').map(Number) : Array.from({ length: 12 }, (_, i) => total * i / 11)) {
			const vars = { v: { magazine_shown: 1, spare_magazine_shown: 0, is_first_person: person ? 0 : 1, ...(sprint ? strideAt(t * SPRINT_HZ) : {}) }, q: { life_time: 1.2 + t } };
			const pose = (c, time) => samplePose([under, ...underLayer(c), of(c), sizeLayer, magazineLayer], time, vars);
			const aim = to === 'aim' ? Math.min(1, t * 5) : from === 'aim' ? Math.max(0, 1 - t * 5) : 0;
			const returning = ['swap', 'no_swap', 'cock'].includes(from) ? Math.max(0, length - t) : 0;
			draw(model, out ? mixPoses(pose(from, +moment || out - BUFFER), pose(to, moment ? t * USUAL_SPEED : 0), share(t)) : mixPoses(pose(from, 0), pose(to, t * USUAL_SPEED), share(t)), from === 'aim' || to === 'aim' ? 65 : 70, t / total, person, gun, aim, returning);
		}
		continue;
	}
	const walking = from === 'walk', weight = walking ? Number(moment ?? 1) : 1;
	if (!(weight > 0 && weight <= 1)) throw new Error('Walk weight must be above 0 and at most 1');
	const main = walking ? of('hold') : clip === 'shoot' ? readJson(SHOOT).animations[`animation.${gun}_shoot_with_ammo`] : of(clip);
	const reloading = clip === 'swap' && reloadClips(stage).swap;
	const spareGone = reloading?.spare ? reloading.magazine.find(k => k.jump).t + SPARE_GONE : 0;
	const spareStart = spareGone ? SPARE_APPEARS * reloading.length * 20 / reload.swap.ticks : 0;
	if (!main) { console.error(`${gun} has no clip "${clip}"`); process.exitCode = 1; continue; }
	const length = walking ? 1 / (WALK_HZ * weight) : clip === 'shoot' ? 1.2 : layer(clip) ? main.animation_length : main.animation_length - BUFFER || (clip.startsWith('run') ? 1 : 0);
	const span = at?.match(/^([\d.]+)-([\d.]+)$/);
	const times = span ? Array.from({ length: Math.round((span[2] - span[1]) * 100) + 1 }, (_, i) => +(+span[1] + i / 100).toFixed(2)) : at ? at.split(',').map(Number) : Array.from({ length: 12 }, (_, i) => length * i / 11);
	for (const t of times) {
		const elapsed = clip.startsWith('draw') ? t * equip.draw : clip.startsWith('holster') ? t * equip.holster : clip.startsWith('run') ? t / SPRINT_HZ : t;
		const stride = walking ? strideAt(t / length, weight) : clip.startsWith('run') || over.startsWith('run') ? strideAt(elapsed * SPRINT_HZ) : {};
		const reach = layer(clip) ? 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, 2 * (clip.startsWith('draw') ? 1 - t : t))) : 0;
		const pose = samplePose([under, ...(clip === 'shoot' ? [of('hipfire')] : underLayer(clip)), main, sizeLayer, magazineLayer], t, { v: { is_first_person: person ? 0 : 1, draw_time: t, holster_time: t, equip_reach: reach, magazine_shown: 1, spare_magazine_shown: +(t >= spareStart && t < spareGone), recoil: 50, ...stride }, q: { life_time: 1.2 + elapsed } });
		const aim = clip === 'aim' || over === 'aim';
		draw(model, pose, aim ? 65 : 70, length ? t / length : 0, person, gun, +aim);
	}
}
if (!pictures.length) process.exit(1);
const sheet = new Canvas(WIDTH * COLUMNS, HEIGHT * Math.ceil(pictures.length / COLUMNS));
pictures.forEach((p, i) => sheet.blit(p, i % COLUMNS * WIDTH, Math.floor(i / COLUMNS) * HEIGHT));
writePng(out, sheet);
console.log(`${out}: ${pictures.length} pictures`);
