// Animations that are not needed to use a gun: looking at it, small movements while standing still.
//
// All clips start and end in the hold pose, so they can begin and stop without anybody noticing.
// `sounds` are played by packs/BP/scripts/Flavor.js, which gets their times and the lengths from the generated
// packs/BP/scripts/3Lists/FlavorList.js. Nothing has to be changed by hand there.
// The order of FLAVORS is the number in the entity property yes:flavor, starting with 1. From FIRST_FIDGET on they are the small
// movements: the script picks one at random, and while it plays the game adds a random drift (v.nudge_x and so on in
// player.entity.json, animation.firearm_jump.json), so that none of them looks the same twice.
import { boltTrack, near } from './timelines.mjs';

export const FLAVORS = ['inspect', 'flinch', 'check', 'fidget_grip', 'fidget_tap', 'fidget_lift', 'fidget_look', 'fidget_shake'];
export const SHARED_FLAVORS = ['flinch', 'fidget_lift', 'fidget_look'];
export const FIRST_FIDGET = 4;
const END = Infinity;

export function extraClips(stage) {
	const s = stage.settings, inspect = { magazine: s.charge?.lift ? inspectBolt : inspectMagazine, p90: inspectTop, pistol: inspectSpin, shotgun: inspectPump }[s.reload];
	const clips = { inspect: inspect(s), check: check(s), fidget_grip: grip(s), fidget_tap: tap(s), fidget_shake: shake(s) };
	clips.inspect.loose = 1.6;
	for (const clip of Object.values(clips)) for (const side of ['left', 'right'])
		for (const stay of clip[side] || []) if (stay.to === END) stay.to = clip.length;
	return clips;
}

const drift = { left: [-7, 4, 5, 0.2, 0.2, 0.3], right: [8, -3, -6, -0.2, 0.1, 0.4] }; // a held pose is never quite still
const SWEEP = [0, -10, 0, 0, -72, 78]; // the gun dips while it swings over to the other side; that also keeps the end of the left arm out of sight

// Left side, then the magazine comes out for a look at the rounds, goes back in with a slap, then the right side.
function inspectMagazine(s) {
	const out = { move: s.magazine.out, rock: s.magazine.rock }, peek = { view: s.peek.at, turn: s.peek.turn };
	const turned = { view: s.peek.at.map((v, i) => v + [0.4, 0.3, 0.5][i]), turn: s.peek.turn.map((v, i) => v + [-55, 4, 0][i]) };
	return {
		length: 5.2, settle: 0.3,
		gun: [
			{ t: 0, pose: 'hold' }, { t: 0.55, pose: 'inspect_left' }, { t: 1.35, pose: near(s, 'inspect_left', drift.left) },
			{ t: 1.8, pose: 'inspect_magazine' }, { t: 3.1, pose: 'inspect_magazine' }, { t: 3.65, pose: 'inspect_right' }, { t: 4.45, pose: near(s, 'inspect_right', drift.right) },
			{ t: 5.0, pose: 'hold' }
		],
		kicks: [{ t: 1.88, push: 14, lift: -40 }, { t: 3.06, push: 26, lift: 80 }, { t: 3.35, v: SWEEP }],
		magazine: [
			{ t: 0, at: 'seated' }, { t: 1.85, at: 'seated' }, { t: 2.34, at: peek, through: [out] }, { t: 2.40, at: peek }, { t: 2.62, at: turned }, { t: 2.72, at: turned },
			{ t: 3.12, at: 'seated', through: [out] }
		],
		left: [{ on: 'grip_left', from: 0, to: 1.4 }, { on: 'magazine', from: 1.7, to: 3.2, arc: [0, -1.5, 0.5] }, { on: 'grip_left', from: 3.55, to: END, arc: [0, -1.5, 0.5] }],
		sounds: [{ t: 1.88, sound: 'out' }, { t: 3.05, sound: 'in' }]
	};
}

// Left side, then the right hand opens the bolt, lets go for a look into the chamber, and closes it.
function inspectBolt(s) {
	const shoulder = s.shoulders.inspect_bolt, aside = { on: 'charge', offset: [2, -4.5, 2.5] };
	return {
		length: 4.8, settle: 0.3,
		gun: [
			{ t: 0, pose: 'hold' }, { t: 0.6, pose: 'inspect_left' }, { t: 1.5, pose: near(s, 'inspect_left', drift.left) },
			{ t: 2.1, pose: 'inspect_right' }, { t: 3.3, pose: near(s, 'inspect_right', drift.right) }, { t: 3.6, pose: near(s, 'inspect_right', drift.right) }, { t: 4.5, pose: 'hold' }
		],
		kicks: [{ t: 1.74, v: SWEEP }, { t: 2.2, v: [0, 10, 30, 0, 0, 0] }, { t: 2.4, v: [0, 30, 0, 0, 3, 12] }, { t: 3.32, v: [0, -30, 0, 0, -3, -14] }, { t: 3.44, v: [0, -10, -35, 0, 0, 0] }],
		parts: boltTrack(s, [2.18, 2.3, 2.5, 3.12, 3.32, 3.44]),
		right: [{ on: 'grip_right', from: 0, to: 1.75 }, { on: 'charge', from: 2.12, to: 2.52, arc: [1.5, 0, 0.5], shoulder }, { on: aside, from: 2.72, to: 2.86, shoulder }, { on: 'charge', from: 3.08, to: 3.48, shoulder }, { on: 'grip_right', from: 3.85, to: END, arc: [1.5, 0, 0.5] }],
		sounds: [{ t: 2.36, sound: 'back' }, { t: 3.22, sound: 'forward' }]
	};
}

