// Pictures of the iron sights of every gun from the outside: node tools/remodel_guns/irons_view.mjs   -> out/sights/outside_<gun>.png (rear sight, front sight)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boxOf } from '../convert_gun/lib/source.mjs';
import { stack } from '../convert_gun/lib/pictures.mjs';
import { writePng } from '../anchor_animations/lib/png.mjs';
import { turn } from './view.mjs';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out/sights'), all = ['m4a1', 'ar15', 'hk417', 'ak47', 'akm', 'awm', 'mk13', 'remington870', 'ump45', 'p90', 'desert_eagle'], ask = process.argv.slice(2);
for (const id of ask.length ? ask : all) {
	const g = (await import(`./guns/${id}.mjs`)).build(), t = [g.bake()], cubes = g.cubes.map(c => Object.assign(c, boxOf([c])));
	writePng(path.join(OUT, `outside_${id}.png`), stack(['rear_sight', 'front_sight'].map(n => turn(cubes.filter(c => c.group === n), t, [0.8, 0.45, 1], 20, 420, 340)), 2));
}
