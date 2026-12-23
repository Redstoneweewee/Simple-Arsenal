// What happens when, per kind of reload. Times are in seconds of the authored clip; the game plays the clip
// faster or slower to fit the reload time of the gun.
//
// Clip lengths and the marked moments belong to the sounds in packs/BP/scripts/3Lists/AnimationList.js.
// Change one only together with the other.
//
// Places and poses are explained in clip.mjs, the numbers of the poses are in settings.json.
// No clip goes through the hold pose. The gun is raised from the first moment, and raised or at the charging handle until the
// last one. The controller lifts it there from whatever the player was doing (hold, run, hipfire, aim), and lowers it into
// whatever comes next. A cock starts exactly where swap and no_swap end.

import { add, apply } from './math.mjs';

const END = Infinity;
// The same numbers as in v.magazine_shown and v.slide_open. MAGAZINE_APPEARS is in seconds of the game, whatever the speed of the clip.
// SLIDE_HELD is in seconds of the cock clip: the slide is held until just before the clip pulls it (0.28), because the game first has to
// blend the clip in, and with half a clip the slide is only half open.
export const MAGAZINE_APPEARS = 0.22, SLIDE_HELD = 0.27;
// The bone magazine_spare is a second magazine, for clips in which two are visible at once. tools/build_guns.mjs copies it from the bone `magazine`
// into the models of these kinds of guns. It is the NEW magazine in the hand while `magazine` is still the old one. Where the track
// `magazine` jumps, it takes over: from there on the builder puts both in the same place, and SPARE_GONE seconds (of the clip) later the spare is hidden.
// It shows up after SPARE_APPEARS, in seconds of the game: before that the game still blends into the clip, and it has to be below the screen then.
export const NEEDS_SPARE = ['magazine'], SPARE_APPEARS = 0.3, SPARE_GONE = 0.06;
// Sudden pushes on the gun by the magazine, along the way it moves (see kicks in clip.mjs).
const RIP = { push: 38, lift: -130 }, SEAT = { push: 46, lift: 230 };
const TOUCH = [8, 34, -30, 0, 10, 0]; // the hand grabs the magazine
// A pose a little beside another one: [yaw, pitch, roll, right, up, back]. Before every contact the gun leans into it and afterwards
// it gives way, so that it is always on the way somewhere.
export const near = (s, name, by) => s.poses[name].map((v, i) => v + by[i]);

// The reloads that swap a magazine, by name. Every gun plays one of them, always the same: `reloadAnimation` in packs/data/guns/<gun>.json, with
// defaults per class in tools/guns/load.mjs.
//   normal      the old magazine goes away to the left and a new one comes in. The only one for a pistol and for single shells
//   tactical    calm, the old magazine is put away                   magazine, p90
//   push_out    the new magazine pushes the old one out from below   magazine
//   knock_away  the new magazine hits the old one out of the gun     magazine
//   fling       a flick of the gun flings the old magazine out       magazine
//   throw       the hand throws the old magazine away with force     p90
// In the game the chosen one is simply the clip `swap`. Each has its own length and its own moments: `length` and `cues` (the sounds, in the
// order of the sounds in AnimationList.js). The game stretches it into the reload time of the gun. The script gets both from
// packs/BP/scripts/3Lists/ReloadAnimationList.js, which is generated.
const LIBRARY = {
	magazine: { tactical: retain, push_out: pushOut, knock_away: knockAway, fling: flingOut },
	p90: { tactical: retainTop, throw: throwTop },
	pistol: {}, shotgun: {}
};
// The names for a kind of reload (`reload` in settings.json).
export const reloadNames = kind => ['normal', ...Object.keys(LIBRARY[kind])];

export function reloadClips(stage) {
	const s = stage.settings, make = { magazine, p90, pistol, shotgun }[s.reload];
	if (!make) throw new Error(`Unknown reload style "${s.reload}"`);
	const clips = make(s, stage), last = clip => clip.length, name = s.reloadAnimation;
	const cues = { magazine: [0.4, 1.55], p90: [0.3, 1.6, 1.95], pistol: [0.55, 1.25], shotgun: [0.5] }[s.reload];
	if (!reloadNames(s.reload).includes(name)) throw new Error(`no reload "${name}" for this kind of gun. Expected one of: ${reloadNames(s.reload).join(', ')}`);
	if (name === 'normal') clips.swap.cues = cues;
	else {
		clips.swap = { ...LIBRARY[s.reload][name](s, stage), explicitKeys: true };
		if (clips.swap.cues.length !== cues.length) throw new Error(`the reload "${name}" needs ${cues.length} cues, one per sound`);
	}
	if (clips.no_swap) clips.no_swap.cues = s.reload === 'p90' ? [0.9, 1.25] : [0.5];
	for (const clip of Object.values(clips)) for (const side of ['left', 'right'])
		for (const stay of clip[side] || []) if (stay.to === END) stay.to = last(clip);
	return clips;
}

