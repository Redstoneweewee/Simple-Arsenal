// Turns a Blockbench gun into the files Simple Arsenal needs. How to use it: CONVERTING_A_GUN.md
//   node tools/convert_gun/convert.mjs inspect <model.bbmodel> [selector as JSON]   pictures with rulers and a list of the cubes
//   node tools/convert_gun/convert.mjs propose <id>                                 converts guns/<id>.json into out/<id>/, writes nothing into packs/
//   node tools/convert_gun/convert.mjs trial <id>                                   builds a copy of the pack with the gun in it and runs every check
//   node tools/convert_gun/convert.mjs install <id> --approved <code> [--overwrite] copies the approved files into packs/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../guns/load.mjs';
import { writePng } from '../anchor_animations/lib/png.mjs';
import { formatJson } from '../anchor_animations/lib/json.mjs';
import { loadSource, boxOf, matches } from './lib/source.mjs';
import { geometryText, encodePng } from './lib/project.mjs';
import { convert, readRecipe, loadFrom, inGun } from './lib/convert.mjs';
import { drawView, stack, PALETTE, write } from './lib/pictures.mjs';
import { drawIcon } from './lib/icon.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), [command, target, ...rest] = process.argv.slice(2);
const n = v => (+v.toFixed(2)).toString(), vec = a => a.map(n).join(', '), ensure = d => { fs.mkdirSync(d, { recursive: true }); return d; };
const rel = f => path.relative(ROOT, f).replaceAll('\\', '/');
const usage = () => { console.error(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 5).map(l => l.slice(3)).join('\n')); process.exit(1); };
// Where each file of the gun goes, below the root of the project.
const FILES = id => ({
	held: `packs/RP/models/entity/firearm/${id}/geometry.weeweejuice.${id}.bbmodel`, heldGeometry: `packs/RP/models/entity/firearm/${id}/geometry.weeweejuice.${id}.json`,
	ground: `packs/RP/models/blocks/ground/firearm/geometry.weeweejuice.${id}_ground.bbmodel`, groundGeometry: `packs/RP/models/blocks/ground/firearm/geometry.weeweejuice.${id}_ground.json`,
	texture: `packs/RP/textures/entity/${id}_texture.png`, icon: `packs/RP/textures/scripting_ui/firearms/${id}.png`
});
const contents = (r, icon) => ({ held: JSON.stringify(r.held), heldGeometry: geometryText(r.heldGeometry), ground: JSON.stringify(r.ground), groundGeometry: geometryText(r.groundGeometry), texture: r.png, icon: encodePng(icon) });
const codeOf = files => createHash('sha1').update(Object.entries(files).map(([k, v]) => k + createHash('sha1').update(v).digest('hex')).join()).digest('hex').slice(0, 8);
const recipeFile = id => path.join(HERE, 'guns', id + '.json');

function open(id) {
	if (!fs.existsSync(recipeFile(id))) throw new Error(`there is no recipe ${rel(recipeFile(id))}`);
	const recipe = readRecipe(recipeFile(id)), out = ensure(path.join(HERE, 'out', id)), scratch = ensure(path.join(out, 'scratch'));
	if (recipe.id !== id) throw new Error(`the recipe ${id}.json has the id ${recipe.id}`);
	const source = loadSource(path.resolve(HERE, recipe.source), scratch);
	return { recipe, out, scratch, source };
}
function build(id, options) {
	const o = open(id), result = convert(o.source, o.recipe, o.scratch, options);
	const cubes = inGun(loadFrom(result.held, o.scratch).cubes), texture = [result.texture];
	const icon = drawIcon(cubes.filter(c => !/^dot|scope_ads_ring/.test(c.groups.at(-1))), texture), files = contents(result, icon);
	return { ...o, result, cubes, texture, icon, files, code: codeOf(files) };
}

