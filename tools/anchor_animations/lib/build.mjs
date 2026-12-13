// All animations of one gun.
import { staticClips, reloadBase } from './poses.mjs';
import { buildClip, clipLength, restingArmValues, toTrack, handsOf } from './clip.mjs';
import { reloadClips } from './timelines.mjs';
import { extraClips, FLAVORS, FIRST_FIDGET } from './extras.mjs';
import { samplePose, sampleTrack } from './rig.mjs';
import { readJson } from './json.mjs';
import { SHOOT } from './write.mjs';
import { sub } from './math.mjs';
import { reduce } from './motion.mjs';

const SPEED = { swap: 'v.reload_normal_animation_multiplier', no_swap: 'v.reload_no_swap_animation_multiplier', cock: 'v.reload_cock_animation_multiplier' };
const HIDDEN = { magazine_old: { scale: 0 }, magazine_new: { scale: 0 } };

// { hold, run, hipfire, aim, swap, ... }: animations ready for the game. `namesOnly` skips the work.
export function clipsOf(stage, namesOnly) {
	const out = namesOnly ? { hold: 0, run: 0, run_high: 0, hipfire: 0, aim: 0 } : staticClips(stage);
	for (const [name, line] of Object.entries(reloadClips(stage))) out[name] = namesOnly ? 0 : {
		loop: 'hold_on_last_frame', animation_length: clipLength(line), override_previous_animation: true,
		// A repeated clip starts over whenever the script says so (yes:reload_restart), and waits in its last pose until then.
		anim_time_update: line.repeat ? `(q.life_time - v.reload_shell_start)*${SPEED[name]}` : `q.anim_time + q.delta_time*${SPEED[name.replace('_empty', '')]}`,
		bones: { ...reloadBase(stage), ...HIDDEN, ...buildClip(stage, line).bones }
	};
	for (const [name, line] of Object.entries(extraClips(stage))) out[name] = namesOnly ? 0 : name === 'draw' ? drawClip(stage, line) : {
		loop: 'hold_on_last_frame', animation_length: clipLength(line), override_previous_animation: true,
		// The small movements play at a random speed. Those with sounds can't, the script plays them at fixed times.
		...(FLAVORS.indexOf(name) >= FIRST_FIDGET - 1 && !line.sounds.length ? { anim_time_update: 'q.anim_time + q.delta_time*v.flavor_rate' } : {}),
		bones: { ...reloadBase(stage), ...HIDDEN, ...buildClip(stage, line).bones }
	};
	return out;
}

// Drawing the gun is added on top of hold, run, hipfire or aim, so it is the difference to its own last moment.
function drawClip(stage, line) {
	const { samples } = buildClip(stage, line), out = {};
	delete samples[handsOf(stage).right.bone]; // it never moves in the hand, so the gun and the right arm are one solid piece
	for (const [bone, channels] of Object.entries(samples)) for (const channel of ['rotation', 'position']) {
		// Rotate the free arm about its own shoulder, even when drawing over a different stance.
		if (bone === 'body_leftArm' && channel === 'position') continue;
		const list = channels[channel], rest = list[list.length - 1].v;
		const track = toTrack(list.map(k => ({ t: k.t, v: sub(k.v, rest) })), channel === 'rotation' ? 0.3 : 0.035, undefined, clipLength(line));
		if (!Array.isArray(track) || track.some(v => v)) (out[bone] ??= {})[channel] = track;
	}
	return { loop: 'hold_on_last_frame', animation_length: clipLength(line), anim_time_update: 'v.draw_time', bones: out };
}

// While a pump or bolt is worked after a shot, the hand on it has to come along. The shoot animation is added
// on top of the hold, hipfire or aim pose, so what it needs is the difference to the resting arm.
export function shootArms(first, third) {
	const { gun, class: kind } = first.settings;
	if (kind !== 'bolt' && kind !== 'shotgun') return null;
	const name = `${gun}_shoot_with_ammo`, bones = readJson(SHOOT).animations[`animation.${name}`].bones, parts = {};
	for (const bone of ['slide', 'charging_handle', 'bolt']) if (bones[bone])
		parts[bone] = Object.fromEntries(Object.entries(bones[bone]).map(([channel, track]) => [channel, t => sampleTrack(track, t)]));
	const side = kind === 'bolt' ? 'right' : 'left', armBones = [first, third].map(stage => handsOf(stage)[side].bone);
	const [from, back] = kind === 'bolt' ? first.settings.charge.after_shot : [0, 0];
	const line = {
		length: 1.2, still: true, base: 'hipfire', gun: [{ t: 0, pose: 'hipfire' }], parts,
		[side]: kind === 'bolt'
			? [{ on: 'grip_right', from: 0, to: Math.max(0, from - 0.15) }, { on: 'charge', from, to: back, arc: [1, 0, 0.5] }, { on: 'grip_right', from: back + 0.18, to: 1.2, arc: [1, 0, 0.5] }]
			: [{ on: 'grip_left', from: 0, to: 1.2 }]
	};
	// The shoulder bone does not inherit the small additive movement below recoil_pivot.
	// Include that movement in its path, sampling halfway through the clip's recoil range.
	const hip = { bones: { [third.mover]: third.moverValues(third.gunMatrix(third.settings.poses.hipfire)) } };
	const local = { bones: { rightItem: bones.rightItem, firearm: bones.firearm } };
	const gunAt = t => third.model.matrix('firearm', samplePose([hip, local], t, { v: { recoil: 100 } }));
	const track = (channel, bone) => {
		const samples = [first, third].map((stage, i) => {
			if (armBones[i] !== bone) return null;
			stage.settings.size = {}; // scale can't be added
			const rest = restingArmValues(stage, 'hipfire')[bone];
			const clip = bone === 'body_leftArm' ? { ...line, gunAt } : line;
			return buildClip(stage, clip).samples[bone][channel].map(s => ({ t: s.t, v: sub(s.v, rest[channel]) }));
		});
		const times = [...new Set(samples.filter(Boolean).flatMap(list => reduce(list, channel === 'rotation' ? 0.1 : 0.008).map(s => s.t)))].sort((a, b) => a - b);
		const n = v => +v.toFixed(3) + 0;
		return Object.fromEntries(times.map(t => {
			const [a, b] = samples.map(list => list?.find(s => s.t === t).v ?? [0, 0, 0]);
			return [t.toFixed(4).replace(/(\.\d+?)0+$/, '$1'), a.map((v, i) => n(v) === n(b[i]) ? n(v) : `v.is_first_person ? ${n(v)} : ${n(b[i])}`)];
		}));
	};
	const tracks = { magazine_leftArm: null, charge_rightArm: null, body_leftArm: null, body_rightArm: null };
	for (const bone of new Set(armBones)) tracks[bone] = { rotation: track('rotation', bone), position: track('position', bone) };
	return { name, bones: tracks };
}