// P90: the side, then the magazine on top, with two pats on it, then the other side.
function inspectTop(s) {
	const over = { on: 'smack', offset: [-0.6, 2.6, 0.4] };
	return {
		length: 4.6, settle: 0.3,
		gun: [
			{ t: 0, pose: 'hold' }, { t: 0.55, pose: 'inspect_left' }, { t: 1.2, pose: near(s, 'inspect_left', drift.left) },
			{ t: 1.7, pose: 'inspect_magazine' }, { t: 2.75, pose: near(s, 'inspect_magazine', [-3, 3, 4, 0, 0.1, 0.3]) }, { t: 3.25, pose: 'inspect_right' }, { t: 3.9, pose: near(s, 'inspect_right', drift.right) },
			{ t: 4.4, pose: 'hold' }
		],
		kicks: [{ t: 1.95, v: [0, -40, 0, 0, -14, 0], quick: 0.04 }, { t: 2.25, v: [0, -50, 0, 0, -17, 0], quick: 0.04 }],
		left: [
			{ on: 'grip_left', from: 0, to: 1.25 }, { on: over, from: 1.75, to: 1.8, arc: [-2, 1, 0.5] }, { on: 'smack', from: 1.95, to: 1.98, ease: 'fall' }, { on: over, from: 2.09, to: 2.12 },
			{ on: 'smack', from: 2.25, to: 2.32, ease: 'fall' }, { on: 'grip_left', from: 2.68, to: END, arc: [-2, 1, 0.5] }
		],
		sounds: [{ t: 1.95, sound: 'smack' }, { t: 2.25, sound: 'smack' }]
	};
}

// Pistol: both sides, then it spins around the trigger finger, twice forward and once back, and lands in the hand.
function inspectSpin(s) {
	const spun = turns => near(s, 'spin', [0, -360 * turns, 0, 0, 0, 0]), hand = { on: 'grip_right', as: 'spin', offset: s.spin_hand };
	return {
		length: 5.2, settle: 0.3, spring: { frequency: 6, damping: 0.9 },
		gun: [
			{ t: 0, pose: 'hold' }, { t: 0.5, pose: 'inspect_left' }, { t: 1.15, pose: near(s, 'inspect_left', drift.left) },
			{ t: 1.6, pose: 'inspect_right' }, { t: 2.3, pose: near(s, 'inspect_right', drift.right) }, { t: 2.7, pose: 'spin' },
			{ t: 3.4, pose: spun(2), ease: 'spin' }, { t: 3.52, pose: spun(2) }, { t: 4.0, pose: spun(1), ease: 'spin' }, { t: 4.08, pose: spun(1) }, { t: 4.5, pose: spun(0), ease: 'spin' }, { t: 4.95, pose: 'hold' }
		],
		right: [{ on: 'grip_right', from: 0, to: 2.68 }, { on: hand, from: 2.74, to: 4.46 }, { on: 'grip_right', from: 4.54, to: END }],
		left: [{ on: 'grip_left', from: 0, to: 1.15 }, { on: { view: s.belt, reach: s.reach.magazine, size: s.size.magazine }, from: 1.6, to: 4.45, arc: [-1, 0, 0] }, { on: 'grip_left', from: 4.85, to: END, arc: [-1, 0, 0] }],
		sounds: [{ t: 2.72, sound: 'whirl' }, { t: 3.5, sound: 'whirl' }, { t: 4.48, sound: 'catch' }]
	};
}

