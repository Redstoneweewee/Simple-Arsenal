// Draws the reticles of the red dot sights, the ACOG and the sniper scopes, in all their colors, and what makes them glow in ray tracing.
//   node tools/reticles.mjs   run it again after changing a size, a shape or a color here
// Writes textures/entity/{red_dot_scope,acog,sniper_scope}*, the reticle in geometry.weeweejuice.{red_dot_scope,acog,sniper_scope}.json, particles/reticle_glow_* and the lists of textures in
// player.entity.json and controller.render.scopes.json.
//
// Size: a real red dot covers half a pixel of a 1080p screen and a real ACOG chevron 5. Ours are as small as they can be and still be seen on a small screen.
// Color: pure red by day and a little lighter at night. NIGHT_STEPS pictures from one to the other, picked by v.reticle_night, so close to each other that the change is smooth.
//   Fancy and Simple show the picture as it is. Vibrant Visuals makes the red lighter at night by itself, so it has one picture whose brightness is in the texture set.
//   Ray tracing lights everything drawn on the player like a normal surface, whatever its material, alpha or texture set says (16 ways tried in game). Only particles glow there, so each reticle gets one in its place.
import fs from 'node:fs';
import path from 'node:path';
import { RP } from './guns/load.mjs';
import { readPng, writePng } from './anchor_animations/lib/png.mjs';
import { readJson } from './anchor_animations/lib/json.mjs';
import { molang, Model } from './anchor_animations/lib/rig.mjs';
import { FIRST_PERSON_BASE, VIEW_TO_WORLD } from './anchor_animations/lib/stage.mjs';
import { apply, flip, invertRigid } from './anchor_animations/lib/math.mjs';

export const NIGHT_STEPS = 8, NIGHT_WHITE = 85;    // at midnight the red has this much green and blue
const SCALE = +(process.env.RETICLE_SCALE ?? 1);
// The dot of a red dot sight is collimated: far away and always in the middle of the screen, where the bullets go. It has a bone of its own (red_dot) that hangs on the body, which is the camera in first person,
// and not on the gun. So no animation of the gun can move it: not the walk, the recoil, a jump or a turn, and none that comes later. check.mjs makes sure that it stays that way.
// The material red_dot only draws it where something is in front of it, and at that moment that is only the glass (scope_mask).
export const DOT = { distance: 60, size: 0.28 * SCALE };
const PLANE = 1.22, N = 277, MID = (N - 1) / 2;     // the pictures of the scopes reach just past the ring, one pixel is a bit more than one on a 1080p screen
const at = file => path.join(RP, file), write = (file, data) => { fs.writeFileSync(at(file), JSON.stringify(data, null, '\t') + '\n'); };
const hex = (light, white) => [255 * light, white * light, white * light].map(Math.round);