function inspect(file, selector) {
	const out = ensure(path.join(HERE, 'out', 'inspect_' + path.basename(file, '.bbmodel').toLowerCase().replace(/[^a-z0-9]+/g, '_'))), source = loadSource(path.resolve(file), out);
	const all = source.cubes, chosen = selector ? all.filter(c => matches(c, JSON.parse(selector))) : all, box = boxOf(all), textures = source.textures;
	console.log(`${all.length} cubes, ${source.meshes.length} meshes, textures: ${textures.map(t => t.missing ? `${t.name} MISSING` : `${t.name} ${t.width} x ${t.height}`).join(', ')}`);
	if (source.meshes.length) console.log(`MESHES ARE NOT SUPPORTED: ${source.meshes.map(m => m.name).join(', ')}`);
	for (const s of source.skipped) console.log(`left out: ${s}`);
	console.log(`whole model: x ${n(box.lo[0])} to ${n(box.hi[0])}, y ${n(box.lo[1])} to ${n(box.hi[1])}, z ${n(box.lo[2])} to ${n(box.hi[2])}`);
	if (selector) {
		const b = boxOf(chosen);
		if (!chosen.length) throw new Error('no cube matches');
		console.log(`${chosen.length} cubes chosen: from ${vec(b.lo)} to ${vec(b.hi)}`);
	} else {
		const groups = new Map();
		for (const c of all) { const k = c.groups.join(' > ') || '(no group)'; groups.set(k, [...(groups.get(k) || []), c]); }
		console.log('\ngroups:');
		for (const [k, cubes] of groups) { const b = boxOf(cubes); console.log(`  ${k}: ${cubes.length} cubes, from ${vec(b.lo)} to ${vec(b.hi)}`); }
	}
	const list = path.join(out, 'cubes.txt');
	fs.writeFileSync(list, '# number, name, groups, lowest corner, highest corner\n' + chosen.map(c => `${c.index}\t${c.name}\t${c.groups.join('>')}\t${vec(c.lo)}\t${vec(c.hi)}`).join('\n') + '\n');
	if (selector) for (const c of chosen.slice(0, 60)) console.log(`  ${c.index} "${c.name}" from ${vec(c.lo)} to ${vec(c.hi)}`);
	const sheet = (cubes, name, more = {}) => { const at = path.join(out, name); writePng(at, stack([['right', 1500], ['left', 1500], ['top', 1500], ['front', 420], ['back', 420]].reduce((rows, [s, w], i) => { const p = drawView(cubes, s, { width: w, textures, box, ...more }); if (i === 4) rows[3] = stack([rows[3], p], 2); else rows.push(p); return rows; }, []))); console.log(`picture: ${rel(at)}`); };
	if (all.some(c => Object.values(c.faces).some(f => textures[f.texture]?.missing))) return;
	console.log('');
	sheet(all, 'views.png');
	if (selector) { const set = new Set(chosen); sheet(all, 'chosen.png', { colorOf: c => set.has(c) ? PALETTE[0] : [170, 176, 184] }); sheet(chosen, 'only_chosen.png'); sheet(all.filter(c => !set.has(c)), 'without_chosen.png'); }
	console.log(`list of the cubes: ${rel(list)}`);
}