const belt = s => ({ view: s.belt, turn: [0, 10, -20] });
const emptyHand = s => ({ view: s.belt, reach: s.reach.magazine, size: s.size.magazine }); // same grip as on a magazine there
const flung = s => ({ view: s.fling.at, turn: s.fling.turn }); // the old magazine on its way, thrown to the left
const pulled = (s, part = 1) => ({ move: s.magazine.out.map(v => v * part), rock: s.magazine.rock * Math.min(1, part * 1.5) });

// Rifles, submachine gun and sniper rifles: magazine from below.
function magazine(s) {
	const clips = {
		swap: {
			length: 1.85, raised: true,
			gun: [
				{ t: 0, pose: 'reload' }, { t: 0.36, pose: near(s, 'reload', [3, -6, 7, 0.1, -0.4, 0.2]) }, { t: 0.72, pose: near(s, 'reload_high', [5, 5, -9, -0.2, 0.3, 0.3]) },
				{ t: 1.16, pose: 'reload_high' }, { t: 1.46, pose: near(s, 'reload_seat', [-2, -8, 7, 0.1, -0.5, -0.2]) }, { t: 1.72, pose: 'reload_seat' }
			],
			kicks: [{ t: 0.27, v: TOUCH }, { t: 0.40, ...RIP }, { t: 1.55, ...SEAT }],
			magazine: [
				{ t: 0, at: 'seated' }, { t: 0.37, at: 'seated' },             // 0.40 sound: magazine out
				{ t: 1.0, at: belt(s), through: [pulled(s, 0.8), flung(s)], ease: 'fling' }, { t: 1.01, at: belt(s) },
				{ t: 1.62, at: 'seated', through: [pulled(s)] }               // 1.55 sound: magazine in, it is all but home then
			],
			left: [{ on: 'grip_left', from: 0, to: 0.04 }, { on: 'magazine', from: 0.27, to: END, arc: [0, -1.5, 0.5] }]
		},
		// No magazine in the gun and the old one already away: only a new one goes in. It shows up after MAGAZINE_APPEARS, in every
		// no_swap, while the hand with it is still below the screen. v.magazine_shown decides that, not the clip.
		no_swap: {
			length: 0.8, raised: true,
			gun: [{ t: 0, pose: 'reload' }, { t: 0.40, pose: near(s, 'reload_seat', [-2, -7, 6, 0.1, -0.4, -0.2]) }, { t: 0.66, pose: 'reload_seat' }],
			kicks: [{ t: 0.50, ...SEAT }],
			magazine: [{ t: 0, at: belt(s) }, { t: 0.18, at: belt(s) }, { t: 0.55, at: 'seated', through: [pulled(s)] }], // 0.50 sound: magazine in
			left: [{ on: 'magazine', from: 0, to: END }]
		}
	};
	if (s.charge) clips.cock = s.charge.lift ? bolt(s) : s.charge.hand === 'left' ? handle(s) : rack(s);
	return clips;
}

// Left hand pulls the charging handle and lets it fly.
function handle(s) {
	const d = s.charge.travel;
	return {
		length: 0.85, raised: true, settle: 0.1,
		gun: [{ t: 0, pose: 'reload_seat' }, { t: 0.36, pose: near(s, 'charge', [2, -4, 5, 0, -0.2, -0.3]) }, { t: 0.66, pose: near(s, 'charge', [-2, 6, -5, 0, 0.2, 0.5]) }, { t: 0.85, pose: 'charge' }],
		kicks: [{ t: 0.49, v: [10, 60, -50, 0, 4, 26] }, { t: 0.73, v: [-8, -130, 70, 0, 10, -42] }],
		parts: { charging_handle: { position: [{ t: 0.48, v: [0, 0, 0] }, { t: 0.60, v: [0, 0, d], ease: 'out' }, { t: 0.67, v: [0, 0, d] }, { t: 0.73, v: [0, 0, 0], ease: 'in' }] } }, // 0.50 back, 0.70 forward
		left: [{ on: 'magazine', from: 0, to: 0.02 }, { on: 'charge', from: 0.42, to: 0.655, arc: [-2.5, 0, 2] }, { on: { on: 'charge', offset: [-1.5, 0, d + 1] }, from: 0.76, to: END, ease: 'out' }]
	};
}

// Left hand goes back to the gun, right hand pulls back a bolt on the right side (AK) and lets it fly.
const support = { on: 'grip_left', from: 0.30, to: END, arc: [-1, -1, 0.5] };
function rack(s) {
	const d = s.charge.travel;
	return {
		length: 0.85, raised: true, settle: 0.1,
		gun: [{ t: 0, pose: 'reload_seat' }, { t: 0.36, pose: near(s, 'charge', [2, -4, 6, 0, -0.2, -0.3]) }, { t: 0.66, pose: near(s, 'charge', [-2, 6, -4, 0, 0.2, 0.5]) }, { t: 0.85, pose: 'charge' }],
		kicks: [{ t: 0.49, v: [-10, 70, 30, 0, 0, 30] }, { t: 0.72, v: [8, -130, -50, 0, 8, -44] }],
		parts: { charging_handle: { position: [{ t: 0.48, v: [0, 0, 0] }, { t: 0.60, v: [0, 0, d], ease: 'out' }, { t: 0.66, v: [0, 0, d] }, { t: 0.72, v: [0, 0, 0], ease: 'in' }] } }, // 0.50 back, 0.70 forward
		left: [{ on: 'magazine', from: 0, to: 0.02 }, support],
		right: [
			{ on: 'grip_right', from: 0, to: 0.08 }, { on: 'charge', from: 0.42, to: 0.645, arc: [2, 0, 0.5] },
			{ on: { on: 'charge', offset: [1.2, 0.2, d + 1] }, from: 0.75, to: END, ease: 'out' }
		]
	};
}

