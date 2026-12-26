// Tests of the converter with the Vintorez. Writes only into a temporary folder.
//   node tools/convert_gun/test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSource, matches, corners } from './lib/source.mjs';
import { convert, readRecipe, loadFrom, inGun, restTilt, SCOPE_FROM, TEMPLATE } from './lib/convert.mjs';
import { blockbenchFile } from '../anchor_animations/lib/guns.mjs';
import { readJson } from '../anchor_animations/lib/json.mjs';
import { groundModel } from '../guns/size.mjs';
import { exportGeometry } from './lib/project.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'convert_gun_test_'));
let failed = 0;
const test = (name, run) => { try { const note = run(); console.log(`ok    ${name}${note ? ` (${note})` : ''}`); } catch (e) { failed++; console.log(`FAIL  ${name}: ${e.message}`); } };
const same = (a, b, what) => { if (a !== b) throw new Error(`${what}: ${a} instead of ${b}`); };
const refuses = (run, pattern) => { try { run(); } catch (e) { if (pattern.test(e.message)) return e.message.slice(0, 70); throw new Error(`refused for another reason: ${e.message}`); } throw new Error('was accepted'); };
const recipe = readRecipe(path.join(HERE, 'guns/vintorez.json')), raw = JSON.parse(fs.readFileSync(path.join(HERE, recipe.source), 'utf8'));
const read = project => loadFrom(project, tmp), copy = () => structuredClone(raw), source = read(raw);
const base = convert(source, recipe, tmp), basic = JSON.stringify(base.heldGeometry);
// Two results have to have every cube in the same place, whatever the cubes are called.
const places = r => loadFrom(r.held, tmp).cubes.map(c => ({ mid: c.mid, corners: corners(c) }));
const samePlaces = (r, other = base) => {
	const a = places(r), b = places(other), near = (p, q) => p.every((v, i) => Math.abs(v - q[i]) < 2e-3), used = new Set();
	same(a.length, b.length, 'number of cubes');
	const lost = a.filter(x => { const i = b.findIndex((y, i) => !used.has(i) && near(x.mid, y.mid) && x.corners.every(p => y.corners.some(q => near(p, q)))); used.add(i); return i < 0; });
	if (lost.length) throw new Error(`${lost.length} cubes are somewhere else, the first at ${lost[0].mid.map(v => v.toFixed(3))}`);
};
const partsOf = r => Object.entries(r.sorted).map(([k, c]) => `${k}: ${c.map(x => x.index)}`).join('\n');