// ---- Shapes: a list of [x, y, light]. x to the right and y down from the middle, light from 1 (red) to 0 (black)
const fade = (from, to) => d => Math.max(0, Math.min(1, (to - d) / (to - from)));
function sniper(s) {
	const out = [], light = fade(16 * s, 46 * s), put = (x, y, l = light(Math.hypot(x, y))) => out.push([x, y, l]), step = 5 * s;
	for (let d = Math.round(4 * s) + 1; d <= 40 * s; d++) { put(0, d); put(d, 0); put(-d, 0); }
	for (let i = 1; i * step <= 40 * s; i++) for (let k = 1, half = i % 2 ? 1 : Math.max(2, Math.round(3 * s)); k <= half; k++) for (const e of [k, -k]) { const d = Math.round(i * step); put(e, d); put(d, e); put(-d, e); }
	for (let d = Math.round(50 * s); d <= MID; d++) for (const w of [-1, 0, 1]) { put(w, d); put(d, w); put(-d, w); }
	return out;
}
function acog(s) {
	const out = [], half = Math.max(2, Math.round(5 * s)), light = fade(10 * s, 50 * s);
	const top = half + Math.round(3 * s), end = Math.round(52 * s);
	for (let y = top; y <= end; y++) out.push([0, y, light(y)]);
	for (const [d, w] of [[12, 4], [19, 3], [28, 3], [38, 2], [52, 2]]) for (let k = 1; k <= Math.max(1, Math.round(w * s)); k++) for (const e of [k, -k]) out.push([e, Math.round(d * s), light(d * s)]);
	return out;
}
// The middle has slanted and round edges, which would show the pixels of the picture. So it is not in there but added on its own: the chevron is two slanted red bars that
// meet in a point, the dot (SPOT) is a finer picture, and only for ray tracing the four turned squares below. [x, y, width, height, turn around the middle], in pixels of the picture, y up. Models turn the other way around.
const CENTER = {
	acog: [[0, -1.7, 7.8, 1.7, -45], [-7.8, -1.7, 7.8, 1.7, 45]].map(b => b.map((v, i) => i < 4 ? v * SCALE : v)),
	sniper_scope: [0, 22.5, 45, 67.5].map(turn => [-0.95 * SCALE, -0.95 * SCALE, 1.9 * SCALE, 1.9 * SCALE, turn])
};
// The same in a picture, for the particle in ray tracing. It is drawn FINE times as fine, because that game mode shows it larger.
const FINE = 4;
function paintFine(name, white) {
	const size = N * FINE, small = paint(shapes[name], 255, white).data, data = new Uint8Array(size * size * 4), red = [...hex(1, white), 255];
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const from = ((y / FINE | 0) * N + (x / FINE | 0)) * 4, px = (x + 0.5) / FINE - N / 2, py = N / 2 - (y + 0.5) / FINE;
		const inside = CENTER[name].some(([bx, by, w, h, turn]) => { const a = -turn * Math.PI / 180, u = px * Math.cos(a) - py * Math.sin(a), v = px * Math.sin(a) + py * Math.cos(a); return u >= bx && u <= bx + w && v >= by && v <= by + h; });
		data.set(inside ? red : small.subarray(from, from + 4), (y * size + x) * 4);
	}
	return { width: size, height: size, data };
}
function paint(shape, alpha, white) {
	const data = new Uint8Array(N * N * 4);
	for (const [x, y, l] of shape) data.set([...hex(l, white), alpha], ((MID + y) * N + MID + x) * 4);
	return { width: N, height: N, data };
}
// The game draws squares as tiny as the dot of the sniper scope black. So that dot is a picture as well, below the reticle in the same file and SPOT.fine times as fine, on a square SPOT.size pixels of the reticle wide.
const SPOT = { size: 12, fine: 8, across: 2.05 * SCALE }, SPOT_PIXELS = SPOT.size * SPOT.fine;
function paintSniper(alpha, white) {
	const top = paint(shapes.sniper_scope, alpha, white).data, data = new Uint8Array(N * (N + SPOT_PIXELS) * 4), middle = (SPOT_PIXELS - 1) / 2;
	data.set(top);
	for (let y = 0; y < SPOT_PIXELS; y++) for (let x = 0; x < SPOT_PIXELS; x++) if (Math.hypot(x - middle, y - middle) <= SPOT.across * SPOT.fine / 2) data.set([...hex(1, white), alpha], ((N + y) * N + x) * 4);
	return { width: N, height: N + SPOT_PIXELS, data };
}
const dot = (alpha, white) => ({ width: 1, height: 1, data: new Uint8Array([...hex(1, white), alpha]) });

