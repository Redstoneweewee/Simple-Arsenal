// The four scopes of the pack, remodelled: housings with turrets, clamps, screws and marks on their sides. trial.mjs puts them on the guns.
// Sizes in mm with 0 in the middle of the view: x right, y up, z towards the eye. 32 mm = 1 unit of the pack, and the top of the rail is at y = -35.84.
//   ads: what is in the bone scope_ads_ring, the only part drawn once fully aimed through the ACOG and the sniper scope.
//        Turrets and mounting block go into its child scope_ads_ring_sides: ray tracing has no scope mask that cuts them out of the view, so they are hidden there.
import { Gun } from './lib.mjs';
import { placement } from '../convert_gun/lib/source.mjs';
import { element, group, round } from '../convert_gun/lib/project.mjs';
import { knob as ribbed, ring } from './irons.mjs';

const knob = (g, name, mat, r, span, mid, o) => ribbed(g, name, mat, r, span, mid, { ...o, ribs: 8, w: 1 }); // few wide ribs
export const U = 32, WINDOW = 20, EYE = 0.1; // WINDOW: radius of the window of both red dots, EYE: z of the eye behind them, in units
const RAIL = -35.84, MID = [6, 21.12, 0];
const COLORS = {
	body: { color: '#2b2e33', kind: 'metal' }, bodylight: { color: '#3d4249', kind: 'metal' }, deep: { color: '#1b1d20', kind: 'metal', calm: 0.6 }, inner: { color: '#0f1012', kind: 'flat' }, grey: { color: '#565c63', kind: 'metal' },
	mark: { color: '#d8d6c8', kind: 'flat' }, red: { color: '#c8281e', kind: 'flat' }, amber: { color: '#d08a2a', kind: 'flat' }, green: { color: '#7dbb3a', kind: 'flat' }, glass: { color: '#1c2b3a', kind: 'plastic' }, glasslight: { color: '#3f6076', kind: 'flat' }
};
// A hollow cone around z out of n plates: outside radius r0 at z0 to r1 at z1 (z1 in front), t thick.
function hollow(g, name, mat, r0, r1, z0, z1, t, { n = 16, from = 0, to = n } = {}) {
	const long = Math.hypot(z0 - z1, r0 - r1), lean = Math.atan2(r1 - r0, z0 - z1) * 180 / Math.PI, half = Math.max(r0, r1) * Math.tan(Math.PI / n);
	for (let i = from; i < to; i++) g.at([0, 0, 0], [0, 0, i * 360 / n], () => g.at([0, (r0 + r1) / 2, (z0 + z1) / 2], [lean, 0, 0], () => g.box(name, mat, [-half, half], [-t, 0], [-long / 2 - (i % 2) * 0.08, long / 2 + (i % 2) * 0.08])));
}
const around = (g, n, r, z, f, start = 0) => { for (let i = 0; i < n; i++) g.at([0, 0, z], [0, 0, start + i * 360 / n], () => f(i, r)); };
const hexBolt = (g, s, x, y, z, r = 3) => { if (r < 3) return; // only the big ones on the clamp
	 g.tube('bolt', 'steel', r, s > 0 ? [x - 0.5, x + 1.6] : [-x - 1.6, -x + 0.5], [y, z], { along: 'x', n: 6 }); g.box('bolt_socket', 'hole', [s * x, s * (x + 1.75)], [y - r * 0.42, y + r * 0.42], [z - r * 0.42, z + r * 0.42], { turn: [30, 0, 0] }); };