function propose(id) {
	const b = build(id), { recipe, out, source, result, cubes, texture } = b, all = source.cubes;
	// 1. What is what, in the source
	const names = Object.keys(result.sorted).filter(k => k !== 'body' && result.sorted[k].length), colors = new Map(names.map((k, i) => [k, k === 'drop' ? [120, 124, 130] : PALETTE[i % PALETTE.length]])), partOf = new Map();
	for (const [k, list] of Object.entries(result.sorted)) for (const c of list) partOf.set(c, k);
	const colorOf = c => colors.get(partOf.get(c)) || [222, 214, 190], box = boxOf(all);
	const legend = drawView(all, 'right', { width: 1500, colorOf, box, points: recipe.points, title: 'source, right side' });
	const names2 = drawView(all, 'top', { width: 1500, colorOf, box, points: recipe.points, title: 'source, from above' });
	let x = 420;
	for (const k of [...names, 'body']) { for (let i = 0; i < 12; i++) legend.dotAt(x + i, 7, colors.get(k) || [222, 214, 190], 4); x = write(legend, k, x + 20, 2) + 20; }
	writePng(path.join(out, '1_parts.png'), stack([legend, names2]));
	// 2. Every part that moves or can be taken off, alone, and the gun without them
	const inBone = (c, k) => c.groups.includes(k), gBox = boxOf(cubes), list = [...names.filter(k => k !== 'drop'), ...(result.scope ? [result.scope.bone] : [])], pieces = [];
	for (const k of list) { const own = cubes.filter(c => inBone(c, k) && !c.groups.at(-1).startsWith('scope_ads_ring')), pb = boxOf(own); pieces.push(drawView(own, 'right', { width: 0, scale: 40, textures: texture, title: k, box: { ...pb, hi: [pb.hi[0], pb.hi[1], Math.max(pb.hi[2], pb.lo[2] + 5)], mid: [pb.mid[0], pb.mid[1], (pb.lo[2] + Math.max(pb.hi[2], pb.lo[2] + 5)) / 2] } })); }
	const bare = cubes.filter(c => !list.some(k => inBone(c, k)));
	writePng(path.join(out, '2_moving_parts.png'), stack([stack(pieces, 4), drawView(bare, 'right', { width: 1300, textures: texture, box: gBox, title: 'gun without them' })]));
	// 3. The result
	const ground = loadFrom(result.ground, b.scratch), show = cubes.filter(c => !/^dot|scope_ads_ring/.test(c.groups.at(-1))), icon = stack([b.icon]);
	for (let i = 3; i < icon.data.length; i += 4) { const a = icon.data[i] / 255; for (let c = 1; c < 4; c++) icon.data[i - c] = icon.data[i - c] * a + 150 * (1 - a); icon.data[i] = 255; }
	const iron = show.filter(c => !(result.scope && inBone(c, result.scope.bone)));
	writePng(path.join(out, '3_result.png'), stack([
		drawView(show, 'right', { width: 1300, textures: texture, box: gBox, points: { ...Object.fromEntries(Object.entries(result.at).filter(([k]) => !/^iron|rail/.test(k))), sight: result.anchors.sight }, title: 'converted, right' }),
		drawView(show, 'left', { width: 1300, textures: texture, box: gBox, title: 'converted, left' }),
		...(result.scope && !recipe.noIronSight ? [drawView(iron, 'right', { width: 1300, textures: texture, box: gBox, title: 'iron sights only, scope taken off' })] : []),
		stack([drawView(ground.cubes, 'right', { width: 700, textures: texture, title: 'dropped' }), icon], 2)
	]));
	// 4. The files
	const stage = path.join(out, 'files');
	fs.rmSync(stage, { recursive: true, force: true });
	for (const [k, f] of Object.entries(FILES(id))) { ensure(path.dirname(path.join(stage, f))); fs.writeFileSync(path.join(stage, f), b.files[k]); }
	fs.writeFileSync(path.join(out, 'proposal.json'), JSON.stringify({ code: b.code }));
	const s = result.box;
	const lines = [
		`${recipe.name || id}: ${all.length} cubes in the source`, ...Object.entries(result.sorted).map(([k, c]) => `  ${k}: ${c.length} cubes`),
		`scale ${result.scale.toFixed(4)}, now ${n(s.hi[2] - s.lo[2])} long; the game draws it ${result.templateScale} times as big, ${recipe.realLength} mm like the real one`,
		`scope: ${result.scope ? `${recipe.scope}, copied from ${result.scope.gun}, bottom at y ${n(result.seat)}` : 'none'}`,
		`iron sights: ${result.ironLine ? `front post ${n(result.ironLine.tilt)} degrees above the rear sight` : 'NONE: ' + recipe.noIronSight}`,
		`texture ${result.texture.width} x ${result.texture.height}`, ...result.warnings.map(w => 'WARNING: ' + w), ...(recipe.questions || []).map(q => 'QUESTION FOR THE USER: ' + q)
	];
	console.log(lines.join('\n') + `\n\npictures: ${['1_parts', '2_moving_parts', '3_result'].map(p => rel(path.join(out, p + '.png'))).join(', ')}\ncode of this proposal: ${b.code}\nNothing was written into packs/. Next: node tools/convert_gun/convert.mjs trial ${id}`);
}

