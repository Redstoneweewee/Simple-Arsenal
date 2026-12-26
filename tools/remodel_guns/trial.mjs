// Converts remodelled guns and tries them out in a temporary copy of the pack. Nothing in packs/ is changed.
//   node tools/remodel_guns/trial.mjs <gun> [...]      pictures and files go to tools/remodel_guns/out/<gun>/ (files/ has what would be installed)
//   node tools/remodel_guns/trial.mjs --quick <gun>    only converts and draws the model
//   --magazines also puts the dropped magazines of magazines.mjs into the copy, --keep keeps the copies
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT, getGun } from '../guns/load.mjs';
import { RP, blockbenchFile } from '../anchor_animations/lib/guns.mjs';
import { writePng } from '../anchor_animations/lib/png.mjs';
import { convert, readRecipe, loadFrom, inGun } from '../convert_gun/lib/convert.mjs';
import { loadSource, boxOf } from '../convert_gun/lib/source.mjs';
import { geometryText, encodePng } from '../convert_gun/lib/project.mjs';
import { drawView, drawCubes, stack, write } from '../convert_gun/lib/pictures.mjs';
import { drawIcon } from '../convert_gun/lib/icon.mjs';
import { dress, fitMask } from './scopes.mjs';
import { bigger } from './aiming_preview.mjs';
import { Canvas } from '../anchor_animations/lib/render.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), quick = args.includes('--quick'), guns = args.filter(a => !a.startsWith('--'));
// At most a few programs at the same time, so that the computer stays usable.
let busy = 0; const waiting = [], free = Math.max(3, Math.min(10, os.cpus().length - 4));
const run = async (cwd, a) => { while (busy >= free) await new Promise(go => waiting.push(go)); busy++; try { return await start(cwd, a); } finally { busy--; waiting.shift()?.(); } };
const start = (cwd, a) => new Promise(done => { let text = ''; const p = spawn(process.execPath, a, { cwd }); p.stdout.on('data', d => text += d); p.stderr.on('data', d => text += d); p.on('close', code => done({ code, text })); });
const FILES = id => ({
	held: `packs/RP/models/entity/firearm/${id}/geometry.weeweejuice.${id}.bbmodel`, heldGeometry: `packs/RP/models/entity/firearm/${id}/geometry.weeweejuice.${id}.json`,
	ground: `packs/RP/models/blocks/ground/firearm/geometry.weeweejuice.${id}_ground.bbmodel`, groundGeometry: `packs/RP/models/blocks/ground/firearm/geometry.weeweejuice.${id}_ground.json`,
	texture: `packs/RP/textures/entity/${id}_texture.png`, icon: `packs/RP/textures/scripting_ui/firearms/${id}.png`
});
function moveDot(text, tip) {
	const g = JSON.parse(text), bone = g['minecraft:geometry'][0].bones.find(b => b.name === 'FrontSight'), [, , pz] = bone.pivot;
	// The bone is turned by 180 degrees around y, so z counts backwards from its pivot. A little cube around the tip of the post.
	const w = 0.062; bone.cubes = [{ ...bone.cubes[0], origin: [bone.pivot[0] - w / 2, tip[1] - w * 0.8, 2 * pz - tip[2] - w / 2].map(v => +v.toFixed(5)), size: [w, w, w] }];
	for (const k of ['pivot', 'rotation']) delete bone.cubes[0][k];
	return JSON.stringify(g, null, '\t').replace(/\[\s+(-?[\d.]+(?:,\s+-?[\d.]+)*)\s+\]/g, (m, t) => '[' + t.replace(/\s+/g, ' ') + ']') + '\n';
}
const seen = cubes => cubes.filter(c => c.groups.includes('firearm') && !c.groups.some(n => /^(dot|hologram|glass|scope_ads_ring|scope_mask)|^(left|right)Arm$/i.test(n)));
function angled(cubes, textures, dir, at, span, w = 900, h = 520) {
	const b = boxOf(cubes), L = b.hi[2] - b.lo[2], n = Math.hypot(...dir), t = [b.mid[0], 18.6 - (at < 0.7 ? 0.4 : 0), b.lo[2] + at * L], D = L * 3, c = new Canvas(w, h, [205, 212, 220]);
	drawCubes(c, { eye: t.map((v, i) => v + dir[i] / n * D), target: t, up: [0, 1, 0], fov: 2 * Math.atan(span * h / w / 2 / 3) * 180 / Math.PI }, cubes, { textures });
	return c;
}
const jobs = [];
for (const id of guns) {
	const out = path.join(HERE, 'out', id), scratch = path.join(out, 'scratch'); fs.mkdirSync(scratch, { recursive: true });
	const { build, recipe, definition, shoot } = await import(`./guns/${id}.mjs`), file = path.join(out, id + '.bbmodel'), recipeFile = path.join(out, id + '.json');
	build().save(file); fs.writeFileSync(recipeFile, JSON.stringify(recipe.source ? recipe : { ...recipe, source: id + '.bbmodel' }, null, '\t'));
	const r = convert(loadSource(file, scratch), readRecipe(recipeFile), scratch, { dress }), now = seen(inGun(loadFrom(r.held, scratch).cubes)), was = loadSource(blockbenchFile(id), scratch), old = seen(inGun(was.cubes));
	const icon = drawIcon(now, [r.texture]), files = { held: JSON.stringify(r.held), heldGeometry: geometryText(r.heldGeometry), ground: JSON.stringify(r.ground), groundGeometry: geometryText(r.groundGeometry), texture: r.png, icon: encodePng(icon) };
	for (const [k, f] of Object.entries(FILES(id))) { const p = path.join(out, 'files', f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, files[k]); }
	// The Desert Eagle's dropped model uses a texture of its own.
	const own = getGun(id).textures, extra = {}; for (const t of new Set([own.held, own.ground].filter(Boolean))) if (!t.endsWith(`/${id}_texture`)) extra[`packs/RP/${t}.png`] = files.texture;
	// The AKM and M4A1 draw a bright dot on the front post with a model of its own: move it onto the new post.
	const dot = path.join(RP, `models/entity/scopes/geometry.weeweejuice.${id}_iron_sight.json`);
	if (fs.existsSync(dot)) extra[path.relative(ROOT, dot).replaceAll('\\', '/')] = moveDot(fs.readFileSync(dot, 'utf8'), r.at.iron_front);
	for (const [f, d] of Object.entries(extra)) { const p = path.join(out, 'files', f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d); }
	for (const w of r.warnings) console.log(`${id}: WARNING ${w}`);
	const span = id === 'desert_eagle' ? 0.8 : 0.42, all = [...old, ...now], box = boxOf(all), title = (c, t) => { write(c, t, 10, 26, [20, 20, 20], 3); return c; };
	writePng(path.join(out, '1_side.png'), stack([[old, was.textures, 'before'], [now, [r.texture], 'after']].flatMap(([c, t, n]) => [title(drawView(c, 'right', { width: 1500, textures: t, box, ruler: false, title: '' }), n)])));
	writePng(path.join(out, '2_close.png'), stack([angled(now, [r.texture], [1, 0.35, 0.35], 0.5, span), angled(now, [r.texture], [1, 0.35, -0.5], 0.2, span), angled(now, [r.texture], [1, 0.35, 0.4], 0.82, span), angled(now, [r.texture], [-1, 0.45, 0.35], id === 'ump45' ? 0.25 : 0.5, span)], 2));
	const ic = stack([icon]); for (let i = 3; i < ic.data.length; i += 4) { const a = ic.data[i] / 255; for (let c = 1; c < 4; c++) ic.data[i - c] = ic.data[i - c] * a + 150 * (1 - a); ic.data[i] = 255; }
	writePng(path.join(out, '3_ground_icon.png'), stack([drawView(loadFrom(r.ground, scratch).cubes, 'right', { width: 800, textures: [r.texture], ruler: false }), ic], 2));
	jobs.push({ id, out, files, extra, definition, shoot });
}
if (!quick) {
	const copies = [];
	const copyPack = change => { const c = fs.mkdtempSync(path.join(os.tmpdir(), 'simple_arsenal_remodel_')); copies.push(c); for (const d of ['packs', 'tools']) fs.cpSync(path.join(ROOT, d), path.join(c, d), { recursive: true, preserveTimestamps: true, filter: f => !/__pycache__|remodel_guns[\\/]out|convert_gun[\\/]out/.test(f) }); for (const f of fs.readdirSync(ROOT, { withFileTypes: true })) if (f.isFile() && /\.(json|md)$/.test(f.name)) fs.copyFileSync(path.join(ROOT, f.name), path.join(c, f.name)); change(c); return c; };
	try {
		const before = copyPack(() => {}), after = copyPack(c => { const mask = path.join(c, 'packs/RP/models/entity/scopes/geometry.weeweejuice.scope_mask.json'); fs.writeFileSync(mask, fitMask(fs.readFileSync(mask, 'utf8'))); if (args.includes('--magazines')) fs.cpSync(path.join(HERE, 'out/magazines/files'), c, { recursive: true }); for (const { id, files, extra, definition, shoot } of jobs) {
			for (const [k, f] of Object.entries(FILES(id))) fs.writeFileSync(path.join(c, f), files[k]);
			for (const [f, d] of Object.entries(extra)) fs.writeFileSync(path.join(c, f), d);
			const def = path.join(c, `packs/data/guns/${id}.json`), text = fs.readFileSync(def, 'utf8').replaceAll('\r\n', '\n');
			if (definition && !text.includes('"ejector"')) { const next = definition(text); if (next === text) throw new Error(`${id}: its definition was not changed`); JSON.parse(next); const { atime, mtime } = fs.statSync(def); fs.writeFileSync(def, next); fs.utimesSync(def, atime, mtime); } // the shot sounds do not depend on this change: keep the date, or they would all be built again
			// The bolt moves with the shots, not the charging handle.
			const file = path.join(c, 'packs/RP/animations/firearm/animation.shoot.json'); if (shoot) fs.writeFileSync(file, fs.readFileSync(file, 'utf8').split(/(?=^\t\t"animation\.)/m).map(a => a.startsWith(`\t\t"animation.${id}_shoot`) ? Object.entries(shoot).reduce((t, [from, to]) => t.replaceAll(`"${from}"`, `"${to}"`), a) : a).join(''));
		} });
		for (const c of [before, after]) { const f = path.join(c, 'tools/anchor_animations/preview.mjs'); fs.writeFileSync(f.replace('.mjs', '_big.mjs'), bigger(fs.readFileSync(f, 'utf8'), [768, 432], 3)); }
		// The build may touch shot sounds; it runs in the copy only.
		const made = await run(after, ['tools/build_guns.mjs']);
		if (made.code) { console.log('BUILD FAILED\n' + made.text.slice(-3000)); process.exitCode = 1; }
		else {
			const work = [run(after, ['tools/build_guns.mjs', '--check']), run(after, ['tools/anchor_animations/check.mjs']), run(after, ['tools/convert_gun/test.mjs'])];
			for (const { id, out } of jobs) {
				const clips = id === 'remington870' ? ['swap', 'cock'] : ['swap', 'cock'];
				for (const [c, n] of [[before, 'before'], [after, 'after']]) work.push(run(c, ['tools/anchor_animations/preview_big.mjs', path.join(out, `4_hand_${n}.png`), `${id}:hold:0`, `${id}:aim:0`, `${id}:hipfire:0`]), run(c, ['tools/anchor_animations/preview_big.mjs', path.join(out, `5_third_${n}.png`), `third:${id}:hold:0`, `third:${id}:aim:0`, `third-front:${id}:hold:0`]));
				for (const cl of [...clips, 'check']) work.push(run(after, ['tools/anchor_animations/preview.mjs', path.join(out, `6_${cl}.png`), `${id}:${cl}`]));
			}
			const [a, b, c, ...pics] = await Promise.all(work);
			for (const [n, r] of [['build --check', a], ['check.mjs', b], ['test.mjs', c]]) console.log(`${n}: ${r.code ? 'FAILED' : 'ok'}\n${r.text.trim().split('\n').slice(r.code ? -30 : -2).join('\n')}`);
			for (const p of pics) if (p.code) console.log('preview: ' + p.text.slice(0, 600));
			// What the build changed, for the installation.
			const changed = []; const walk = d => { for (const e of fs.readdirSync(path.join(after, d), { withFileTypes: true })) { const f = d + '/' + e.name; if (e.isDirectory()) walk(f); else if (!fs.existsSync(path.join(ROOT, f)) || !fs.readFileSync(path.join(ROOT, f)).equals(fs.readFileSync(path.join(after, f)))) changed.push(f); } };
			walk('packs'); const stage = path.join(HERE, 'out', 'install'); fs.rmSync(stage, { recursive: true, force: true });
			for (const f of changed) { const p = path.join(stage, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.copyFileSync(path.join(after, f), p); }
			console.log('changed files:\n  ' + changed.join('\n  '));
		}
	} finally { if (args.includes('--keep')) console.log('kept: ' + copies.join(' ')); else for (const c of copies) fs.rmSync(c, { recursive: true, force: true }); }
}