const text = (g, s, x, y, z, widths, h = 1.5, mat = 'mark') => { let at = z; for (const w of widths) { g.box('letter', mat, [s * (x - 0.3), s * (x + 0.18)], [y, y + h], [at, at + w]); at += w + 0.9; } }; // looks like small print
// The clamp on the rail, z from front to rear.
function mount(g, [z0, z1], { w = 14, bolts = [], lever = 0 } = {}) {
	g.bev('mount', 'body', [-w, w], [RAIL + 1, RAIL + 7.4], [z0, z1], 1.8); g.both(s => { g.box('mount_jaw', 'deep', [s * 9.8, s * (w + 1.2)], [RAIL - 4.6, RAIL + 2.6], [z0 + 2, z1 - 2]); g.box('mount_line', 'seam', [s * w, s * (w + 1.35)], [RAIL + 0.4, RAIL + 1.2], [z0 + 2, z1 - 2]); });
	for (const z of bolts) { hexBolt(g, 1, w + 1.2, RAIL - 0.8, z, 3.4); g.tube('mount_nut', 'steel', 2.8, [-w - 2.6, -w - 1], [RAIL - 0.8, z], { along: 'x', n: 6 }); }
	if (lever) { g.tube('lever_pivot', 'steel', 3.6, [-w - 4, -w - 1], [RAIL - 0.6, lever], { along: 'x' }); g.box('lever', 'grey', [-w - 3.6, -w - 1.6], [RAIL - 3, RAIL + 1.6], [lever - 2, lever + 21]); g.box('lever_end', 'grey', [-w - 5.4, -w - 1.6], [RAIL - 3.4, RAIL + 2], [lever + 18, lever + 23]); g.box('lever_hole', 'hole', [-w - 3.75, -w - 3.4], [RAIL - 1.6, RAIL + 0.2], [lever + 7, lever + 15]); }
}
// Turret: a foot, a knurled cap and a slot for a coin. along 'y': on top, 'x': on a side.
function turret(g, along, sign, r, [from, to], [c, d], { slot = true, ticks = true, ribs = 14, cap = 'body' } = {}) {
	const S = (a, b) => sign > 0 ? [a, b] : [-b, -a], L = to - from; g.tube('turret_foot', 'bodylight', r + 1.4, S(from - 1, from + L * 0.26), [c, d], { along, n: 12 }); g.tube('turret_line', 'seam', r - 0.6, S(from + L * 0.2, from + L * 0.36), [c, d], { along, n: 12 });
	knob(g, 'turret', cap, r, S(from + L * 0.34, to - 0.8), [c, d], { along, ribs, n: 12, w: 0.6, out: 0.45 }); g.tube('turret_top', 'bodylight', r - 1.6, S(to - 1.2, to), [c, d], { along, n: 12 });
	const cap2 = S(to - 0.5, to + 0.2); if (slot) along === 'y' ? g.box('turret_slot', 'hole', [c - r * 0.62, c + r * 0.62], cap2, [d - 0.8, d + 0.8]) : g.box('turret_slot', 'hole', cap2, [c - 0.8, c + 0.8], [d - r * 0.62, d + r * 0.62]);
	if (ticks) for (let i = 0; i < 6; i++) { const t = i * 60 + 20, y = S(from + L * 0.06, from + L * 0.2), R = r + 1.5; along === 'y' ? g.at([c, 0, d], [0, t, 0], () => g.box('turret_tick', 'mark', [-0.25, 0.25], y, [R - 0.4, R + 0.1])) : g.at([0, c, d], [t, 0, 0], () => g.box('turret_tick', 'mark', y, [-0.25, 0.25], [R - 0.4, R + 0.1])); }
}