// Right hand works the bolt: up, back, forward, down. `shift` and `scale` fit it to the shoot animation.
export function boltTrack(s, t) {
	const [bone, lift] = s.charge.lift, d = s.charge.travel, parts = {};
	(parts[bone] ??= {}).rotation = [{ t: t[0], v: [0, 0, 0] }, { t: t[1], v: [0, 0, lift] }, { t: t[4], v: [0, 0, lift] }, { t: t[5], v: [0, 0, 0] }];
	(parts.charging_handle ??= {}).position = [{ t: t[1], v: [0, 0, 0] }, { t: t[2], v: [0, 0, d], ease: 'out' }, { t: t[3], v: [0, 0, d] }, { t: t[4], v: [0, 0, 0] }];
	return parts;
}
function bolt(s) {
	return {
		length: 1, raised: true, settle: 0.1,
		gun: [{ t: 0, pose: 'reload_seat' }, { t: 0.38, pose: 'charge' }],
		kicks: [{ t: 0.36, v: [0, 30, 110, 0, 4, 0] }, { t: 0.54, v: [0, 90, 0, 0, 8, 36] }, { t: 0.76, v: [0, -80, 0, 0, -6, -34] }, { t: 0.87, v: [0, -20, -100, 0, -4, 0] }],
		parts: boltTrack(s, [0.34, 0.44, 0.56, 0.66, 0.78, 0.88]),       // 0.50 sound: back, 0.70 sound: forward
		left: [{ on: 'magazine', from: 0, to: 0.02 }, support],
		right: [{ on: 'grip_right', from: 0, to: 0.06 }, { on: 'charge', from: 0.33, to: END, arc: [1.5, 0, 0.5] }]
	};
}

// P90: the magazine lies on top, between the sight rail above it and the stock behind it. So the hand lifts its rear end,
// slides it back over the stock, and only then takes it up. A new one goes in the same way, and the palm slams the rear end down:
// the hand winds up high, hits within a few hundredths, pushes the magazine a little too deep and the gun down with it.
function topPath(s) {
	const high = { view: s.belt, turn: [0, 0, 20] }, way = s.magazine.way.map(([back, tilt]) => ({ move: [0, 0, back], rock: -tilt }));
	const above = { move: s.magazine.clear, rock: -8 }, almost = way[0];
	const over = { on: 'smack', offset: [-0.8, 3, 1.8] }; // the palm, before the hit
	const pressed = { move: [0, -0.12, 0], rock: 0 }, HIT = { push: 78, lift: 150, quick: 0.035 };
	const slam = t => [{ t: t - 0.015, at: almost }, { t: t + 0.005, at: pressed, ease: 'linear' }, { t: t + 0.03, at: pressed }, { t: t + 0.13, at: 'seated' }];
	return { high, way, above, almost, over, HIT, slam };
}

