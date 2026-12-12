// What happens when, per kind of reload. Times are in seconds of the authored clip; the game plays the clip
// faster or slower to fit the reload time of the gun.
//
// Clip lengths and the marked moments belong to the sounds in packs/BP/scripts/3Lists/AnimationList.js.
// Change one only together with the other.
//
// Places and poses are explained in clip.mjs, the numbers of the poses are in settings.json.
// Every swap and no_swap has a second version ("empty"): it ends next to the charging handle instead of
// back on the grip, because a cock follows.

const END = Infinity;
// Sudden pushes on the gun: [yaw, pitch, roll, right, up, back] per second.
const RIP = [0, -70, 60, 0, -22, 0], SEAT = [0, 120, -70, 0, 34, 0], TOUCH = [0, 25, -20, 0, 8, 0];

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
	const chargeLeft = s.charge?.hand === 'left';
	const swap = empty => ({
		length: 2.25, end: empty ? 'ready' : 'hold',
		gun: [
			{ t: 0, pose: 'hold' }, { t: 0.36, pose: 'reload', ease: 'inout' }, { t: 0.50, pose: 'reload' }, { t: 0.98, pose: 'reload_high' },
			{ t: 1.16, pose: 'reload_high' }, { t: 1.50, pose: 'reload_seat' }, { t: 1.66, pose: 'reload_seat' },
			{ t: empty ? 2.0 : 2.1, pose: empty ? 'ready' : 'hold' }
		],
		kicks: [{ t: 0.27, v: TOUCH }, { t: 0.40, v: RIP }, { t: 1.55, v: SEAT }],
		magazine: [
			{ t: 0, at: 'seated' }, { t: 0.37, at: 'seated' },             // 0.40 sound: magazine out
			{ t: 0.50, at: pulled(s), ease: 'out' }, { t: 0.80, at: belt(s), ease: 'in' }, { t: 0.92, at: belt(s) },
			{ t: 1.34, at: pulled(s, 0.8), ease: 'out' }, { t: 1.42, at: pulled(s, 0.5) }, { t: 1.55, at: 'seated', ease: 'in' } // 1.55 sound: magazine in
		],
		left: [
			{ on: 'grip_left', from: 0, to: 0.04 }, { on: 'magazine', from: 0.27, to: 1.66, arc: [0, -1.5, 0.5] },
			...(empty ? [{ on: 'charge', from: 2.22, to: END, arc: [-2.5, 0, 2] }] : [{ on: 'grip_left', from: 2.02, to: END, arc: [-1, -1.5, 0.5] }])
		]
	});
	// No magazine in the gun and the old one already away: only a new one goes in.
	const noSwap = empty => ({
		length: 1, end: empty ? 'ready' : 'hold', loosen: 0.2,
		gun: [{ t: 0, pose: 'hold' }, { t: 0.24, pose: 'reload_seat', ease: 'inout' }, { t: 0.46, pose: 'reload_seat' }, { t: empty ? 0.85 : 0.92, pose: empty ? 'ready' : 'hold' }],
		kicks: [{ t: 0.35, v: SEAT }],
		hidden: [[0, 0.1]],
		magazine: [{ t: 0, at: belt(s) }, { t: 0.04, at: belt(s) }, { t: 0.22, at: pulled(s, 0.8), ease: 'out' }, { t: 0.35, at: 'seated', ease: 'in' }], // 0.35 sound: magazine in
		left: [
			{ on: 'magazine', from: 0, to: 0.46 },
			...(empty ? [{ on: 'charge', from: 0.97, to: END, arc: [-2.5, 0, 2] }] : [{ on: 'grip_left', from: 0.84, to: END, arc: [-1, -1.5, 0.5] }])
		]
	});
	const clips = { swap: swap(false), no_swap: noSwap(false) };
	if (chargeLeft) Object.assign(clips, { swap_empty: swap(true), no_swap_empty: noSwap(true), cock: handle(s) });
	else if (s.charge) clips.cock = bolt(s);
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

