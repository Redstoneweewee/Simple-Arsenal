// Iron sights with their small parts: clamps, screws, knurled knobs, scales. Sizes in mm, see lib.mjs for the axes.
// line: height of the sight line, foot: what the sight stands on, z: where it stands. The side towards the eye (+z) carries the marks.

// A knob with ribs around it. along: 'x', 'y' or 'z'; [c, d]: its middle on the other two axes, as in Gun.tube.
export function knob(g, name, mat, r, span, mid, { along = 'x', ribs = 8, rib = 'seam', n = 8, w = 0.45, out = 0.35 } = {}) {
	g.tube(name, mat, r, span, mid, { along, n });
	const [a, b] = [Math.min(...span) + 0.5, Math.max(...span) - 0.5], at = { x: [0, ...mid], y: [mid[0], 0, mid[1]], z: [...mid, 0] }[along];
	for (let i = 0; i < ribs / 2; i++) { const t = (i + 0.5) * 360 / ribs, R = r + out; g.at(at, { x: [t, 0, 0], y: [0, t, 0], z: [0, 0, t] }[along], () => along === 'x' ? g.box(name + '_rib', rib, [a, b], [-w, w], [-R, R]) : along === 'y' ? g.box(name + '_rib', rib, [-w, w], [a, b], [-R, R]) : g.box(name + '_rib', rib, [-w, w], [-R, R], [a, b])); }
	return g;
}
// An open ring around z, to look through.
export function ring(g, name, mat, r, inner, [z0, z1], [cx, cy] = [0, 0], n = 12, from = 0, to = n) {
	const w = r * Math.tan(Math.PI / n); for (let i = from; i < to; i++) g.at([cx, cy, 0], [0, 0, i * 360 / n], () => g.box(name, mat, [-w, w], [inner, r], [z0 - (i % 2) * 0.08, z1 + (i % 2) * 0.08])); return g;
}
const dot = (g, mat, x, y, z, r = 0.8) => g.tube('mark', mat, r, [z - 0.4, z + 0.18], [x, y]);
const screwBack = (g, x, y, z, r = 1.3) => { g.tube('screw', 'steel', r, [z - 0.5, z + 0.35], [x, y]); g.box('screw_slot', 'seam', [x - r * 0.8, x + r * 0.8], [y - 0.28, y + 0.28], [z, z + 0.5], { turn: [0, 0, 30] }); };
// The foot that grips a rail: jaws on both sides, a cross bolt with a slot, a nut.
function clamp(g, mat, foot, [z0, z1], w, jaws) {
	g.bev('sight_base', mat, [-w - 0.8, w + 0.8], [foot - 1, foot + 3], [z0, z1], 1.1); g.box('sight_base_line', 'seam', [-w - 0.95, w + 0.95], [foot + 0.5, foot + 1], [z0 + 1, z1 - 1]);
	if (!jaws) return; const z = (z0 + z1) / 2, x = w + 2.4;
	g.both(s => { g.box('sight_jaw', mat, [s * (w + 0.4), s * x], [foot - 5, foot + 1.6], [z0 + 1.6, z1 - 1.6]); g.box('sight_jaw_edge', mat, [s * (w - 0.6), s * (x - 0.6)], [foot - 6.2, foot - 4.8], [z0 + 2.4, z1 - 2.4]); for (const q of [-4, 4]) g.box('sight_jaw_cut', 'seam', [s * w, s * (x + 0.12)], [foot - 3.6, foot + 1], [z + q - 0.4, z + q + 0.4]); });
	g.tube('cross_bolt', 'steel', 2, [x - 0.4, x + 1.5], [foot - 2, z], { along: 'x' }); g.box('screw_slot', 'seam', [x + 1, x + 1.7], [foot - 3.7, foot - 0.3], [z - 0.35, z + 0.35], { turn: [30, 0, 0] }); g.tube('cross_nut', 'steel', 2, [-x - 1.6, -x + 0.4], [foot - 2, z], { along: 'x', n: 6 });
}
// The two looks the user likes, measured on their first M4A1 and AKM (1 mm = 0.0317 units of the pack).
// Like the first M4A1: a small plate with a round hole between two tall straight ears, a pin through both and a knob on the left.
export function plateRear(g, line, foot, z, { mat = 'dark', jaws = true } = {}) {
	return g.group('rear_sight', () => {
		clamp(g, mat, foot, [z - 9, z + 8], 6.6, jaws); const low = Math.max(foot + 1, line - 13); g.bev('rs_block', mat, [-7.4, 7.4], [low, line - 8.4], [z - 5.4, z + 4.6], 1.2, { along: 'x', corners: [1, 1, 0, 0] }); if (low > foot + 3) g.box('rs_stem', 'metal', [-5, 5], [foot + 1, low + 0.5], [z - 7, z + 3.6]);
		g.both(s => g.bev('rs_ear', mat, [s * 5, s * 7.6], [line - 9.4, line + 7.6], [z - 5, z + 5], 2.6, { along: 'x', corners: [1, 1, 0, 0] }));
		ring(g, 'rs_plate', 'metal', 3.8, 2.5, [z - 0.6, z + 0.6], [0, line], 16); g.both(s => g.box('rs_plate', 'metal', [s * 2.5, s * 3.76], [line - 5, line], [z - 0.55, z + 0.55])); g.box('rs_plate', 'metal', [-3.7, 3.7], [line - 5, line - 2.5], [z - 0.5, z + 0.5]);
		g.tube('rs_roller', 'metal', 2.3, [-4.5, 4.5], [line - 6, z], { along: 'x' }); g.tube('rs_hinge', 'steel', 1.6, [-8.3, 8.3], [line - 6, z], { along: 'x' }); g.tube('rs_dial', 'steel', 2.5, [-12.6, -8.2], [line - 6, z], { along: 'x' });
	});
}
// How much bigger or smaller a front sight has to be than on the first M4A1 and AKM to look the same from the eye. eye: units between eye and rear sight.
const far = (z, rear, eye, was, most = 1.6) => Math.min(most, Math.max(0.55, (eye + (rear - z) * 0.0317) / was));
const tip = (g, line, z, k, w = 0.95) => { g.box('fs_post', 'dark', [-w * k, w * k], [line - 7 * k, line - 1.8 * k], [z - w * k, z + w * k]); g.box('fs_dot', 'green', [-w * k, w * k], [line - 1.9 * k, line], [z - w * k, z + w * k]); };
// Its front sight: a thin post with a green tip between two straight prongs.
export function prongFront(g, line, foot, z, rear, { mat = 'dark', jaws = true, base = true } = {}) {
	const k = far(z, rear, 2.55, 13.96), w = Math.max(6.6, 8.2 * k);
	return g.group('front_sight', () => {
		if (base) clamp(g, mat, foot, [z - 8, z + 8], 6.6, jaws);
		g.box('fs_tower', mat, [-Math.min(6, 7 * k), Math.min(6, 7 * k)], [foot + 1, line - 7 * k], [z - 5, z + 5]); g.box('fs_bar', mat, [-8.1 * k, 8.1 * k], [line - 7.6 * k, line - 6 * k], [z - 5.6, z + 5.6]);
		g.both(s => g.bev('fs_prong', mat, [s * 5.7 * k, s * 8.2 * k], [line - 7.7 * k, line + 6 * k], [z - 5.8, z + 5.8], 2.4 * k, { along: 'x', corners: [1, 1, 0, 0] }));
		g.tube('fs_nut', 'metal', 1.9 * k, [line - 6.1 * k, line - 5 * k], [0, z], { along: 'y' }); tip(g, line, z, k);
	});
}
// Like the first AKM: a low flat block with a narrow notch. The dot of the front sight stands just above it.
export function blockRear(g, line, z, { mat = 'dark' } = {}) {
	g.both(s => g.box('rs_notch', mat, [s * 1.05, s * 6.6], [line - 4, line - 1.6], [z - 4, z])); g.box('rs_block', mat, [-6.6, 6.6], [line - 7.4, line - 3.9], [z - 5.4, z]); g.both(s => g.tube('rs_button', 'metal', 1.8, s > 0 ? [6.4, 8.3] : [-8.3, -6.4], [line - 6.2, z - 2.4], { along: 'x' }));
}
// Its front sight: a post with a green tip in a round guard that is open at the top.
export function roundFront(g, line, foot, z, rear, { mat = 'metal', eye = 5.5 } = {}) {
	const k = far(z, rear, eye, 15.6), mid = line - 2.5 * k; g.box('fs_stand', mat, [-5 * k, 5 * k], [foot, mid - 6 * k], [z - 9, z + 9]); ring(g, 'fs_guard', mat, 7.6 * k, 4.8 * k, [z - 9, z + 9], [0, mid], 16, 2, 15);
	g.tube('fs_nut', 'metal', 1.9 * k, [mid - 5 * k, mid - 3.4 * k], [0, z], { along: 'y' }); tip(g, line, z, k);
}
// ---- One of their own for every other gun, after the real one, with the thickness, sizes and green tip of the two above ----
const post = (g, line, foot, z, k, mat = 'dark') => { g.box('fs_tower', mat, [-Math.min(6, 6 * k), Math.min(6, 6 * k)], [foot + 1, line - 6.6 * k], [z - 5, z + 5]); tip(g, line, z, k); };
const plate = (g, line, z, r, hole, low, w = r) => { ring(g, 'rs_plate', 'metal', r, hole, [z - 0.6, z + 0.6], [0, line], 16); g.box('rs_plate', 'metal', [-w * 0.98, w * 0.98], [low, line - hole], [z - 0.5, z + 0.5]); g.both(s => g.box('rs_plate', 'metal', [s * hole, s * w * 0.98], [line - hole - 0.1, line], [z - 0.55, z + 0.55])); };
// AR-15: plastic folding sights. A wide hole, and ears that bend over it like a tulip.
export function tulipRear(g, line, foot, z, { mat = 'dark' } = {}) {
	return g.group('rear_sight', () => {
		clamp(g, mat, foot, [z - 10, z + 9], 7.4, true); g.bev('rs_block', mat, [-8.4, 8.4], [foot + 1, line - 6], [z - 7, z + 6], 1.6, { along: 'x', corners: [1, 1, 0, 0] });
		g.both(s => { g.box('rs_ear', mat, [s * 6, s * 8.6], [line - 7, line + 1], [z - 5.5, z + 5.5]); g.at([s * 7.3, line + 0.6, z], [0, 0, s * 32], () => g.box('rs_ear', mat, [-1.3, 1.3], [-0.6, 6.4], [-5.2, 5.2])); });
		plate(g, line, z, 4.5, 3.1, line - 6.2);
	});
}
export function tulipFront(g, line, foot, z, rear, { mat = 'dark' } = {}) {
	const k = far(z, rear, 2.55, 13.96);
	return g.group('front_sight', () => {
		clamp(g, mat, foot, [z - 9, z + 9], 7.4, true); post(g, line, foot, z, k, mat); g.box('fs_bar', mat, [-8.6 * k, 8.6 * k], [line - 7.6 * k, line - 5.8 * k], [z - 6, z + 6]);
		g.both(s => { g.box('fs_ear', mat, [s * 6.2 * k, s * 8.6 * k], [line - 7 * k, line + 1.4 * k], [z - 5.6, z + 5.6]); g.at([s * 7.4 * k, line + k, z], [0, 0, s * 35], () => g.box('fs_ear', mat, [-1.2 * k, 1.2 * k], [-0.6 * k, 5.4 * k], [-5.3, 5.3])); });
	});
}
// HK417: a drum standing upright that you look through, between two low cheeks. The front post stands in a closed ring.
export function drumRear(g, line, foot, z, { mat = 'dark' } = {}) {
	return g.group('rear_sight', () => {
		clamp(g, mat, foot, [z - 9, z + 9], 7, true); g.tube('rs_drum', 'metal', 6, [Math.max(foot + 2, line - 7.4), line - 2.4], [0, z], { along: 'y', n: 12 }); g.tube('rs_drum', 'metal', 6, [line + 2.4, line + 4.6], [0, z], { along: 'y', n: 12 }); g.tube('rs_cap', 'steel', 4.4, [line + 4.4, line + 6], [0, z], { along: 'y', n: 12 });
		g.both(s => { g.box('rs_drum', 'metal', [s * 2.4, s * 5.95], [line - 2.5, line + 2.5], [z - 2, z + 2]); g.box('rs_drum', 'metal', [s * 2.4, s * 4.4], [line - 2.5, line + 2.5], [z - 4.5, z + 4.5]); g.bev('rs_cheek', mat, [s * 6.6, s * 9], [foot + 1, line + 0.6], [z - 5.4, z + 5.4], 2.4, { along: 'x', corners: [1, 1, 0, 0] }); });
		ring(g, 'rs_hole', 'metal', 3.7, 2.4, [z + 4.4, z + 5.4], [0, line], 16);
	});
}
export function ringFront(g, line, foot, z, rear, { mat = 'dark', r = 7.6, wall = 1.7, deep = 6, jaws = true } = {}) {
	const k = far(z, rear, 2.55, 13.96);
	return g.group('front_sight', () => { if (jaws !== null) clamp(g, mat, foot, [z - 8, z + 8], 6.6, jaws); g.box('fs_tower', mat, [-Math.min(5.5, 5.5 * k), Math.min(5.5, 5.5 * k)], [foot + 1, line - (r - wall) * k], [z - 5, z + 5]); ring(g, 'fs_ring', mat, r * k, (r - wall) * k, [z - deep, z + deep], [0, line], 16); tip(g, line, z, k); });
}
// UMP45: a big thin ring that flips up between two short sloping ears, on a long foot. Its front post stands in a deep tunnel.
export function flipRear(g, line, foot, z, { mat = 'dark' } = {}) {
	return g.group('rear_sight', () => {
		clamp(g, mat, foot, [z - 13, z + 9], 7, false); g.both(s => { g.box('rs_ear', mat, [s * 5.6, s * 8.2], [foot + 1, line - 3], [z - 9, z + 5]); g.at([s * 6.9, line - 3, z + 5], [-24, 0, 0], () => g.box('rs_ear', mat, [-1.28, 1.28], [-5, 0], [-13, 0])); });
		plate(g, line, z, 4.9, 3.5, line - 8, 3.2); g.tube('rs_hinge', 'steel', 1.7, [-9.2, 9.2], [line - 7, z], { along: 'x' });
	});
}
// AWM: a round disc with a small hole on a thin stalk, no ears. The front blade stands free between two low stubs.
export function discRear(g, line, foot, z, { mat = 'dark' } = {}) {
	return g.group('rear_sight', () => {
		clamp(g, mat, foot, [z - 8, z + 7], 6.6, true); g.box('rs_stalk', mat, [-2.6, 2.6], [foot + 1, line - 5], [z - 3.2, z + 1.4]); ring(g, 'rs_disc', mat, 7.2, 4.2, [z - 1.6, z + 1.6], [0, line], 16); ring(g, 'rs_disc_inner', 'metal', 4.5, 2.3, [z - 1, z + 1], [0, line], 16);
		g.tube('rs_side_knob', 'steel', 2.2, [6.8, 10.4], [line, z], { along: 'x' });
	});
}
export function bladeFront(g, line, foot, z, rear, { mat = 'dark', jaws = false } = {}) {
	const k = far(z, rear, 2.55, 13.96, 2.1);
	return g.group('front_sight', () => { clamp(g, mat, foot, [z - 11, z + 9], 6, jaws); post(g, line, foot, z, k, mat); g.box('fs_bar', mat, [-6.6 * k, 6.6 * k], [line - 7.6 * k, line - 5.6 * k], [z - 6, z + 6]); g.both(s => g.box('fs_stub', mat, [s * 4.6 * k, s * 6.6 * k], [line - 6 * k, line - 2.6 * k], [z - 6, z + 6])); });
}
// MK13: slim folding sights. A small ring on a narrow leaf with a wheel on each side, and front prongs that spread like a V.
export function slimRear(g, line, foot, z, { mat = 'dark' } = {}) {
	return g.group('rear_sight', () => {
		clamp(g, mat, foot, [z - 8, z + 8], 6.6, true); g.bev('rs_block', mat, [-5.4, 5.4], [foot + 1, line - 6.6], [z - 5, z + 5], 1.4, { along: 'x', corners: [1, 1, 0, 0] });
		plate(g, line, z, 4.1, 2.6, line - 8, 3); g.tube('rs_hinge', 'metal', 2.1, [-6, 6], [line - 6.8, z], { along: 'x' }); g.both(s => g.tube('rs_wheel', 'steel', 3.1, s > 0 ? [5.9, 8.3] : [-8.3, -5.9], [line - 6.8, z], { along: 'x' }));
	});
}
export function spreadFront(g, line, foot, z, rear, { mat = 'dark' } = {}) {
	const k = far(z, rear, 2.55, 13.96);
	return g.group('front_sight', () => { clamp(g, mat, foot, [z - 8, z + 8], 6.6, true); post(g, line, foot, z, k, mat); g.box('fs_bar', mat, [-5.6 * k, 5.6 * k], [line - 7.6 * k, line - 5.8 * k], [z - 5, z + 5]); g.both(s => g.at([s * 4.6 * k, line - 7 * k, z], [0, 0, -s * 20], () => g.box('fs_prong', mat, [-1.1 * k, 1.1 * k], [0, 12 * k], [-5, 5]))); });
}
// P90: two square posts with a wide gap between them. The front post stands between short thick walls.
export function gapRear(g, line, foot, z, { mat = 'dark' } = {}) {
	return g.group('rear_sight', () => {
		clamp(g, mat, foot, [z - 9, z + 7], 7.6, false); g.bev('rs_block', mat, [-7.8, 7.8], [foot + 1, line - 4.4], [z - 5, z + 4], 1.6, { corners: [1, 1, 0, 0] }); g.both(s => g.bev('rs_post', mat, [s * 2.9, s * 6.2], [line - 4.6, line + 1.4], [z - 5, z + 4], 1.2, { corners: s > 0 ? [0, 1, 0, 0] : [1, 0, 0, 0] }));
	});
}
export function wallFront(g, line, foot, z, rear, { mat = 'dark' } = {}) {
	const k = far(z, rear, 2.55, 13.96);
	return g.group('front_sight', () => { clamp(g, mat, foot, [z - 8, z + 8], 7.6, false); post(g, line, foot, z, k, mat); g.box('fs_bar', mat, [-9 * k, 9 * k], [line - 7.6 * k, line - 5.8 * k], [z - 6, z + 6]); g.both(s => g.bev('fs_wall', mat, [s * 5.4 * k, s * 9 * k], [line - 7 * k, line + 2 * k], [z - 6, z + 6], 1.8 * k, { corners: s > 0 ? [0, 1, 0, 0] : [1, 0, 0, 0] })); });
}
// AK-47: the block has a wide round notch and raised shoulders, the front guard closes over the post.
export function notchRear(g, line, z, { mat = 'dark' } = {}) {
	g.both(s => { g.box('rs_notch', mat, [s * 1.9, s * 7.4], [line - 4.4, line - 1.4], [z - 4, z]); g.box('rs_shoulder', mat, [s * 4.6, s * 7.4], [line - 1.5, line - 0.2], [z - 4, z]); g.at([s * 1.9, line - 4.4, z - 2], [0, 0, 45], () => g.box('rs_notch', mat, [-0.8, 0.8], [-0.8, 0.8], [-1.95, 1.95])); }); g.box('rs_block', mat, [-7.4, 7.4], [line - 7.4, line - 4.3], [z - 5.4, z]); g.both(s => g.tube('rs_button', 'steel', 1.8, s > 0 ? [7.2, 9.3] : [-9.3, -7.2], [line - 5.8, z - 2.4], { along: 'x' }));
}
export function closedFront(g, line, foot, z, rear, { mat = 'metal', eye = 5.5 } = {}) {
	const k = far(z, rear, eye, 15.6), mid = line - 1.4 * k; g.box('fs_stand', mat, [-5 * k, 5 * k], [foot, mid - 5.4 * k], [z - 9, z + 9]); ring(g, 'fs_guard', mat, 7.4 * k, 5.4 * k, [z - 9, z + 9], [0, mid], 16); tip(g, line, z, k);
}
// Remington 870: a thin leaf with an open V, and a round bead on a ramp.
export function veeRear(g, line, z, { mat = 'dark' } = {}) {
	g.box('rs_leaf', mat, [-7.4, 7.4], [line - 7.4, line - 4.6], [z - 2.4, z]); g.both(s => { g.box('rs_leaf', mat, [s * 4.4, s * 7.4], [line - 4.7, line - 1.7], [z - 2.4, z]); g.at([s * 0.5, line - 4.6, z], [0, 0, s * 36.6], () => g.box('rs_leaf', mat, s > 0 ? [0, 4.86] : [-4.86, 0], [-2.4, 0], [-2.35, -0.05])); });
}
export function beadFront(g, line, foot, z, rear, { mat = 'dark', eye = 5.5 } = {}) {
	const k = far(z, rear, eye, 15.6, 2); g.box('fs_blade', mat, [-1.3 * k, 1.3 * k], [foot, line - 1.8 * k], [z - 5, z + 1]); g.at([0, line - 5 * k, z + 1], [30, 0, 0], () => g.box('fs_slope', mat, [-1.28 * k, 1.28 * k], [-5, 0], [-2, 13])); g.tube('fs_bead', 'green', 1.6 * k, [z - 3, z + 1.6], [0, line - 0.6 * k]);
}
// Pistol sights: a block in a dovetail with a notch and two white dots, and a blade with one.
export function pistolRear(g, line, foot, z, { mat = 'dark', w = 7.8 } = {}) {
	return g.group('rear_sight', () => {
		g.box('rs_dovetail', 'metal', [-w - 0.5, w + 0.5], [foot - 1, foot + 1.4], [z - 5.6, z + 4.6]); g.bev('rs_block', mat, [-w, w], [foot + 1, line - 3.4], [z - 6.6, z + 3.4], 1.1);
		g.both(s => {
			g.box('rs_post', mat, [s * 1.75, s * w], [line - 3.6, line], [z - 1.4, z + 3.4]); g.at([0, line, z - 1.2], [-26, 0, 0], () => g.box('rs_slope', mat, [s * 1.8, s * (w - 0.1)], [-3, 0], [-5.4, 0])); dot(g, 'white', s * 4.7, line - 2.3, z + 3.4, 1.25); ring(g, 'rs_dot_ring', 'seam', 1.7, 1.2, [z + 3.2, z + 3.5], [s * 4.7, line - 2.3], 8);
			g.box('rs_edge', 'steel', [s * 2, s * (w - 0.3)], [line - 0.12, line + 0.12], [z + 2.6, z + 3.5]); for (let i = 0; i < 3; i++) g.box('rs_cut', 'seam', [s * (w - 0.6), s * (w + 0.15)], [foot + 1.6, line - 0.9], [z - 3.6 + i * 2.2, z - 2.8 + i * 2.2]);
		});
		for (let i = 0; i < 3; i++) g.box('rs_line', 'seam', [-w + 1, w - 1], [foot + 1.7 + i * 0.8, foot + 2 + i * 0.8], [z + 3.3, z + 3.55]); knob(g, 'rs_screw', 'steel', 1.7, [w - 0.3, w + 1.4], [foot + 2.9, z - 1.6], { along: 'x', ribs: 6 }); g.tube('rs_top_screw', 'steel', 1.5, [line - 4, line - 3.1], [0, z - 3.4], { along: 'y' }); g.box('screw_slot', 'seam', [-1.2, 1.2], [line - 3.3, line - 2.95], [z - 3.7, z - 3.1]);
	});
}
export function pistolFront(g, line, foot, z, { mat = 'dark' } = {}) {
	return g.group('front_sight', () => {
		g.bev('fs_base', mat, [-4.4, 4.4], [foot - 1, foot + 2], [z - 9, z + 8], 1); g.box('fs_blade', mat, [-1.6, 1.6], [foot + 1, line], [z - 4, z + 2]); g.at([0, line - 3, z + 1.9], [34, 0, 0], () => g.box('fs_ramp', mat, [-1.55, 1.55], [-3, 0], [0, 8])); dot(g, 'green', 0, line - 1.5, z + 2, 1.2);
		for (let i = 0; i < 4; i++) g.at([0, line - 3, z + 1.9], [34, 0, 0], () => g.box('fs_line', 'seam', [-1.6, 1.6], [-0.4, 0.15], [2.6 + i * 1.4, 3 + i * 1.4])); g.both(s => g.pin(s, 1.6, foot + 3, z - 1.4, 0.8, 'steel'));
	});
}