// ---- 1. Square red dot: a holographic sight with a protective hood ----
function square(g) {
	const r = WINDOW, Z = [-163, -128];
	mount(g, [-160, -84], { w: 14.4, bolts: [-150, -96], lever: -132 });
	g.bev('base', 'body', [-17.4, 17.4], [-29, -18.4], [-163, -100], 2.6); g.bev('battery', 'bodylight', [-13.6, 13.6], [-29, -20.4], [-101, -80], 2.6); g.box('battery_seam', 'seam', [-14, 14], [-28.4, -20.2], [-101.4, -100.2]); g.box('base_top', 'deep', [-11, 11], [-18.8, -17.6], [-126, -103]); for (let i = 0; i < 6; i++) g.box('base_rib', 'seam', [-9, 9], [-17.9, -17.4], [-123 + i * 3.4, -121.6 + i * 3.4]);
	// Towards the eye: two buttons with arrows, a screw between them.
	g.both(s => { g.bev('button', 'rubber', s > 0 ? [4, 11] : [-11, -4], [-27.4, -22], [-81, -78.6], 1); g.box('button_mark', 'mark', [s * 7.5 - 1.5, s * 7.5 + 1.5], [-25, -24.4], [-78.7, -78.4]); if (s > 0) g.box('button_mark', 'mark', [7.2, 7.8], [-26.2, -23.2], [-78.7, -78.4]); }); g.tube('battery_screw', 'steel', 1.7, [-80.4, -79], [0, -24.7], { n: 6 });
	// The window: an arch through a solid block that fills the hood from front to rear, so there are no gaps around it. The frame of the glass is a dark edge at the front end.
	const x = r + 4.4, wall = x - 1.2, Zin = [Z[0] + 5, Z[1] - 1.2];
	for (let i = -4; i <= 4; i++) { const out = [22.4, 23, 24.8, 23.4, wall][Math.abs(i)], half = r * Math.tan(Math.PI / 16); for (const [name, mat, lo, z] of [['window', 'inner', r, [Zin[0], -150]], ['window_wall', 'deep', r + 0.5, [-150, Zin[1]]]]) g.at([0, 0, 0], [0, 0, i * 22.5], () => g.box(name, mat, [-half - 0.35, half + 0.35], [lo, out], [z[0], z[1] - (i & 1) * 0.08])); }
	g.both(s => { g.box('window_post', 'inner', [s * r, s * wall], [-21.5, 3.6], [Zin[0], -150]); g.box('window_wall', 'deep', [s * (r + 0.5), s * wall], [-21.5, 3.6], [-150, Zin[1]]); });
	g.box('window_sill', 'inner', [-r, r], [-21.5, -17.4], [Zin[0], -149]); g.box('window_floor', 'deep', [-r - 0.5, r + 0.5], [-21.5, -18.2], [-149, Zin[1]]);
	g.box('emitter', 'deep', [-4.4, 4.4], [-18.6, -17], [-138, -128]); g.box('emitter_eye', 'red', [-1.4, 1.4], [-17.8, -16.9], [-138.2, -137]);
	// The hood: cut plates on both sides, slanted corners, a ribbed roof.
	g.both(s => {
		g.box('hood_front', 'body', [s * (x - 1.8), s * x], [-26, 12], [Z[0], -157]); g.box('hood_rear', 'body', [s * (x - 1.8), s * x], [-26, 12], [-134, Z[1]]); g.box('hood_low', 'body', [s * (x - 1.75), s * (x - 0.05)], [-26, -9], [-157, -134]); g.box('hood_high', 'body', [s * (x - 1.75), s * (x - 0.05)], [5, 12], [-157, -134]); g.at([s * (x - 0.9), -2, -145.5], [38, 0, 0], () => g.box('hood_brace', 'bodylight', [-0.7, 0.7], [-1.6, 1.6], [-15, 15]));
		g.box('hood_panel', 'deep', [s * (x - 1.75), s * (x - 0.8)], [-9.5, 5.5], [-157.5, -133.5]); g.box('hood_foot', 'body', [s * 16.8, s * (x - 0.4)], [-26, -21], Z); g.at([s * (x - 0.9), 12, -145.5], [0, 0, s * 43], () => g.box('hood_slant', 'body', [-0.9, 0.9], [-0.6, 14.4], [-17.4, 17.4]));
		g.box('hood_lip', 'grey', [s * (x - 1.5), s * (x - 0.3)], [-20, 12], [Z[1] - 0.2, Z[1] + 0.35]); for (const [y, z] of [[-22.4, -158], [-22.4, -133], [8.6, -158], [8.6, -133]]) hexBolt(g, s, x - 0.6, y, z, 2.1);
		for (let i = 0; i < 4; i++) g.box('hood_groove', 'seam', [s * (x - 1), s * (x + 0.15)], [-17.6 + i * 1.9, -16.9 + i * 1.9], [-152, -139]);
	});
	g.bev('hood_roof', 'body', [-14.8, 14.8], [21.4, 23.6], Z, 0.8); for (let i = 0; i < 5; i++) g.box('hood_rib', 'bodylight', [-11, 11], [23.2, 24.4], [-159 + i * 6.4, -156 + i * 6.4]); g.box('hood_arrow', 'mark', [-0.5, 0.5], [23.4, 23.8], [-132, -129]);
	// Right side: brightness knob and print. Left side: battery cap.
	turret(g, 'x', 1, 5.6, [17, 23.6], [-23.4, -114], { ribs: 12 }); text(g, 1, 13.6, -25, -98, [2, 1, 2, 1.4, 2.4]); g.box('label', 'grey', [13.4, 13.75], [-26, -22.4], [-99, -84]);
	turret(g, 'x', -1, 6.2, [16.8, 21.6], [-23.2, -113], { ribs: 16, ticks: false, cap: 'bodylight' }); text(g, -1, 17.3, -21.6, -104, [1.2, 1.2], 2.6, 'amber'); g.both(s => { g.box('base_cut', 'seam', [s * 17, s * 17.55], [-24.4, -23.8], [-127, -121]); hexBolt(g, s, 13.4, -24, -83.4, 1.5); });
}

