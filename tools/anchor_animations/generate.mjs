// Builds all animations of the guns from their anchors.
//   node tools/anchor_animations/generate.mjs            all guns
//   node tools/anchor_animations/generate.mjs ak47 p90   only these
import { openStage, GUN_LIST } from './lib/settings.mjs';
import { clipsOf, shootArms } from './lib/build.mjs';
import { saveGun, hookUp, patchShoot, shortName } from './lib/write.mjs';

const chosen = process.argv.slice(2), unknown = chosen.filter(g => !GUN_LIST.includes(g));
if (unknown.length) { console.error(`Not in settings.json: ${unknown.join(', ')}. Known: ${GUN_LIST.join(', ')}`); process.exit(1); }
const names = {};
let failed = false;
for (const gun of GUN_LIST) {
	try {
		const stages = ['first', 'third'].map(p => openStage(gun, p)), animations = {};
		for (const stage of stages) for (const [clip, a] of Object.entries(clipsOf(stage))) animations[shortName(gun, clip, stage.person)] = a;
		names[gun] = Object.keys(clipsOf(stages[0], true));
		if (chosen.length && !chosen.includes(gun)) continue;
		let changed = saveGun(gun, animations);
		const shoot = shootArms(...stages);
		if (shoot) changed = patchShoot(shoot.name, shoot.bones) || changed;
		console.log(`${gun}: ${changed ? 'written' : 'no change'}`);
	} catch (e) { failed = true; console.error(`${gun}: ${e.message}`); }
}
if (failed) { console.error('Nothing was hooked up because of the errors above.'); process.exit(1); }
console.log(`names in player.entity.json and the controller: ${hookUp(names) ? 'updated' : 'no change'}`);
