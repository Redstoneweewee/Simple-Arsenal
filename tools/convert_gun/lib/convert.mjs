// Builds a Simple Arsenal gun out of a source model and a recipe. Works in memory; convert.mjs writes the files.
//
// "Gun space" is what you see in Blockbench inside the group `firearm`: the muzzle points to -z, x = 6 is the middle of the gun,
// the right side is +x. The pack's sights are fixed in that space (their reticles are separate models), so the scope stays where
// it is in the gun it is copied from, and the converted gun is moved under it.
import fs from 'node:fs';
import path from 'node:path';
import { RP, blockbenchFile, geometryFile } from '../../anchor_animations/lib/guns.mjs';
import { readAnchors } from '../../anchor_animations/lib/anchors.mjs';
import { readJson } from '../../anchor_animations/lib/json.mjs';
import { readPng } from '../../anchor_animations/lib/png.mjs';
import { apply, chain, flip, invertRigid, mul, rotationOnly, translation } from '../../anchor_animations/lib/math.mjs';
import { heldScale, groundModel, BODY_SCALE } from '../../guns/size.mjs';
import { loadSource, corners, placement, matches, boxOf, bbRotation, outline, packTexture } from './source.mjs';
import { element, group, locator, exportGeometry, idOf, round, encodePng } from './project.mjs';

// Which gun each of the pack's sights is copied from.
export const SCOPE_FROM = { acog: ['hk417', 'acog_scope'], sniper_scope: ['awm', 'sniper_scope'], red_dot_1: ['ak47', 'red_dot_scope'], red_dot_2: ['remington870', 'round_red_dot_scope'] };
export const TEMPLATE = { ar: 'hk417', ak: 'akm', smg: 'ump45', bolt: 'mk13', p90: 'p90', pistol: 'desert_eagle', shotgun: 'remington870' };
// The left arm is a box that comes up from the lower left, so its palm has to be this far below the handguard, or the arm swallows the gun.
// Measured on the pack's guns. The P90 and pistols are held by a grip: there the point is the palm itself.
const PALM_BELOW = 1.7, HELD_BY_GRIP = ['p90', 'pistol'];
const IRON = ['rear_sight', 'front_sight'];
// Bones of the arms and the moving parts, which the animations use by name. Everything else in the template is thrown away.
const KEEP = ['leftArm_and_magazine', 'magazine_leftArm', 'magazine', 'rightArm_and_charge', 'charge_rightArm', 'charge', 'charging_handle', 'other_firearm_parts'];
// All bones inside the gun that an animation of the pack moves by name.
const MOVING = ['magazine', 'charging_handle', 'slide', 'hammer', 'loading_port', 'bolt', 'ejector'];
const FIREARM = { pivot: [6, 15, 1], rotation: [-90, 0, 0] };
export const FROM_GUN = chain(translation(FIREARM.pivot), bbRotation(FIREARM.rotation), translation(mul(FIREARM.pivot, -1)));
export const TO_GUN = invertRigid(FROM_GUN);
export const inGun = cubes => cubes.map(c => { const o = { ...c, matrix: chain(TO_GUN, c.matrix) }; return Object.assign(o, boxOf([o])); });

const find = (nodes, name) => { for (const n of nodes) if (typeof n !== 'string') { const hit = n.name === name ? n : find(n.children, name); if (hit) return hit; } };
const project = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const safe = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'main';

export function readRecipe(file) {
	const r = readJson(file), fail = m => { throw new Error(`${path.basename(file)}: ${m}`); };
	const known = ['id', 'name', 'source', 'realLength', 'class', 'template', 'turn', 'scope', 'drop', 'parts', 'points', 'pivots', 'noIronSight', 'rearSightOn', 'ironEye', 'questions', 'definition'];
	for (const k of Object.keys(r)) if (!known.includes(k)) fail(`unknown key "${k}" (known: ${known.join(', ')})`);
	if (!/^[a-z0-9_]+$/.test(r.id || '')) fail('"id" has to be lowercase letters, digits and underscores');
	if (!(r.realLength > 0)) fail('"realLength" (mm, stock out) is missing');
	if (!TEMPLATE[r.class]) fail(`"class" has to be one of ${Object.keys(TEMPLATE).join(', ')}`);
	if (r.scope !== 'none' && !SCOPE_FROM[r.scope]) fail(`"scope" has to be one of ${Object.keys(SCOPE_FROM).join(', ')}, none`);
	const irons = IRON.filter(p => r.parts?.[p]);
	if (r.noIronSight ? irons.length : irons.length < 2) fail('every gun needs its own iron sights: give the parts "rear_sight" and "front_sight" and the points "iron_rear" and "iron_front". Only if the model has none, and the user knows, write the reason in "noIronSight"');
	if (r.noIronSight && r.scope === 'none') fail('a gun without iron sights needs a scope');
	return { ...r, template: r.template || TEMPLATE[r.class], turn: r.turn || 0, points: r.points || {}, pivots: r.pivots || {}, file };
}