const run = (cwd, args) => new Promise(done => { let text = ''; const p = spawn(process.execPath, args, { cwd }); p.stdout.on('data', d => text += d); p.stderr.on('data', d => text += d); p.on('close', code => done({ code, text })); });
async function trial(id) {
	const b = build(id), { recipe, out } = b, proposed = fs.existsSync(path.join(out, 'proposal.json')) && JSON.parse(fs.readFileSync(path.join(out, 'proposal.json'))).code;
	if (proposed !== b.code) throw new Error('the recipe, the source or the scripts changed since the last proposal. Run propose again');
	const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'simple_arsenal_trial_')), irons = recipe.scope !== 'none' && !recipe.noIronSight, second = id + '_irons', problems = [];
	try {
		for (const d of ['packs', 'tools']) fs.cpSync(path.join(ROOT, d), path.join(copy, d), { recursive: true, filter: f => !f.startsWith(path.join(HERE, 'out')) && !/__pycache__/.test(f) });
		for (const f of fs.readdirSync(ROOT, { withFileTypes: true })) if (f.isFile() && /\.(json|md)$/.test(f.name)) fs.copyFileSync(path.join(ROOT, f.name), path.join(copy, f.name));
		const add = (gun, files, scope) => {
			for (const [k, f] of Object.entries(FILES(gun))) { ensure(path.dirname(path.join(copy, f))); fs.writeFileSync(path.join(copy, f), files[k]); }
			// Only for the trial: the template's own definition with this gun's name, length, class and scope. It never fires full auto, because spray sounds are recorded per gun.
			const def = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs/data/guns', recipe.template + '.json'), 'utf8'));
			Object.assign(def, { id: gun, name: gun, enumKey: gun.replace(/(^|_)(.)/g, (_, a, c) => c.toUpperCase()), realLength: recipe.realLength, class: recipe.class, scope, shoot: { ...def.shoot, sound: def.shoot?.sound || `firearm.${recipe.template}_shoot` } });
			if (def.combat.firingMode === 'Auto') Object.assign(def.combat, { firingMode: 'Semi', firingRate: 0 });
			delete def.ability; delete def.textures; delete def.reloadAnimation;
			Object.assign(def, recipe.definition, { animations: { ...def.animations, ...recipe.definition?.animations } });
			fs.writeFileSync(path.join(copy, 'packs/data/guns', gun + '.json'), formatJson(def));
		};
		add(id, b.files, recipe.scope);
		if (irons) add(second, contents(convert(b.source, { ...recipe, id: second }, b.scratch, { ironOnly: true }), b.icon), 'none');
		const made = await run(copy, ['tools/build_guns.mjs']);
		fs.writeFileSync(path.join(out, 'trial_build.txt'), made.text);
		if (made.code) problems.push(`build_guns.mjs failed, see ${rel(path.join(out, 'trial_build.txt'))}\n${made.text.trim().split('\n').slice(-8).join('\n')}`);
		else {
			// The same preview with bigger pictures, for the ones that decide whether the sights and hands are right.
			const preview = fs.readFileSync(path.join(copy, 'tools/anchor_animations/preview.mjs'), 'utf8'), big = preview.replace(': 384, HEIGHT', ': 768, HEIGHT').replace(': 216, COLUMNS', ': 432, COLUMNS').replace(/COLUMNS = .*?;/, 'COLUMNS = 3;');
			fs.writeFileSync(path.join(copy, 'tools/anchor_animations/preview_big.mjs'), big);
			const clips = recipe.class === 'shotgun' ? ['swap', 'cock'] : ['swap', 'no_swap'], shot = (name, ...jobs) => run(copy, [`tools/anchor_animations/preview${/^[47]/.test(name) ? '_big' : ''}.mjs`, path.join(out, name), ...jobs]);
			const jobs = [run(copy, ['tools/anchor_animations/check.mjs']), shot('4_in_hand.png', `${id}:hold:0`, `${id}:aim:0`, `${id}:hipfire:0`, ...(irons ? [`${second}:hold:0`, `${second}:aim:0`, `${second}:hipfire:0`] : [])),
				...clips.map((c, i) => shot(`${5 + i}_${c}.png`, `${id}:${c}`)), shot('7_third_person.png', `third:${id}:hold:0`, `third-front:${id}:hold:0`, `third:${id}:aim:0`, `third-front:${id}:aim:0`)];
			const [check, ...pictures] = await Promise.all(jobs);
			fs.writeFileSync(path.join(out, 'trial_check.txt'), check.text);
			if (check.code || !/No problems found/.test(check.text)) problems.push(`check.mjs, see ${rel(path.join(out, 'trial_check.txt'))}:\n${check.text.trim().split('\n').slice(-25).join('\n')}`);
			for (const p of pictures) if (p.code) problems.push('preview.mjs: ' + p.text.trim().split('\n').slice(0, 6).join('\n'));
		}
	} finally { fs.rmSync(copy, { recursive: true, force: true }); }
	const ok = !problems.length;
	fs.writeFileSync(path.join(out, 'trial.json'), JSON.stringify({ code: b.code, ok }));
	console.log(ok ? `The trial build works and check.mjs finds no problems (${id}${irons ? ` and ${second}, the same gun without the scope` : ''}).` : 'PROBLEMS:\n' + problems.join('\n\n'));
	console.log(`pictures: ${fs.readdirSync(out).filter(f => /^[4-7]_.*png$/.test(f)).map(f => rel(path.join(out, f))).join(', ')}`);
	if (ok) console.log(`Show the pictures to the user. After their OK: node tools/convert_gun/convert.mjs install ${id} --approved ${b.code}`);
	else process.exitCode = 1;
}

