// How a gun moves when it fires, the same rules for every gun. The recoil of the gun (recoil.amountPerShot in packs/data/guns/<gun>.json) decides how
// strongly, the type of the gun (recoilMotion in load.mjs) how: a pistol turns up in the hand, a sniper rifle is pushed back into the shoulder.
// "motion" inside "recoil" of a gun changes single values for that gun.
//
//   back        how far it is pushed back, in pixels of the model, for a gun with a recoil of 10
//   rise        how far the muzzle goes up, in degrees, for a gun with a recoil of 10
//   backAimed   part of back that is left while aiming. The eye is so close to a sniper scope that it would go through it
//   riseAimed   part of rise that is left while aiming (defaults by scope type in RISE_AIMED / WRIST_RISE_AIMED)
//   backClimb, riseClimb   how much more it gets while shots add up: 1 is twice as much after 100 more recoil
//   backTime, riseTime     seconds until it is back in place. Most of the way is done after a quarter of it
//   pivot       what the muzzle rises around: the shoulder, or the wrist
import { openStage } from '../anchor_animations/lib/settings.mjs';
import { staticClips } from '../anchor_animations/lib/poses.mjs';
import { samplePose } from '../anchor_animations/lib/rig.mjs';
import { FIRST_PERSON_BASE, WORLD_TO_VIEW } from '../anchor_animations/lib/stage.mjs';
import { apply, chain, flip } from '../anchor_animations/lib/math.mjs';
import { heldScale } from './size.mjs';

const DEFAULTS = { backAimed: 1, riseAimed: null, backClimb: 1.2, riseClimb: 1.5, backTime: 0.8, riseTime: 1.5, pivot: 'shoulder' };
const THIRD_PERSON = 0.6; // part of back, so that the arm stays in the shoulder
// A scoped gun is pushed back as far as any other, and the ring of the scope may even go past the eye. Two things must not: the reticle, and the invisible panel that hides the gun inside the ring
// (scope_mask), or the barrel would show. They come back this far at most, in units of the view, and stop in front of the eye while the gun goes on. The panel gets wider meanwhile, so that it fills
// the ring all the time, and the whole screen once the ring is past the eye (a quarter more than the push alone would need, for the muzzle rise). v.scope_progress goes from 0 to 1 while the scope comes up, so this also holds for a shot from the hip.
// check.mjs measures both.
const SCOPE_ROOM = { sniper_scope: 0.7, acog: 0.8 };
// How far the ring of the scope is from the eye while aiming.
export function scopeDistance(id) {
	const stage = openStage(id), pose = samplePose([{ override_previous_animation: true, bones: FIRST_PERSON_BASE }, staticClips(stage).aim, stage.sizeLayer], 0, { v: {}, q: {} });
	return -apply(chain(WORLD_TO_VIEW, stage.model.matrix('scope_ads_ring', pose)), flip([-6, 21.12, 0.07]))[2];
}
// Part of muzzle rise left while aiming. Magnified scopes and iron sights rise much less so the reticle stays near the target;
// red-dot casings keep a bit more kick: their dot hangs on the camera (tools/reticles.mjs) and stays on the target.
const RISE_AIMED = { sniper_scope: 0.22, acog: 0.25, akm_iron_sight: 0.30, m4a1_iron_sight: 0.30, red_dot_1: 0.45, red_dot_2: 0.45, none: 0.45 };
const WRIST_RISE_AIMED = 0.22;
const n = value => +value.toFixed(4);

// The bones of the shot clips of a gun (from loadGuns) that carry its recoil.
export function recoilBones(gun) {
	const m = { ...DEFAULTS, ...gun.recoil.motion }, amount = gun.recoil.amountPerShot;
	for (const key of Object.keys(m)) if (!(key in DEFAULTS) && !['back', 'rise'].includes(key)) throw new Error(`${gun.id}: unknown recoil motion "${key}"`);
	const strength = Math.sqrt(amount / 10); // the strongest gun has 25 times the recoil of the weakest one
	const aimed = part => `(v.shot_aimed ? ${n(gun.scopeStats.recoilMultiplier * part)} : 1)`;
	const climb = by => `(1 + ${n(by / 100)}*math.max(0, v.recoil - ${amount}))`; // v.recoil has this shot in it
	const fade = time => `math.pow(math.max(0, 1 - q.anim_time/${time}), 4)`;
	const wrist = m.pivot === 'wrist';
	const riseAimed = m.riseAimed ?? (wrist ? WRIST_RISE_AIMED : (RISE_AIMED[gun.scope] ?? 0.45));
	const back = `${n(m.back * strength)}*${aimed(m.backAimed)}*${climb(m.backClimb)}*${fade(m.backTime)}`;
	const rise = `${n(m.rise * strength)}*${aimed(riseAimed)}*${climb(m.riseClimb)}*${fade(m.riseTime)}`;
	const kick = (...value) => ({ '0.0': [0, 0, 0], '0.02': value }); // auto fire continues from the second one when the trigger is let go
	const bones = {
		recoil_pivot: {
			rotation: kick(wrist ? 0 : `-${rise}`, 0, 0),
			position: kick(0, `v.is_first_person ? ${back} : 0`, `v.is_first_person ? 0 : ${THIRD_PERSON}*${back}`),
		},
		// The pivot of this bone lies in front of the hand. The hand stays where it is while the gun turns in it.
		firearm: { rotation: kick(wrist ? `-${rise}` : 0, 0, 0), position: kick(0, wrist ? `-0.09*${rise}` : 0, wrist ? `0.045*${rise}` : 0) },
	};
	const room = SCOPE_ROOM[gun.scope];
	if (room) {
		const distance = n(scopeDistance(gun.id)), most = `(${room} + 6*(1 - v.scope_progress))`; // while the scope comes up it is still further away
		const stay = `v.is_first_person ? -math.max(0, ${back} - ${most})/${heldScale(gun.id)} : 0`;
		const wide = `v.is_first_person ? math.clamp((${distance} - math.min(${most}, ${back})) / math.max(0.1, ${distance} - 1.25*${back}), 1, 8) : 1`;
		bones.scope_reticle_stay = { position: kick(0, 0, stay) };
		bones.scope_panel_stay = { position: kick(0, 0, stay), scale: { '0.0': [1, 1, 1], '0.02': [wide, wide, 1] } };
	}
	return bones;
}
