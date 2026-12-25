// Adds first-guess anchors to a gun's .bbmodel. Anchors that are already there are left alone.
//   node tools/anchor_animations/add_anchors.mjs            all guns
//   node tools/anchor_animations/add_anchors.mjs ak47 p90   only these
//   ... --reset                                             also move existing anchors back to the first guess
import { GUNS } from './lib/guns.mjs';
import { openStage } from './lib/settings.mjs';
import { writeAnchors } from './lib/anchors.mjs';
import { apply, flip, invertRigid } from './lib/math.mjs';

// [bone, x, y, z] as you read it in Blockbench's "firearm" space with every part in its resting place.
// The right side of the gun is the more negative x here (as in the geometry JSON).
const F = 'firearm', M = 'magazine', C = 'charging_handle';
export const FIRST_GUESS = {
	ak47: { grip_right: [F, -6, 16.3, 0.3], grip_left: [F, -5.8, 16.25, -8.6], magazine: [M, -6, 13.6, -6.3], charge: [C, -7.6, 19.4, -3.4], sight: [F, -6, 21.12, -4.7] },
	akm: { grip_right: [F, -6, 16.3, 0.6], grip_left: [F, -5.8, 16.45, -9.4], magazine: [M, -6, 13.1, -6.3], charge: [C, -7.4, 19.0, -5.9], sight: [F, -6, 20.32, -5.5] },
	m4a1: { grip_right: [F, -6, 16.2, 0.7], grip_left: [F, -5.8, 16.45, -8.4], magazine: [M, -6, 13.7, -4.4], charge: [C, -6, 19.9, 0.8], sight: [F, -6, 20.84, -1.4] },
	ar15: { grip_right: [F, -6, 16.2, 0.0], grip_left: [F, -5.8, 16.65, -10.0], magazine: [M, -6, 14.0, -4.4], charge: [C, -6, 19.9, 0.5], sight: [F, -6, 21.12, -4.7] },
	hk417: { ads_camera: [F, -6, 21.12, 2.1], grip_right: [F, -6, 16.2, 0.3], grip_left: [F, -5.8, 16.6, -10.2], magazine: [M, -6, 14.4, -4.5], charge: [C, -6, 19.9, 1.3], sight: [F, -6, 21.12, -0.9] },
	mk13: { ads_camera: [F, -6, 21.12, 2.1], grip_right: [F, -6, 16.8, 0.7], grip_left: [F, -5.8, 16.6, -8.8], magazine: [M, -6, 16.6, -4.0], charge: ['bolt_handle', -7.6, 18.5, -2.2], sight: [F, -6, 21.12, -9.3] },
	awm: { ads_camera: [F, -6, 21.12, 2.1], grip_right: [F, -6, 16.8, 0.8], grip_left: [F, -5.8, 16.85, -10.2], magazine: [M, -6, 16.6, -4.4], charge: ['bolt', -7.4, 19.2, -2.4], sight: [F, -6, 21.12, -9.3] },
	p90: { grip_right: [F, -6, 16.0, -0.4], grip_left: [F, -5.8, 15.05, -4.4], magazine: [M, -4.43, 20.2, 1.2], charge: [C, -2.95, 17.75, -4.6], sight: [F, -6, 21.12, -4.7], smack: [F, -3.95, 20.56, 1.2] },
	ump45: { grip_right: [F, -6, 15.9, 1.3], grip_left: [F, -5.8, 16.15, -7.4], magazine: [M, -6, 11.4, -4.8], sight: [F, -6, 21.12, -4.7] },
	desert_eagle: { grip_right: [F, -6.1, 16.8, 0.3], grip_left: [F, -5.2, 16.4, -0.6], magazine: [M, -6, 15.1, -0.4], charge: [C, -6, 20.0, 0.2], sight: [F, -6, 21.12, -4.7] },
	remington870: { grip_right: [F, -6, 16.8, 1.6], grip_left: ['slide', -5.8, 16.75, -11.8], magazine: [M, -6, 18.4, -7.2], sight: [F, -6, 21.12, -4.7], shell_port: [F, -6, 18.2, -4.6] }
};

const args = process.argv.slice(2), reset = args.includes('--reset');
const chosen = args.filter(a => !a.startsWith('--'));
for (const gun of chosen.length ? chosen : GUNS) {
	const stage = openStage(gun), { rest } = stage, anchors = {};
	const guesses = FIRST_GUESS[gun] || {};
	for (const [name, [bone, x, y, z]] of Object.entries(guesses)) {
		// Blockbench stores a locator in its bone's own, unrotated space.
		const world = apply(rest.get('firearm'), flip([x, y, z]));
		const local = flip(apply(invertRigid(rest.get(bone)), world)).map(v => +v.toFixed(4));
		anchors[name] = { bone, position: local };
	}
	if (!anchors.ads_camera) {
		// Eye relief is in view units. Use the actual sight unless resetting it too.
		const sight = stage.has('sight') && !(reset && anchors.sight)
			? flip(stage.anchorInGun('sight')) : anchors.sight?.position;
		if (!sight) { console.log(`${gun}: add anchor_sight in Blockbench first`); continue; }
		const [x, y, z] = sight;
		anchors.ads_camera = { bone: F, position: [x, y, z + stage.settings.eye_relief / stage.size] };
	}
	const written = writeAnchors(gun, anchors, reset);
	console.log(`${gun}: ${written.length ? 'wrote ' + written.join(', ') : 'all anchors already there'}`);
}
