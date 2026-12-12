import path from 'node:path';
import { ROOT, loadGun } from './guns.mjs';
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
export const GUN_LIST = Object.keys(all.guns);
export function settingsOf(gun) {
	const own = all.guns[gun];
	if (!own) throw new Error(`${gun} has no entry under "guns" in settings.json`);
	if (!all.classes[own.class]) throw new Error(`${gun}: settings.json has no class "${own.class}"`);
	return { ...merge(merge(all.defaults, all.classes[own.class]), own), gun };
}
// person: 'first' or 'third'
export function openStage(gun, person = 'first', options) {
	const { third, ...settings } = settingsOf(gun), model = loadGun(gun, options), anchors = readAnchors(gun);
	return person === 'first' ? new Stage(model, anchors, settings) : new ThirdStage(model, anchors, merge(settings, third));
}