// P90: the magazine lies on top, the left hand comes over it.
function p90(s) {
	const high = { view: s.belt, turn: [0, 0, 20] };
	const swap = empty => ({
		length: 2.25, end: empty ? 'ready' : 'hold',
		gun: [
			{ t: 0, pose: 'hold' }, { t: 0.27, pose: 'reload', ease: 'inout' }, { t: 0.42, pose: 'reload' }, { t: 0.9, pose: 'reload_high' }, { t: 1.2, pose: 'reload_high' },
			{ t: 1.5, pose: 'reload_seat' }, { t: 2.0, pose: 'reload_seat' }, { t: 2.2, pose: empty ? 'ready' : 'hold' }
		],
		kicks: [{ t: 0.31, v: [0, 60, -40, 0, 20, 0] }, { t: 1.60, v: [0, -50, 20, 0, -14, 0] }, { t: 1.95, v: [0, -110, 30, 0, -30, 0] }],
		magazine: [
			{ t: 0, at: 'seated' }, { t: 0.28, at: 'seated' },             // 0.30 sound: magazine out
			{ t: 0.48, at: pulled(s), ease: 'out' }, { t: 0.85, at: high, ease: 'in' }, { t: 0.95, at: high },
			{ t: 1.38, at: pulled(s, 0.8), ease: 'out' }, { t: 1.60, at: { move: [0, 0.35, 0.2], rock: 3 }, ease: 'in' }, // 1.60 sound: magazine on
			{ t: 1.88, at: { move: [0, 0.35, 0.2], rock: 3 } }, { t: 1.95, at: 'seated', ease: 'in' }  // 1.95 sound: palm on top
		],
		left: [
			{ on: 'grip_left', from: 0, to: 0.02 }, { on: 'magazine', from: 0.23, to: 1.64, arc: [-3, 1.5, 1.5] }, { on: { on: 'smack', offset: [-0.5, 1.8, 0] }, from: 1.80, to: 1.84, ease: 'smooth' },
			{ on: 'smack', from: 1.95, to: 1.99, ease: 'in' },
			...(empty ? [{ on: 'charge', from: 2.22, to: END, arc: [-2, 0, 0] }] : [{ on: 'grip_left', from: 2.2, to: END, arc: [-2.5, 0, 0] }])
		]
	});
	const noSwap = empty => ({
		length: 1.6, end: empty ? 'ready' : 'hold', loosen: 0.25,
		gun: [{ t: 0, pose: 'hold' }, { t: 0.4, pose: 'reload_high' }, { t: 0.8, pose: 'reload_seat' }, { t: 1.3, pose: 'reload_seat' }, { t: 1.55, pose: empty ? 'ready' : 'hold' }],
		kicks: [{ t: 0.90, v: [0, -50, 20, 0, -14, 0] }, { t: 1.25, v: [0, -110, 30, 0, -30, 0] }],
		hidden: [[0, 0.12]],
		magazine: [
			{ t: 0, at: high }, { t: 0.2, at: high }, { t: 0.68, at: pulled(s, 0.8), ease: 'out' }, { t: 0.90, at: { move: [0, 0.35, 0.2], rock: 3 }, ease: 'in' }, // 0.90 on
			{ t: 1.18, at: { move: [0, 0.35, 0.2], rock: 3 } }, { t: 1.25, at: 'seated', ease: 'in' }   // 1.25 palm
		],
		left: [
			{ on: 'magazine', from: 0, to: 0.94 }, { on: { on: 'smack', offset: [-0.5, 1.8, 0] }, from: 1.10, to: 1.14 }, { on: 'smack', from: 1.25, to: 1.29, ease: 'in' },
			...(empty ? [{ on: 'charge', from: 1.55, to: END, arc: [-2, 0, 0] }] : [{ on: 'grip_left', from: 1.52, to: END, arc: [-2.5, 0, 0] }])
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
		kicks: [{ t: 0.78, v: [0, 40, 50, 0, 16, 0] }, { t: 1.15, v: SEAT }],
		magazine: [
			{ t: 0, at: 'seated' }, { t: 0.78, at: 'seated' }, { t: 0.94, at: fallen, ease: 'fall' },  // 0.80 sound: magazine out
			{ t: 0.95, at: belt(s), jump: true }, { t: 1.08, at: pulled(s, 0.75) }, { t: 1.15, at: 'seated', ease: 'in' } // 1.15 sound: magazine in
		],
		left: [{ on: 'grip_left', from: 0, to: 0.16 }, { on: emptyHand(s), from: 0.6, to: 0.94, arc: [-1, 0, 0] }, { on: 'magazine', from: 0.95, to: 1.34, ease: 'linear' }, ...tail(1.8, empty)]
	});
	const noSwap = empty => ({
		length: 1, end: empty ? 'ready' : 'hold', loosen: 0.25, ...open(empty),
		gun: [{ t: 0, pose: 'hold' }, { t: 0.3, pose: 'reload_seat' }, { t: 0.62, pose: 'reload_seat' }, { t: 0.95, pose: empty ? 'ready' : 'hold' }],
		kicks: [{ t: 0.50, v: SEAT }],
		hidden: [[0, 0.12]],
		magazine: [{ t: 0, at: belt(s) }, { t: 0.1, at: belt(s) }, { t: 0.36, at: pulled(s, 0.75), ease: 'out' }, { t: 0.50, at: 'seated', ease: 'in' }],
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
			kicks: [{ t: 0.50, v: [0, 70, -50, 0, 16, -14] }],
			hidden: [[0, 0.06], [0.56, 0.75]],
			magazine: [{ t: 0, at: { view: s.belt, turn: [20, 20, -20] } }, { t: 0.04, at: { view: s.belt, turn: [20, 20, -20] } }, { t: 0.34, at: below, ease: 'out' }, { t: 0.43, at: gate }, { t: 0.50, at: 'seated', ease: 'in' }], // 0.50 sound: shell in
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