function p90(s, stage) {
	const { high, way, above, almost, over, HIT, slam } = topPath(s);
	// Swing out from the side, then fold the forearm down toward the belt.
	// The palm follows the same locator as the magazine rotates.
	const side = stage.person === 'first' ? [-18, -13, 10] : undefined;
	const lifted = stage.person === 'first' ? [-6, -24, 2] : undefined;
	const swap = {
		length: 2.2, raised: true, settle: 0.1,
		gun: [
			{ t: 0, pose: 'reload' }, { t: 0.3, pose: near(s, 'reload', [2, 4, 4, 0, 0.3, 0.2]) }, { t: 0.75, pose: near(s, 'reload_high', [3, -4, -6, 0.1, -0.3, 0.2]) }, { t: 1.2, pose: 'reload_high' }, { t: 1.5, pose: near(s, 'reload_seat', [-2, 3, 4, 0, 0.2, 0]) },
			{ t: 1.8, pose: near(s, 'reload_seat', [1, 5, 2, 0, 0.5, 0.1]) }, { t: 2.1, pose: 'reload_seat' }
		],
		kicks: [{ t: 0.31, push: 26, lift: -60 }, { t: 1.55, push: 24, lift: -30 }, { t: 1.94, ...HIT }],
		magazine: [
			{ t: 0, at: 'seated' }, { t: 0.28, at: 'seated' },             // 0.30 sound: magazine out
			{ t: 0.92, at: high, through: [...way, above], ease: 'in' }, { t: 0.95, at: high },
			{ t: 1.66, at: almost, through: [above, ...way.slice(1).reverse()] },               // 1.60 sound: magazine on
			...slam(1.95)                                                  // 1.95 sound: the rear end clicks down
		],
		left: [
			{ on: 'grip_left', from: 0, to: 0.02 },
			{ on: 'magazine', from: 0.23, to: 0.46, shoulder: side, arc: [-3, 1.5, 1.5] },
			{ on: 'magazine', from: 0.62, to: 0.65, shoulder: lifted },
			{ on: 'magazine', from: 0.89, to: 1.02 },
			{ on: 'magazine', from: 1.2, to: 1.23, shoulder: lifted },
			{ on: 'magazine', from: 1.37, to: 1.64, shoulder: side },
			{ on: over, from: 1.83, to: 1.85 },
			{ on: 'smack', from: 1.94, to: END, ease: 'fall' }
		]
	};
	const no_swap = {
		length: 1.5, raised: true, settle: 0.1,
		gun: [{ t: 0, pose: 'reload' }, { t: 0.4, pose: 'reload_high' }, { t: 0.8, pose: near(s, 'reload_seat', [-2, 3, 4, 0, 0.2, 0]) }, { t: 1.1, pose: near(s, 'reload_seat', [1, 5, 2, 0, 0.5, 0.1]) }, { t: 1.4, pose: 'reload_seat' }],
		kicks: [{ t: 0.85, push: 24, lift: -30 }, { t: 1.24, ...HIT }],
		magazine: [
			{ t: 0, at: high }, { t: 0.34, at: high }, { t: 0.95, at: almost, through: [above, ...way.slice(1).reverse()] }, // 0.90 on
			...slam(1.25)                                        // 1.25 the rear end clicks down
		],
		left: [{ on: 'magazine', from: 0, to: 0.39 }, { on: 'magazine', from: 0.55, to: 0.58, shoulder: lifted },
			{ on: 'magazine', from: 0.71, to: 0.94, shoulder: side },
			{ on: over, from: 1.13, to: 1.15 }, { on: 'smack', from: 1.24, to: END, ease: 'fall' }]
	};
	const d = s.charge.travel;
	const cock = {
		length: 0.65, raised: true, settle: 0.08,
		gun: [{ t: 0, pose: 'reload_seat' }, { t: 0.26, pose: 'charge' }],
		kicks: [{ t: 0.26, v: [6, 40, -80, 0, 2, 32] }, { t: 0.54, v: [-6, -80, 50, 0, 4, -32] }],
		parts: { charging_handle: { position: [{ t: 0.24, v: [0, 0, 0] }, { t: 0.37, v: [0, 0, d], ease: 'out' }, { t: 0.48, v: [0, 0, d] }, { t: 0.55, v: [0, 0, 0], ease: 'in' }] } }, // 0.25 back, 0.55 forward
		left: [{ on: 'smack', from: 0, to: 0.01 }, { on: 'charge', from: 0.23, to: 0.46, arc: [-2, 0, 0] }, { on: { on: 'charge', offset: [-1.5, 0, d + 0.5] }, from: 0.58, to: END, ease: 'out' }]
	};
	return { swap, no_swap, cock };
}

// Pistol: the old magazine drops out by itself while the hand fetches the new one.
// The empty slide is held open by animation.firearm_slide_open on top of every clip, until the cock has taken over (v.slide_open in
// player.entity.json). The cock therefore starts with the slide at the same place and must not move it before SLIDE_HELD.
function pistol(s) {
	const back = 1.77; // the place of the slide in animation.firearm_slide_open
	const release = 0.55, jump = 0.94;
	const swap = {
		length: 1.6, raised: true,
		gun: [
			{ t: 0, pose: 'reload' },
			{ t: 0.41, pose: 'reload_dip' }, { t: 0.65, pose: 'reload_lift' },
			{ t: 0.96, pose: near(s, 'reload_high', [8, 8, -14, -0.5, 0.8, 0.5]) },
			{ t: 1.18, pose: near(s, 'reload_seat', [-2, -6, 6, 0, -0.2, 0]) },
			{ t: 1.42, pose: 'reload_seat' }
		],
		kicks: [{ t: release, v: [0, 130, -170, 0, 26, 0] }, { t: 1.25, ...SEAT }],
		magazine: [
			{ t: 0, at: 'seated' }, { t: 0.30, at: 'seated' },
			{ t: release, at: { move: s.magazine.clear }, ease: 'fall', fall: s.magazine.fall }, // 0.55 sound: magazine out
			{ t: jump, at: belt(s), jump: true }, { t: 1.28, at: 'seated', through: [pulled(s)] } // 1.25 sound: magazine in
		],
		left: [{ on: 'grip_left', from: 0, to: 0.10 }, { on: emptyHand(s), from: 0.5, to: jump, arc: [-1, 0, 0] }, { on: 'magazine', from: jump, to: END }]
	};
	const no_swap = {
		length: 0.8, raised: true,
		gun: [{ t: 0, pose: 'reload' }, { t: 0.40, pose: near(s, 'reload_seat', [-2, -6, 6, 0, -0.4, 0]) }, { t: 0.64, pose: 'reload_seat' }],
		kicks: [{ t: 0.50, ...SEAT }],
		magazine: [{ t: 0, at: belt(s) }, { t: 0.18, at: belt(s) }, { t: 0.54, at: 'seated', through: [pulled(s)] }], // 0.50 sound: magazine in
		left: [{ on: 'magazine', from: 0, to: END }]
	};
	const d = s.charge.travel;
	const cock = {
		length: 0.65, raised: true, settle: 0.08,
		gun: [{ t: 0, pose: 'reload_seat' }, { t: 0.28, pose: 'charge' }],
		kicks: [{ t: 0.29, v: [8, 90, -50, 0, 2, 30] }, { t: 0.49, v: [-6, -190, 50, 0, 4, -44] }],
		parts: {
			charging_handle: { position: [{ t: 0, v: [0, 0, back] }, { t: 0.28, v: [0, 0, back] }, { t: 0.37, v: [0, 0, d], ease: 'out' }, { t: 0.43, v: [0, 0, d] }, { t: 0.50, v: [0, 0, 0], ease: 'in' }] }, // 0.30 back, 0.50 forward
			hammer: { rotation: [{ t: 0, v: [-80, 0, 0] }, { t: 0.49, v: [-80, 0, 0] }, { t: 0.55, v: [0, 0, 0] }] }
		},
		left: [{ on: 'magazine', from: 0, to: 0.01 }, { on: 'charge', from: 0.27, to: 0.43, arc: [-2.5, 0, 1] }, { on: { on: 'charge', offset: [-1, 0.5, d + 1] }, from: 0.53, to: END, ease: 'out' }]
	};
	return { swap, no_swap, cock };
}

