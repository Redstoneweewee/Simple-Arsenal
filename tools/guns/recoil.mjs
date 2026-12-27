// How a gun moves when it fires, the same rules for every gun. The recoil of the gun (recoil.amountPerShot in packs/data/guns/<gun>.json) decides how
// strongly, the type of the gun (recoilMotion in load.mjs) how: a pistol turns up in the hand, a sniper rifle is pushed back into the shoulder.
// "motion" inside "recoil" of a gun changes single values for that gun.
//
//   back        how far it is pushed back, in pixels of the model, for a gun with a recoil of 10
//   rise        how far the muzzle goes up, in degrees, for a gun with a recoil of 10
//   backAimed   part of back that is left while aiming. The eye is so close to a sniper scope that it would go through it
//   backClimb, riseClimb   how much more it gets while shots add up: 1 is twice as much after 100 more recoil
//   backTime, riseTime     seconds until it is back in place. Most of the way is done after a quarter of it
//   pivot       what the muzzle rises around: the shoulder, or the wrist
const DEFAULTS = { backAimed: 1, backClimb: 1.2, riseClimb: 1.5, backTime: 0.8, riseTime: 1.5, pivot: 'shoulder' };
const THIRD_PERSON = 0.6; // part of back, so that the arm stays in the shoulder
const n = value => +value.toFixed(4);

// The bones of the shot clips of a gun (from loadGuns) that carry its recoil.
export function recoilBones(gun) {
	const m = { ...DEFAULTS, ...gun.recoil.motion }, amount = gun.recoil.amountPerShot;
	for (const key of Object.keys(m)) if (!(key in DEFAULTS) && !['back', 'rise'].includes(key)) throw new Error(`${gun.id}: unknown recoil motion "${key}"`);
	const strength = Math.sqrt(amount / 10); // the strongest gun has 25 times the recoil of the weakest one
	const aimed = part => `(v.shot_aimed ? ${n(gun.scopeStats.recoilMultiplier * part)} : 1)`;
	const climb = by => `(1 + ${n(by / 100)}*math.max(0, v.recoil - ${amount}))`; // v.recoil has this shot in it
	const fade = time => `math.pow(math.max(0, 1 - q.anim_time/${time}), 4)`;
	const back = `${n(m.back * strength)}*${aimed(m.backAimed)}*${climb(m.backClimb)}*${fade(m.backTime)}`;
	const rise = `${n(m.rise * strength)}*${aimed(1)}*${climb(m.riseClimb)}*${fade(m.riseTime)}`;
	const wrist = m.pivot === 'wrist';
	const kick = (...value) => ({ '0.0': [0, 0, 0], '0.02': value }); // auto fire continues from the second one when the trigger is let go
	return {
		recoil_pivot: {
			rotation: kick(wrist ? 0 : `-${rise}`, 0, 0),
			position: kick(0, `v.is_first_person ? ${back} : 0`, `v.is_first_person ? 0 : ${THIRD_PERSON}*${back}`),
		},
		// The pivot of this bone lies in front of the hand. The hand stays where it is while the gun turns in it.
		firearm: { rotation: kick(wrist ? `-${rise}` : 0, 0, 0), position: kick(0, wrist ? `-0.09*${rise}` : 0, wrist ? `0.045*${rise}` : 0) },
	};
}
