// The first-person stage: where the eye, the gun and both hands are, and how that becomes bone values.
//
// View space: the eye is at 0, x goes right, y up, and the view direction is -z (so z = -10 is ten units
// ahead). The gun's own space has the same directions, so a gun without rotation points straight ahead.
//
// A gun is drawn `size` times as big as its model (tools/guns/size.mjs), by the scale of the bone rightItem. Everything here is
// counted in units of the model, so places in view space are divided by `size` when the settings are read (settings.mjs) and only
// the last step, moverValues, multiplies by it again. The arms hang on the gun but keep their own size.
import {
	IDENTITY, 	add, sub, mul, norm, cross, dot, matMul, chain, apply, applyDir, translation, scaling, invertRigid, invertSimilar, rotationOnly, fromAxes, axis,
	aroundAxis, fileRotation, toFileRotation, toQuat, fromQuat, slerp, flip, angleBetween, lerp
} from './math.mjs';

export const WORLD_TO_VIEW = [-1, 0, 0, 0, 0, 1, 0, -27.53, 0, 0, -1, 0];
export const VIEW_TO_WORLD = invertRigid(WORLD_TO_VIEW);
// The gun turns around this point of its own space and poses say where this point is. It is the same for
// all guns and lies behind the trigger, so moving an anchor moves the hand and never the gun.
export const GUN_CENTER = flip([-6, 17, -1]);
export const FIRST_PERSON_BASE = { root: { rotation: [90, 360, -180], position: [-10, 16.5, 22.5] } };

// The palm (just inside the upper side of the fist, so that the gun lies in the hand and not in the wrist) and the direction to the elbow, in each arm bone's own resting space (file values).
export const ARMS = {
	magazine_leftArm: { palm: [6, 17.4, 0], elbow: [0, 0, 1], up: [0, 1, 0] },
	charge_rightArm: { palm: [-6, 17.4, 0], elbow: [0, 0, 1], up: [0, 1, 0] },
	body_leftArm: { palm: [6, 13, 0], elbow: [0, 1, 0], up: [0, 0, -1] },
	body_rightArm: { palm: [-6, 14, -1.4], elbow: [0, 1, 0], up: [0, 0, -1] }
};

// A frame at `palm` whose y axis points to the elbow and whose z axis is as close to `up` as possible.
export function armFrame(palm, toElbow, up) {
	const y = norm(toElbow);
	let z = sub(up, mul(y, dot(up, y)));
	if (Math.hypot(...z) < 1e-3) z = [0, 0, 1];
	z = norm(z);
	const m = fromAxes(cross(y, z), y, z);
	m[3] = palm[0]; m[7] = palm[1]; m[11] = palm[2];
	return m;
}
const armRest = bone => { const a = ARMS[bone]; return invertRigid(armFrame(flip(a.palm), flip(a.elbow), flip(a.up))); };
const REST = Object.fromEntries(Object.keys(ARMS).map(b => [b, armRest(b)]));

// Gun rotation from angles in degrees: yaw turns the muzzle left, pitch lifts it, roll tips the top to the left.
export const angles = (yaw, pitch, roll) => chain(aroundAxis([0, 1, 0], yaw), aroundAxis([1, 0, 0], pitch), aroundAxis([0, 0, 1], roll));

export class Stage {
	get person() { return 'first'; }
	constructor(model, anchors, settings, size = 1) {
		Object.assign(this, { model, anchors, settings, size });
		// What animation.firearm_size does in the game, on top of everything else.
		// In first person the forearms get longer with the gun, or the end of an arm would come into view when the hands are further out.
		this.ownSize = [1 / size, 1 / size, this.person === 'first' ? Math.max(1, 1 / size) : 1 / size];
		this.sizeLayer = { bones: { rightItem: { scale: size }, magazine_leftArm: { scale: this.ownSize }, charge_rightArm: { scale: this.ownSize } } };
		// Blockbench's magazine locator belongs to the authored mesh inside the motion bone.
		if (anchors.magazine?.bone === 'magazine' && model.bones.has('magazine_mesh'))
			anchors = this.anchors = { ...anchors, magazine: { ...anchors.magazine, bone: 'magazine_mesh' } };
		// The hand holds the spare magazine where it holds the other one.
		if (anchors.magazine && model.bones.has('magazine_spare')) {
			this.anchors = { ...anchors, spare: { ...anchors.magazine, bone: anchors.magazine.bone + '_spare' } };
			for (const key of ['reach', 'size', 'shoulders']) if (settings[key]?.magazine !== undefined) settings[key].spare ??= settings[key].magazine;
		}
		this.rest = model.matrices({});
		this.toGun = invertRigid(this.rest.get('firearm'));
		this.setUp();
	}

	// The bone that carries all movement of the gun, and where it sits between the eye and the gun.
	setUp() {
		this.mover = 'first_person_pivot';
		this.before = this.model.matrix('body', FIRST_PERSON_BASE);            // everything above it
		this.after = this.below();
		this.toSpace = VIEW_TO_WORLD;
	}

	// From the mover down to the gun.
	below() { return matMul(invertRigid(this.rest.get(this.mover)), this.model.matrix('firearm', this.sizeLayer.bones)); }