// ---- 2. Round red dot: a short tube that opens to the front, with a dial on the right ----
function round2(g) {
	const r = WINDOW, m = -128;
	mount(g, [-152, -100], { w: 14.4, bolts: [-143], lever: 0 }); knob(g, 'mount_wheel', 'bodylight', 6.4, [-21, -15], [RAIL + 0.4, -116], { along: 'x', ribs: 14, n: 12, w: 0.7 }); g.box('turret_slot', 'hole', [-21.3, -20.6], [RAIL - 0.4, RAIL + 1.2], [-120, -112]); hexBolt(g, 1, 15.6, RAIL - 0.8, -109, 3.4);
	g.bev('riser', 'body', [-9.6, 9.6], [RAIL + 6, -20.6], [-149, -106], 2, { along: 'y' }); g.both(s => { g.box('riser_window', 'hole', [s * 9.2, s * 9.8], [-28, -23.6], [-141, -115]); g.at([s * 9.7, -25.8, m], [0, 0, 0], () => g.box('riser_rib', 'bodylight', [-0.3, 0.3], [-2.4, 2.4], [-1.4, 1.4])); }); g.bev('saddle', 'bodylight', [-13, 13], [-23.4, -18.6], [-146, -108], 2);
	hollow(g, 'tube_front', 'body', r + 3.4, r + 3.9, -132, -156, 3.6); hollow(g, 'tube', 'body', 18.4, r + 3.3, -101, -133, 3.1); hollow(g, 'tube_rear', 'rubber', 17.4, 18.9, -93, -103, 2.7); hollow(g, 'lens_lip', 'inner', r + 0.9, r + 0.9, -149, -153.4, 0.9);
	// Front end: ring with cuts. Seams around the body.
	hollow(g, 'front_ring', 'bodylight', r + 4.7, r + 4.7, -156, -162, 3.8); around(g, 16, r, -159, (i, R) => g.box('front_cut', 'seam', [-0.8, 0.8], [R + 3.2, R + 4.95], [-1.9, 1.9])); hollow(g, 'seam_ring', 'seam', r + 3.75, r + 3.9, -141, -142, 0.9); hollow(g, 'rear_ring', 'bodylight', 19.7, 20.1, -101, -104.4, 1.6);
	around(g, 8, 0, -97, () => g.box('rear_grip', 'seam', [-1.1, 1.1], [16.8, 18.5], [-3, 2.4]), 22.5);
	// Top: elevation turret under a cap, with an arrow. Right: big dial with numbers. Left: plate with print.
	g.bev('top_block', 'body', [-9, 9], [19, 25], [m - 11, m + 9], 2, { along: 'y' }); turret(g, 'y', 1, 6.4, [24.6, 31.4], [0, m - 1]); g.box('top_arrow', 'mark', [-0.4, 0.4], [24.8, 25.3], [m + 5.4, m + 8.4]); g.box('top_arrow', 'mark', [-1.2, 1.2], [24.8, 25.3], [m + 6.8, m + 7.4]);
	g.bev('side_block', 'body', [18, 25], [-9.5, 9.5], [m - 10.5, m + 9.5], 2, { along: 'x' }); knob(g, 'dial', 'bodylight', 9, [25, 31.4], [0, m - 0.5], { along: 'x', ribs: 18, n: 12, w: 0.8, out: 0.6 }); g.tube('dial_cap', 'deep', 6, [31, 32.4], [0, m - 0.5], { along: 'x', n: 12 }); g.box('turret_slot', 'hole', [32, 32.7], [-0.9, 0.9], [m - 4.6, m + 3.6]);
	for (let i = 0; i < 10; i++) g.at([0, 0, m - 0.5], [i * 36, 0, 0], () => g.box('dial_mark', i ? 'mark' : 'red', [31.3, 31.65], [6.7, 8.3], [-0.35, 0.35]));
	g.bev('left_block', 'body', [-24.4, -18], [-8.4, 8.4], [m - 13, m + 13], 1.8, { along: 'x' }); g.box('left_plate', 'grey', [-24.8, -24], [-5.6, 5.6], [m - 10, m + 10]); text(g, -1, 24.7, 1.4, m - 8, [2.4, 1.4, 2.4, 1, 2.4, 1.6], 2.6); text(g, -1, 24.7, -2.6, m - 8, [1, 1.6, 0.8, 1.2, 1.6, 0.8, 1], 1.2, 'amber'); for (const z of [m - 11.4, m + 11.4]) for (const y of [-6.6, 6.6]) hexBolt(g, -1, 23.9, y, z, 1.2);
	g.both(s => { hexBolt(g, s, 12.4, -21, -140, 1.8); hexBolt(g, s, 12.4, -21, -114, 1.8); });
}

