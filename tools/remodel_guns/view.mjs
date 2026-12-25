// Pictures of the four scopes alone: node tools/remodel_guns/view.mjs   -> out/scopes/<name>.png
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { model } from './scopes.mjs';
import { boxOf } from '../convert_gun/lib/source.mjs';
import { drawCubes, stack } from '../convert_gun/lib/pictures.mjs';
import { Canvas } from '../anchor_animations/lib/render.mjs';
import { writePng } from '../anchor_animations/lib/png.mjs';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out/scopes'); fs.mkdirSync(OUT, { recursive: true });
export function turn(cubes, textures, dir, fov = 20, w = 900, h = 620, far = 1) {
	const b = boxOf(cubes), size = Math.hypot(...b.hi.map((v, i) => v - b.lo[i])), n = Math.hypot(...dir), D = size * 2.7 * far, c = new Canvas(w, h, [205, 212, 220]);
	drawCubes(c, { eye: b.mid.map((v, i) => v + dir[i] / n * D), target: b.mid, up: [0, 1, 0], fov }, cubes, { textures }); return c;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const name of process.argv.slice(2).length ? process.argv.slice(2) : ['red_dot_1', 'red_dot_2', 'acog', 'sniper_scope']) {
	const g = model(name), t = [g.bake()], all = g.cubes.map(c => Object.assign(c, boxOf([c]))), body = all.filter(c => c.group === 'housing'), ads = all.filter(c => c.group === 'ads');
	console.log(name, body.length, 'cubes', ads.length, 'in the view', t[0].width, t[0].height);
	writePng(path.join(OUT, name + '.png'), stack([turn(body, t, [1, 0.25, 0.7]), turn(body, t, [-1, 0.25, 0.7]), turn(body, t, [1, 0.3, -0.7]), turn(body, t, [-0.35, 0.35, 1])], 2));
}