	has(name) { return !!this.anchors[name]; }
	// How far the locator is turned, as a rotation in gun space. Nothing if it isn't.
	turnOf(name) {
		const { bone, rotation } = this.anchors[name];
		if (!rotation?.some(v => Math.abs(v) > 0.01)) return null;
		const of = rotationOnly(matMul(this.toGun, this.rest.get(bone)));
		return chain(of, fileRotation(rotation), invertRigid(of));
	}

	// Position of an anchor in gun space, with moving parts where `parts` puts them.
	anchorMatrix(name, parts = {}) {
		const a = this.anchors[name];
		if (!a) throw new Error(`anchor_${name} is missing`);
		const bone = matMul(this.toGun, this.model.matrix(a.bone, parts));
		return chain(bone, translation(flip(a.position)));
	}
	anchorInGun(name, parts) { const m = this.anchorMatrix(name, parts); return [m[3], m[7], m[11]]; }

	// pose: [yaw, pitch, roll, x, y, z], x y z being where GUN_CENTER is in view space.
	gunMatrix(pose) {
		return chain(translation(pose.slice(3)), angles(...pose), translation(mul(GUN_CENTER, -1)));
	}

	// Values of the mover bone that put the gun there.
	moverValues(gun, near) {
		const world = chain(this.toSpace, scaling([this.size, this.size, this.size]), gun);
		return this.boneValues(this.mover, chain(invertRigid(this.before), world, invertSimilar(this.after)), near);
	}

	// Animation values for a bone from its matrix relative to its parent.
	boneValues(name, local, near = [0, 0, 0]) {
		const b = this.model.bones.get(name), pivot = flip(b.pivot);
		const rotation = sub(toFileRotation(rotationOnly(local), add(near, b.rotation)), b.rotation);
		return { rotation, position: flip(sub(apply(local, pivot), pivot)) };
	}

	// Values for an arm bone from a hand frame in gun space.
	// `size` makes the arm thinner around the palm, for small things that a full fist would hide.
	armValues(bone, frame, near, size = 1, gun, fixedLength) {
		// The third-person free arm belongs to the shoulder. Convert the hand from gun space
		// before solving it, so a blend that raises the gun doesn't lift the shoulder with it.
		let length = fixedLength ?? 1, own = this.ownSize; // the other arms hang on the scaled gun
		if (bone === 'body_leftArm') {
			own = [1, 1, 1];
			frame = matMul(gun, frame);
			for (const i of [3, 7, 11]) frame[i] *= this.size;
			const distance = Math.hypot(...sub([frame[3], frame[7], frame[11]], mul(this.settings.shoulders.left, this.size)));
			// Nine units from the pivot to the palm. Leave a small overlap at the shoulder.
			length = fixedLength ?? Math.max(0.82, distance / 9.5);
		}
		const value = this.boneValues(bone, matMul(frame, REST[bone]), near);
		const arm = ARMS[bone], pivot = flip(this.model.bones.get(bone).pivot), long = arm.elbow.findIndex(v => v);
		const turn = rotationOnly(matMul(frame, REST[bone]));
		const from = sub(flip(arm.palm), pivot), scale = [0, 1, 2].map(i => i === long ? length : size);
		if (size !== 1 || length !== 1 || this.size !== 1) value.position = flip(sub(sub([frame[3], frame[7], frame[11]], pivot), applyDir(turn, from.map((v, i) => v * scale[i] * own[i]))));
		return { ...value, scale };
	}

	// Values for a moving part (child of an unrotated child of the gun) displaced by `move` in gun space.
	partValues(bone, move, near) {
		const rest = matMul(this.toGun, this.rest.get(bone));
		return this.boneValues(bone, matMul(move, rest), near);
	}
}

// The same in third person. "View space" is the body here: x to the player's right, y up, -z ahead, 0 between
// the feet. The shoulders are real shoulders, and the body may turn as a whole without any change for the hands.
export class ThirdStage extends Stage {
	get person() { return 'third'; }
	setUp() {
		this.mover = 'rightArm_and_firearm';
		this.before = this.toSpace = IDENTITY;
		this.after = this.below();

		// Pitch at the waist, turn at the neck. Undo both *inside* the look rotation,
		// so looking up doesn't steer the barrel sideways on a bladed torso.
		const { aim, stance, poses } = this.settings, { lean, sight: [x, y], centre, tilt, head } = aim;
		const back = angles(stance.aim, lean, 0), neck = [0, 24, 0];
		const sight = mul(sub(this.anchorInGun('sight'), GUN_CENTER), this.size);
		const offset = applyDir(back, [x - sight[0], y - sight[1], centre]);
		poses.aim = [stance.aim, lean, 0, ...mul(add(neck, offset), 1 / this.size)];

		// Roll about the right eye of the standard skin, keeping it on the sight line.
		const roll = fileRotation([0, 0, tilt]), eye = applyDir(roll, [1.5, 3.5, -4]);
		this.aimHead = { rotation: toFileRotation(matMul(back, roll)), position: flip(applyDir(back, [x - eye[0], y - eye[1], head])) };
	}
}

// Blends two frames: straight line for the position, shortest turn for the rotation.
export function mixFrames(a, b, t) {
	const m = fromQuat(slerp(toQuat(a), toQuat(b), t));
	m[3] = lerp(a[3], b[3], t); m[7] = lerp(a[7], b[7], t); m[11] = lerp(a[11], b[11], t);
	return m;
}
export { angleBetween, axis };
