// Draws generated animations as they look in first person, as a sheet of pictures.
//   node tools/anchor_animations/preview.mjs out.png ak47:swap ak47:cock        12 moments of each clip
//   node tools/anchor_animations/preview.mjs out.png ak47:swap:0.4,0.5,1.55     these moments (seconds)
//   node tools/anchor_animations/preview.mjs out.png m4a1:swap:0.95-1.65       a picture every 0.01 s, smaller
//   node tools/anchor_animations/preview.mjs out.png all:hold:0 all:aim:0       every gun
//   node tools/anchor_animations/preview.mjs out.png 'akm:hipfire>swap' 'akm:cock>aim'   the blend into or out of a reload, in real seconds
//   node tools/anchor_animations/preview.mjs out.png 'akm:inspect@1.2>swap'   the same when something interrupts an extra at that time
//   node tools/anchor_animations/preview.mjs out.png third:ak47:run_high third-front:ak47:draw   the whole player, seen from the side or from the front
// Clips: hold run run_high hipfire aim swap swap_empty no_swap no_swap_empty cock inspect check fidget_grip fidget_tap fidget_lift fidget_look fidget_shake draw, and shoot for
// pump and bolt guns. Times of run and run_high are parts of one swing of the arm.
import { loadGun } from './lib/guns.mjs';
import { readJson } from './lib/json.mjs';
import { samplePose, mixPoses, blendOf, strideAt, SPRINT_HZ, WALK_HZ } from './lib/rig.mjs';
import { Canvas, drawPart, FIRST_PERSON } from './lib/render.mjs';
import { writePng } from './lib/png.mjs';
import { BUFFER } from './lib/clip.mjs';
import { FIRST_PERSON_BASE } from './lib/stage.mjs';
import { flip } from './lib/math.mjs';
import { GUN_LIST } from './lib/settings.mjs';
import { generatedFile, shortName, SHOOT, controllerStates, USUAL_SPEED } from './lib/write.mjs';