// ---- Pictures. The low alpha makes them glow, but ray tracing takes it as see-through, so there they are opaque.
const texture = (dir, name, image, emissive) => { writePng(at(`textures/${dir}/${name}.png`), image, { alpha: true }); write(`textures/${dir}/${name}.texture_set.json`, { format_version: '1.16.100', 'minecraft:texture_set': { color: name, metalness_emissive_roughness: [0, emissive, 255] } }); };
const shapes = { acog: acog(SCALE), sniper_scope: sniper(SCALE) }, names = [];
for (const [name, alpha, emissive, draw] of [['red_dot_scope', 10, 20, dot], ['acog', 38, 20, (a, w) => paint(shapes.acog, a, w)], ['sniper_scope', 38, 20, paintSniper]]) {
	const files = [...Array.from({ length: NIGHT_STEPS }, (_, i) => [`${name}_night_${i}`, draw(alpha, NIGHT_WHITE * i / (NIGHT_STEPS - 1)), emissive]), [name, draw(alpha, 0), emissive], [`${name}_ray_traced`, draw(255, 0), 255]];
	for (const f of files) texture('entity', ...f);
	names.push(files.map(f => f[0]));
}
// The lists of them
const swap = (file, change) => { const old = fs.readFileSync(at(file), 'utf8'), text = change(old); if (text !== old) fs.writeFileSync(at(file), text); };
swap('entity/player.entity.json', t => {
	const nl = t.includes('\r\n') ? '\r\n' : '\n', mine = /^\s*"(red_dot_scope|acog|sniper_scope)(_ray_traced|_fancy|_night_\d+)?": "textures\/entity\/.*\r?\n/gm, first = t.search(mine);
	const list = names.flat().map(n => `        "${n}": "textures/entity/${n}",${nl}`).join('');
	return t.slice(0, first) + list + t.slice(first).replace(mine, '');
});
swap('render_controllers/controller.render.scopes.json', t => { for (const list of names) t = t.replace(new RegExp(`"Array\\.${list.at(-2)}": \\[.*\\]`), `"Array.${list.at(-2)}": [ ${list.map(n => `"Texture.${n}"`).join(', ')} ]`); return t; });

// ---- Shapes in the models: one flat square each
const faces = { north: { uv: [N, 0], uv_size: [-N, N] }, south: { uv: [0, 0], uv_size: [N, N] } };
const flatSquare = (x, y, z, size) => ({ origin: [x - size / 2, y - size / 2, z].map(v => +v.toFixed(5)), size: [+size.toFixed(5), +size.toFixed(5), 0], uv: faces });
const MIDDLE = { sniper_scope: 21.1195, acog: 21.117 };
for (const [name, bone, z] of [['sniper_scope', 'glass3', -9.06784], ['acog', 'dot2', -4.69], ['red_dot_scope', 'red_dot', 0]]) {
	const file = `models/entity/scopes/geometry.weeweejuice.${name}.json`, geometry = readJson(at(file)), model = geometry['minecraft:geometry'][0], b = model.bones.find(x => x.name === bone);
	if (name === 'red_dot_scope') {
		const [x, y, z] = flip(apply(invertRigid(new Model([at(file)]).matrix('body', FIRST_PERSON_BASE)), apply(VIEW_TO_WORLD, [0, 0, -DOT.distance]))).map(v => +v.toFixed(4)), pivot = [x, y, z];
		const square = { ...flatSquare(x, y, z, DOT.size), uv: Object.fromEntries(['north', 'south'].map(f => [f, { uv: [0, 0], uv_size: [1, 1] }])) };
		const cubes = [0, 22.5, 45, 67.5].map(a => a ? { ...square, pivot, rotation: [0, 0, a] } : square);
		model.bones = [...model.bones.filter(x => !['dot', 'red_dot'].includes(x.name)), { name: 'red_dot', parent: 'body', pivot, rotation: [90, 0, 0], locators: { reticle_glow_red_dot: { offset: pivot, rotation: [90, 0, 0] } }, cubes }];
	} else {
		Object.assign(model.description, { texture_width: N, texture_height: name === 'sniper_scope' ? N + SPOT_PIXELS : N }); b.cubes = [flatSquare(-6.0005, MIDDLE[name], z, PLANE)];
		const px = PLANE / N, [rx, ry] = shapes[name].find(([, , l]) => l === 1), spot = { uv: [MID + rx + 0.25, MID + ry + 0.25], uv_size: [0.5, 0.5] }; // a red pixel of the picture
		if (name === 'sniper_scope') {
			const face = { uv: [0, N], uv_size: [SPOT_PIXELS, SPOT_PIXELS] };
			b.cubes.push({ ...flatSquare(-6.0005, MIDDLE[name], z, SPOT.size * px), uv: { north: face, south: face } });
		} else for (const [x, y, w, h, turn] of CENTER[name]) b.cubes.push({ origin: [-6.0005 + x * px, MIDDLE[name] + y * px, z].map(v => +v.toFixed(5)), size: [+(w * px).toFixed(5), +(h * px).toFixed(5), 0], ...(turn ? { pivot: [-6.0005, MIDDLE[name], z], rotation: [0, 0, -turn] } : {}), uv: { north: spot, south: spot } });
		const l = b.locators[`reticle_glow_${name}`]; l.offset = [-6.0005, MIDDLE[name], l.offset[2]];
	}
	write(file, geometry);
}