// Shotgun: left side, the pump back far enough to see the shell, then the port below.
function inspectPump(s) {
	const d = s.charge.travel * 0.75;
	return {
		length: 4.8, settle: 0.3,
		gun: [
			{ t: 0, pose: 'hold' }, { t: 0.6, pose: 'inspect_left' }, { t: 1.3, pose: near(s, 'inspect_left', drift.left) },
			{ t: 1.85, pose: 'inspect_right' }, { t: 2.9, pose: near(s, 'inspect_right', drift.right) }, { t: 3.3, pose: 'inspect_magazine' }, { t: 3.95, pose: near(s, 'inspect_magazine', [4, 3, -5, 0, 0.1, 0.2]) },
			{ t: 4.55, pose: 'hold' }
		],
		kicks: [{ t: 1.5, v: SWEEP }, { t: 2.0, v: [0, 20, 0, 0, 3, 14] }, { t: 2.78, v: [0, -45, 0, 0, -5, -26] }, { t: 3.06, v: SWEEP }],
		parts: { slide: { position: [{ t: 1.98, v: [0, 0, 0] }, { t: 2.16, v: [0, 0, d], ease: 'out' }, { t: 2.64, v: [0, 0, d] }, { t: 2.78, v: [0, 0, 0] }] } },
		sounds: [{ t: 2.0, sound: 'back' }, { t: 2.74, sound: 'forward' }]
	};
}


// The trigger was pulled again and again without a shot. The gun turns over, the bolt is pulled and held open for a look into the empty
// chamber, and it is closed again before the gun goes back. The first pulls only make the player flinch: `flinch` in
// animation.firearm_flavors.json, how many in Flavor.js.
function check(s) {
	const seen = near(s, 'inspect_right', [3, -2, -3, -0.1, 0.9, 2.4]), over = { t: 0.12, v: SWEEP.map(v => v * 0.6) };
	const gun = (closer, until, end) => [{ t: 0, pose: 'hold' }, { t: 0.5, pose: 'inspect_right' }, { t: closer, pose: seen }, { t: until, pose: seen }, { t: end, pose: 'hold' }];
	const sounds = (back, forward) => [{ t: back, sound: 'back' }, { t: forward, sound: 'forward' }];
	if (!s.charge) return { length: 1.9, settle: 0.3, gun: gun(0.95, 1.2, 1.65), kicks: [over], sounds: [] }; // no bolt to work
	if (s.charge.lift) {
		const shoulder = s.shoulders.inspect_bolt, aside = { on: 'charge', offset: [2, -4.5, 2.5] };
		return {
			length: 3.6, settle: 0.3, gun: gun(1.4, 2.6, 3.35),
			kicks: [over, { t: 1.03, v: [0, 10, 30, 0, 0, 0] }, { t: 1.23, v: [0, 30, 0, 0, 3, 12] }, { t: 2.35, v: [0, -30, 0, 0, -3, -14] }, { t: 2.47, v: [0, -10, -35, 0, 0, 0] }],
			parts: boltTrack(s, [1.01, 1.13, 1.33, 2.15, 2.35, 2.47]),
			right: [{ on: 'grip_right', from: 0, to: 0.55 }, { on: 'charge', from: 0.95, to: 1.35, arc: [1.5, 0, 0.5], shoulder }, { on: aside, from: 1.53, to: 1.91, shoulder }, { on: 'charge', from: 2.11, to: 2.51, shoulder }, { on: 'grip_right', from: 2.9, to: END, arc: [1.5, 0, 0.5] }],
			sounds: sounds(1.19, 2.25)
		};
	}
	// The slide of an empty pistol is open already (animation.firearm_slide_open), so nothing has to be pulled: a look into the open port from the side and from above.
	if (s.reload === 'pistol') return {
		length: 2.6, settle: 0.3,
		gun: [{ t: 0, pose: 'hold' }, { t: 0.5, pose: 'inspect_right' }, { t: 0.95, pose: seen }, { t: 1.4, pose: near(s, 'inspect_right', [14, -16, -8, 0.6, 0.5, 2.8]) }, { t: 1.8, pose: near(s, 'inspect_right', [11, -13, -12, 0.5, 0.7, 2.6]) }, { t: 2.35, pose: 'hold' }],
		kicks: [over, { t: 1.12, v: [6, -14, 10, 0, 3, 0] }],
		sounds: [{ t: 0.15, sound: 'whirl' }]
	};
	const d = s.charge.travel;
	const pulled = (from, to) => ({ position: [{ t: from, v: [0, 0, 0] }, { t: from + 0.14, v: [0, 0, d], ease: 'out' }, { t: to, v: [0, 0, d] }, { t: to + 0.08, v: [0, 0, 0], ease: 'in' }] });
	if (s.reload === 'shotgun') return { // the left hand is on the pump already
		length: 2.75, settle: 0.3, gun: gun(1.1, 1.95, 2.5),
		kicks: [over, { t: 0.82, v: [0, 20, 0, 0, 3, 14] }, { t: 1.78, v: [0, -45, 0, 0, -5, -26] }],
		parts: { slide: pulled(0.8, 1.68) },
		sounds: sounds(0.82, 1.68)
	};
	const right = s.charge.hand === 'right', side = right ? 'right' : 'left', grip = 'grip_' + side, shoulder = s.shoulders.inspect_charge ?? s.shoulders.charge;
	// The right hand takes the handle from below and behind, or the arm would cover the port.
	const handle = right ? { on: 'charge', offset: [0, -0.75, 0.5] } : 'charge', arc = right ? [1.5, -0.5, 0.5] : [-2.5, 0, 1.5];
	return {
		length: 3.3, settle: 0.3, gun: gun(1.4, 2.2, 3.05),
		kicks: [over, { t: 0.62, v: [0, -8, 0, 0, -12, 10] }, { t: 1.12, v: [0, 45, 0, 0, 2, 22] }, { t: 2.02, v: [0, -70, 0, 0, 4, -34] }],
		parts: Object.fromEntries(['charging_handle', ...s.charge.along ?? []].map(bone => [bone, pulled(1.1, 1.96)])),
		[side]: [{ on: grip, from: 0, to: 0.55 }, { on: handle, from: 1.03, to: 1.95, arc, shoulder }, { on: { on: 'charge', offset: [right ? 1.2 : -1.5, 0.1, d + 1] }, from: 2.07, to: 2.09, ease: 'out', shoulder }, { on: grip, from: 2.6, to: END, arc }],
		sounds: sounds(1.1, 1.94)
	};
}