// ---- 3. ACOG: tapered body with a glowing rod on top, caps on both sides, two thumb wheels below ----
function acog(g) {
	mount(g, [-140, -56], { w: 13.6 }); for (const z of [-126, -72]) { knob(g, 'mount_wheel', 'bodylight', 6.6, [-22, -14.6], [RAIL + 0.6, z], { along: 'x', ribs: 14, n: 12, w: 0.7 }); g.box('turret_slot', 'hole', [-22.3, -21.6], [RAIL - 0.2, RAIL + 1.4], [z - 4.2, z + 4.2]); hexBolt(g, 1, 14.8, RAIL - 0.6, z, 3.6); }
	for (const [a, b] of [[-134, -112], [-86, -62]]) { g.bev('foot', 'body', [-8.6, 8.6], [RAIL + 6, -13], [a, b], 2, { along: 'y' }); g.both(s => { g.box('foot_panel', 'deep', [s * 8.2, s * 8.95], [-26, -18], [a + 4, b - 4]); hexBolt(g, s, 8.4, -22, (a + b) / 2, 2.1); }); } g.box('foot_bridge', 'body', [-6.6, 6.6], [-22, -15], [-113, -85]);
	// Eyepiece: rubber edge, ribbed ring, lens.
	hollow(g, 'eye_rubber', 'rubber', 17.6, 17, -30, -40, 3.4); hollow(g, 'eye_ring', 'bodylight', 17.9, 17.9, -40, -47, 4); around(g, 16, 0, -43.5, () => g.box('eye_rib', 'seam', [-0.8, 0.8], [17, 18.2], [-2.6, 2.6])); hollow(g, 'eye_cone', 'body', 16.8, 15.2, -47, -64, 4); g.tube('eye_lens', 'glass', 14.2, [-40, -34.4], [0, 0], { n: 16 }); g.box('lens_shine', 'glasslight', [-7, 2], [5, 6.6], [-34.6, -34.1], { turn: [0, 0, 30] });
	// Body: a flattened prism housing with ribs and panels, then the tapered objective.
	g.bev('body', 'body', [-16.4, 16.4], [-15.6, 15.6], [-112, -62], 5.4); g.bev('body_front', 'body', [-14.6, 14.6], [-14.4, 14.4], [-128, -110], 5); hollow(g, 'body_cone', 'body', 14.6, 18.2, -126, -152, 4); hollow(g, 'objective', 'body', 18.4, 18.4, -151, -178, 2.2); hollow(g, 'objective_ring', 'bodylight', 19.2, 19.2, -178, -185, 3); hollow(g, 'objective_seam', 'seam', 18.7, 18.7, -157, -158.2, 0.6); hollow(g, 'objective_seam', 'seam', 18.7, 18.7, -172, -173.2, 0.6); g.tube('objective_floor', 'glass', 16.4, [-150, -146], [0, 0], { n: 16 });
	around(g, 8, 0, -181.5, () => g.box('objective_cut', 'seam', [-1, 1], [18, 19.4], [-2.4, 2.4]), 22.5);
	// The rod that gathers light, in its open frame.
	g.bev('rod_frame', 'body', [-6.4, 6.4], [14.6, 19], [-146, -66], 1.6); g.box('rod_bed', 'hole', [-3.4, 3.4], [18.4, 19.2], [-142, -70]); g.tube('rod', 'red', 1.9, [-141, -71], [0, 19.6]); for (const z of [-142.5, -118, -94, -69.5]) g.box('rod_bridge', 'bodylight', [-4.6, 4.6], [18, 22], [z - 1.7, z + 1.7]);
	// Elevation cap on top, windage cap on the right, a plate and a cap with its strap on the left.
	g.bev('cap_block', 'body', [14, 20], [-7.6, 7.6], [-100, -84], 1.6, { along: 'x' }); turret(g, 'x', 1, 6.4, [19.6, 27], [0, -92]); turret(g, 'y', 1, 5.4, [18.6, 25.4], [0, -106], { ticks: false });
	g.box('strap', 'rubber', [16, 17.4], [-9.6, -7.6], [-92, -70]); g.tube('strap_pin', 'steel', 1.7, [16, 18.2], [-8.6, -70], { along: 'x' });
	g.box('plate', 'grey', [-17, -16.2], [-6, 6.4], [-106, -72]); text(g, -1, 16.95, 1.6, -103, [2.6, 1.4, 2.4, 2.4, 1, 2.6, 1.6], 3); text(g, -1, 16.95, -3.2, -103, [1, 1.6, 1, 2, 0.8, 1.4, 1, 1.6, 0.8], 1.4, 'amber'); for (const z of [-104.6, -73.4]) for (const y of [-4.8, 5.2]) hexBolt(g, -1, 16.4, y, z, 1);
	g.both(s => { for (let i = 0; i < 4; i++) g.box('body_rib', 'bodylight', [s * 14, s * 15.3], [-8.4, 8.4], [-126 + i * 3.6, -124.2 + i * 3.6]); g.box('body_seam', 'seam', [s * 16, s * 16.6], [-9.6, -9], [-110, -64]); });
	text(g, 1, 16.4, 4.6, -80, [1.6, 1, 1.6, 2], 1.8); hexBolt(g, 1, 16, 7, -104, 1.8); hexBolt(g, 1, 16, -5.6, -106, 1.8);
}
// What stays around the view while aiming through a magnified scope: the eyepiece from behind and the parts that stick out beside it.
function eyepiece(g) {
	ring(g, 'ring', 'rubber', 21.8, 18.88, [1.2, 3.84], [0, 0], 16); ring(g, 'ring_lip', 'inner', 19.5, 18.88, [3.8, 4.1], [0, 0], 16); ring(g, 'ring_edge', 'grey', 21.7, 21.1, [3.75, 4.05], [0, 0], 16); ring(g, 'ring_body', 'bodylight', 23, 19.6, [-7, 1.2], [0, 0], 16);
	around(g, 24, 0, -3, () => g.box('ring_rib', 'seam', [-0.55, 0.55], [22, 23.5], [-3, 3.2]), 7.5); ring(g, 'ring_step', 'body', 23.4, 20.5, [-15, -7], [0, 0], 16); for (let i = -3; i <= 3; i++) g.at([0, 0, 0], [0, 0, i * 11], () => g.box('ring_scale', i ? 'mark' : 'red', [-0.3, 0.3], [19.9, i % 3 ? 20.7 : 21.2], [3.7, 4.12]));
}
const acogAds = g => { // seen from 67 mm behind the ring, so these stand further out than on the housing
	eyepiece(g); g.bev('rod_frame', 'body', [-8, 8], [22, 32.4], [-40, -13], 2); g.box('rod_bed', 'hole', [-4.6, 4.6], [31.8, 32.8], [-39, -14]); g.tube('rod', 'red', 2.5, [-39, -13.6], [0, 33.6]); for (const z of [-15.4, -36]) g.both(s => g.box('rod_bridge', 'bodylight', [s * 3, s * 6], [31, 37], [z - 1.8, z + 1.8]));
	g.bev('cap_block', 'body', [20, 32], [-10, 10], [-32, -13], 2, { along: 'x' }); turret(g, 'x', 1, 8, [31.6, 43], [0, -22], { ribs: 16 }); g.box('strap', 'rubber', [26, 41], [-13.4, -11], [-24, -20]); g.tube('strap_pin', 'steel', 1.8, [-20.2, -19.2], [28, -12.2]);
	g.bev('left_block', 'body', [-33, -20], [-13, 13], [-34, -13], 2.4, { along: 'x' }); g.box('left_rib', 'seam', [-31.4, -29], [-9, -8.2], [-13.4, -12.8]); g.box('left_rib', 'seam', [-31.4, -29], [8.2, 9], [-13.4, -12.8]); g.box('plate', 'grey', [-33.8, -32.8], [-9, 9], [-32, -15]);
	for (let i = 0; i < 4; i++) g.box('left_print', 'mark', [-31, -29.4], [-4.6 + i * 2.6, -3 + i * 2.6], [-13.2, -12.8]);
};

