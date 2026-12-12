// What happens when, per kind of reload. Times are in seconds of the authored clip; the game plays the clip
// faster or slower to fit the reload time of the gun.
//
// Clip lengths and the marked moments belong to the sounds in packs/BP/scripts/3Lists/AnimationList.js.
// Change one only together with the other.
//
// Places and poses are explained in clip.mjs, the numbers of the poses are in settings.json.
// Swap and no_swap have a second version ("empty") if a cock follows: the gun stays up, and a left hand that will work
// the charging handle ends next to it instead of back on the grip.

const END = Infinity;
// Sudden pushes on the gun by the magazine, along the way it moves (see kicks in clip.mjs).
const RIP = { push: 24, lift: -80 }, SEAT = { push: 36, lift: 120 };
const TOUCH = [0, 25, -20, 0, 8, 0]; // the hand grabs the magazine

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
const pulled = (s, part = 1) => ({ move: s.magazine.out.map(v => v * part), rock: s.magazine.rock * Math.min(1, part * 1.5) });

// Rifles, submachine gun and sniper rifles: magazine from below.
function magazine(s) {
	const chargeLeft = s.charge?.hand === 'left'; // a bolt on the right side is worked by the right hand, the left one stays on the gun
	const swap = empty => ({
		length: 2.25, end: empty ? 'ready' : 'hold',
		gun: [
			{ t: 0, pose: 'hold' }, { t: 0.36, pose: 'reload', ease: 'inout' }, { t: 0.50, pose: 'reload' }, { t: 0.98, pose: 'reload_high' },
			{ t: 1.16, pose: 'reload_high' }, { t: 1.50, pose: 'reload_seat' }, { t: 1.66, pose: 'reload_seat' },
			{ t: empty ? 2.0 : 2.1, pose: empty ? 'ready' : 'hold' }
		],
		kicks: [{ t: 0.27, v: TOUCH }, { t: 0.40, ...RIP }, { t: 1.55, ...SEAT }],
		magazine: [
			{ t: 0, at: 'seated' }, { t: 0.37, at: 'seated' },             // 0.40 sound: magazine out
			{ t: 0.80, at: belt(s), through: [pulled(s)] }, { t: 0.99, at: belt(s) },
			{ t: 1.62, at: 'seated', through: [pulled(s)] }               // 1.55 sound: magazine in, it is all but home then
		],
		left: [
			{ on: 'grip_left', from: 0, to: 0.04 }, { on: 'magazine', from: 0.27, to: 1.66, arc: [0, -1.5, 0.5] },
			...(empty && chargeLeft ? [{ on: 'charge', from: 2.22, to: END, arc: [-2.5, 0, 2] }] : [{ on: 'grip_left', from: 2.02, to: END, arc: [-1, -1.5, 0.5] }])
		]
	});
	// No magazine in the gun and the old one already away: only a new one goes in.
	const noSwap = empty => ({
		length: 1, end: empty ? 'ready' : 'hold', loosen: 0.2,
		gun: [{ t: 0, pose: 'hold' }, { t: 0.24, pose: 'reload_seat', ease: 'inout' }, { t: 0.46, pose: 'reload_seat' }, { t: empty ? 0.85 : 0.92, pose: empty ? 'ready' : 'hold' }],
		kicks: [{ t: 0.35, ...SEAT }],
		hidden: [[0, 0.1]],
		magazine: [{ t: 0, at: belt(s) }, { t: 0.03, at: belt(s) }, { t: 0.38, at: 'seated', through: [pulled(s)] }], // 0.35 sound: magazine in
		left: [
			{ on: 'magazine', from: 0, to: 0.46 },
			...(empty && chargeLeft ? [{ on: 'charge', from: 0.97, to: END, arc: [-2.5, 0, 2] }] : [{ on: 'grip_left', from: 0.84, to: END, arc: [-1, -1.5, 0.5] }])
		]
	});
	const clips = { swap: swap(false), no_swap: noSwap(false) };
	if (s.charge?.lift) clips.cock = bolt(s);
	else if (s.charge) Object.assign(clips, { swap_empty: swap(true), no_swap_empty: noSwap(true), cock: chargeLeft ? handle(s) : rack(s) });
	return clips;
}