// ---- Ray tracing
// It draws the first-person gun small and close to the eye: 0.185 times v.firearm_size, measured in game. A particle has to shrink with it. The dots take one size for all guns, each scoped gun has its own particle: a script cannot be relied on to hand the size over.
// The reticles of the scopes are 2 units from the eye while aiming, where the camera cuts particles off. Their locators are 1.6 further away and the particles bigger to match, and the reticle itself is hidden meanwhile (v.scope_only).
const NEAR = 0.185, FAR = 3.6 / 2, half = (units, size = 1.08) => +(units / 32 * NEAR * size).toPrecision(5);
const sizeOf = readJson(at('entity/player.entity.json'))['minecraft:client_entity'].description.scripts.pre_animation.find(l => l.startsWith('v.firearm_size = ')).slice(17, -1);
const scoped = gun => half(PLANE * FAR, molang(sizeOf, { v: { firearm_index: gun }, q: {} }));
const nightOf = readJson(at('entity/player.entity.json'))['minecraft:client_entity'].description.scripts.pre_animation.find(l => l.startsWith('v.reticle_night = ')).slice(18, -1);
function particle(name, image, size, [tw, th], flat, night) {
	write(`particles/reticle_glow_${name}.particle.json`, { format_version: '1.10.0', particle_effect: {
		description: { identifier: `yes:reticle_glow_${name}`, basic_render_parameters: { material: 'particles_alpha', texture: image } },
		components: {
			'minecraft:emitter_local_space': { position: true, rotation: true },
			'minecraft:emitter_rate_steady': { spawn_rate: 30, max_particles: 10 },
			'minecraft:emitter_lifetime_expression': { activation_expression: 1, expiration_expression: 0 },
			'minecraft:emitter_shape_point': {},
			// A particle lives on after the controller leaves its state, so each is short and replaced before it ends. This material draws them opaque, so a few on top of each other look like one (particles_add would add up and wash out the fade to black).
			'minecraft:particle_lifetime_expression': { max_lifetime: 0.15 },
			'minecraft:particle_initial_speed': 0,
			// Dots look the same from everywhere. The scopes lean with the gun, and that plane is upside down.
			'minecraft:particle_appearance_billboard': { size: [size, size], facing_camera_mode: flat ? 'emitter_transform_xz' : 'rotate_xyz', uv: { texture_width: tw, texture_height: th, uv: [0, flat ? th : 0], uv_size: [tw, flat ? -th : th] } },
			// The picture has the light red of the night, and by day this takes the green and blue out.
			'minecraft:particle_appearance_tinting': { color: night ? [1, nightOf, nightOf, 1] : [1, 1, 1, 1] }
		}
	} });
}
{
	const M = 32, data = new Uint8Array(M * M * 4); // red dot: an octagon like the four turned squares of the model
	for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) if (Math.abs(x - 15.5) + Math.abs(y - 15.5) <= 15.6 * Math.SQRT2) data.set([255, NIGHT_WHITE, NIGHT_WHITE, 255], (y * M + x) * 4);
	texture('particle', 'reticle_glow_red_dot', { width: M, height: M, data }, 255); particle('red_dot', 'textures/particle/reticle_glow_red_dot', half(DOT.size), [M, M], false, true);
}
for (const [name, file] of [['acog', 'acog'], ['sniper_scope', 'sniper']]) texture('particle', `reticle_glow_${file}`, paintFine(name, NIGHT_WHITE), 255);
particle('acog', 'textures/particle/reticle_glow_acog', scoped(5), [N * FINE, N * FINE], true, true);
for (const [name, gun] of [['mk13', 6], ['awm', 7]]) particle(name, 'textures/particle/reticle_glow_sniper', scoped(gun), [N * FINE, N * FINE], true, true);
particle('iron_sight', 'textures/entity/iron_sight_ray_traced', half(0.062), [1, 1]);
console.log('wrote the reticles');
