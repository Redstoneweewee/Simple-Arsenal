// How big the guns are, held and dropped.
//
// The Minecraft player is the measure: `"realLength"` (mm) in packs/data/guns/<gun>.json says how long the gun is in reality, BODY_SCALE
// how much bigger than in reality things have to be to fit the player. Every gun gets the same factor, so they also fit each other.
// Nothing has to be changed in Blockbench: whatever size a model was drawn in, it is measured here and scaled to this.
// After a change: node tools/build_guns.mjs
import path from 'node:path';
import { RP, getGun } from './load.mjs';
import { readJson } from '../anchor_animations/lib/json.mjs';
import { Model } from '../anchor_animations/lib/rig.mjs';
import { chain, matMul, translation, fileRotation, flip, mul, apply, invertRigid } from '../anchor_animations/lib/math.mjs';

// The player is only 1.07 times as tall as a person (1.88 m to 1.75 m) but 1.95 times as wide: 16 pixels across the shoulders, drawn at
// 0.9375, are 94 cm where a person has 48. Arms and hands are as thick as that, and they are what a gun lies in, so the width counts.
export const BODY_SCALE = 1.95;
const MM_HELD = 1000 / 16 * 0.9375, MM_DROPPED = 1000 / 16;

// Smallest and largest corner of all boxes of the bones that `keep` accepts.
function bounds(model, keep, from) {
	const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], matrices = model.matrices({});
	for (const part of model.parts) for (const b of part.bones) if (b.cubes && keep(b.name)) for (const c of b.cubes) {
		let m = from ? matMul(from, matrices.get(b.name)) : matrices.get(b.name);
		if (c.rotation) { const p = flip(c.pivot || [0, 0, 0]); m = chain(m, translation(p), fileRotation(c.rotation), translation(mul(p, -1))); }
		for (let i = 0; i < 8; i++) apply(m, flip(c.origin.map((v, k) => v + (i >> k & 1) * c.size[k]))).forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
	}
	return { lo, hi };
}
const sizes = new Map(), target = gun => getGun(gun).realLength * BODY_SCALE;
// How much the held model (the bone rightItem) is scaled.
export function heldScale(gun) {
	if (!sizes.has(gun)) {
		const model = new Model([path.join(RP, 'models/entity/firearm', gun, `geometry.weeweejuice.${gun}.json`)]);
		const { lo, hi } = bounds(model, n => model.isUnder(n, 'firearm') && !/arm$/i.test(n), invertRigid(model.matrices({}).get('firearm')));
		sizes.set(gun, +(target(gun) / ((hi[2] - lo[2]) * MM_HELD)).toFixed(4));
	}
	return sizes.get(gun);
}
// The same for a dropped gun. It is the block model _ground, which can't be bigger than 30 pixels, so it is the display transform
// "ground" that makes it as big as the held gun. `bottom`: the lowest point of the model, see syncDroppedSize in build_guns.mjs.
export const groundModel = gun => path.join(RP, `models/blocks/ground/firearm/geometry.weeweejuice.${gun}_ground.json`);
export function droppedScale(gun) {
	const { lo, hi } = bounds(new Model([groundModel(gun)]), () => true);
	const length = Math.max(...hi.map((v, i) => v - lo[i])) * MM_DROPPED;
	return { scale: +(target(gun) / length).toFixed(3), bottom: lo[1] };
}