// Left hand pulls the charging handle and lets it fly.
function handle(s) {
	const d = s.charge.travel;
	return {
		length: 1, start: 'ready', tighten: 0.3,
		gun: [{ t: 0, pose: 'ready' }, { t: 0.32, pose: 'charge' }, { t: 0.62, pose: 'charge' }, { t: 0.94, pose: 'hold' }],
		kicks: [{ t: 0.40, v: [0, 30, -30, 0, 0, 14] }, { t: 0.63, v: [0, -60, 30, 0, 6, -24] }],
		parts: { charging_handle: { position: [{ t: 0.38, v: [0, 0, 0] }, { t: 0.50, v: [0, 0, d], ease: 'out' }, { t: 0.57, v: [0, 0, d] }, { t: 0.63, v: [0, 0, 0], ease: 'in' }] } }, // 0.40 back, 0.60 forward
		left: [{ on: 'charge', from: 0, to: 0.555 }, { on: { on: 'charge', offset: [-1.5, 0, d + 1] }, from: 0.64, to: 0.65, ease: 'out' }, { on: 'grip_left', from: 0.94, to: END, arc: [-2, -1, 1] }]
	};
}

// Right hand pulls back a bolt on the right side (AK) and lets it fly.
function rack(s) {
	const d = s.charge.travel;
	return {
		length: 1, start: 'ready',
		gun: [{ t: 0, pose: 'ready' }, { t: 0.30, pose: 'charge' }, { t: 0.66, pose: 'charge' }, { t: 0.96, pose: 'hold' }],
		kicks: [{ t: 0.40, v: [0, 40, 0, 0, 0, 20] }, { t: 0.62, v: [0, -60, -20, 0, 4, -26] }],
		parts: { charging_handle: { position: [{ t: 0.38, v: [0, 0, 0] }, { t: 0.50, v: [0, 0, d], ease: 'out' }, { t: 0.56, v: [0, 0, d] }, { t: 0.62, v: [0, 0, 0], ease: 'in' }] } }, // 0.40 back, 0.60 forward
		right: [
			{ on: 'grip_right', from: 0, to: 0.02 }, { on: 'charge', from: 0.32, to: 0.545, arc: [2, 0, 0.5] },
			{ on: { on: 'charge', offset: [1.2, 0.2, d + 1] }, from: 0.63, to: 0.64, ease: 'out' }, { on: 'grip_right', from: 0.92, to: END, arc: [1.5, 0, 0.5] }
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
		length: 1,
		gun: [{ t: 0, pose: 'hold' }, { t: 0.26, pose: 'charge', ease: 'inout' }, { t: 0.80, pose: 'charge' }, { t: 0.98, pose: 'hold' }],
		kicks: [{ t: 0.28, v: [0, 20, 60, 0, 0, 0] }, { t: 0.46, v: [0, 50, 0, 0, 6, 22] }, { t: 0.68, v: [0, -40, 0, 0, -4, -20] }, { t: 0.78, v: [0, -10, -50, 0, 0, 0] }],
		parts: boltTrack(s, [0.24, 0.34, 0.46, 0.56, 0.68, 0.78]),       // 0.40 sound: back, 0.60 sound: forward
		right: [{ on: 'grip_right', from: 0, to: 0.02 }, { on: 'charge', from: 0.23, to: 0.79, arc: [1.5, 0, 0.5] }, { on: 'grip_right', from: 0.97, to: END, arc: [1.5, 0, 0.5] }]
	};
}

// P90: the magazine lies on top, between the sight rail above it and the stock behind it. So the hand lifts its rear end,
// slides it back over the stock, and only then takes it up. A new one goes in the same way, and the palm slams the rear end down:
// the hand winds up high, hits within a few hundredths, pushes the magazine a little too deep and the gun down with it.
function p90(s) {
	const high = { view: s.belt, turn: [0, 0, 20] }, way = s.magazine.way.map(([back, tilt]) => ({ move: [0, 0, back], rock: -tilt }));
	const above = { move: s.magazine.clear, rock: -8 }, almost = way[0];
	const over = { on: 'smack', offset: [-0.6, 4.6, 1.2] }; // the palm, before the hit
	const pressed = { move: [0, -0.12, 0], rock: 0 }, HIT = { push: 70, lift: 110, quick: 0.03 };
	const slam = t => [{ t: t - 0.015, at: almost }, { t: t + 0.005, at: pressed, ease: 'linear' }, { t: t + 0.03, at: pressed }, { t: t + 0.13, at: 'seated' }];
	const swap = empty => ({
		length: 2.25, end: empty ? 'ready' : 'hold',
		gun: [
			{ t: 0, pose: 'hold' }, { t: 0.27, pose: 'reload', ease: 'inout' }, { t: 0.42, pose: 'reload' }, { t: 0.9, pose: 'reload_high' }, { t: 1.2, pose: 'reload_high' },
			{ t: 1.5, pose: 'reload_seat' }, { t: 2.02, pose: 'reload_seat' }, { t: 2.22, pose: empty ? 'ready' : 'hold' }
		],
		kicks: [{ t: 0.31, push: 16, lift: -35 }, { t: 1.55, push: 16, lift: -15 }, { t: 1.94, ...HIT }],
		magazine: [
			{ t: 0, at: 'seated' }, { t: 0.28, at: 'seated' },             // 0.30 sound: magazine out
			{ t: 0.92, at: high, through: [...way, above], ease: 'in' }, { t: 0.95, at: high },
			{ t: 1.66, at: almost, through: [above, ...way.slice(1).reverse()] },               // 1.60 sound: magazine on
			...slam(1.95)                                                  // 1.95 sound: the rear end clicks down
		],
		left: [
			{ on: 'grip_left', from: 0, to: 0.02 }, { on: 'magazine', from: 0.23, to: 1.64, arc: [-3, 1.5, 1.5] }, { on: over, from: 1.83, to: 1.85 },
			{ on: 'smack', from: 1.94, to: 2.0, ease: 'fall' },
			...(empty ? [{ on: 'charge', from: 2.22, to: END, arc: [-2, 0, 0] }] : [{ on: 'grip_left', from: 2.22, to: END, arc: [-2.5, 1.5, 0] }])
		]
	});
	const noSwap = empty => ({
		length: 1.6, end: empty ? 'ready' : 'hold', loosen: 0.25,
		gun: [{ t: 0, pose: 'hold' }, { t: 0.4, pose: 'reload_high' }, { t: 0.8, pose: 'reload_seat' }, { t: 1.3, pose: 'reload_seat' }, { t: 1.55, pose: empty ? 'ready' : 'hold' }],
		kicks: [{ t: 0.85, push: 16, lift: -15 }, { t: 1.24, ...HIT }],
		hidden: [[0, 0.12]],
		magazine: [
			{ t: 0, at: high }, { t: 0.24, at: high }, { t: 0.95, at: almost, through: [above, ...way.slice(1).reverse()] }, // 0.90 on
			...slam(1.25)                                        // 1.25 the rear end clicks down
		],
		left: [
			{ on: 'magazine', from: 0, to: 0.94 }, { on: over, from: 1.13, to: 1.15 }, { on: 'smack', from: 1.24, to: 1.30, ease: 'fall' },
			...(empty ? [{ on: 'charge', from: 1.55, to: END, arc: [-2, 0, 0] }] : [{ on: 'grip_left', from: 1.54, to: END, arc: [-2.5, 1.5, 0] }])
		]
	});
	const d = s.charge.travel;
	const cock = {
		length: 0.5, start: 'ready', tighten: 0.18,
		gun: [{ t: 0, pose: 'ready' }, { t: 0.12, pose: 'charge' }, { t: 0.32, pose: 'charge' }, { t: 0.48, pose: 'hold' }],
		kicks: [{ t: 0.12, v: [0, 20, -50, 0, 0, 20] }, { t: 0.41, v: [0, -30, 20, 0, 0, -18] }],
		parts: { charging_handle: { position: [{ t: 0.09, v: [0, 0, 0] }, { t: 0.22, v: [0, 0, d], ease: 'out' }, { t: 0.33, v: [0, 0, d] }, { t: 0.40, v: [0, 0, 0], ease: 'in' }] } }, // 0.10 back, 0.40 forward
		left: [{ on: 'charge', from: 0, to: 0.31 }, { on: 'grip_left', from: 0.48, to: END, arc: [-2, 0, 0.5] }]
	};
	return { swap: swap(false), swap_empty: swap(true), no_swap: noSwap(false), no_swap_empty: noSwap(true), cock };
}

// Pistol: the old magazine drops out by itself while the hand fetches the new one.
function pistol(s) {
	const back = 1.77; // an empty pistol is locked open this far
	const open = empty => empty ? { parts: { charging_handle: { position: [{ t: 0, v: [0, 0, back] }] }, hammer: { rotation: [{ t: 0, v: [-80, 0, 0] }] } } } : {};
	const fallen = { move: [0, -16, 1.5], rock: -12 };
	const tail = (t, empty) => empty ? [{ on: 'charge', from: t + 0.1, to: END, arc: [-2.5, 0, 1] }] : [{ on: 'grip_left', from: t, to: END, arc: [-1, -1, 0] }];
	const swap = empty => ({
		length: 2, end: empty ? 'ready' : 'hold', ...open(empty),
		gun: [
			{ t: 0, pose: 'hold' }, { t: 0.5, pose: 'reload' }, { t: 0.78, pose: 'reload' }, { t: 0.95, pose: 'reload_high' }, { t: 1.12, pose: 'reload_seat' }, { t: 1.35, pose: 'reload_seat' },
			{ t: empty ? 1.75 : 1.85, pose: empty ? 'ready' : 'hold' }
		],
		kicks: [{ t: 0.78, v: [0, 40, 50, 0, 16, 0] }, { t: 1.15, ...SEAT }],
		magazine: [
			{ t: 0, at: 'seated' }, { t: 0.78, at: 'seated' }, { t: 0.94, at: fallen, ease: 'fall' },  // 0.80 sound: magazine out
			{ t: 0.95, at: belt(s), jump: true }, { t: 1.17, at: 'seated', through: [pulled(s)] } // 1.15 sound: magazine in
		],
		left: [{ on: 'grip_left', from: 0, to: 0.16 }, { on: emptyHand(s), from: 0.6, to: 0.94, arc: [-1, 0, 0] }, { on: 'magazine', from: 0.95, to: 1.34, ease: 'linear' }, ...tail(1.8, empty)]
	});
	const noSwap = empty => ({
		length: 1, end: empty ? 'ready' : 'hold', loosen: 0.25, ...open(empty),
		gun: [{ t: 0, pose: 'hold' }, { t: 0.3, pose: 'reload_seat' }, { t: 0.62, pose: 'reload_seat' }, { t: 0.95, pose: empty ? 'ready' : 'hold' }],
		kicks: [{ t: 0.50, ...SEAT }],
		hidden: [[0, 0.12]],
		magazine: [{ t: 0, at: belt(s) }, { t: 0.1, at: belt(s) }, { t: 0.54, at: 'seated', through: [pulled(s)] }],
		left: [{ on: 'magazine', from: 0, to: 0.62 }, ...tail(0.88, empty)]
	});
	const d = s.charge.travel;
	const cock = {
		length: 0.5, start: 'ready', tighten: 0.18,
		gun: [{ t: 0, pose: 'ready' }, { t: 0.1, pose: 'charge' }, { t: 0.3, pose: 'charge' }, { t: 0.48, pose: 'hold' }],
		kicks: [{ t: 0.12, v: [0, 60, -20, 0, 0, 20] }, { t: 0.31, v: [0, -110, 10, 0, 0, -26] }],
		parts: {
			charging_handle: { position: [{ t: 0.09, v: [0, 0, back] }, { t: 0.18, v: [0, 0, d], ease: 'out' }, { t: 0.24, v: [0, 0, d] }, { t: 0.31, v: [0, 0, 0], ease: 'in' }] }, // 0.10 back, 0.30 forward
			hammer: { rotation: [{ t: 0.30, v: [-80, 0, 0] }, { t: 0.36, v: [0, 0, 0] }] }
		},
		left: [{ on: 'charge', from: 0, to: 0.24 }, { on: { on: 'charge', offset: [-1, 0.5, d + 1] }, from: 0.31, to: 0.315, ease: 'out' }, { on: 'grip_left', from: 0.47, to: END, arc: [-2, 0, 0.5] }]
	};
	return { swap: swap(false), swap_empty: swap(true), no_swap: noSwap(false), no_swap_empty: noSwap(true), cock };
}

// Shotgun: one shell per loop, then the pump.
function shotgun(s) {
	const below = { move: [-0.4, -2.6, 2.6], rock: 12 }, gate = { move: [0, -1.0, 2.8], rock: 6 }, d = s.charge.travel;
	return {
		swap: {
			length: 0.75, loop: true, start: 'ready', end: 'ready', still: false, around: true,
			gun: [{ t: 0, pose: 'reload' }, { t: 0.40, pose: 'reload_seat' }, { t: 0.56, pose: 'reload_seat' }, { t: 0.75, pose: 'reload' }],
			kicks: [{ t: 0.50, push: 22, lift: 70 }],
			hidden: [[0, 0.06], [0.56, 0.75]],
			magazine: [{ t: 0, at: { view: s.belt, turn: [20, 20, -20] } }, { t: 0.04, at: { view: s.belt, turn: [20, 20, -20] } }, { t: 0.54, at: 'seated', through: [below, gate] }], // 0.50 sound: shell in
			left: [{ on: 'magazine', from: 0, to: 0.44 }, { on: { on: 'shell_port', offset: [0, -0.4, -0.6] }, from: 0.50, to: 0.54, ease: 'in' }, { on: emptyHand(s), from: 0.74, to: END }],
			parts: { loading_port: { rotation: [{ t: 0.40, v: [0, 0, 0] }, { t: 0.46, v: [-27.5, 0, 0] }, { t: 0.55, v: [-27.5, 0, 0] }, { t: 0.62, v: [0, 0, 0] }] } }
		},
		cock: {
			length: 0.4, start: 'ready', tighten: 0.14,
			gun: [{ t: 0, pose: 'ready' }, { t: 0.1, pose: 'charge' }, { t: 0.26, pose: 'charge' }, { t: 0.39, pose: 'hold' }],
			kicks: [{ t: 0.11, v: [0, 60, 0, 0, 8, 30] }, { t: 0.30, v: [0, -50, 0, 0, -6, -30] }],
			parts: { slide: { position: [{ t: 0.10, v: [0, 0, 0] }, { t: 0.18, v: [0, 0, d], ease: 'out' }, { t: 0.23, v: [0, 0, d] }, { t: 0.31, v: [0, 0, 0] }] } }, // 0.10 back, 0.30 forward
			left: [{ on: 'grip_left', from: 0, to: END }]
		}
	};
}
