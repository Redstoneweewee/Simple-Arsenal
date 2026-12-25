// The dropped cartridge and shotgun shell, made of the same shapes that lie in the magazines. They take the place and size of the old models,
// so the display settings of the items still fit.   node tools/remodel_guns/ammo.mjs   writes to tools/remodel_guns/out/ammo/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../guns/load.mjs';
import { writePng } from '../anchor_animations/lib/png.mjs';
import { loadSource, boxOf, placement } from '../convert_gun/lib/source.mjs';
import { element, group, exportGeometry, geometryText, encodePng } from '../convert_gun/lib/project.mjs';
import { drawIcon } from '../convert_gun/lib/icon.mjs';
import { Canvas } from '../anchor_animations/lib/render.mjs';
import { stack, write } from '../convert_gun/lib/pictures.mjs';
import { Gun } from './lib.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out/ammo'), scratch = path.join(OUT, 'scratch'), pictures = [];
fs.mkdirSync(scratch, { recursive: true });
const icon = (cubes, textures, size = 128) => { const i = drawIcon(cubes, textures, { yaw: -30, pitch: 18, roll: 0 }, size - 8, size - 8), out = { width: size, height: size, data: new Uint8Array(size * size * 4) }, x0 = size - i.width >> 1, y0 = size - i.height >> 1; for (let y = 0; y < i.height; y++) out.data.set(i.data.subarray(y * i.width * 4, (y + 1) * i.width * 4), ((y + y0) * size + x0) * 4); return out; };
const onGrey = (i, t) => { const c = new Canvas(i.width, i.height, [150, 160, 172]); for (let k = 0; k < i.data.length; k += 4) { const a = i.data[k + 3] / 255; for (let q = 0; q < 3; q++) c.data[k + q] = i.data[k + q] * a + c.data[k + q] * (1 - a); } write(c, t, 6, 6); return c; };
for (const [name, draw] of [['bullet', g => g.cartridge(0, 0, 0, { fine: true })], ['shotgun_shell', g => g.shell(0, 0, 0)]]) {
	const file = `packs/RP/models/blocks/ground/ammunition/geometry.weeweejuice.${name}_ground`, was = loadSource(path.join(ROOT, file + '.bbmodel'), scratch), old = boxOf(was.cubes), raw = JSON.parse(fs.readFileSync(path.join(ROOT, file + '.bbmodel'), 'utf8'));
	const g = new Gun(name, {}, 2.2); g.at([0, 0, 0], [90, 0, 0], () => draw(g)); const texture = g.bake();
	const box = boxOf(g.cubes.map(c => Object.assign(c, boxOf([c])))), scale = (old.hi[1] - old.lo[1]) / (box.hi[1] - box.lo[1]), place = placement({ scale, from: [0, 0, 0], to: [0, old.lo[1] - box.lo[1] * scale, 0] }), cubes = g.cubes.map(place.cube);
	const seed = 'remodel_guns/' + name, elements = cubes.map(c => element(seed, c, c.name)), png = encodePng(texture), tex = raw.textures[0];
	const project = { ...raw, resolution: { width: texture.width, height: texture.height }, elements, groups: undefined, outliner: [group(seed, name, [0, 0, 0], elements.map(e => e.uuid))], textures: [{ ...tex, width: texture.width, height: texture.height, uv_width: texture.width, uv_height: texture.height, source: 'data:image/png;base64,' + png.toString('base64') }] };
	const before = JSON.parse(fs.readFileSync(path.join(ROOT, file + '.json'), 'utf8')), geometry = exportGeometry({ ...project, display: null }, { version: before.format_version, description: { visible_bounds_width: before['minecraft:geometry'][0].description.visible_bounds_width, visible_bounds_height: before['minecraft:geometry'][0].description.visible_bounds_height, visible_bounds_offset: before['minecraft:geometry'][0].description.visible_bounds_offset } });
	geometry['minecraft:geometry'][0].item_display_transforms = before['minecraft:geometry'][0].item_display_transforms;
	const drawn = icon(cubes, [texture]), files = { [file + '.bbmodel']: JSON.stringify(project), [file + '.json']: geometryText(geometry), [`packs/RP/textures/entity/ammunition/${name}_texture.png`]: png, [`packs/RP/textures/scripting_ui/ammunition/${name}.png`]: encodePng(drawn) };
	for (const [f, d] of Object.entries(files)) { const p = path.join(OUT, 'files', f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d); }
	pictures.push(onGrey(icon(was.cubes, was.textures, 420), name + ' before'), onGrey(icon(cubes, [texture], 420), 'after'));
	console.log(`${name}: ${was.cubes.length} cubes before, ${cubes.length} now, texture ${texture.width} x ${texture.height}, height ${(old.hi[1] - old.lo[1]).toFixed(2)}`);
}
writePng(path.join(OUT, 'ammo.png'), stack(pictures, 4));
