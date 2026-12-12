// Draws generated animations as they look in first person, as a sheet of pictures.
//   node tools/anchor_animations/preview.mjs out.png ak47:swap ak47:cock        12 moments of each clip
//   node tools/anchor_animations/preview.mjs out.png ak47:swap:0.4,0.5,1.55     these moments (seconds)
//   node tools/anchor_animations/preview.mjs out.png m4a1:swap:0.95-1.65       a picture every 0.01 s, smaller
//   node tools/anchor_animations/preview.mjs out.png all:hold:0 all:aim:0       every gun
// Clips: hold run hipfire aim swap swap_empty no_swap no_swap_empty cock, and shoot for pump and bolt guns.
import { loadGun } from './lib/guns.mjs';
import { readJson } from './lib/json.mjs';
import { samplePose } from './lib/rig.mjs';
import { Canvas, drawPart, FIRST_PERSON } from './lib/render.mjs';
import { writePng } from './lib/png.mjs';
import { BUFFER } from './lib/clip.mjs';
import { FIRST_PERSON_BASE } from './lib/stage.mjs';
import { GUN_LIST } from './lib/settings.mjs';
import { generatedFile, shortName, SHOOT } from './lib/write.mjs';

const [out, ...jobs] = process.argv.slice(2), dense = jobs.some(j => /:[\d.]+-[\d.]+$/.test(j));
const WIDTH = dense ? 240 : 384, HEIGHT = dense ? 135 : 216, COLUMNS = dense ? 10 : 6;
if (!out || !jobs.length) { console.error('Usage: preview.mjs out.png gun:clip[:times] ...'); process.exit(1); }
const base = { override_previous_animation: true, bones: { ...FIRST_PERSON_BASE, magazine_old: { scale: 0 }, magazine_new: { scale: 0 } } };
const pictures = [];
for (const job of jobs.flatMap(j => j.startsWith('all:') ? GUN_LIST.map(g => g + j.slice(3)) : [j])) {
	const [gun, clip, at] = job.split(':');
	const model = loadGun(gun, { textures: true }), file = readJson(generatedFile(gun)).animations;
	const of = c => file['animation.' + shortName(gun, c, 'first')];
	const main = clip === 'shoot' ? readJson(SHOOT).animations[`animation.${gun}_shoot_with_ammo`] : of(clip);
	if (!main) { console.error(`${gun} has no clip "${clip}"`); process.exitCode = 1; continue; }
	const length = clip === 'shoot' ? 1.2 : main.animation_length - (main.loop === true ? 0 : BUFFER) || 0;
	const span = at?.match(/^([\d.]+)-([\d.]+)$/);
	const times = span ? Array.from({ length: Math.round((span[2] - span[1]) * 100) + 1 }, (_, i) => +(+span[1] + i / 100).toFixed(2)) : at ? at.split(',').map(Number) : Array.from({ length: 12 }, (_, i) => length * i / 11);
	for (const t of times) {
		const pose = samplePose([base, ...(clip === 'shoot' ? [of('hipfire')] : []), main], t, { v: { is_first_person: 1, recoil: 50 }, q: { life_time: 1.2 } });
		const matrices = model.matrices(pose), picture = new Canvas(WIDTH, HEIGHT);
		for (const part of model.parts) drawPart(picture, { ...FIRST_PERSON, fov: clip === 'aim' ? 65 : 70 }, part, matrices, { texture: part.texture, color: part.texture ? undefined : [222, 170, 140] });
		picture.dotAt(WIDTH / 2, HEIGHT / 2, [255, 0, 0], 1);
		for (let x = 0; length && x < t / length * WIDTH; x++) picture.dotAt(x, HEIGHT - 2, [255, 255, 0], 1);
		for (let y = 0; y < HEIGHT; y++) picture.dotAt(WIDTH - 1, y, [40, 40, 40], 0);
		for (let x = 0; x < WIDTH; x++) picture.dotAt(x, 0, [40, 40, 40], 0);
		pictures.push(picture);
	}
}
if (!pictures.length) process.exit(1);
const sheet = new Canvas(WIDTH * COLUMNS, HEIGHT * Math.ceil(pictures.length / COLUMNS));
pictures.forEach((p, i) => sheet.blit(p, i % COLUMNS * WIDTH, Math.floor(i / COLUMNS) * HEIGHT));
writePng(out, sheet);
console.log(`${out}: ${pictures.length} pictures`);