// Shotgun: the first clip plays once per shell, then the pump.
function shotgun(s) {
	const below = { move: [-0.4, -2.6, 2.6], rock: 12 }, gate = { move: [0, -1.0, 2.8], rock: 6 }, d = s.charge.travel;
	return {
		swap: {
			length: 0.75, repeat: true, raised: true,
			gun: [{ t: 0, pose: 'reload' }, { t: 0.38, pose: near(s, 'reload_seat', [2, -6, 6, 0, -0.3, 0]) }, { t: 0.56, pose: near(s, 'reload_seat', [-1, 2, -3, 0, 0.1, 0]) }, { t: 0.75, pose: 'reload' }],
			kicks: [{ t: 0.49, push: 34, lift: 120 }],
			hidden: [[0, 0.06]],
			magazine: [{ t: 0, at: { view: s.belt, turn: [20, 20, -20] } }, { t: 0.04, at: { view: s.belt, turn: [20, 20, -20] } }, { t: 0.54, at: 'seated', through: [below, gate] }], // 0.50 sound: shell in
			left: [{ on: 'magazine', from: 0, to: 0.44 }, { on: { on: 'shell_port', offset: [0, -0.4, -0.6] }, from: 0.50, to: 0.54, ease: 'in' }, { on: emptyHand(s), from: 0.74, to: END }],
			parts: { loading_port: { rotation: [{ t: 0.40, v: [0, 0, 0] }, { t: 0.46, v: [-27.5, 0, 0] }, { t: 0.55, v: [-27.5, 0, 0] }, { t: 0.62, v: [0, 0, 0] }] } }
		},
		cock: {
			length: 0.5, raised: true, settle: 0.08,
			gun: [{ t: 0, pose: 'reload' }, { t: 0.2, pose: 'charge' }],
			kicks: [{ t: 0.2, v: [4, 100, -30, 0, 12, 44] }, { t: 0.39, v: [-4, -110, 40, 0, -8, -46] }],
			parts: { slide: { position: [{ t: 0.20, v: [0, 0, 0] }, { t: 0.28, v: [0, 0, d], ease: 'out' }, { t: 0.33, v: [0, 0, d] }, { t: 0.41, v: [0, 0, 0] }] } }, // 0.20 back, 0.40 forward
			left: [{ on: emptyHand(s), from: 0, to: 0.01 }, { on: 'grip_left', from: 0.18, to: END }]
		}
	};
}

