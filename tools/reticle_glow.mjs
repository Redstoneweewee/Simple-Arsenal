// The glow of the reticles in ray tracing: writes packs/RP/particles/reticle_glow_*.json and their pictures.
//   node tools/reticle_glow.mjs   run it again after changing a reticle's shape or colors
// Ray tracing lights everything drawn on the player like a normal surface, whatever its material, alpha or texture set says (16 ways tried in game), so at night the reticles were nearly black. Particles do glow.
// Each reticle therefore gets one particle in its place, held by a locator in its geometry and started by controller.animation.reticle_glow, only in ray tracing and first person.
import fs from 'node:fs';
import path from 'node:path';
import { RP } from './guns/load.mjs';
import { readPng, writePng } from './anchor_animations/lib/png.mjs';
import { readJson } from './anchor_animations/lib/json.mjs';
import { molang } from './anchor_animations/lib/rig.mjs';

// Ray tracing draws the first-person gun small and close to the eye: 0.185 times v.firearm_size, measured in game. A particle has to shrink with it. The dots take one size for all guns, each scoped gun has its own particle: a script cannot be relied on to hand the size over.
// The reticles of the scopes are 2 units from the eye while aiming, where the camera cuts particles off. Their locators are 1.6 further away and the particles bigger to match, and the reticle itself is hidden meanwhile (v.scope_only).
const NEAR = 0.185, FAR = 3.6 / 2, half = (units, size = 1.08) => +(units / 32 * NEAR * size).toPrecision(5), scoped = (gun, units) => half(units * FAR, molang(size, { v: { firearm_index: gun }, q: {} }));
const size = readJson(path.join(RP, 'entity/player.entity.json'))['minecraft:client_entity'].description.scripts.pre_animation.find(l => l.startsWith('v.firearm_size = ')).slice(17, -1);
const write = (file, data) => { fs.writeFileSync(path.join(RP, file), JSON.stringify(data, null, '\t') + '\n'); console.log('wrote ' + file); };
function particle(name, texture, [w, h], [tw, th], flat) {
	write(`particles/reticle_glow_${name}.particle.json`, { format_version: '1.10.0', particle_effect: {
		description: { identifier: `yes:reticle_glow_${name}`, basic_render_parameters: { material: 'particles_alpha', texture } },
		components: {
			'minecraft:emitter_local_space': { position: true, rotation: true },
			'minecraft:emitter_rate_steady': { spawn_rate: 30, max_particles: 10 },
			'minecraft:emitter_lifetime_expression': { activation_expression: 1, expiration_expression: 0 },
			'minecraft:emitter_shape_point': {},
			// A particle lives on after the controller leaves its state, so each is short and replaced before it ends. This material draws them opaque, so a few on top of each other look like one (particles_add would add up and wash out the fade to black).
			'minecraft:particle_lifetime_expression': { max_lifetime: 0.15 },
			'minecraft:particle_initial_speed': 0,
			// Dots look the same from everywhere. The scopes lean with the gun, and that plane is upside down.
			'minecraft:particle_appearance_billboard': { size: [w, h], facing_camera_mode: flat ? 'emitter_transform_xz' : 'rotate_xyz', uv: { texture_width: tw, texture_height: th, uv: [0, flat ? th : 0], uv_size: [tw, flat ? -th : th] } },
			'minecraft:particle_appearance_tinting': { color: [1, 1, 1, 1] }
		}
	} });
}
function picture(name, width, height, data) {
	writePng(path.join(RP, `textures/particle/${name}.png`), { width, height, data }, { alpha: true });
	write(`textures/particle/${name}.texture_set.json`, { format_version: '1.16.100', 'minecraft:texture_set': { color: name, metalness_emissive_roughness: [0, 255, 255] } });
}

// Red dot: an octagon like the four turned cubes of the model, in its color.
{
	const N = 32, data = new Uint8Array(N * N * 4), color = readPng(path.join(RP, 'textures/entity/red_dot_scope_ray_traced.png')).data.slice(0, 4);
	for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.abs(x - 15.5) + Math.abs(y - 15.5) <= 15.6 * Math.SQRT2) data.set(color, (y * N + x) * 4);
	picture('reticle_glow_red_dot', N, N, data); particle('red_dot', 'textures/particle/reticle_glow_red_dot', [half(0.0533), half(0.0533)], [N, N]);
}
particle('iron_sight', 'textures/entity/iron_sight_ray_traced', [half(0.062), half(0.062)], [1, 1]);
for (const [name, gun] of [['mk13', 6], ['awm', 7]]) particle(name, 'textures/entity/sniper_scope_ray_traced', [scoped(gun, 1.1135), scoped(gun, 1.0965)], [256, 256], true);
// ACOG: made of cubes, so its picture is taken from the eye. The locator reticle_glow_acog sits at MID.
{
	const N = 512, W = 0.62, MID = [-6, 20.905], data = new Uint8Array(N * N * 4), art = readPng(path.join(RP, 'textures/entity/acog_ray_traced.png'));
	const geometry = JSON.parse(fs.readFileSync(path.join(RP, 'models/entity/scopes/geometry.weeweejuice.acog.json'), 'utf8').replace(/^\s*\/\/.*$/gm, ''))['minecraft:geometry'][0];
	for (const { origin: o, size: s, pivot: p = [0, 0, 0], rotation: r = [0, 0, 0], uv } of geometry.bones.find(b => b.name === 'dot2').cubes) {
		const a = r[2] * Math.PI / 180, f = uv.south ?? uv.north, clamp = v => Math.max(0, Math.min(art.width - 1, Math.floor(v)));
		for (let Y = 0; Y < N; Y++) for (let X = 0; X < N; X++) {
			const dx = MID[0] + (X + 0.5 - N / 2) * W / N - p[0], dy = MID[1] - (Y + 0.5 - N / 2) * W / N - p[1];
			const u = (p[0] + dx * Math.cos(a) - dy * Math.sin(a) - o[0]) / s[0], v = (p[1] + dx * Math.sin(a) + dy * Math.cos(a) - o[1]) / s[1];
			if (u < 0 || u > 1 || v < 0 || v > 1) continue;
			const i = (clamp(f.uv[1] + f.uv_size[1] * (1 - v)) * art.width + clamp(f.uv[0] + f.uv_size[0] * u)) * 4; data.set(art.data.subarray(i, i + 4), (Y * N + X) * 4);
		}
	}
	picture('reticle_glow_acog', N, N, data); particle('acog', 'textures/particle/reticle_glow_acog', [scoped(5, W), scoped(5, W)], [N, N], true);
}
