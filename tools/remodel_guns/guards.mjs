// Close pictures of the trigger guards, to see that every piece touches the next.   node tools/remodel_guns/guards.mjs <gun> [...]   -> out/guards.png
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stack, write, drawCubes } from '../convert_gun/lib/pictures.mjs';
import { Canvas } from '../anchor_animations/lib/render.mjs';
import { writePng } from '../anchor_animations/lib/png.mjs';
import { loadSource } from '../convert_gun/lib/source.mjs';
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out'), pics = [];
for (const id of process.argv.slice(2)) {
	const s = loadSource(path.join(out, id, id + '.bbmodel'), path.join(out, id, 'scratch')), t = s.cubes.filter(c => c.name === 'trigger'), mid = [0, 1, 2].map(i => t.reduce((a, c) => a + (c.from[i] + c.to[i]) / 2, 0) / t.length); mid[1] -= 8;
	for (const dir of [[1, 0, 0], [0.8, -0.45, -0.5]]) { const n = Math.hypot(...dir), c = new Canvas(560, 380, [205, 212, 220]); drawCubes(c, { eye: mid.map((v, i) => v + dir[i] / n * 600), target: mid, up: [0, 1, 0], fov: 14 }, s.cubes, { textures: s.textures }); write(c, id, 8, 8, [20, 20, 20], 3); pics.push(c); }
}
writePng(path.join(out, 'guards.png'), stack(pics, 4));
