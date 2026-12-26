// The dropped magazines: the same magazines that sit in the remodelled guns. They take the place and size of the old models, so the display settings still fit.
//   node tools/remodel_guns/magazines.mjs   writes to tools/remodel_guns/out/magazines/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../guns/load.mjs';
import { writePng } from '../anchor_animations/lib/png.mjs';
import { apply, chain, mul, rotationOnly, translation } from '../anchor_animations/lib/math.mjs';
import { Canvas } from '../anchor_animations/lib/render.mjs';
import { loadSource, boxOf, placement } from '../convert_gun/lib/source.mjs';
import { element, group, exportGeometry, geometryText, encodePng } from '../convert_gun/lib/project.mjs';
import { drawIcon } from '../convert_gun/lib/icon.mjs';
import { stack, write } from '../convert_gun/lib/pictures.mjs';
import { Gun } from './lib.mjs';
import { magazine, boxMagazine } from './parts.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out/magazines'), scratch = path.join(OUT, 'scratch'), pictures = [];
fs.rmSync(path.join(OUT, 'files'), { recursive: true, force: true }); fs.mkdirSync(scratch, { recursive: true });
const load = async id => (await import(`./guns/${id}.mjs`)).build();
const save = (f, d) => { const p = path.join(OUT, 'files', f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d); };
const texturePath = n => `packs/RP/textures/entity/magazines/${n}_texture.png`;
const icon = (cubes, textures, size = 128) => { const i = drawIcon(cubes, textures, { yaw: -30, pitch: 18, roll: 0 }, size - 6, size - 6), out = { width: size, height: size, data: new Uint8Array(size * size * 4) }, x0 = size - i.width >> 1, y0 = size - i.height >> 1; for (let y = 0; y < i.height; y++) out.data.set(i.data.subarray(y * i.width * 4, (y + 1) * i.width * 4), ((y + y0) * size + x0) * 4); return out; };
const onGrey = (i, t) => { const c = new Canvas(i.width, i.height, [150, 160, 172]); for (let k = 0; k < i.data.length; k += 4) { const a = i.data[k + 3] / 255; for (let q = 0; q < 3; q++) c.data[k + q] = i.data[k + q] * a + c.data[k + q] * (1 - a); } write(c, t, 6, 6); return c; };

// A magazine out of a gun, or a new one with that gun's materials.
const empty = (id, gun, px = 4) => { const g = new Gun(id, gun.materials, px); g.groupName = 'magazine'; return g; };
const taken = (id, gun, px) => { const g = empty(id, gun, px); g.cubes = gun.cubes.filter(c => c.group === 'magazine').map((c, index) => ({ ...c, index })); return g; };
// Rounds seen through holes or smoky plastic: in the empty magazine they turn dark, so they need colours that no other part has.
const isRound = c => /^(round_|primer)/.test(c.name), seenInside = c => /^magazine_(hole|round|tip)$/.test(c.name);

// models: { <model file>: { cubes, icon } }, all of them share the texture. full, spent: names of the textures.
function make(g, models, full, spent, dark = [20, 19, 16]) {
	for (const c of g.cubes) if (seenInside(c) && c.material === 'brass') c.material = 'inside';
	g.materials.inside = { color: '#bd8f36', kind: 'metal', calm: 0.5 };
	const texture = g.bake(), png = encodePng(texture); save(texturePath(full), png);
	let after = texture;
	if (spent) {
		after = { ...texture, data: new Uint8Array(texture.data) };
		for (const c of g.cubes) if (isRound(c) || seenInside(c)) for (const f of Object.values(c.faces)) for (let y = f.uv[1]; y < f.uv[3]; y++) for (let x = f.uv[0]; x < f.uv[2]; x++) after.data.set(isRound(c) ? [0, 0, 0, 0] : [...dark, 255], (y * texture.width + x) * 4);
		for (const c of g.cubes) if (!isRound(c) && !seenInside(c)) for (const f of Object.values(c.faces)) if (after.data[(f.uv[1] * texture.width + f.uv[0]) * 4 + 3] === 0) throw new Error(`${g.id}: ${c.name} shares its texture with a round`);
		save(texturePath(spent), encodePng(after));
	}
	for (const [name, { cubes: mine, icon: iconName }] of Object.entries(models)) {
		const file = `packs/RP/models/blocks/ground/magazines/geometry.weeweejuice.${name}_ground`, was = loadSource(path.join(ROOT, file + '.bbmodel'), scratch), old = boxOf(was.cubes), raw = JSON.parse(fs.readFileSync(path.join(ROOT, file + '.bbmodel'), 'utf8'));
		const box = boxOf(mine.map(c => Object.assign(c, boxOf([c])))), scale = (old.hi[1] - old.lo[1]) / (box.hi[1] - box.lo[1]), place = placement({ scale, from: [box.mid[0], box.lo[1], box.mid[2]], to: [old.mid[0], old.lo[1], old.mid[2]] }), cubes = mine.map(place.cube);
		const seed = 'remodel_guns/' + name, elements = cubes.map(c => element(seed, c, c.name)), tex = raw.textures[0], size = { width: texture.width, height: texture.height };
		const project = { ...raw, resolution: size, elements, groups: undefined, outliner: [group(seed, 'magazine', [0, 0, 0], elements.map(e => e.uuid))], textures: [{ ...tex, ...size, uv_width: size.width, uv_height: size.height, source: 'data:image/png;base64,' + png.toString('base64') }] };
		const before = JSON.parse(fs.readFileSync(path.join(ROOT, file + '.json'), 'utf8')), d = before['minecraft:geometry'][0].description;
		const geometry = exportGeometry({ ...project, display: null }, { version: before.format_version, description: { visible_bounds_width: d.visible_bounds_width, visible_bounds_height: d.visible_bounds_height, visible_bounds_offset: d.visible_bounds_offset } });
		geometry['minecraft:geometry'][0].item_display_transforms = before['minecraft:geometry'][0].item_display_transforms;
		save(file + '.bbmodel', JSON.stringify(project)); save(file + '.json', geometryText(geometry));
		if (iconName) save(`packs/RP/textures/scripting_ui/magazines/${iconName}.png`, encodePng(icon(cubes, [texture])));
		const S = 330; pictures.push(onGrey(icon(was.cubes, was.textures, S), name.replaceAll('_', ' ')), onGrey(icon(cubes, [texture], S), 'after'), onGrey(icon(spent ? cubes.filter(c => !isRound(c)) : cubes, [after], S), spent ? 'after, empty' : ''));
		const now = boxOf(cubes.map(c => Object.assign(c, boxOf([c])))), sizes = b => b.hi.map((v, i) => (v - b.lo[i]).toFixed(1)).join(' x ');
		console.log(`${name}: ${was.cubes.length} cubes before, ${cubes.length} now, texture ${size.width} x ${size.height}, size ${sizes(old)} before, ${sizes(now)} now`);
	}
}
// A finished cube, turned around the origin.
const placed = (c, turn) => { const pivot = apply(turn, c.pivot), half = c.size.map(v => v / 2); return { ...c, pivot, from: pivot.map((v, i) => v - half[i]), to: pivot.map((v, i) => v + half[i]), matrix: chain(translation(pivot), rotationOnly(chain(turn, c.matrix)), translation(mul(pivot, -1))) }; };
const one = (g, name, iconName, spent = name + '_empty') => make(g, { [name]: { cubes: g.cubes, icon: iconName } }, name, spent);