try {
	test('the same input gives the same files', () => same(JSON.stringify(convert(source, recipe, tmp).held), JSON.stringify(base.held), 'project'));
	test('the written project exports to the written geometry', () => {
		const g = exportGeometry(JSON.parse(JSON.stringify(base.held)))['minecraft:geometry'][0].bones, h = base.heldGeometry['minecraft:geometry'][0].bones.map(({ poly_mesh, ...b }) => b);
		same(JSON.stringify(g), JSON.stringify(h), 'bones');
	});

	test('every cube keeps its place, size and texture', () => { // from the source straight to the written project
		const { place, texture } = base, out = inGun(loadFrom(base.held, tmp).cubes);
		let n = 0;
		for (const s of source.cubes) {
			if (base.sorted.drop.includes(s)) continue;
			const want = place.cube(s), at = out.findIndex(c => c.mid.every((v, i) => Math.abs(v - want.mid[i]) < 2e-3) && c.to.every((v, i) => Math.abs(v - c.from[i] - want.to[i] + want.from[i]) < 2e-3)), [got] = at < 0 ? [] : out.splice(at, 1);
			if (!got) throw new Error(`cube ${s.index} "${s.name}" is missing`);
			for (const [side, f] of Object.entries(s.faces)) {
				const [x, y] = [Math.floor(Math.min(f.uv[0], f.uv[2]) + 0.01), Math.floor(Math.min(f.uv[1], f.uv[3]) + 0.01)], g = got.faces[side].uv, [X, Y] = [Math.floor(Math.min(g[0], g[2]) + 0.01), Math.floor(Math.min(g[1], g[3]) + 0.01)], from = source.textures[f.texture];
				const p = [...from.data.subarray((y * from.width + x) * 4, (y * from.width + x) * 4 + 4)].join(), q = [...texture.data.subarray((Y * texture.width + X) * 4, (Y * texture.width + X) * 4 + 4)].join();
				if (p !== q) throw new Error(`cube ${s.index} ${side}: colour ${q} instead of ${p}`); n++;
			}
		}
		return `${n} faces`;
	});
	test('one group, every cube named "cube": parts picked by boxes only', () => {
		const p = copy();
		for (const e of p.elements) e.name = 'cube';
		p.outliner = [{ name: 'group', origin: [0, 0, 0], uuid: 'g', children: p.elements.map(e => e.uuid) }];
		// What an agent would read off the rulers of views.png.
		const boxes = { ...recipe,
			drop: [{ box: [[-3, 13, -4], [3, 18.1, 19]] }, { box: [[-3, 7.4, 1.5], [-1.9, 14, 9.7]] }, { box: [[-1.95, 10.4, 3.5], [-1.5, 14, 9.7]] }, { box: [[-1.5, 11.5, 3.5], [-1, 14, 9.7]] }],
			parts: {
				magazine: { within: [[-1.3, 0, -1.7], [1.3, 7.9, 4.35]], not: { within: [[-3, 5.8, -3], [3, 6.6, 5]] } },
				charging_handle: [{ box: [[2, 9, -0.5], [3.3, 11, 1]] }, { within: [[0.65, 9.5, -0.35], [2.65, 10.5, 4.05]] }],
				rear_sight: { within: [[-1, 11.45, -10.2], [1, 13, -5.1]] }, front_sight: { within: [[-0.9, 10.7, -30.05], [0.9, 14, -27.7]] }
			} };
		const r = convert(read(p), boxes, tmp), wrong = [];
		for (const [k, cubes] of Object.entries(base.sorted)) { const is = new Set(r.sorted[k].map(c => c.index)), want = new Set(cubes.map(c => c.index)); for (const c of source.cubes) if (is.has(c.index) !== want.has(c.index)) wrong.push(`${k} ${is.has(c.index) ? 'also has' : 'lacks'} ${c.index} "${c.name}"`); }
		if (wrong.length) throw new Error(wrong.slice(0, 12).join('; '));
		samePlaces(r);
	});
	test('groups that are turned', () => { // the whole gun in a turned group inside a group turned back
		const p = copy(), at = [3, 4, 5];
		p.outliner = [{ name: 'a', origin: at, rotation: [0, 40, 0], uuid: 'a', children: [{ name: 'b', origin: at, rotation: [0, -40, 0], uuid: 'b', children: p.outliner }] }];
		samePlaces(convert(read(p), recipe, tmp));
	});
	test('newer project format with a separate list of groups', () => {
		const p = copy(), groups = [], split = n => { if (typeof n === 'string') return n; const { children, ...own } = n; groups.push(own); return { uuid: n.uuid, isOpen: true, children: children.map(split) }; };
		p.outliner = p.outliner.map(split); p.groups = groups; p.meta.format_version = '5.0';
		const r = convert(read(p), recipe, tmp);
		same(partsOf(r), partsOf(base), 'parts'); same(JSON.stringify(r.heldGeometry), basic, 'geometry');
	});
	test('muzzle to the back and twice as big', () => {
		const p = copy(), v = a => [-a[0] * 2, a[1] * 2, -a[2] * 2];
		for (const e of p.elements) {
			const [a, b] = [v(e.from), v(e.to)], f = e.faces, spin = q => ({ ...q, uv: [q.uv[2], q.uv[3], q.uv[0], q.uv[1]] });
			e.from = a.map((x, i) => Math.min(x, b[i])); e.to = a.map((x, i) => Math.max(x, b[i])); e.origin = v(e.origin);
			if (e.rotation) e.rotation = [-e.rotation[0], e.rotation[1], -e.rotation[2]];
			e.faces = { north: f.south, south: f.north, east: f.west, west: f.east, up: spin(f.up), down: spin(f.down) };
		}
		const turn = n => ({ ...n, origin: v(n.origin || [0, 0, 0]), children: n.children.map(c => typeof c === 'string' ? c : turn(c)) });
		if (JSON.stringify(p.outliner).match(/"rotation":\[(?!0,0,0\])/)) throw new Error('the test only knows groups without rotation');
		p.outliner = p.outliner.map(turn);
		const turned = { ...recipe, points: Object.fromEntries(Object.entries(recipe.points).map(([k, x]) => [k, v(x)])) };
		refuses(() => convert(read(p), turned, tmp), /set "turn"/);
		samePlaces(convert(read(p), { ...turned, turn: 180 }, tmp));
	});
	for (const scope of [...Object.keys(SCOPE_FROM), 'none']) test(`scope ${scope}`, () => { const r = convert(source, { ...recipe, scope }, tmp); return `texture ${r.texture.width}, ${r.warnings.length ? r.warnings.join('; ') : 'no warnings'}`; });
	for (const [cls, template] of Object.entries(TEMPLATE)) test(`template ${template}`, () => {
		const points = { ...recipe.points }, r = () => convert(source, { ...recipe, class: cls, template, points }, tmp);
		for (let i = 0; i < 9; i++) try { const out = r(); return `${out.heldGeometry['minecraft:geometry'][0].bones.length} bones${out.warnings.length ? '; ' + out.warnings.join('; ') : ''}`; } catch (e) { const [, n] = e.message.match(/^the point "(\w+)" is missing/) || [], [, u] = e.message.match(/^unknown point "(\w+)"/) || []; if (n) points[n] = [0, 6, 3]; else if (u) delete points[u]; else throw e; }
	});

	test("dropped guns are tilted like the pack's own", () => Object.values(TEMPLATE).filter(g => g !== 'p90').map(g => { // the P90 was laid down by hand in another way
		const mine = restTilt(inGun(loadSource(blockbenchFile(g), tmp).cubes.filter(c => c.groups.includes('firearm') && !/^dot|scope_ads_ring/.test(c.groups.at(-1))))), pack = readJson(groundModel(g))['minecraft:geometry'][0].bones.find(b => b.name === 'weapon_root').rotation[0];
		if (Math.abs(mine - pack) > 1.5) throw new Error(`${g}: ${mine.toFixed(1)} instead of ${pack}`);
		return `${g} ${mine.toFixed(1)}/${pack}`;
	}).join(', '));
	test('a pump and a hammer end up in the bones that the animations move', () => {
		const parts = { slide: { name: 'fs_*' }, hammer: { group: 'trigger' }, magazine: recipe.parts.magazine }, points = { ...recipe.points, shell_port: [1, 6, 3] }; delete points.charge;
		const r = convert(source, { ...recipe, class: 'shotgun', template: 'remington870', scope: 'acog', noIronSight: 'test', parts, points: Object.fromEntries(Object.entries(points).filter(([k]) => !/^iron/.test(k))), pivots: { hammer: [0, 5, 8] } }, tmp), bones = r.heldGeometry['minecraft:geometry'][0].bones;
		const of = n => bones.find(b => b.name === n);
		same(of('slide').cubes.length, 29, 'cubes of the slide'); same('anchor_grip_left' in of('slide').locators, true, 'left hand on the slide'); same(of('hammer').cubes.length, 3, 'cubes of the hammer');
	});

	test('the left hand lies under the handguard', () => {
		const palm = r => r.held.elements.find(e => e.name === 'anchor_grip_left').position, y = palm(base)[1], up = { ...recipe.points, grip_left: recipe.points.grip_left.map((v, i) => i === 1 ? v + 2 : v) };
		if (Math.abs(y - (base.at.grip_left[1] - 1.7)) > 1e-3) throw new Error(`the palm is at ${y}, the handguard at ${base.at.grip_left[1]}`);
		if (base.warnings.some(w => /grip_left/.test(w))) throw new Error('a warning for a good point');
		if (!convert(source, { ...recipe, points: up }, tmp).warnings.some(w => /sink into the gun/.test(w))) throw new Error('no warning for a point inside the gun');
	});
	test('refuses meshes', () => refuses(() => { const p = copy(); p.elements.push({ type: 'mesh', name: 'blob', uuid: 'm', vertices: {}, faces: {} }); p.outliner.push('m'); convert(read(p), recipe, tmp); }, /meshes/));
	test('refuses a selector without cubes', () => refuses(() => convert(source, { ...recipe, parts: { ...recipe.parts, magazine: { name: 'nothing' } } }, tmp), /matches no cube/));
	test('refuses a part whose cubes are all taken', () => refuses(() => convert(source, { ...recipe, parts: { all: { name: '*' }, ...recipe.parts } }, tmp), /already taken/));
	test('refuses a selector with a typing mistake', () => refuses(() => matches(source.cubes[0], { nmae: 'x' }), /bad selector/));
	test('refuses a missing point', () => refuses(() => { const { eject, ...points } = recipe.points; convert(source, { ...recipe, points }, tmp); }, /"eject" is missing/));
	const bad = (change, pattern) => { const f = path.join(tmp, 'r.json'), { file, ...r } = recipe; fs.writeFileSync(f, JSON.stringify({ ...r, ...change })); return refuses(() => readRecipe(f), pattern); };
	test('refuses a gun without iron sights and without a reason', () => { const { rear_sight, front_sight, ...parts } = recipe.parts; return bad({ parts }, /iron sights/); });
	test('refuses unknown keys', () => bad({ scoop: 1 }, /unknown key/));
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(failed ? `\n${failed} tests failed.` : '\nAll tests passed.');
process.exitCode = failed ? 1 : 0;