// Which part every cube of the source belongs to: { name: [cubes] }. The first part that matches gets the cube, "drop" comes first, the rest is "body".
export function sortCubes(source, recipe) {
	const out = Object.fromEntries(['drop', ...Object.keys(recipe.parts), 'body'].map(k => [k, []])), hits = {};
	for (const c of source.cubes) {
		const wanted = [...(recipe.drop ? [['drop', recipe.drop]] : []), ...Object.entries(recipe.parts)].filter(([, s]) => matches(c, s)).map(([n]) => n);
		for (const n of wanted) hits[n] = (hits[n] || 0) + 1;
		out[wanted[0] || 'body'].push(c);
	}
	for (const n of [...(recipe.drop ? ['drop'] : []), ...Object.keys(recipe.parts)]) if (!out[n].length) throw new Error(`${n}: ${hits[n] ? 'all its cubes were already taken by a part above it' : 'the selector matches no cube'}`);
	if (!out.body.length) throw new Error('nothing is left for the body of the gun');
	return out;
}

// The rectangles of a texture that these faces use, joined where they touch, so that only those have to be copied.
function usedRects(faces) {
	let rects = faces.map(uvs => { const u = uvs.map(p => p[0]), v = uvs.map(p => p[1]); return [Math.floor(Math.min(...u) + 1e-3), Math.floor(Math.min(...v) + 1e-3), Math.ceil(Math.max(...u) - 1e-3), Math.ceil(Math.max(...v) - 1e-3)]; }).map(([a, b, c, d]) => [a, b, Math.max(c, a + 1), Math.max(d, b + 1)]);
	for (let again = true; again;) {
		again = false;
		const out = [];
		for (const r of rects) {
			const hit = out.find(o => r[0] <= o[2] && o[0] <= r[2] && r[1] <= o[3] && o[1] <= r[3]);
			if (hit) { hit[0] = Math.min(hit[0], r[0]); hit[1] = Math.min(hit[1], r[1]); hit[2] = Math.max(hit[2], r[2]); hit[3] = Math.max(hit[3], r[3]); again = true; } else out.push([...r]);
		}
		rects = out;
	}
	return rects;
}