// ---- 4. Sniper scope: long tube in two rings, three turrets, a ring with a lever ----
function sniper(g) {
	mount(g, [-218, -138], { w: 13.4, bolts: [-205, -151], lever: 0 });
	for (const [a, b] of [[-213, -199], [-157, -143]]) {
		g.bev('ring_foot', 'body', [-9.6, 9.6], [RAIL + 6, -10], [a, b], 2, { along: 'y' }); g.both(s => { g.box('ring_panel', 'deep', [s * 9.2, s * 9.9], [-25, -16], [a + 3, b - 3]); g.box('ring_split', 'seam', [s * 12.6, s * 17.6], [-0.5, 0.5], [a + 0.4, b - 0.4]); g.bev('ring_ear', 'body', s > 0 ? [12.4, 17.4] : [-17.4, -12.4], [-4.4, 4.4], [a, b], 1); for (const z of [a + 3.6, b - 3.6]) { g.tube('ring_screw', 'steel', 1.7, [4, 5.4], [s * 15.4, z], { along: 'y', n: 6 }); g.box('ring_screw_socket', 'hole', [s * 15.4 - 0.7, s * 15.4 + 0.7], [5, 5.55], [z - 0.7, z + 0.7]); } });
		hollow(g, 'ring', 'body', 15, 15, b, a, 3); hollow(g, 'ring_line', 'seam', 15.2, 15.2, b - 6.5, b - 7.5, 0.6);
	}
	g.tube('tube', 'body', 12, [-238, -120], [0, 0], { n: 16 });
	// Front bell and eyepiece.
	hollow(g, 'bell_cone', 'body', 12.2, 17.8, -226, -250, 5); hollow(g, 'bell', 'body', 18.4, 18.4, -249, -282, 1.6); hollow(g, 'bell_ring', 'bodylight', 19, 19, -282, -291, 1.8); for (const z of [-254, -277]) hollow(g, 'bell_seam', 'seam', 18.6, 18.6, z, z - 1.2, 0.5); g.tube('bell_floor', 'glass', 17, [-289, -262], [0, 0], { n: 16 }); around(g, 16, 0, -286.5, () => g.box('bell_cut', 'seam', [-0.8, 0.8], [18, 19.2], [-3, 3]));
	hollow(g, 'eye_cone', 'body', 15.4, 12.2, -112, -128, 4); hollow(g, 'eye_body', 'body', 15.8, 15.8, -99, -113, 3); hollow(g, 'eye_rubber', 'rubber', 16.6, 16.2, -90, -100, 3); g.tube('eye_lens', 'glass', 13.8, [-99, -93.6], [0, 0], { n: 16 }); g.box('lens_shine', 'glasslight', [-7, 2], [5, 6.4], [-93.8, -93.3], { turn: [0, 0, 30] });
	hollow(g, 'power_ring', 'bodylight', 14.8, 14.8, -128, -136, 3.2); around(g, 16, 0, -132, () => g.box('power_rib', 'seam', [-0.7, 0.7], [13.8, 15.1], [-3.2, 3.2])); g.at([0, 0, -132], [0, 0, 38], () => { g.box('power_lever', 'grey', [-1.6, 1.6], [13, 22], [-2.6, 2.6]); g.box('power_lever_end', 'bodylight', [-2.2, 2.2], [20, 23], [-3, 3]); }); for (let i = 0; i < 5; i++) g.at([0, 0, 0], [0, 0, -30 + i * 15], () => g.box('power_mark', i ? 'mark' : 'red', [-0.3, 0.3], [15.4, 15.95], [-110, -106]));
	// The block with the turrets, between the rings.
	g.bev('turret_block', 'body', [-14.4, 14.4], [-13.6, 14], [-195, -161], 4.4); g.both(s => { g.box('block_panel', 'deep', [s * 14, s * 14.75], [-9.6, -6.4], [-192, -164]); }); g.at([0, 0, 0], [0, 0, 0], () => g.box('block_seam', 'seam', [-14.6, 14.6], [-5, -4.4], [-194, -162]));
	turret(g, 'y', 1, 8, [13.6, 28], [0, -178], { ribs: 18 }); turret(g, 'x', 1, 7.2, [14, 26], [1.4, -178], { ribs: 16 }); turret(g, 'x', -1, 7.6, [14, 23.4], [1.4, -178], { ribs: 16, cap: 'bodylight' });
	g.box('level', 'deep', [-6, 6], [14.6, 18], [-154, -146]); g.box('level_tube', 'green', [-4.4, 4.4], [15.6, 17.4], [-146.4, -145.4]); g.box('level_line', 'hole', [-1.4, -0.9], [15.4, 17.6], [-145.6, -145.1]); g.box('level_line', 'hole', [0.9, 1.4], [15.4, 17.6], [-145.6, -145.1]);
	g.both(s => text(g, s, 11.9, 2, -236, [2, 1.2, 2, 1, 2], 1.8)); text(g, 1, 14.7, -8.8, -190, [1.4, 1, 1.8, 1, 1.4], 1.6);
}
const sniperAds = g => {
	eyepiece(g); g.bev('turret_block', 'body', [-30, 30], [-13, 28], [-37, -15], 5);
	turret(g, 'y', 1, 9.4, [27.4, 43], [0, -26], { ribs: 20 }); turret(g, 'x', 1, 8.4, [29.4, 43.5], [1, -26], { ribs: 18 }); turret(g, 'x', -1, 8.8, [29.4, 40], [1, -26], { ribs: 18, cap: 'bodylight' });
	for (let i = -3; i <= 3; i++) { const h = i % 3 ? 1.6 : 2.8; g.at([0, 0, -26], [0, i * 13, 0], () => g.box('turret_scale', i ? 'mark' : 'red', [-0.3, 0.3], [33.2, 33.2 + h], [9.2, 10.1])); g.at([0, 1, -26], [i * 13, 0, 0], () => { g.box('turret_scale', i ? 'mark' : 'red', [34.4, 34.4 + h], [-0.3, 0.3], [8.2, 9.1]); g.box('turret_scale', i ? 'mark' : 'amber', [-33.4 - h, -33.4], [-0.3, 0.3], [8.6, 9.5]); }); }
	g.at([0, 0, -9], [0, 0, 40], () => { g.box('power_lever', 'grey', [-1.8, 1.8], [22, 30], [-2.8, 2.8]); g.box('power_lever_end', 'bodylight', [-2.5, 2.5], [28.4, 31.6], [-3.2, 3.2]); for (let i = 0; i < 3; i++) g.box('power_lever_rib', 'seam', [-2.6, 2.6], [28.9 + i, 29.3 + i], [3, 3.35]); });
};

