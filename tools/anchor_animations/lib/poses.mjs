// The animations without a timeline: hold, run, hipfire and aim, in first person.
import { sub, matMul, invertRigid, applyDir, rotationOnly, apply, flip } from './math.mjs';
import { VIEW_TO_WORLD, FIRST_PERSON_BASE } from './stage.mjs';
import { restingArmValues } from './clip.mjs';

const round = v => v.map(x => typeof x === 'number' ? +x.toFixed(4) + 0 : x);
// Breathing, walking and turning. These move the whole view model and don't change where the hands are.
export const SWAY = {
	hold: {
		bob_pivot: { rotation: ['(math.cos(q.life_time * 75) * 1.4325)-v.tcos0_fast/100', 0, 0], position: ['-v.tcos02_fast/200', '-v.tcos0_fast/200', 0] },
		hipfire_lean_pivot: { rotation: [0, '5*v.movement_direction_value_fast', 0], position: [0, 0, 0] }
	},
	run: {
		bob_pivot: { rotation: ['(math.cos(q.life_time * 75) * 1.4325)', 0, '-v.tcos02_fast/6'], position: ['-v.tcos02/150', '-v.tcos0/150', 0] },
		hipfire_lean_pivot: { rotation: ['-v.movement_direction_value', 0, 0], position: [0, 0, 0] }
	},
	hipfire: {
		bob_pivot: { rotation: ['(math.cos(q.life_time * 75) * 1.4325)-v.tcos0_fast/200', 0, 0], position: ['-v.tcos02_fast/400', '-v.tcos0_fast/400', 0] },
		hipfire_lean_pivot: { rotation: [0, '60*v.movement_direction_value_fast', 0], position: [0, 0, 'v.movement_direction_value_fast < 0 ? -v.movement_direction_value_fast*3 : 0'] }
	}
};
// Bones that stay where they are. Every first-person animation writes all of them, so that nothing is
// left over from the one before it.
export const STILL = {
	aim_lean_pivot: { rotation: [0, 0, 0] }, aim_offset: { rotation: [0, 0, 0], position: [0, 0, 0] },
	rightArm_and_firearm: { rotation: [0, 0, 0], position: [0, 0, 0] }, rightItem: { rotation: [0, 0, 0], position: [0, 0, 0] },
	body_leftArm: { scale: 0 }, body_rightArm: { scale: 0 }
};
// Third person: the body turns with the view, the gun and both arms turn with the body.
const LOOK = { hold: ['5.0429+q.target_x_rotation/4', '7.4713+q.target_y_rotation/4', 0.6574], shoot: ['5.1207-q.target_x_rotation/7.5', '-12.4517-q.target_y_rotation/7.5', -1.1069] };
export const BODY = {
	hold: {
		waist: { rotation: ['-2.2693+q.target_x_rotation', '-7.4942+q.target_y_rotation-v.tcos02_fast/50', 0.2961], position: ['0.01-v.tcos02_fast/200', '-v.tcos0_fast/200', 0] },
		head: { rotation: LOOK.hold, position: [0, 0, 0] }
	},
	run: {
		waist: { rotation: ['-2.2693+q.target_x_rotation', '-7.4942+q.target_y_rotation-v.tcos02_fast/5', '0.2961-v.tcos02_fast/40'], position: ['0.01+v.tcos02_fast/150', 0, 0] },
		head: { rotation: ['5.2929+q.target_x_rotation/4', '7.4713+q.target_y_rotation/4+v.tcos02_fast/5', '0.6574+v.tcos02_fast/80'], position: ['-v.tcos02_fast/150', 0, 0] }
	},
	hipfire: {
		waist: { rotation: ['-5.1799+q.target_x_rotation', '12.3914+q.target_y_rotation', -1.6575], position: [0.01, 0, 0] },
		head: { rotation: LOOK.shoot, position: [0, 0, 0] }
	},
	aim: {
		waist: { rotation: ['-2.6208+q.target_x_rotation', '12.4517+q.target_y_rotation', -1.1069], position: [0.01, -3, 0] },
		head: { rotation: LOOK.shoot, position: [-0.1203, -1.5729, 0.4974] }
	},
	// Looks down at the gun.
	reload: {
		waist: { rotation: ['-2.2693+q.target_x_rotation', '-7.4942+q.target_y_rotation-v.tcos02_fast/50', 0.2961], position: ['0.01-v.tcos02_fast/200', '-v.tcos0_fast/200', 0] },
		head: { rotation: ['24+q.target_x_rotation/4', '-4+q.target_y_rotation/4', 0], position: [0, 0, 0] }
	}
};
const THIRD_STILL = { rightItem: STILL.rightItem, body_leftArm: STILL.body_leftArm, body_rightArm: STILL.body_rightArm };
const AIM_PIVOT = [-4, 7.385, -5.91]; // everything swings around this point while aiming
const LOOP = { loop: 'hold_on_last_frame', override_previous_animation: true };