// One of the pack's sights: its groups and elements as they are in its gun, where it is, and the anchors that go with it.
function packScope(name, scratch) {
	const [gun, bone] = SCOPE_FROM[name], raw = project(blockbenchFile(gun)), byId = new Map(raw.elements.map(e => [e.uuid, e]));
	const tree = structuredClone(find(outline(raw), bone)), image = readPng(path.join(RP, `textures/entity/${gun}_texture.png`));
	const k = image.width / raw.resolution.width, elements = [];
	const walk = n => { n.children = n.children.filter(c => typeof c !== 'string' || !['locator', 'null_object'].includes(byId.get(c)?.type)); for (const c of n.children) typeof c === 'string' ? elements.push(structuredClone(byId.get(c))) : walk(c); };
	walk(tree);
	const meshes = Object.fromEntries(readJson(geometryFile(gun))['minecraft:geometry'][0].bones.filter(b => b.poly_mesh && find([tree], b.name)).map(b => [b.name, structuredClone(b.poly_mesh)]));
	const cubes = inGun(loadSource(blockbenchFile(gun), scratch).cubes.filter(c => c.groups.includes(bone)));
	const anchors = readAnchors(gun);
	return { gun, bone, tree, elements, meshes, image, k, box: boxOf(cubes.filter(c => !/^dot|scope_ads_ring/.test(c.groups.at(-1)))), sight: flip(anchors.sight.position), camera: anchors.ads_camera && flip(anchors.ads_camera.position) };
}
// Moves the texture of a sight into the gun's texture. Returns the pieces for packTexture and a function that remaps every UV afterwards.
function scopeTexture(scope) {
	const { k, image } = scope, W = image.width, H = image.height;
	const quads = [];
	for (const e of scope.elements) for (const f of Object.values(e.faces)) if (f.texture !== null) quads.push(e.type === 'mesh' ? Object.values(f.uv).map(p => p.map(v => v * k)) : [[f.uv[0] * k, f.uv[1] * k], [f.uv[2] * k, f.uv[3] * k]]);
	const rects = usedRects(quads);
	return { pieces: rects.map(([a, b, c, d]) => ({ image, rect: [a, b, Math.min(c, W) - a, Math.min(d, H) - b] })), remap(offsets, size) {
		const move = points => { // all corners of a face lie in one rectangle
			const mid = [0, 1].map(i => points.reduce((s, p) => s + p[i], 0) / points.length);
			const i = rects.findIndex(r => mid[0] >= r[0] - 1e-3 && mid[0] <= r[2] + 1e-3 && mid[1] >= r[1] - 1e-3 && mid[1] <= r[3] + 1e-3);
			return points.map(p => [round(p[0] + offsets[i][0]), round(p[1] + offsets[i][1])]);
		};
		for (const e of scope.elements) for (const f of Object.values(e.faces)) {
			if (f.texture === null) continue;
			f.texture = 0;
			if (e.type === 'mesh') { const keys = Object.keys(f.uv), to = move(keys.map(n => f.uv[n].map(v => v * k))); keys.forEach((n, i) => { f.uv[n] = to[i]; }); }
			else f.uv = move([[f.uv[0] * k, f.uv[1] * k], [f.uv[2] * k, f.uv[3] * k]]).flat();
		}
		for (const m of Object.values(scope.meshes)) { // 0 to 1, counted from the bottom
			if (!m.normalized_uvs) throw new Error('the lens of the scope has texture coordinates in pixels, which this script does not know yet');
			m.uvs = move(m.uvs.map(([u, v]) => [u * W, (1 - v) * H])).map(([u, v]) => [round(u / size), round(1 - v / size)]);
		}
	} };
}

const textureEntry = (id, seed, canvas, png, up) => ({
	path: '', name: `${id}_texture.png`, folder: '', namespace: '', id: '0', group: '', width: canvas.width, height: canvas.height, uv_width: canvas.width, uv_height: canvas.height,
	particle: false, use_as_default: false, layers_enabled: false, sync_to_project: '', render_mode: 'default', render_sides: 'auto', pbr_channel: 'color', frame_time: 1, frame_order_type: 'loop', frame_order: '',
	frame_interpolate: false, visible: true, internal: true, saved: true, uuid: idOf(seed + '/texture'), relative_path: `${up}textures/entity/${id}_texture.png`, source: 'data:image/png;base64,' + png.toString('base64')
});

