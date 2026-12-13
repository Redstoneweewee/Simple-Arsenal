// The animations without a timeline: hold, run, hipfire and aim, in first person.
import { sub, matMul, invertRigid, applyDir, rotationOnly, apply, flip } from './math.mjs';
import { VIEW_TO_WORLD, FIRST_PERSON_BASE } from './stage.mjs';
import { restingArmValues, runHigh } from './clip.mjs';

const round = v => v.map(x => typeof x === 'number' ? +x.toFixed(4) + 0 : x);
// Breathing, walking and turning. These move the whole view model and don't change where the hands are.
// Give walking one broad arc per stride. Keep a small accent on each footfall.
const WALK_LIFT = '-0.16*v.stride_cos-0.035*v.step_cos';
export const SWAY = {
	hold: {
		bob_pivot: { rotation: ['(math.cos(q.life_time * 75) * 1.4325)-0.23*v.stride_sin-0.07*v.step_sin', 0, 'math.sin(q.life_time * 53) * 0.9-1.25*v.stride_cos'], position: ['math.cos(q.life_time * 41) * 0.07-0.26*v.stride_sin', 'math.sin(q.life_time * 75 + 40) * 0.06' + WALK_LIFT, 0] },
		hipfire_lean_pivot: { rotation: [0, '5*v.movement_direction_value_fast', 0], position: [0, 0, 0] }
	},
	run: {
		bob_pivot: { rotation: ['math.cos(q.life_time * 75) * 0.7 - 1.1*v.step_sin', 0, '-5.2*v.stride_cos + 1.4*v.stride_sin'], position: ['-0.46*v.stride_sin', '-0.42*v.step_cos', '0.23*v.step_sin'] },
		hipfire_lean_pivot: { rotation: ['-v.movement_direction_value', 0, 0], position: [0, 0, 0] }
	},
	// The stride and both footfalls are already part of the arm motion.
	run_high: {
		bob_pivot: { rotation: ['math.cos(q.life_time * 75) * 0.55', 0, 0], position: [0, 0, 0] },
		hipfire_lean_pivot: { rotation: ['-v.movement_direction_value', 0, 0], position: [0, 0, 0] }
	},
	hipfire: {
		bob_pivot: { rotation: ['(math.cos(q.life_time * 75) * 1.4325)-0.24*v.step_cos', 0, 0], position: ['-0.13*v.stride_sin', '-0.13*v.step_cos', 0] },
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
		waist: { rotation: ['-2.2693+q.target_x_rotation', '-7.4942+q.target_y_rotation-1.1*v.stride_cos', 0.2961], position: ['0.01-0.26*v.stride_sin', WALK_LIFT, 0] },
		head: { rotation: LOOK.hold, position: [0, 0, 0] }
	},
	run: {
		waist: { rotation: ['-2.2693+q.target_x_rotation', '-7.4942+q.target_y_rotation-v.stride_cos*8', '0.2961-v.stride_sin*1.5'], position: ['0.01+v.stride_cos*0.35', '-0.23*v.step_cos', 0] },
		head: { rotation: ['5.2929+q.target_x_rotation/4', '7.4713+q.target_y_rotation/4+v.stride_cos*8', '0.6574+v.stride_sin*0.75'], position: ['-v.stride_cos*0.35', '0.12*v.step_cos', 0] }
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
		waist: { rotation: ['-2.2693+q.target_x_rotation', '-7.4942+q.target_y_rotation-1.1*v.stride_cos', 0.2961], position: ['0.01-0.26*v.stride_sin', WALK_LIFT, 0] },
		head: { rotation: ['24+q.target_x_rotation/4', '-4+q.target_y_rotation/4', 0], position: [0, 0, 0] }
	}
};
const THIRD_STILL = { rightItem: STILL.rightItem, magazine_leftArm: { scale: 0 }, body_rightArm: STILL.body_rightArm };
const AIM_PIVOT = [-4, 7.385, -5.91]; // everything swings around this point while aiming
const LOOP = { loop: 'hold_on_last_frame', override_previous_animation: true };

// The body of a pose, turned to the right by the stance while the head keeps looking ahead.
function body(stage, name) {
	const { waist, head } = BODY[name] || BODY.run, turn = stage.settings.stance[name] ?? stage.settings.stance.hold;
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
		out.run_high = { ...LOOP, bones: { ...body(stage, 'run_high'), ...THIRD_STILL, ...runHigh(stage) } };
		return out;
	}
	const arms = restingArmValues(stage);
	for (const name of ['hold', 'run', 'hipfire']) {
		const p = stage.moverValues(stage.gunMatrix(stage.settings.poses[name]), [20, 0, -20]);
		out[name] = { ...LOOP, bones: { first_person_pivot: { rotation: round(p.rotation), position: round(p.position) }, ...SWAY[name], ...STILL, ...arms } };
	}
	out.run_high = { ...LOOP, bones: { ...SWAY.run_high, ...STILL, ...runHigh(stage) } };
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
		bob_pivot: sniper ? { rotation: [0, 0, 0], position: [0, 0, 0] } : { rotation: [0, 0, '0.32*v.stride_cos'], position: [0, '-0.2*v.step_cos', 0] },
		hipfire_lean_pivot: { rotation: [0, 0, 0], position: [0, 0, 0] },
		...STILL,
		aim_lean_pivot: { rotation: [0, `${sniper ? 8 : 30}*v.movement_direction_value`, 0] },
		aim_offset: { rotation: [0, 0, 0], position: round(flip(move)) }
	};
}