function install(id) {
	const code = rest[rest.indexOf('--approved') + 1], b = build(id), stamp = f => { const p = path.join(b.out, f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p)) : {}; };
	if (!rest.includes('--approved') || !code) throw new Error('installing needs the OK of the user: --approved <code of the proposal they saw>');
	if (code !== b.code || stamp('proposal.json').code !== b.code) throw new Error(`this would install ${b.code}, but ${code} was approved. Propose again and show the user what changed`);
	if (stamp('trial.json').code !== b.code || !stamp('trial.json').ok) throw new Error('this proposal has not passed the trial');
	const files = Object.entries(FILES(id)), there = files.filter(([k, f]) => fs.existsSync(path.join(ROOT, f)) && !fs.readFileSync(path.join(ROOT, f)).equals(Buffer.from(b.files[k])));
	if (there.length && !rest.includes('--overwrite')) throw new Error(`these files exist and are different. Look at them and ask the user before using --overwrite:\n${there.map(([, f]) => '  ' + f).join('\n')}`);
	for (const [k, f] of files) { ensure(path.dirname(path.join(ROOT, f))); fs.writeFileSync(path.join(ROOT, f), b.files[k]); console.log('wrote ' + f); }
}

try {
	if (command === 'inspect' && target) inspect(target, rest[0]);
	else if (command === 'propose' && target) propose(target);
	else if (command === 'trial' && target) await trial(target);
	else if (command === 'install' && target) install(target);
	else usage();
} catch (e) { console.error('Error: ' + e.message); if (process.env.DEBUG) console.error(e.stack); process.exitCode = 1; }