const [out, ...jobs] = process.argv.slice(2), dense = jobs.some(j => /:[\d.]+-[\d.]+$/.test(j));
const WIDTH = dense ? 240 : 384, HEIGHT = dense ? 135 : 216, COLUMNS = dense ? 10 : 6;
if (!out || !jobs.length) { console.error('Usage: preview.mjs out.png gun:clip[:times] ...'); process.exit(1); }
const base = { override_previous_animation: true, bones: { ...FIRST_PERSON_BASE, magazine_old: { scale: 0 }, magazine_new: { scale: 0 } } };
const pictures = [];
// The rest of the player in third person: the head, the body and the legs, which no gun model has.
const PLAYER = [[[170, 125, 100], { name: 'body', cubes: [{ origin: [-4, 24, -4], size: [8, 8, 8] }] }], [[0, 150, 150], { name: 'body', cubes: [{ origin: [-4, 12, -2], size: [8, 12, 4] }] }], [[70, 60, 150], { name: 'root', cubes: [{ origin: [-4, 0, -2], size: [8, 12, 4] }] }]];
const CAMERAS = { third: [57, 29, -26], 'third-front': [13, 30, -64] };
function draw(model, pose, fov, done, from) {
	const matrices = model.matrices(pose), picture = new Canvas(WIDTH, HEIGHT);
	const cam = from ? { eye: flip(CAMERAS[from]), target: [0, 24, -3], fov: 42 } : { ...FIRST_PERSON, fov };
	if (from) for (const [color, bone] of PLAYER) drawPart(picture, cam, { bones: [bone] }, matrices, { color });
	for (const part of model.parts) drawPart(picture, cam, part, matrices, { texture: part.texture, color: part.texture ? undefined : [222, 170, 140] });
	picture.dotAt(WIDTH / 2, HEIGHT / 2, [255, 0, 0], 1);
	for (let x = 0; x < done * WIDTH; x++) picture.dotAt(x, HEIGHT - 2, [255, 255, 0], 1);
	for (let y = 0; y < HEIGHT; y++) picture.dotAt(WIDTH - 1, y, [40, 40, 40], 0);
	for (let x = 0; x < WIDTH; x++) picture.dotAt(x, 0, [40, 40, 40], 0);
	pictures.push(picture);
}
for (const job of jobs.flatMap(j => /^(third(?:-front)?:)?all:/.test(j) ? GUN_LIST.map(g => j.replace('all:', g + ':')) : [j])) {
	const person = job.match(/^(third(?:-front)?):/)?.[1], [gun, clip, at] = job.slice(person ? person.length + 1 : 0).split(':');
	const model = loadGun(gun, { textures: true }), file = readJson(generatedFile(gun)).animations;
	const of = c => file['animation.' + shortName(gun, c, person ? 'third' : 'first')];
	const [begin, to] = clip.split('>'), [from, moment] = begin.split('@');
	const under = person ? { bones: { magazine_old: { scale: 0 }, magazine_new: { scale: 0 } } } : base;
	if (to) {
		if (!of(from) || !of(to)) { console.error(`${gun} has no "${of(from) ? to : from}"`); process.exitCode = 1; continue; }
		const states = controllerStates(), out = of(from).animation_length;
		const sprint = to === 'run_high' || from === 'run_high';
		const state = to === 'run_high' ? states.run_to_run_high_state : from === 'run_high' ? states.run_high_state
			: moment ? states.flavor_state : out ? states.reload_state : states.hold_to_reload_state;
		const { share, length } = blendOf(state), total = out || sprint ? length : length + 0.1;
		for (const t of at ? at.split(',').map(Number) : Array.from({ length: 12 }, (_, i) => total * i / 11)) {
			const vars = { v: { is_first_person: person ? 0 : 1, ...(sprint ? strideAt(t * SPRINT_HZ) : {}) }, q: { life_time: 1.2 + t } };
			const pose = (c, time) => samplePose([under, of(c)], time, vars);
			draw(model, out ? mixPoses(pose(from, +moment || out - BUFFER), pose(to, moment ? t * USUAL_SPEED : 0), share(t)) : mixPoses(pose(from, 0), pose(to, t * USUAL_SPEED), share(t)), from === 'aim' || to === 'aim' ? 65 : 70, t / total, person);
		}
		continue;
	}
	const walking = from === 'walk', weight = walking ? Number(moment ?? 1) : 1;
	if (!(weight > 0 && weight <= 1)) throw new Error('Walk weight must be above 0 and at most 1');
	const main = walking ? of('hold') : clip === 'shoot' ? readJson(SHOOT).animations[`animation.${gun}_shoot_with_ammo`] : of(clip);
	if (!main) { console.error(`${gun} has no clip "${clip}"`); process.exitCode = 1; continue; }
	const length = walking ? 1 / (WALK_HZ * weight) : clip === 'shoot' ? 1.2 : main.animation_length - BUFFER || (clip.startsWith('run') ? 1 : 0);
	const span = at?.match(/^([\d.]+)-([\d.]+)$/);
	const times = span ? Array.from({ length: Math.round((span[2] - span[1]) * 100) + 1 }, (_, i) => +(+span[1] + i / 100).toFixed(2)) : at ? at.split(',').map(Number) : Array.from({ length: 12 }, (_, i) => length * i / 11);
	for (const t of times) {
		const pose = samplePose([under, ...(clip === 'shoot' ? [of('hipfire')] : clip === 'draw' ? [of('hold')] : []), main], t, { v: { is_first_person: person ? 0 : 1, draw_time: t, recoil: 50, ...(walking ? strideAt(t / length, weight) : clip.startsWith('run') ? strideAt(t) : {}) }, q: { life_time: 1.2 + (clip.startsWith('run') ? t / SPRINT_HZ : t) } });
		draw(model, pose, clip === 'aim' ? 65 : 70, length ? t / length : 0, person);
	}
}
if (!pictures.length) process.exit(1);
const sheet = new Canvas(WIDTH * COLUMNS, HEIGHT * Math.ceil(pictures.length / COLUMNS));
pictures.forEach((p, i) => sheet.blit(p, i % COLUMNS * WIDTH, Math.floor(i / COLUMNS) * HEIGHT));
writePng(out, sheet);
console.log(`${out}: ${pictures.length} pictures`);