const m4 = await load('m4a1'), hk = await load('hk417'), ump = await load('ump45'), eagle = await load('desert_eagle'), p90 = await load('p90'), awm = await load('awm');
one(taken('ar_magazine_30', m4), 'ar_magazine_30', 'rifle_30');
const long = empty('ar_magazine_50', m4); magazine(long, 'magazine', { at: [0, 0], turns: [3, 8, 14, 20], lengths: [66, 48, 48, 48], depth: 62, w: 11.4, spine: 'dark' }); one(long, 'ar_magazine_50', 'rifle_50');
one(taken('dmr_magazine_15', hk), 'dmr_magazine_15', 'dmr_15');
one(taken('smg_magazine_24', ump), 'smg_magazine_24', 'smg_24');
one(taken('pistol_magazine_8', eagle, 3), 'pistol_magazine_8', 'pistol_8');
{ // The P90's magazine stands upright, the round end below.
	const g = empty('p90_magazine_50', p90, 4), lying = taken('p90_magazine_50', p90); g.at([0, 0, 0], [90, 0, 0], () => { const turn = g.frame; g.cubes = lying.cubes.map(c => placed(c, turn)); });
	make(g, { p90_magazine_50: { cubes: g.cubes, icon: 'p90_50' } }, 'p90_magazine_50', 'p90_magazine_50_empty', [52, 47, 32]);
}
{ // Both sniper magazines use one texture.
	const g = empty('sniper_magazine_3', awm); boxMagazine(g, 'magazine', { y: [-54, 0], z: [-48, 48] }); const n = g.cubes.length; boxMagazine(g, 'magazine', { y: [-92, 0], z: [-48, 48] });
	make(g, { sniper_magazine_3: { cubes: g.cubes.slice(0, n), icon: 'sniper_3' }, sniper_magazine_6: { cubes: g.cubes.slice(n), icon: 'sniper_6' } }, 'sniper_magazine_3', 'sniper_magazine_3_empty');
}
for (const spent of [false, true]) { // Six loose shells: three stand, two lean against them, one lies in front.
	const name = 'shotgun_magazine_6' + (spent ? '_empty' : ''), g = new Gun(name, {}, 2.6), up = (x, z, lean = 0) => g.at([x, 0, z], [0, 0, lean], () => g.at([0, 0, 0], [90, 0, 0], () => g.shell(0, 0, 0, { spent })));
	up(-11, -8); up(11, -9); up(0, 11); up(-46, -4, -24); up(46, -2, 25); g.at([30, 10.4, 34], [0, 78, 0], () => g.shell(0, 0, 0, { spent }));
	make(g, { [name]: { cubes: g.cubes, icon: spent ? null : 'shotgun_6' } }, name, null);
}
// Until now the empty P90 magazine used the texture of the full one.
const terrain = 'packs/RP/textures/terrain_texture.json', text = fs.readFileSync(path.join(ROOT, terrain), 'utf8'), next = text.replace(/("p90_magazine_50_empty":[^\]]*?magazines\/)p90_magazine_50_texture"/, '$1p90_magazine_50_empty_texture"');
if (next !== text) { JSON.parse(next); save(terrain, next); }
writePng(path.join(OUT, 'magazines.png'), stack(pictures, 6));
