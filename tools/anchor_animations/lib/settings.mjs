import path from 'node:path';
import { ROOT, loadGun } from './guns.mjs';
import { loadGuns, getGun } from '../../guns/load.mjs';
import { readJson } from './json.mjs';
import { readAnchors } from './anchors.mjs';
import { Stage, ThirdStage } from './stage.mjs';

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
	const own = { class: def.class, ...def.animations };
	return { ...merge(merge(all.defaults, all.classes[def.class]), own), gun };
}
// Turns a third-person pose around the middle of the body, muzzle to the left. The waist turns right by as much
// (see `body` in poses.mjs), so the gun still points the same way but the left shoulder comes forward.
function turnPose([yaw, pitch, roll, x, y, z], degrees) {
	const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
	return [yaw + degrees, pitch, roll, x * c + z * s, y, z * c - x * s];
}
// person: 'first' or 'third'
export function openStage(gun, person = 'first', options) {
	const { third, ...settings } = settingsOf(gun), model = loadGun(gun, options), anchors = readAnchors(gun);
	if (person === 'first') return new Stage(model, anchors, settings);
	const own = merge(settings, third);
	// Reloads stand like `hold`, because they start and end there.
	own.poses = Object.fromEntries(Object.entries(own.poses).map(([name, pose]) => [name, turnPose(pose, own.stance[name] ?? own.stance.hold)]));
	return new ThirdStage(model, anchors, own);
}