function throwTop(s, stage) {
	const { high, way, above, almost, slam } = topPath(s);
	const release = { view: s.fling.at.map((v, i) => i === 1 ? v + 4.5 : v), turn: [-57, 14, 25] };
	const follow = { ...emptyHand(s), view: release.view.map((v, i) => v + [-2.4, 0.55, -0.3][i]) };
	const jump = 0.88;
	return {
		length: 1.95, raised: true, settle: 0.08, loose: 0.55, cues: [0.25, 1.35, 1.7],
		gun: [
			{ t: 0, pose: 'reload' },
			{ t: 0.22, pose: near(s, 'reload', [3, 5, 5, 0, 0.4, 0.1]) },
			{ t: 0.51, pose: near(s, 'reload_high', [-5, -7, -7, -0.5, -0.5, 0.5]) },
			{ t: 0.76, pose: near(s, 'reload_high', [6, 5, 8, 0.5, 0.3, -0.2]) },
			{ t: 1.07, pose: 'reload_high' },
			{ t: 1.32, pose: near(s, 'reload_seat', [-4, 2, 5, 0.1, -0.2, 0]) },
			{ t: 1.6, pose: near(s, 'reload_seat', [2, 6, 3, 0, 0.6, 0]) },
			{ t: 1.84, pose: 'reload_seat' }
		],
		kicks: [
			{ t: 0.25, push: 33, lift: -90 }, { t: 0.54, v: [90, -85, 175, 19, -12, 0] },
			{ t: 1.35, push: 36, lift: -58 }, { t: 1.69, push: 91, lift: 170, quick: 0.035 }
		],
		magazine: [
			{ t: 0, at: 'seated' }, { t: 0.23, at: 'seated' },
			{ t: 0.57, at: release, through: [...way, above], ease: 'spin', fall: {
				center: stage.anchorInGun('magazine'), gravity: 560, spin: [520, -95, 360],
				land: jump, impulse: [-77, 20, -6]
			} },
			{ t: jump, at: high, jump: true }, { t: 0.93, at: high },
			{ t: 1.4, at: almost, through: [above, ...way.slice(1).reverse()] }, ...slam(1.7)
		],
		left: [
			{ on: 'grip_left', from: 0, to: 0.01 },
			{ on: 'magazine', from: 0.2, to: 0.57, arc: [-3, 1.5, 1] },
			{ on: follow, from: 0.63, to: 0.63, ease: 'out' },
			{ on: emptyHand(s), from: jump - 0.01, to: jump },
			{ on: 'magazine', from: 0.93, to: 1.4 },
			{ on: { on: 'smack', offset: [-0.8, 3, 1.8] }, from: 1.57, to: 1.59 },
			{ on: 'smack', from: 1.69, to: END, ease: 'fall' }
		]
	};
}

// The support hand brings the spare up behind the old prop. Leave a beat
// between the impact and the return so their silhouettes separate.
function pushOut(s, stage) {
	const hinged = !!s.magazine.rock, hit = 0.75, jump = 1.12;
	const contact = { move: [-0.35, -1.65, hinged ? 3.1 : 1.9], rock: hinged ? -9 : -5 };
	const ready = { move: [-1.1, -6.1, 1.3], rock: hinged ? -31 : -12 };
	const low = belt(s);
	if (stage.person === 'first') low.view = s.belt.map((v, i) => i === 1 ? v - 3 : v);
	return {
		length: 1.65, raised: true, cues: [hit, 1.4], loose: 0.7,
		gun: [
			{ t: 0, pose: 'reload' },
			{ t: 0.32, pose: near(s, 'reload_high', [3, 3, -6, 0, 0.55, -0.4]) },
			{ t: 0.67, pose: near(s, 'reload_high', [-1, -9, -10, 0.2, 1.65, -1.5]) },
			{ t: 0.84, pose: near(s, 'reload_high', [6, 4, -15, 0.5, 1.85, -1.7]) },
			{ t: 1.08, pose: near(s, 'reload_high', [1, -2, -4, 0.1, 0.8, -0.6]) },
			{ t: 1.32, pose: near(s, 'reload_seat', [-3, -8, 8, 0, -0.45, 0]) },
			{ t: 1.54, pose: 'reload_seat' }
		],
		kicks: [{ t: hit, v: [115, 175, -215, 13, 15, -22] }, { t: 1.4, push: 56, lift: 275 }],
		spare: [
			{ t: 0, at: low }, { t: 0.42, at: low },
			{ t: hit, at: contact, through: [{ move: [-1.8, -5.1, 3.6], rock: -18 }], ease: 'spin' },
			{ t: 0.83, at: { move: [-0.8, -2.8, 2.5], rock: -16 }, ease: 'out' },
			{ t: jump, at: ready }
		],
		magazine: [
			{ t: 0, at: 'seated' }, { t: hit, at: 'seated' },
			{ t: 0.86, at: pulled(s), ease: 'out', fall: {
				center: stage.anchorInGun('magazine'), gravity: 380, land: jump,
				impulse: [-15, -26, -22], spin: [-310, 50, 185]
			} },
			{ t: jump, at: ready, jump: true },
			{ t: 1.46, at: 'seated', through: [pulled(s)] }
		],
		left: [
			{ on: 'grip_left', from: 0, to: 0.035 },
			{ on: 'spare', from: 0.38, to: jump, arc: [-1.5, -1, 0.5] },
			{ on: 'magazine', from: jump, to: END }
		]
	};
}