// How far a gun has to be tilted (as the geometry file counts it, about x) to lie on the ground on its two lowest points, the way the pack's dropped guns do.
export function restTilt(cubes) {
	const points = cubes.flatMap(corners).map(p => [p[2], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), hull = [];
	for (const p of points) { while (hull.length > 1) { const [a, b] = hull.slice(-2); if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; hull.pop(); } hull.push(p); }
	const volume = c => c.to.reduce((v, t, i) => v * Math.max(0.01, t - c.from[i]), 1), middle = cubes.reduce((s, c) => s + c.mid[2] * volume(c), 0) / cubes.reduce((s, c) => s + volume(c), 0);
	const tilt = i => -Math.atan2(hull[i][1] - hull[i - 1][1], hull[i][0] - hull[i - 1][0]) * 180 / Math.PI, long = i => hull[i][0] - hull[i - 1][0] > (hull.at(-1)[0] - hull[0][0]) * 0.12;
	const i = Math.max(1, hull.findIndex(p => p[0] >= middle));
	if (long(i)) return tilt(i);
	// It would balance on something short, like the bottom of the magazine, and tips over to the nearest side that carries it.
	const sides = [-1, 1].map(d => { let j = i + d; while (j > 0 && j < hull.length && !long(j)) j += d; return j; }).filter(j => j > 0 && j < hull.length);
	return sides.length ? sides.map(tilt).sort((x, y) => Math.abs(x - tilt(i)) - Math.abs(y - tilt(i)))[0] : tilt(i);
}

// dress: changes the scope before it is put on the gun, for new scope models (tools/remodel_guns/scopes.mjs).
export function convert(source, recipe, scratch, { ironOnly = false, dress = s => s } = {}) {
	const { id, template, points: P } = recipe, seed = 'convert_gun/' + id, warnings = [], warn = m => warnings.push(m);
	if (source.meshes.length) throw new Error(`the source has meshes (${source.meshes.slice(0, 5).map(m => m.name).join(', ')}). Only cube models are supported: replace them with cubes in Blockbench first`);
	const sorted = sortCubes(source, recipe), kept = Object.entries(sorted).filter(([n]) => n !== 'drop').flatMap(([, c]) => c);
	const templateAnchors = readAnchors(template), scope = recipe.scope === 'none' ? null : dress(packScope(recipe.scope, scratch), recipe.scope);
	const needed = ['muzzle', 'eject', 'rail', ...(recipe.noIronSight ? [] : ['iron_rear', 'iron_front']), ...Object.keys(templateAnchors).filter(a => !['sight', 'ads_camera'].includes(a))];
	for (const n of needed) if (!Array.isArray(P[n]) || P[n].length !== 3) throw new Error(`the point "${n}" is missing (a gun with template ${template} needs ${needed.join(', ')})`);
	for (const n of Object.keys(P)) if (!needed.includes(n)) throw new Error(`unknown point "${n}" (a gun with template ${template} has ${needed.join(', ')})`);

	// ---- Size and place ----
	// Drawn as long as makes the game show it at its real length with the template's scale. So the scope, which is in the same model, gets the size it has there.
	const turned = placement({ turn: recipe.turn }), box = boxOf(kept.map(turned.cube)), length = box.hi[2] - box.lo[2];
	const tScale = heldScale(template), wanted = recipe.realLength * BODY_SCALE / (tScale * 1000 / 16 * 0.9375), scale = wanted / length;
	const t = Object.fromEntries(Object.entries(P).map(([n, p]) => [n, turned.point(p)])), hand = flip(templateAnchors.grip_right.position);
	if (t.muzzle[2] > t.grip_right[2]) throw new Error('the muzzle is behind the grip: set "turn" (0, 90, 180 or 270) so that the muzzle points to -z');
	if (length < Math.max(box.hi[0] - box.lo[0], box.hi[1] - box.lo[1])) throw new Error('the gun is not longest along z: set "turn"');
	const seat = scope ? scope.box.lo[1] : 20;
	const place = placement({ turn: recipe.turn, scale, to: [6 - t.muzzle[0] * scale, seat - t.rail[1] * scale, hand[2] - t.grip_right[2] * scale] });
	const at = Object.fromEntries(Object.entries(P).map(([n, p]) => [n, place.point(p)]));
	const parts = Object.fromEntries(Object.entries(sorted).filter(([n]) => n !== 'drop').map(([n, c]) => [n, c.map(place.cube)])), all = Object.values(parts).flat();

	// ---- Texture ----
	const used = [...new Set(kept.flatMap(c => Object.values(c.faces).map(f => f.texture)))].sort((a, b) => a - b), withScope = scope && !ironOnly, st = withScope ? scopeTexture(scope) : null;
	const { canvas, offsets } = packTexture([...used.map(i => ({ image: source.textures[i], rect: [0, 0, source.textures[i].width, source.textures[i].height] })), ...(st ? st.pieces : [])]);
	for (const c of all) c.faces = Object.fromEntries(Object.entries(c.faces).map(([s, f]) => { const [x, y] = offsets[used.indexOf(f.texture)]; return [s, { ...f, texture: 0, uv: [f.uv[0] + x, f.uv[1] + y, f.uv[2] + x, f.uv[3] + y] }]; }));
	st?.remap(offsets.slice(used.length), canvas.width);
	const png = encodePng(canvas);

	// ---- Skeleton: the template's arms and moving bones, filled with this gun ----
	const raw = project(blockbenchFile(template)), roots = structuredClone(outline(raw)), byId = new Map(raw.elements.map(e => [e.uuid, e])), elements = [];
	const special = Object.keys(parts).filter(n => !IRON.includes(n) && n !== 'body');
	const strip = (node, inside) => {
		node.children = node.children.filter(c => typeof c === 'string' ? byId.get(c)?.export === false : strip(c, inside || node.name === 'firearm' || node.name === 'leftItem'));
		if (special.includes(node.name)) node.children = [];
		for (const c of node.children) if (typeof c === 'string') elements.push(structuredClone(byId.get(c)));
		return !inside || KEEP.includes(node.name) || special.includes(node.name) || node.children.some(c => typeof c !== 'string');
	};
	roots.forEach(r => strip(r, false));
	const firearm = find(roots, 'firearm'), others = find(roots, 'other_firearm_parts'), hold = find(roots, 'rightItem');
	if (!firearm || !others || !hold || JSON.stringify([firearm.origin, firearm.rotation]) !== JSON.stringify([FIREARM.pivot, FIREARM.rotation])) throw new Error(`${template} doesn't have the usual skeleton; choose another template`);
	// How the bones above and including `name` turn what is in them, inside the gun. Some guns have moving bones in a bone that is turned by 180 degrees.
	const turnOf = (name, itself) => { const path = (nodes, to) => { for (const n of nodes) if (typeof n !== 'string') { const here = [...to, n]; if (n.name === name) return here; const hit = path(n.children, here); if (hit) return hit; } }, chainOf = path(firearm.children, []) || []; return (itself ? chainOf : chainOf.slice(0, -1)).filter(n => n.rotation?.some(v => v)).map(n => chain(translation(n.origin), bbRotation(n.rotation), translation(mul(n.origin, -1)))).reduce((a, b) => a ? chain(a, b) : b, null); };
	const into = (m, c) => { if (!m) return c; const back = invertRigid(m), pivot = apply(back, apply(c.matrix, c.pivot)), size = c.from.map((v, i) => [v - c.pivot[i], c.to[i] - c.pivot[i]]), t = rotationOnly(chain(back, c.matrix)); return { ...c, pivot, from: size.map((q, i) => pivot[i] + q[0]), to: size.map((q, i) => pivot[i] + q[1]), matrix: chain(translation(pivot), t, translation(mul(pivot, -1))) }; };
	const fill = (node, cubes, color) => { const m = turnOf(node.name, true); cubes.forEach(c => { const e = element(seed, into(m, c), safe(c.name), color); elements.push(e); node.children.push(e.uuid); }); return node; };
	const missing = MOVING.filter(n => find(outline(raw), n) && !parts[n]);
	if (missing.length) warn(`the animations move ${missing.join(' and ')} on ${template}, but the recipe has no such part: nothing will move there`);
	const middle = n => { const b = boxOf(parts[n]).mid; return n === 'charging_handle' && recipe.class === 'bolt' ? [6, at.muzzle[1], b[2]] : b; }; // a bolt handle turns around the bore
	if (parts.hammer && !recipe.pivots.hammer) warn('the hammer turns around its middle; give its pin in "pivots"');
	special.forEach((n, i) => {
		let node = find(roots, n);
		if (!node) others.children.push(node = group(seed, n, [0, 0, 0]));
		delete node.rotation;
		const above = turnOf(n), origin = recipe.pivots[n] ? place.point(recipe.pivots[n]) : middle(n);
		node.origin = (above ? apply(invertRigid(above), origin) : origin).map(v => round(v));
		fill(node, parts[n], 1 + i);
	});
	const bodies = new Map();
	for (const c of parts.body) { const n = 'gun_' + safe(c.groups[0] || 'main'); bodies.set(n, [...(bodies.get(n) || []), c]); }
	for (let [n, cubes] of bodies) { while (find(roots, n) || (withScope && find([scope.tree], n))) n += '_2'; others.children.push(fill(group(seed, n, boxOf(cubes).mid), cubes, 0)); }
	if (!recipe.noIronSight) {
		const iron = group(seed, 'iron_sight', at.iron_rear);
		for (const n of IRON) iron.children.push(fill(group(seed, n, at[n === 'rear_sight' ? 'iron_rear' : 'iron_front']), parts[n], 7));
		others.children.push(iron);
		if (recipe.rearSightOn) { // a pistol: the rear sight sits on the slide and moves with it
			const on = find(roots, recipe.rearSightOn); if (!on || turnOf(on.name, true)) throw new Error(`"rearSightOn": there is no usable bone ${recipe.rearSightOn}`);
			on.children.push(iron.children.shift());
		}
	}
	if (withScope) { others.children.push(scope.tree); elements.push(...scope.elements); }

	// ---- Locators ----
	const put = (bone, name, position, rotation) => { const m = turnOf(bone, true), l = locator(seed, name, m ? apply(invertRigid(m), position) : position, rotation); elements.push(l); find(roots, bone).children.push(l.uuid); };
	// The bone the template has an anchor in, or the closest one above it that is still there.
	const holder = name => { const path = (nodes, to) => { for (const n of nodes) if (typeof n !== 'string') { if (n.name === name) return [...to, n.name]; const hit = path(n.children, [...to, n.name]); if (hit) return hit; } }; return path(outline(raw), []).reverse().find(n => KEEP.includes(n) || special.includes(n) || n === 'firearm'); };
	const fromBelow = !HELD_BY_GRIP.includes(recipe.class);
	const old = Object.fromEntries(raw.elements.filter(e => e.type === 'locator').map(e => [e.name, e.rotation]));
	put('rightItem', id + '_muzzle', apply(FROM_GUN, at.muzzle), old[template + '_muzzle']);
	put('rightItem', id + '_shell_eject', apply(FROM_GUN, at.eject), old[template + '_shell_eject']);
	for (const [n, a] of Object.entries(templateAnchors)) if (at[n]) put(holder(a.bone), 'anchor_' + n, n === 'grip_left' && fromBelow ? [at[n][0], at[n][1] - PALM_BELOW, at[n][2]] : at[n], [-a.rotation[0], -a.rotation[1], a.rotation[2]].map(v => v || 0));
	const iron = recipe.noIronSight ? null : { sight: at.iron_rear, camera: [at.iron_rear[0], at.iron_rear[1], recipe.ironEye ? at.iron_rear[2] + recipe.ironEye : Math.min(2.1, Math.max(0.6, at.iron_rear[2] + 6.1))] };
	const aim = withScope ? scope : iron;
	put('firearm', 'anchor_sight', aim.sight);
	if (aim.camera) put('firearm', 'anchor_ads_camera', aim.camera);
	// Where to aim without the scope. Without the prefix "anchor_" the animation generator leaves them alone until there are attachments.
	if (iron) { put('iron_sight', 'iron_sight_aim', iron.sight); put('iron_sight', 'iron_sight_camera', iron.camera); }

	const head = { variable_placeholders: '', variable_placeholder_buttons: [], unhandled_root_fields: {}, resolution: { width: canvas.width, height: canvas.height } };
	const held = {
		meta: { format_version: '4.10', model_format: 'bedrock', box_uv: false }, name: 'geometry.weeweejuice.' + id, model_identifier: 'weeweejuice.' + id, visible_box: [5, 6, 1],
		...head, bedrock_animation_mode: 'attachable_first', timeline_setups: [], elements, outliner: roots, textures: [textureEntry(id, seed, canvas, png, '../../../../')], animation_variable_placeholders: ''
	};
	// Read it back: every cube has to be where it was meant to be, through all bones above it.
	const back = inGun(loadFrom(held, scratch).cubes.filter(c => !scope || !c.groups.includes(scope.bone)));
	if (back.length !== all.length) throw new Error(`${all.length} cubes went in, ${back.length} came out`);
	for (const c of back) if (!all.some(o => o.mid.every((v, i) => Math.abs(v - c.mid[i]) < 2e-3) && o.lo.every((v, i) => Math.abs(v - c.lo[i]) < 2e-3))) throw new Error(`the cube "${c.name}" ended up in the wrong place. This is a mistake in the script or the template`);
	const heldGeometry = exportGeometry(held, { extra: withScope ? Object.fromEntries(Object.entries(scope.meshes).map(([n, m]) => [n, { poly_mesh: m }])) : {} });

	// ---- The dropped gun: half as big, and where the template's dropped model is, so that the template's display settings fit ----
	const tg = readJson(groundModel(template))['minecraft:geometry'][0], th = new Map(readJson(geometryFile(template))['minecraft:geometry'][0].bones.map(b => [b.name, b])), shifts = [];
	for (const b of tg.bones) { const o = th.get(b.name); if (b.cubes?.length === o?.cubes?.length) b.cubes?.forEach((c, i) => { const h = o.cubes[i]; if (h.size.every((s, k) => Math.abs(s / 2 - c.size[k]) < 1e-3)) shifts.push(c.origin.map((v, k) => v - h.origin[k] / 2)); }); }
	if (shifts.length < 20) throw new Error(`can't find how the dropped model of ${template} was made; choose another template`);
	const median = i => shifts.map(s => s[i]).sort((a, b) => a - b)[shifts.length >> 1], shift = [-median(0), median(1), median(2)];
	const root = tg.bones.find(b => b.name === 'weapon_root'), pivot = flip(root.pivot), oldTilt = root.rotation?.[0] || 0, tilt = round(restTilt(all), 2);
	const lying = deg => chain(translation(pivot), bbRotation([-deg, 0, 0]), translation(mul(pivot, -1)));
	const down = boxOf(all.map(c => { const o = placement({ scale: 0.5, to: shift }).cube(c); return { ...o, matrix: chain(lying(tilt), o.matrix) }; })).lo[1] / Math.cos(tilt * Math.PI / 180);
	shift[1] -= down; // so that it lies on the ground
	const small = placement({ scale: 0.5, to: shift }), gseed = seed + '/ground', gElements = [];
	const gRoot = group(gseed, 'weapon_root', pivot, [], [-tilt, 0, 0]);
	// In the hand of a player the template's display settings turn the tilt back and put the gun into the hand; do the same for this tilt and height.
	const display = structuredClone(tg.item_display_transforms), hand3 = display.thirdperson_righthand;
	if (hand3) {
		const off = deg => { const p = apply(bbRotation([deg, 0, 0]), pivot); return [0, p[1] - pivot[1], p[2] - pivot[2]]; }, a = off(oldTilt), b = off(tilt);
		hand3.translation = hand3.translation.map((v, i) => round(v + hand3.scale[i] * (a[i] - b[i]) + (i === 1 ? hand3.scale[i] * down : 0), 3));
		hand3.rotation = [round(hand3.rotation[0] + tilt - oldTilt, 2), ...hand3.rotation.slice(1)];
	}
	const scopeCubes = withScope ? inGun(loadFrom(held, scratch).cubes.filter(c => c.groups.includes(scope.bone) && !/^dot|scope_ads_ring/.test(c.groups.at(-1)))) : [];
	for (const [n, cubes] of [...Object.entries(parts), ...(scopeCubes.length ? [['scope', scopeCubes]] : [])]) {
		const placed = cubes.map((c, i) => small.cube({ ...c, index: n + i })), g = group(gseed, n === 'body' ? 'gun_body' : n, boxOf(placed).mid);
		for (const c of placed) { const e = element(gseed, c, safe(c.name)); gElements.push(e); g.children.push(e.uuid); }
		gRoot.children.push(g);
	}
	const tgProject = project(groundModel(template).replace(/\.json$/, '.bbmodel'));
	const ground = {
		meta: { format_version: '4.10', model_format: 'bedrock_block', box_uv: false }, name: `geometry.weeweejuice.${id}_ground`, model_identifier: `weeweejuice.${id}_ground`, front_gui_light: false, visible_box: [4, 3.5, 1.25],
		...head, elements: gElements, outliner: [gRoot], textures: [textureEntry(id, gseed, canvas, png, '../../../../')], display: { ...tgProject.display, ...display }
	};
	const groundGeometry = exportGeometry({ ...ground, display: null }, { version: '1.21.20' });
	groundGeometry['minecraft:geometry'][0].item_display_transforms = display;

	// ---- Things a person should know ----
	const near = (p, cubes) => Math.min(...cubes.map(c => Math.hypot(...p.map((v, i) => Math.max(0, c.lo[i] - v, v - c.hi[i])))));
	for (const n of ['grip_right', 'grip_left', 'muzzle', 'eject', 'rail']) { const d = near(at[n], all); if (d > 0.6) warn(`the point ${n} is ${d.toFixed(2)} away from the gun`); }
	if (fromBelow) {
		const [x, y, z] = at.grip_left, lowest = Math.min(...[...parts.body, ...(parts.slide || [])].filter(c => c.lo[0] < x + 0.3 && c.hi[0] > x - 0.3 && c.lo[2] < z + 0.3 && c.hi[2] > z - 0.3).map(c => c.lo[1]));
		if (Math.abs(lowest - y) > 0.35) warn(`grip_left has to be on the underside of the handguard, but it is ${Math.abs(lowest - y).toFixed(2)} ${y > lowest ? 'above' : 'below'} it: the left hand would ${y > lowest ? 'sink into the gun' : 'not touch the gun'}`);
	}
	for (const [n, bone] of [['magazine', 'magazine'], ['charge', 'charging_handle']]) if (at[n] && parts[bone]) { const d = near(at[n], parts[bone]); if (d > 0.4) warn(`the point ${n} is ${d.toFixed(2)} away from the part ${bone}`); }
	let ironLine = null;
	if (iron) {
		const [a, b] = [at.iron_rear, at.iron_front], run = a[2] - b[2];
		if (run <= 0) throw new Error('iron_front has to be in front of iron_rear');
		ironLine = { tilt: Math.atan2(b[1] - a[1], run) * 180 / Math.PI, side: b[0] - a[0], offCentre: a[0] - 6 };
		if (Math.abs(ironLine.tilt) > 0.75) warn(`the iron sights are not level: the front post is ${ironLine.tilt.toFixed(2)} degrees ${ironLine.tilt > 0 ? 'above' : 'below'} the rear sight`);
		if (Math.abs(ironLine.side) > 0.05 || Math.abs(ironLine.offCentre) > 0.05) warn(`the iron sights are not in the middle of the gun (${ironLine.offCentre.toFixed(3)} at the rear, ${(ironLine.offCentre + ironLine.side).toFixed(3)} at the front)`);
	}
	if (scope) {
		const b = scope.box, hit = all.filter(c => c.hi[1] > seat + 0.12 && c.hi[2] > b.lo[2] && c.lo[2] < b.hi[2] && c.hi[0] > b.lo[0] && c.lo[0] < b.hi[0]);
		if (hit.length) warn(`${hit.length} cubes stand up to ${(Math.max(...hit.map(c => c.hi[1])) - seat).toFixed(2)} into the space of the scope: ${hit.slice(0, 6).map(c => `${c.index} "${c.name}"`).join(', ')}`);
		const under = Math.min(...[b.lo[2] + 1, b.hi[2] - 1].map(z => Math.max(...all.filter(c => c.lo[2] <= z && c.hi[2] >= z).map(c => c.hi[1]))));
		if (under < seat - 0.25) warn(`the scope hangs ${(seat - under).toFixed(2)} above the gun at one end`);
	}
	const size = boxOf(all), gBox = boxOf(gRoot.children.flatMap(g => g.children.map(u => gElements.find(e => e.uuid === u))).map(e => ({ from: e.from, to: e.to, matrix: chain(translation(e.origin), bbRotation(e.rotation), translation(mul(e.origin, -1))) })));
	if (Math.max(...gBox.hi.map((v, i) => v - gBox.lo[i])) > 30) throw new Error('the dropped model is longer than 30 pixels, which the game does not allow');
	return { id, held, heldGeometry, ground, groundGeometry, texture: canvas, png, sorted, at, scope, warnings, scale, templateScale: tScale, box: size, ironLine, seat, anchors: aim, place, shift, tilt };
}
// Reads a project from memory the way a source is read.
export function loadFrom(projectData, scratch) {
	const file = path.join(scratch, 'converted.bbmodel');
	fs.writeFileSync(file, JSON.stringify(projectData));
	return loadSource(file, scratch);
}
