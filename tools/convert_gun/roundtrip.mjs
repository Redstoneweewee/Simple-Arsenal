// Exports the Blockbench project of every gun in the pack and compares the result with the geometry the game uses.
// Read only. The converter relies on this exporter, so this shows that it writes what Blockbench would.
//   node tools/convert_gun/roundtrip.mjs
import fs from 'node:fs';
import path from 'node:path';
import { RP } from '../anchor_animations/lib/guns.mjs';
import { readJson } from '../anchor_animations/lib/json.mjs';
import { exportGeometry } from './lib/project.mjs';

// Differences that were made by hand in the geometry files and mean nothing for the exporter: the AKM's front sight
// lost its (texture-less) green dot. A face that shows the same bit of texture mirrored counts as equal too (the scope rims).
const KNOWN = { akm: /^FrontSight: 1 cubes/ };
const rect = f => { const a = f.uv, b = f.uv.map((v, i) => v + f.uv_size[i]); return [...a.map((v, i) => Math.min(v, b[i])), ...a.map((v, i) => Math.max(v, b[i]))]; };
const dir = path.join(RP, 'models/entity/firearm');
let bad = 0;
for (const gun of fs.readdirSync(dir)) {
	const base = path.join(dir, gun, `geometry.weeweejuice.${gun}`);
	if (!fs.existsSync(base + '.bbmodel') || !fs.existsSync(base + '.json')) continue;
	const mine = exportGeometry(JSON.parse(fs.readFileSync(base + '.bbmodel', 'utf8')))['minecraft:geometry'][0].bones;
	const theirs = readJson(base + '.json')['minecraft:geometry'][0].bones;
	// build_guns.mjs adds a wrapper around the magazine and a spare copy of it; look past both.
	const real = new Map(theirs.filter(b => !b.name.endsWith('_spare')).map(b => [b.name, b]));
	const wrapped = real.get('magazine_mesh');
	const problems = [], near = (a = [0, 0, 0], b = [0, 0, 0]) => a.every((v, i) => Math.abs(v - b[i]) < 2e-3);
	let cubes = 0;
	for (const b of mine) {
		const t = b.name === 'magazine' && wrapped ? wrapped : real.get(b.name);
		if (!t) { problems.push(`bone ${b.name} is only in the project`); continue; }
		if (!near(b.pivot, t.pivot)) problems.push(`${b.name}: pivot ${b.pivot} / ${t.pivot}`);
		if (!near(b.rotation, t.rotation)) problems.push(`${b.name}: rotation ${b.rotation} / ${t.rotation}`);
		const parent = b.parent === 'magazine' && wrapped ? 'magazine_mesh' : b.parent;
		if (t !== wrapped && parent !== t.parent) problems.push(`${b.name}: parent ${parent} / ${t.parent}`);
		if ((b.cubes?.length || 0) !== (t.cubes?.length || 0)) { problems.push(`${b.name}: ${b.cubes?.length || 0} cubes / ${t.cubes?.length || 0}`); continue; }
		b.cubes?.forEach((c, i) => {
			const o = t.cubes[i]; cubes++;
			if (!near(c.origin, o.origin) || !near(c.size, o.size) || !near(c.rotation, o.rotation) || (c.rotation && !near(c.pivot, o.pivot))) problems.push(`${b.name} cube ${i}: place`);
			if (Array.isArray(o.uv)) return void problems.push(`${b.name} cube ${i}: box uv`);
			for (const side of new Set([...Object.keys(c.uv), ...Object.keys(o.uv)])) {
				const p = c.uv[side], q = o.uv[side];
				if (!p || !q || (!(near([...p.uv, 0], [...q.uv, 0]) && near([...p.uv_size, 0], [...q.uv_size, 0])) && !(b.name.startsWith('scope_ads_ring') && rect(p).every((v, i) => Math.abs(v - rect(q)[i]) < 2e-3)))) { problems.push(`${b.name} cube ${i} ${side}: uv ${JSON.stringify(p)} / ${JSON.stringify(q)}`); break; }
			}
		});
	}
	for (const n of real.keys()) if (n !== 'magazine_mesh' && !mine.some(b => b.name === n)) problems.push(`bone ${n} is only in the geometry`);
	const known = problems.findIndex(p => KNOWN[gun]?.test(p));
	if (known >= 0) problems.splice(known, 1);
	console.log(`${gun}: ${mine.length} bones, ${cubes} cubes, ${problems.length} differences`);
	for (const p of problems.slice(0, 6)) console.log('   ' + p);
	bad += problems.length;
}
console.log(bad ? `\n${bad} differences.` : '\nThe exporter reproduces every gun.');
process.exitCode = bad ? 1 : 0;