// Show the spare broadside across the near edge of the seated magazine.
// The wrist sweeps up and left while the gun tips right. Let the old one
// turn over close to the gun as the hand dips for the return.
function knockAway(s, stage) {
	const hit = 0.72, jump = 1.2, seat = 1.53;
	const first = stage.person === 'first';
	const center = stage.anchorInGun('magazine');
	const curved = !!s.magazine.rock;
	const strike = near(s, 'reload', first && !curved ? [-3, -6, 7, 4, 2.75, 1.1] : [-5, -7, 19, 4, 1.45, 1.1]);
	const at = apply(stage.gunMatrix(strike), center);
	// A lower grip on a curved magazine brings the near edge closer to the camera.
	// For short straight magazines hold the base so the hand leaves the tip exposed.
	const gripDrop = 13.6 - center[1];
	const depth = first ? 3.2 * gripDrop : 1.4 * gripDrop - 0.55;
	const origin = add(at, curved ? [0, 0, depth] : [1.6, -1.15, -0.85]);
	const grip = curved ? 'spare' : { on: 'spare', offset: [-1.75, 0, 0] };
	const sweep = (offset, roll) => ({
		view: add(origin, offset),
		turn: [curved ? 16 : -9, 10, roll]
	});
	const low = belt(s);
	if (first) low.view = add(s.belt, [0, -3, 0]);
	const ready = { move: [-0.7, -6.8, 0.9], rock: curved ? -35 : -12 };
	return {
		length: 1.75, raised: true, cues: [hit, seat], loose: 0.55, drift: 0.5,
		gun: [
			{ t: 0, pose: 'reload' },
			{ t: 0.19, pose: near(s, 'reload', [-6, -14, 20, 1.8, 0.1, 0.7]) },
			{ t: 0.48, pose: strike },
			{ t: 0.68, pose: strike },
			{ t: 0.8, pose: near(s, 'reload', [-20, -2, 35, 3.8, 1.45, -0.6]) },
			{ t: 1.12, pose: near(s, 'reload', [-16, -5, 30, 3.9, 0.9, -0.25]) },
			{ t: 1.44, pose: near(s, 'reload_seat', [-5, -6, 9, 1.35, -0.15, 0]) },
			{ t: 1.66, pose: 'reload_seat' }
		],
		kicks: [{ t: hit, quick: 0.04, v: [-95, 65, -100, 19, 6, -9] }, { t: seat, push: 50, lift: 235 }],
		spare: [
			{ t: 0, at: low }, { t: 0.32, at: low },
			// Carry the wrist through the sideways pose on the way to contact.
			{ t: hit, at: sweep([-4, 1.05, 1.35], -76), through: [sweep([-5, 0.15, 3.65], -86)], ease: 'spin' },
			{ t: 0.84, at: sweep([-11.25, 1.2, 0.6], -53), ease: 'out' },
			{ t: 1.12, at: sweep([-6.8, -6, 1.1], -60), through: [sweep([-10.2, -2.9, 0.6], -51)], ease: 'in' },
			{ t: jump, at: ready, through: [], ease: 'spin' }
		],
		magazine: [
			{ t: 0, at: 'seated' }, { t: hit, at: 'seated' },
			{ t: 0.8, at: { view: add(at, [-0.85, 5.55, -2.7]), turn: [35, -10, -136] },
				through: [{ view: add(at, [-1.25, 1.6, -0.8]), turn: [28, 18, -94] }], ease: 'out',
				fall: { center, gravity: 305, spin: [90, -80, -435], land: jump, impulse: [3.5, 6, -8] } },
			{ t: jump, at: ready, jump: true },
			{ t: 1.4, at: pulled(s) }, { t: seat + 0.04, at: 'seated', ease: 'spin' }
		],
		right: first ? [
			{ on: 'grip_right', from: 0, to: 0.05 },
			{ on: 'grip_right', from: 0.42, to: 1.15, shoulder: [26, -14, 1] },
			{ on: 'grip_right', from: 1.66, to: END }
		] : undefined,
		left: [
			{ on: 'grip_left', from: 0, to: 0.03 },
			{ on: grip, from: 0.32, to: 0.84, shoulder: first ? [-20, -7, 6] : undefined, arc: [-1.8, -0.8, 0.5] },
			{ on: 'spare', from: 1.12, to: jump },
			{ on: 'magazine', from: jump, to: END }
		]
	};
}

// The dip sends the hand below frame. Let the prop leave on the upswing,
// then hold the high silhouette long enough to see the empty space.
function flingOut(s, stage) {
	const flick = 0.32, jump = 0.76, seat = 1.37;
	const low = belt(s);
	return {
		length: 1.6, raised: true, cues: [flick, seat], loose: 0.55, drift: 0.6,
		gun: [
			{ t: 0, pose: near(s, 'reload', [-3, -9, 13, 0.2, -0.45, 0]) },
			{ t: 0.19, pose: near(s, 'reload', [-7, -19, 26, 0.55, -1.1, 0.35]) },
			{ t: flick, pose: near(s, 'reload_high', [-8, -10, 5, 0.5, -0.2, -0.9]) },
			{ t: 0.43, pose: near(s, 'reload_high', [-3, 10, -13, 0.25, 1.15, -1.4]) },
			{ t: 0.61, pose: near(s, 'reload_high', [-6, 1, -3, 0.2, 0.25, -0.7]) },
			{ t: 0.87, pose: near(s, 'reload_high', [-5, 3, -6, 0.05, 0.4, -0.55]) },
			{ t: 1.12, pose: near(s, 'reload_high', [-7, -4, 1, 0.3, 0, -0.6]) },
			{ t: 1.32, pose: near(s, 'reload_seat', [-2, -3, 3, 0.15, -0.45, 0]) },
			{ t: 1.52, pose: 'reload_seat' }
		],
		kicks: [
			{ t: flick, v: [85, 330, -410, -11, 24, -15], quick: 0.055 },
			{ t: 0.435, v: [-45, -175, 220, 6, -12, 7] },
			{ t: seat, push: 62, lift: 255 }
		],
		magazine: [
			{ t: 0, at: 'seated' }, { t: flick, at: 'seated' },
			{ t: 0.41, at: pulled(s), ease: 'out', fall: {
				center: stage.anchorInGun('magazine'), gravity: 490, spin: [-620, 260, -940],
				land: jump, impulse: [-91, 5, -12]
			} },
			{ t: jump, at: low, jump: true }, { t: 0.81, at: low },
			{ t: 1.23, at: pulled(s), through: [{ move: [-1.8, -8.4, 1], rock: s.magazine.rock || -16 }], ease: 'smooth' },
			{ t: 1.41, at: 'seated', ease: 'in' }
		],
		left: [
			{ on: 'grip_left', from: 0, to: 0.01 },
			{ on: emptyHand(s), from: 0.31, to: jump, arc: [-2.5, -0.8, 0.5] },
			{ on: 'magazine', from: jump, to: END }
		]
	};
}

