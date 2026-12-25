// Draws what the player sees while aiming: with the scope each gun has now, and with the scope taken off, over the iron sights. Changes nothing in packs/.
//   node tools/remodel_guns/sights.mjs      pictures go to tools/remodel_guns/out/sights/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT, getGun } from '../guns/load.mjs';
import { convert, readRecipe } from '../convert_gun/lib/convert.mjs';
import { loadSource } from '../convert_gun/lib/source.mjs';
import { dress } from './scopes.mjs';
import { bigger } from './aiming_preview.mjs';
import { geometryText } from '../convert_gun/lib/project.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(HERE, 'out/sights'), GUNS = ['m4a1', 'ar15', 'hk417', 'ak47', 'akm', 'awm', 'mk13', 'remington870', 'ump45', 'p90', 'desert_eagle'];
fs.mkdirSync(OUT, { recursive: true });
const run = (cwd, a) => new Promise(done => { let text = ''; const p = spawn(process.execPath, a, { cwd }); p.stdout.on('data', d => text += d); p.stderr.on('data', d => text += d); p.on('close', code => done({ code, text })); });
const copyPack = (name, change) => {
	const c = fs.mkdtempSync(path.join(os.tmpdir(), 'simple_arsenal_sights_'));
	for (const d of ['packs', 'tools']) fs.cpSync(path.join(ROOT, d), path.join(c, d), { recursive: true, preserveTimestamps: true, filter: f => !/__pycache__|remodel_guns[\\/]out|convert_gun[\\/]out/.test(f) });
	for (const f of fs.readdirSync(ROOT, { withFileTypes: true })) if (f.isFile() && /\.(json|md)$/.test(f.name)) fs.copyFileSync(path.join(ROOT, f.name), path.join(c, f.name));
	fs.cpSync(path.join(HERE, 'out/install'), c, { recursive: true, preserveTimestamps: true });
	const f = path.join(c, 'tools/anchor_animations/preview.mjs');
	fs.writeFileSync(f.replace('.mjs', '_big.mjs'), bigger(fs.readFileSync(f, 'utf8'), [960, 540], 1));
	change(c); return c;
};
const copies = [];
try {
	const scoped = copyPack('scope', () => {}), irons = copyPack('irons', c => {
		for (const id of GUNS) {
			if (['akm', 'm4a1'].includes(id)) continue; // these aim over their iron sights already
			const dir = path.join(HERE, 'out', id), scratch = path.join(dir, 'scratch_irons'); fs.mkdirSync(scratch, { recursive: true });
			const r = convert(loadSource(path.join(dir, id + '.bbmodel'), scratch), readRecipe(path.join(dir, id + '.json')), scratch, { ironOnly: true, dress }), base = path.join(c, `packs/RP/models/entity/firearm/${id}/geometry.weeweejuice.${id}`);
			fs.writeFileSync(base + '.bbmodel', JSON.stringify(r.held)); fs.writeFileSync(base + '.json', geometryText(r.heldGeometry)); fs.writeFileSync(path.join(c, `packs/RP/textures/entity/${id}_texture.png`), r.png);
			const def = path.join(c, `packs/data/guns/${id}.json`), { atime, mtime } = fs.statSync(def);
			fs.writeFileSync(def, fs.readFileSync(def, 'utf8').replace(/"scope": "[^"]+"/, '"scope": "none"')); fs.utimesSync(def, atime, mtime);
		}
	});
	copies.push(scoped, irons);
	const built = await run(irons, ['tools/build_guns.mjs']); if (built.code) throw new Error(built.text.slice(-3000));
	const pics = await Promise.all(GUNS.flatMap(g => [[scoped, 'scope'], [irons, 'irons']].map(([c, n]) => run(c, ['tools/anchor_animations/preview_big.mjs', path.join(OUT, `${g}_${n}.png`), `${g}:aim:0`]))));
	for (const p of pics) if (p.code) console.log(p.text.slice(0, 500));
	console.log('done');
} finally { for (const c of copies) fs.rmSync(c, { recursive: true, force: true }); }