// The body of a pose, turned to the right by the stance while the head keeps looking ahead.
function body(stage, name) {
	const { waist, head } = BODY[name], turn = stage.settings.stance[name] ?? stage.settings.stance.hold;
	const plus = (value, by) => by ? (typeof value === 'number' ? value + by : `${by}+${value}`) : value;
	const yaw = (bone, by) => ({ ...bone, rotation: [bone.rotation[0], plus(bone.rotation[1], by), bone.rotation[2]] });
	return { waist: yaw(waist, turn), head: yaw(head, -turn) };
}

// Bones that a reload adds to what its timeline moves.
export const reloadBase = stage => stage.person === 'first' ? { ...SWAY.hold, ...STILL } : { ...body(stage, 'reload'), ...THIRD_STILL };

export function staticClips(stage) {
	const out = {};
	if (stage.person === 'third') {
		for (const name of ['hold', 'run', 'hipfire', 'aim']) {
			const p = stage.moverValues(stage.gunMatrix(stage.settings.poses[name]), [-70, -25, 0]);
			out[name] = { ...LOOP, bones: { ...body(stage, name), rightArm_and_firearm: { rotation: round(p.rotation), position: round(p.position) }, ...THIRD_STILL, ...restingArmValues(stage, name) } };
		}
		return out;
	}
	const arms = restingArmValues(stage);
	for (const name of ['hold', 'run', 'hipfire']) {
		const p = stage.moverValues(stage.gunMatrix(stage.settings.poses[name]), [20, 0, -20]);
		out[name] = { ...LOOP, bones: { first_person_pivot: { rotation: round(p.rotation), position: round(p.position) }, ...SWAY[name], ...STILL, ...arms } };
	}
	out.aim = { ...LOOP, bones: { ...aimBones(stage), ...arms } };
	return out;
}

function aimBones(stage) {
	const sniper = stage.settings.class === 'bolt', { model } = stage;
	const pose = { ...FIRST_PERSON_BASE, first_person_pivot: { position: AIM_PIVOT } };
	// Where the sight ends up without help, and where it has to be: straight ahead of the eye.
	const gun = matMul(model.matrix('firearm', pose), matMul(invertRigid(stage.rest.get('firearm')), stage.rest.get('firearm')));
	const sight = apply(gun, stage.anchorInGun('sight'));
	const goal = apply(VIEW_TO_WORLD, [0, 0, -stage.settings.eye_relief]);
	const move = applyDir(invertRigid(rotationOnly(model.matrix('aim_lean_pivot', pose))), sub(goal, sight));
	return {
		first_person_pivot: { rotation: [0, 0, 0], position: AIM_PIVOT },
		bob_pivot: sniper ? { rotation: [0, 0, 0], position: [0, 0, 0] } : { rotation: [0, 0, 'v.tcos02/160'], position: [0, '-v.tcos0/240', 0] },
		hipfire_lean_pivot: { rotation: [0, 0, 0], position: [0, 0, 0] },
		...STILL,
		aim_lean_pivot: { rotation: [0, `${sniper ? 8 : 30}*v.movement_direction_value`, 0] },
		aim_offset: { rotation: [0, 0, 0], position: round(flip(move)) }
	};
}
