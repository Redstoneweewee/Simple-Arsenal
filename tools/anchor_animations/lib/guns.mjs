// Which files belong to which gun.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Model } from './rig.mjs';
import { readPng } from './png.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const RP = path.join(ROOT, 'packs/RP');
export const GUNS = ['ak47', 'akm', 'm4a1', 'ar15', 'hk417', 'mk13', 'awm', 'p90', 'ump45', 'desert_eagle', 'remington870'];
// Glass, dots and iron sight highlights are separate models in the game.
const SCOPES = {
	akm: ['akm_iron_sight', 'iron_sight'], m4a1: ['m4a1_iron_sight', 'iron_sight'], hk417: ['acog', 'acog'],
	mk13: ['sniper_scope', 'sniper_scope'], awm: ['sniper_scope', 'sniper_scope']
};

export const gunDir = gun => path.join(RP, 'models/entity/firearm', gun);
export const geometryFile = gun => path.join(gunDir(gun), `geometry.weeweejuice.${gun}.json`);
export const blockbenchFile = gun => path.join(gunDir(gun), `geometry.weeweejuice.${gun}.bbmodel`);
const ARMS = path.join(RP, 'models/entity/geometry.weeweejuice.arms.json');

export function loadGun(gun, { textures = false } = {}) {
	const scope = SCOPES[gun] || ['red_dot_scope', 'red_dot_scope'];
	const model = new Model([geometryFile(gun), ARMS, path.join(RP, `models/entity/scopes/geometry.weeweejuice.${scope[0]}.json`)]);
	if (textures) {
		const tex = n => readPng(path.join(RP, 'textures/entity', n + '.png'));
		model.parts[0].texture = tex(gun + '_texture');
		model.parts[1].texture = null; // the player's skin
		model.parts[2].texture = tex(scope[1]);
	}
	return model;
}

export const listJson = dir => fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => path.join(dir, f));
