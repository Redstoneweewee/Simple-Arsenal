// node tools/remodel_guns/compare.mjs <gun>   puts the before and after pictures of a trial under each other: out/<gun>/compare_hand.png, compare_third.png
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPng, writePng } from '../anchor_animations/lib/png.mjs';
import { Canvas } from '../anchor_animations/lib/render.mjs';
import { stack, write } from '../convert_gun/lib/pictures.mjs';
for (const id of process.argv.slice(2)) for (const [n, k] of [[4, 'hand'], [5, 'third']]) {
	const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out', id);
	writePng(path.join(dir, `compare_${k}.png`), stack(['before', 'after'].map(t => { const i = readPng(path.join(dir, `${n}_${k}_${t}.png`)), c = new Canvas(i.width, i.height); c.data.set(i.data); write(c, t, 12, 12, [255, 255, 255], 5); return c; })));
}
