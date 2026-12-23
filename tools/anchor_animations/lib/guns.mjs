// Which files belong to which gun (derived from packs/data/guns/*.json).
import path from 'node:path';
import fs from 'node:fs';
import { ROOT, RP, SCOPES, loadGuns, getGun } from '../../guns/load.mjs';
import { Model } from './rig.mjs';
import { readPng } from './png.mjs';

export { ROOT, RP };
export const GUNS = loadGuns().map(g => g.id);

export const gunDir = gun => path.join(RP, 'models/entity/firearm', gun);
export const geometryFile = gun => path.join(gunDir(gun), `geometry.weeweejuice.${gun}.json`);
export const blockbenchFile = gun => path.join(gunDir(gun), `geometry.weeweejuice.${gun}.bbmodel`);
const ARMS = path.join(RP, 'models/entity/geometry.weeweejuice.arms.json');

export function loadGun(gun, { textures = false } = {}) {
	const def = getGun(gun);
	const scope = SCOPES[def.scope];
	const files = [geometryFile(gun), ARMS];
	if (scope?.model) files.push(path.join(RP, `models/entity/scopes/geometry.weeweejuice.${scope.model}.json`));
	const model = new Model(files);
	// The game supplies the head. Include its neck pivot for playback and sight checks.
	if (!model.bones.has('head')) model.bones.set('head', { name: 'head', parent: 'body', pivot: [0, 24, 0], rotation: [0, 0, 0] });
	if (textures) {
		const tex = p => readPng(path.join(RP, p + '.png'));
		model.parts[0].texture = tex(def.textures.entity);
		model.parts[1].texture = null; // the player's skin
		if (scope?.texture && model.parts[2]) model.parts[2].texture = tex(`textures/entity/${scope.texture}`);
	}
	return model;
}

export const listJson = dir => fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => path.join(dir, f));