// hide: the groups between the scope's bone and its housing; keep: groups that stay as they are, with the parent they get. lens: width of the glass compared with the window
const SCOPES = {
	red_dot_1: { build: square, housing: null, keep: { hologram: 'front_part' }, lens: 0.54 / 0.51 }, red_dot_2: { build: round2, housing: null, keep: { hologram: null }, lens: 0.381 / 0.385 },
	acog: { build: acog, ads: acogAds, housing: 'scope_ads_hide', keep: { dot2: null, glass1: 'scope_ads_hide' } }, sniper_scope: { build: sniper, ads: sniperAds, housing: 'scope_ads_hide', keep: { glass4: 'scope_ads_hide' } }
};
const find = (n, name) => n.name === name ? n : n.children.filter(c => typeof c !== 'string').map(c => find(c, name)).find(Boolean);
const uuids = n => n.children.flatMap(c => typeof c === 'string' ? [c] : uuids(c));
export function model(name) { // the cubes alone, for pictures
	const g = new Gun('scope_' + name, COLORS, 3), s = SCOPES[name]; g.group('housing', () => s.build(g)); if (s.ads) g.group('ads', () => s.ads(g)); return g;
}
// Takes one of the pack's scopes (packScope in convert_gun) and replaces its housing. The bones that animations and render controllers use stay.
export function dress(scope, name) {
	const spec = SCOPES[name], g = model(name), art = g.bake(), seed = 'remodel_guns/scope_' + name, { k, image: old } = scope, W = Math.max(old.width, art.width), H = old.height + art.height, data = new Uint8Array(W * H * 4);
	for (const [im, y0] of [[old, 0], [art, old.height]]) for (let y = 0; y < im.height; y++) data.set(im.data.subarray(y * im.width * 4, (y + 1) * im.width * 4), (y0 + y) * W * 4);
	const place = placement({ scale: 1 / U, to: MID }), cubes = g.cubes.map(place.cube), elements = [], root = group(seed, scope.bone, scope.tree.origin), nodes = { [scope.bone]: root };
	const under = (parent, child) => { (parent ? nodes[parent] : root).children.push(child); return nodes[child.name] = child; };
	if (spec.housing) under(null, group(seed, spec.housing, find(scope.tree, spec.housing).origin)); if (spec.ads) { under(null, group(seed, 'scope_ads_ring', [6, 21.12, 0.1])); under('scope_ads_ring', group(seed, 'scope_ads_ring_sides', [6, 21.12, 0.1])); }
	if (spec.keep.hologram) under(null, group(seed, spec.keep.hologram, find(scope.tree, spec.keep.hologram)?.origin || root.origin));
	const byId = new Map(scope.elements.map(e => [e.uuid, e])), kept = Object.entries(spec.keep).map(([n, parent]) => under(parent, find(scope.tree, n) || (() => { throw new Error(`${name}: the group ${n} is missing`); })()));
	for (const e of kept.flatMap(uuids).map(u => byId.get(u))) { for (const f of Object.values(e.faces)) if (f.texture !== null) f.uv = Array.isArray(f.uv) ? f.uv.map(v => v * k) : Object.fromEntries(Object.entries(f.uv).map(([n, p]) => [n, p.map(v => v * k)])); elements.push(e); }
	const meshes = Object.fromEntries(Object.entries(scope.meshes).filter(([n]) => kept.some(t => find(t, n))));
	for (const m of Object.values(meshes)) m.uvs = m.uvs.map(([u, v]) => [u * old.width / W, 1 - (1 - v) * old.height / H]);
	if (spec.lens) for (const [n, m] of Object.entries(meshes)) { // the glass follows the size of the window
		const s = WINDOW / U * spec.lens / Math.max(...m.positions.map(p => Math.abs(p[0] + 6))), c = [6, 21.12]; m.positions = m.positions.map(p => [round((p[0] + 6) * s - 6), round((p[1] - 21.12) * s + 21.12), p[2]]);
		for (const e of uuids(find(root, n)).map(u => byId.get(u)).filter(e => e.type === 'mesh')) { e.origin = e.origin.map((v, i) => i < 2 ? round((v - c[i]) * s + c[i]) : v); for (const v of Object.values(e.vertices)) for (let i = 0; i < 3; i++) v[i] = round(v[i] * s); }
	}
	cubes.forEach((c, i) => { const e = element(seed, { ...c, faces: Object.fromEntries(Object.entries(c.faces).map(([s, f]) => [s, { ...f, uv: [f.uv[0], f.uv[1] + old.height, f.uv[2], f.uv[3] + old.height] }])) }, c.name); elements.push(e); nodes[g.cubes[i].group === 'ads' ? (/^ring/.test(c.name) ? 'scope_ads_ring' : 'scope_ads_ring_sides') : spec.housing || scope.bone].children.push(e.uuid); });
	const lowest = MID[1] + RAIL / U, foot = cubes.filter(c => /^mount/.test(c.name)), lo = Math.min(...foot.map(c => c.lo[2])), hi = Math.max(...foot.map(c => c.hi[2])); // box: where it stands on the rail
	return { ...scope, tree: root, elements, meshes, k: 1, image: { width: W, height: H, data }, box: { lo: [6 - 0.6, lowest, lo], hi: [6 + 0.6, 22.2, hi] }, camera: spec.lens ? [6, 21.12, EYE] : scope.camera };
}
// The see-through glass of the red dots in geometry.weeweejuice.scope_mask.json, as big as the new windows.
export function fitMask(text) {
	const r = WINDOW / U + 0.005, n = v => +v.toFixed(4), w = r * Math.tan(Math.PI / 16), low = 17.4 / U, face = '"uv": {"north": {"uv": [0, 0], "uv_size": [1, 1]}, "south": {"uv": [0, 0], "uv_size": [1, 1]}}';
	const bars = Array.from({ length: 8 }, (_, i) => `{"origin": [${n(-6 - w)}, ${n(21.12 - r)}, -4.8], "size": [${n(2 * w)}, ${n(2 * r)}, 0], ${i ? `"pivot": [-6, 21.12, -4.8], "rotation": [0, 0, ${i * 22.5}], ` : ''}${face}}`);
	const set = (t, bone, cubes) => { const out = t.replace(new RegExp(`("name": "${bone}"[^\\n]*\\r?\\n\\t*"cubes": \\[)[\\s\\S]*?(\\r?\\n\\t{5}\\])`), (_, a, b) => a + cubes.map(c => '\n\t\t\t\t\t\t' + c).join(',') + b); if (!out.includes(cubes[0])) throw new Error('scope_mask: could not change ' + bone); return out; };
	// The square window has no lower corners cut off: a box below the half ring, down to the sill.
	const out = set(set(text, 'scope_mask_tube', bars), 'scope_mask_arch', [...bars, `{"origin": [${n(-6 - r)}, ${n(21.12 - low)}, -4.8], "size": [${n(2 * r)}, ${n(low)}, 0], ${face}}`]); JSON.parse(out); return out;
}
