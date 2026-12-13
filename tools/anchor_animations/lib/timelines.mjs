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

const END = Infinity;
// Sudden pushes on the gun by the magazine, along the way it moves (see kicks in clip.mjs).
const RIP = { push: 38, lift: -130 }, SEAT = { push: 46, lift: 230 };
const TOUCH = [8, 34, -30, 0, 10, 0]; // the hand grabs the magazine
// A pose a little beside another one: [yaw, pitch, roll, right, up, back]. Before every contact the gun leans into it and afterwards
// it gives way, so that it is always on the way somewhere.
export const near = (s, name, by) => s.poses[name].map((v, i) => v + by[i]);

export function reloadClips(stage) {
	const s = stage.settings, make = { magazine, p90, pistol, shotgun }[s.reload];
	if (!make) throw new Error(`Unknown reload style "${s.reload}"`);
	const clips = make(s, stage), last = clip => clip.length;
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
		// No magazine in the gun and the old one already away: only a new one goes in.
		no_swap: {
			length: 0.8, raised: true,
			gun: [{ t: 0, pose: 'reload' }, { t: 0.40, pose: near(s, 'reload_seat', [-2, -7, 6, 0.1, -0.4, -0.2]) }, { t: 0.66, pose: 'reload_seat' }],
			kicks: [{ t: 0.50, ...SEAT }],
			hidden: [[0, 0.2]],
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
function p90(s) {
	const high = { view: s.belt, turn: [0, 0, 20] }, way = s.magazine.way.map(([back, tilt]) => ({ move: [0, 0, back], rock: -tilt }));
	const above = { move: s.magazine.clear, rock: -8 }, almost = way[0];
	const over = { on: 'smack', offset: [-0.6, 4.6, 1.2] }; // the palm, before the hit
	const pressed = { move: [0, -0.12, 0], rock: 0 }, HIT = { push: 78, lift: 150, quick: 0.035 };
	const slam = t => [{ t: t - 0.015, at: almost }, { t: t + 0.005, at: pressed, ease: 'linear' }, { t: t + 0.03, at: pressed }, { t: t + 0.13, at: 'seated' }];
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
			{ on: 'grip_left', from: 0, to: 0.02 }, { on: 'magazine', from: 0.23, to: 1.64, arc: [-3, 1.5, 1.5] }, { on: over, from: 1.83, to: 1.85 },
			{ on: 'smack', from: 1.94, to: END, ease: 'fall' }
		]
	};
	const no_swap = {
		length: 1.5, raised: true, settle: 0.1,
		gun: [{ t: 0, pose: 'reload' }, { t: 0.4, pose: 'reload_high' }, { t: 0.8, pose: near(s, 'reload_seat', [-2, 3, 4, 0, 0.2, 0]) }, { t: 1.1, pose: near(s, 'reload_seat', [1, 5, 2, 0, 0.5, 0.1]) }, { t: 1.4, pose: 'reload_seat' }],
		kicks: [{ t: 0.85, push: 24, lift: -30 }, { t: 1.24, ...HIT }],
		hidden: [[0, 0.36]],
		magazine: [
			{ t: 0, at: high }, { t: 0.34, at: high }, { t: 0.95, at: almost, through: [above, ...way.slice(1).reverse()] }, // 0.90 on
			...slam(1.25)                                        // 1.25 the rear end clicks down
		],
		left: [{ on: 'magazine', from: 0, to: 0.94 }, { on: over, from: 1.13, to: 1.15 }, { on: 'smack', from: 1.24, to: END, ease: 'fall' }]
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
// Empty slide lock is held by animation.pistol_slide_back (when v.locks_slide_open && !v.firearm_has_ammo && !v.should_start_cock),
// then handed off seamlessly to cock at t=0 when v.should_start_cock turns true.
function pistol(s) {
	const back = 1.77; // matches animation.pistol_slide_back's locked-open slide position
	const dropMid = { move: [-0.6, -4.5, 0.5], rock: -8 };
	const fallen = { move: [-2.2, -16, 1.5], rock: -22 };
	const swap = {
		length: 1.6, raised: true,
		gun: [
			{ t: 0, pose: 'reload' },
			{ t: 0.48, pose: near(s, 'reload', [10, 14, -20, -0.8, 1.2, 0.6]) },
			{ t: 0.72, pose: near(s, 'reload', [-6, -12, 16, -0.4, 0.4, 0.2]) },
			{ t: 0.96, pose: near(s, 'reload_high', [8, 8, -14, -0.5, 0.8, 0.5]) },
			{ t: 1.18, pose: near(s, 'reload_seat', [-2, -6, 6, 0, -0.2, 0]) },
			{ t: 1.42, pose: 'reload_seat' }
		],
		kicks: [{ t: 0.72, v: [0, 130, -170, 0, 26, 0] }, { t: 1.25, ...SEAT }],
		magazine: [
			{ t: 0, at: 'seated' }, { t: 0.68, at: 'seated' }, { t: 0.94, at: fallen, through: [dropMid], ease: 'fall' },  // 0.80 sound: magazine out
			{ t: 0.95, at: belt(s), jump: true }, { t: 1.28, at: 'seated', through: [pulled(s)] } // 1.25 sound: magazine in
		],
		left: [{ on: 'grip_left', from: 0, to: 0.16 }, { on: emptyHand(s), from: 0.6, to: 0.94, arc: [-1, 0, 0] }, { on: 'magazine', from: 0.95, to: END, ease: 'linear' }]
	};
	const no_swap = {
		length: 0.8, raised: true,
		gun: [{ t: 0, pose: 'reload' }, { t: 0.40, pose: near(s, 'reload_seat', [-2, -6, 6, 0, -0.4, 0]) }, { t: 0.64, pose: 'reload_seat' }],
		kicks: [{ t: 0.50, ...SEAT }],
		hidden: [[0, 0.2]],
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
