import path from 'node:path';
import { ROOT, loadGun } from './guns.mjs';
import { loadGuns, getGun } from '../../guns/load.mjs';
import { readJson } from './json.mjs';
import { readAnchors } from './anchors.mjs';
import { Stage, ThirdStage } from './stage.mjs';
import { heldScale } from '../../guns/size.mjs';

const plain = v => v && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => {
	const out = { ...a };
	for (const [k, v] of Object.entries(b || {})) out[k] = plain(v) && plain(a?.[k]) ? merge(a[k], v) : v;
	return out;
};
const all = readJson(path.join(ROOT, 'tools/anchor_animations/settings.json'));
export const GUN_LIST = loadGuns().map(g => g.id);
export function settingsOf(gun) {
	const def = getGun(gun);
	if (!all.classes[def.class]) throw new Error(`${gun}: settings.json has no class "${def.class}"`);
	const own = { class: def.class, reloadAnimation: def.reloadAnimation, ...def.animations };
	return { ...merge(merge(all.defaults, all.classes[def.class]), own), gun };
}
// Turns a third-person pose around the middle of the body, muzzle to the left. The waist turns right by as much
// (see `body` in poses.mjs), so the gun still points the same way but the left shoulder comes forward.
function turnPose([yaw, pitch, roll, x, y, z], degrees) {
	const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
	return [yaw + degrees, pitch, roll, x * c + z * s, y, z * c - x * s];
}
// Turns the places in view space into units of the model, see stage.mjs. Angles stay, and so does everything that belongs to the gun
// itself: the way of its magazine, the travel of its bolt, spin_hand.
function inModelUnits(s, size) {
	const p = v => v && v.map(x => x / size), pose = v => [...v.slice(0, 3), ...p(v.slice(3))], all = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));
	return {
		...s, poses: all(s.poses, pose), shoulders: all(s.shoulders, p), reach: all(s.reach, v => v / size), belt: p(s.belt), drift: pose(s.drift),
		swing: { ...s.swing, hand: p(s.swing.hand), around: p(s.swing.around), back: pose(s.swing.back), pass: pose(s.swing.pass), step: pose(s.swing.step), left: s.swing.left.map(p) },
		draw: { ...s.draw, from: pose(s.draw.from), around: p(s.draw.around) }, peek: { ...s.peek, at: p(s.peek.at) }, fling: { ...s.fling, at: p(s.fling.at) }
	};
}
// person: 'first' or 'third'
export function openStage(gun, person = 'first', options) {
	const { third, ...settings } = settingsOf(gun), model = loadGun(gun, options), anchors = readAnchors(gun);
	const size = heldScale(gun);
	if (person === 'first') return new Stage(model, anchors, inModelUnits(settings, size), size);
	const own = merge(settings, third);
	// Reloads stand like `hold`, because they start and end there.
	own.poses = Object.fromEntries(Object.entries(own.poses).map(([name, pose]) => [name, turnPose(pose, own.stance[name] ?? own.stance.hold)]));
	return new ThirdStage(model, anchors, inModelUnits(own, size), size);
}