// The left hand lets go for a moment and takes a better hold.
function grip(s) {
	return {
		length: 1.7, settle: 0.25,
		gun: [{ t: 0, pose: 'hold' }, { t: 0.45, pose: near(s, 'hold', [-5, 9, -9, -0.3, 0.9, 0.2]) }, { t: 1.0, pose: near(s, 'hold', [-4, 7, -6, -0.2, 0.8, 0.3]) }, { t: 1.55, pose: 'hold' }],
		kicks: [{ t: 0.36, v: [0, -22, 10, 0, -4, 0] }, { t: 0.92, v: [4, 34, -18, 0, 9, 4] }],
		left: [
			{ on: 'grip_left', from: 0, to: 0.3 }, { on: { on: 'grip_left', offset: [-1.5, -1.3, 1.0] }, from: 0.52, to: 0.58, ease: 'out' },
			{ on: { on: 'grip_left', offset: [-0.9, -1.2, -0.7] }, from: 0.74, to: 0.76 }, { on: 'grip_left', from: 0.94, to: END }
		],
		sounds: []
	};
}

// Two taps to make sure the magazine sits.
function tap(s) {
	const { on, away } = s.reload === 'p90' ? { on: 'smack', away: [-0.4, 2.4, 0.5] } : { on: s.reload === 'shotgun' ? 'shell_port' : 'magazine', away: [-0.3, -2.3, 0.3] };
	const up = s.reload === 'p90' ? -1 : 1, hit = t => ({ t, v: [0, 24 * up, 0, 0, 15 * up, 0], quick: 0.04 }), off = { on, offset: away };
	return {
		length: 1.9, settle: 0.25, drift: 0.2,
		gun: [{ t: 0, pose: 'hold' }, { t: 0.45, pose: 'tap' }, { t: 1.2, pose: 'tap' }, { t: 1.75, pose: 'hold' }],
		kicks: [hit(0.68), hit(0.96)],
		left: [
			{ on: 'grip_left', from: 0, to: 0.12 }, { on: off, from: 0.5, to: 0.54, arc: [-1, -1, 0.3] }, { on, from: 0.68, to: 0.71, ease: 'fall' },
			{ on: off, from: 0.81, to: 0.84 }, { on, from: 0.96, to: 1.08, ease: 'fall' }, { on: 'grip_left', from: 1.5, to: END, arc: [-1, -2.2, 0.3] }
		],
		sounds: [{ t: 0.67, sound: 'tap' }, { t: 0.95, sound: 'tap' }]
	};
}



// The left hand goes down for a moment to shake itself out, and the right one holds the gun alone.
function shake(s) {
	return {
		length: 2.2, settle: 0.3,
		gun: [{ t: 0, pose: 'hold' }, { t: 0.5, pose: near(s, 'hold', [3, -7, 6, 0.1, -0.3, 0.4]) }, { t: 1.2, pose: near(s, 'hold', [5, -5, 9, 0.2, -0.2, 0.5]) }, { t: 1.75, pose: near(s, 'hold', [-1, 5, -3, 0, 0.4, 0]) }, { t: 2.05, pose: 'hold' }],
		kicks: [{ t: 1.58, v: [3, 26, -12, 0, 7, 3] }],
		left: [{ on: 'grip_left', from: 0, to: 0.25 }, { on: { view: s.belt, reach: s.reach.magazine, size: 1 }, from: 0.75, to: 1.05, arc: [-1, 0, 0] }, { on: 'grip_left', from: 1.6, to: END, arc: [-1, -1, 0] }],
		sounds: []
	};
}