// Keep hold of the old prop all the way to the belt. A short shift at
// belt level separates putting it away from picking up the next one.
function retain(s) {
	const pocket = { view: s.belt.map((v, i) => i === 0 ? v + 2 : v), turn: [8, 4, -8] };
	return {
		length: 2.15, raised: true, cues: [0.5, 1.85], drift: 0.65,
		gun: [
			{ t: 0, pose: 'reload' },
			{ t: 0.4, pose: near(s, 'reload', [-6, -9, 25, -0.35, -0.3, 0.35]) },
			{ t: 0.76, pose: near(s, 'reload_high', [-9, -14, 36, -0.6, -0.3, 0.6]) },
			{ t: 1.24, pose: near(s, 'reload_high', [-7, -10, 31, -0.4, 0, 0.35]) },
			{ t: 1.69, pose: near(s, 'reload_seat', [-4, -5, 16, -0.1, -0.25, 0]) },
			{ t: 2.02, pose: 'reload_seat' }
		],
		kicks: [{ t: 0.34, v: [3, 18, -15, 0, 5, 0] }, { t: 0.5, push: 23, lift: -78 }, { t: 1.85, push: 33, lift: 145 }],
		magazine: [
			{ t: 0, at: 'seated' }, { t: 0.47, at: 'seated' },
			{ t: 1.04, at: pocket, through: [pulled(s), { move: [0, -8, 0.5] }], ease: 'out' },
			{ t: 1.26, at: belt(s) },
			{ t: 1.92, at: 'seated', through: [{ move: [-1.5, -7.6, 1.6], rock: -12 }, pulled(s)], ease: 'smooth' }
		],
		left: [
			{ on: 'grip_left', from: 0, to: 0.07 },
			{ on: 'magazine', from: 0.34, to: END, arc: [-0.45, -1, 0.4] }
		]
	};
}

function retainTop(s) {
	const { high, way, above, almost, slam } = topPath(s);
	const pocket = { view: s.belt.map((v, i) => i === 0 ? v + 2 : v), turn: [0, 0, 8] };
	return {
		length: 2.55, raised: true, settle: 0.1, cues: [0.4, 1.85, 2.25], drift: 0.65,
		gun: [
			{ t: 0, pose: 'reload' },
			{ t: 0.34, pose: near(s, 'reload', [-3, 2, -12, -0.25, 0.25, 0]) },
			{ t: 0.78, pose: near(s, 'reload_high', [-6, -3, -23, -0.4, 0.25, 0.2]) },
			{ t: 1.32, pose: near(s, 'reload_high', [-4, 2, -18, -0.2, 0.4, 0.45]) },
			{ t: 1.78, pose: near(s, 'reload_seat', [-2, 1, -8, 0, 0.2, 0.15]) },
			{ t: 2.12, pose: near(s, 'reload_seat', [1, 3, -2, 0, 0.3, 0]) },
			{ t: 2.43, pose: 'reload_seat' }
		],
		kicks: [{ t: 0.4, push: 19, lift: -44 }, { t: 1.85, push: 18, lift: -22 }, { t: 2.24, push: 58, lift: 105, quick: 0.04 }],
		magazine: [
			{ t: 0, at: 'seated' }, { t: 0.37, at: 'seated' },
			{ t: 1.06, at: pocket, through: [...way, above], ease: 'smooth' },
			{ t: 1.26, at: high },
			{ t: 1.91, at: almost, through: [above, ...way.slice(1).reverse()] }, ...slam(2.25)
		],
		left: [
			{ on: 'grip_left', from: 0, to: 0.04 },
			{ on: 'magazine', from: 0.29, to: 1.91, arc: [-2.5, 1.25, 1] },
			{ on: { on: 'smack', offset: [-1.1, 2.9, 1.8] }, from: 2.1, to: 2.12 },
			{ on: 'smack', from: 2.24, to: END, ease: 'fall' }
		]
	};
}
