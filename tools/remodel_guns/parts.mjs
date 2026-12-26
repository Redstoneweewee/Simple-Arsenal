// Parts that several guns share. All sizes in mm, see lib.mjs for the axes.

// A bar whose upper or lower edge runs from [z, y] to [z, y]. edge 'top': it hangs below that line, 'bottom': it stands on it.
export function beam(g, name, mat, w, [z0, y0], [z1, y1], h, b, { edge = 'top', ...rest } = {}) {
	const long = Math.hypot(z1 - z0, y1 - y0), deg = Math.atan2(y0 - y1, z1 - z0) * 180 / Math.PI;
	return g.at([0, y0, z0], [deg, 0, 0], () => g.bev(name, mat, [-w, w], edge === 'top' ? [-h, 0] : [0, h], [0, long], b, rest));
}
// Picatinny rail on top: teeth up to `y`.
export function rail(g, name, mat, w, y, [z0, z1], { step = 13, tooth = 6.5, h = 3.4, base = 4 } = {}) {
	g.box(name, mat, [-w * 0.8, w * 0.8], [y - h - base, y - h], [z0, z1]);
	for (let z = z0 + (((z1 - z0) - tooth) % step) / 2; z + tooth <= z1 + 0.01; z += step) g.box(name + '_tooth', mat, [-w, w], [y - h - 0.6, y], [z, z + tooth]);
	return g;
}
// The upper part of a receiver with a real hole on the right side. port: { y, z }, core: how deep the hole is (its inner wall, x).
export function shell(g, name, mat, { x = 17, core = 5, y, z, b = 7, port, lip = 'dark' }) {
	const [lo, hi] = y, [front, rear] = z, [pl, ph] = port.y, [pf, pr] = port.z, t = b * 0.7;
	g.box(name + '_core', mat, [-x, core], [lo, hi - b], z); g.box(name + '_top', mat, [-x + b, x - b], [hi - b - 1, hi], z);
	g.both(s => g.box(name + '_edge', mat, [s * (x - b / 2 - t * 0.354) - t / 2, s * (x - b / 2 - t * 0.354) + t / 2], [hi - b / 2 - t * 0.354 - b * 0.707, hi - b / 2 - t * 0.354 + b * 0.707], z, { turn: [0, 0, s * 45] }));
	g.box(name + '_wall', mat, [core, x], [lo, hi - b], [front, pf]); g.box(name + '_wall', mat, [core, x], [lo, hi - b], [pr, rear]);
	g.box(name + '_wall', mat, [core, x], [lo, pl], [pf, pr]); if (ph < hi - b) g.box(name + '_wall', mat, [core, x], [ph, hi - b], [pf, pr]);
	g.box('port', 'hole', [core, core + 0.8], [pl, ph], [pf, pr]); g.box('port', 'hole', [core, x - 0.7], [ph - 0.7, ph + 0.2], [pf, pr]); g.box('port', 'hole', [core, x - 0.7], [pl - 0.2, pl + 0.7], [pf, pr]);
	g.box('port', 'hole', [core, x - 0.7], [pl, ph], [pf - 0.2, pf + 0.7]); g.box('port', 'hole', [core, x - 0.7], [pl, ph], [pr - 0.7, pr + 0.2]);
	if (lip) { for (const [a, c] of [[ph, ph + 2], [pl - 2, pl]]) g.box('port_lip', lip, [x - 1, x + 0.7], [a, c], [pf - 2, pr + 2]); for (const [a, c] of [[pf - 2, pf], [pr, pr + 2]]) g.box('port_lip', lip, [x - 1, x + 0.7], [pl, ph], [a, c]); }
	return g;
}
// The bolt that fills such a hole.
export function bolt(g, { x = [6.2, 14.6], y, z, mat = 'steel' }) {
	const L = z[1] - z[0]; g.box('bolt', mat, x, [y[0] + 0.8, y[1] - 0.8], [z[0] + 0.8, z[1] - 0.8]);
	g.box('bolt_line', 'seam', [x[0], x[1] + 0.25], [y[0] + 0.8, y[1] - 0.8], [z[0] + L * 0.36, z[0] + L * 0.36 + 2]); g.box('bolt_line', 'seam', [x[0], x[1] + 0.25], [y[0] + 0.8, y[1] - 0.8], [z[0] + L * 0.76, z[0] + L * 0.76 + 1.6]);
	return g.box('bolt_line', 'dark', [x[0], x[1] + 0.2], [(y[0] + y[1]) / 2 - 0.8, (y[0] + y[1]) / 2 + 0.8], [z[0] + 0.8, z[0] + L * 0.36]);
}
// A pistol grip that hangs from [y, z] and leans back.
export function grip(g, mat, { y, z, lean = 20, w = 14, depth = 40, length = 95, b = 6, groove = 'seam', grooves = 6, cap = 'dark', flare = 4, screw = false }) {
	return g.at([0, y, z], [-lean, 0, 0], () => {
		const d = depth / 2; g.bev('grip', mat, [-w, w], [-length, 6], [-d, d], b, { along: 'y' }); if (flare) g.bev('grip_heel', mat, [-w - 0.5, w + 0.5], [-length - 1, -length + 18], [-d + 1, d + flare], b, { along: 'y' });
		if (cap) g.bev('grip_cap', cap, [-w + 0.8, w - 0.8], [-length - 3.5, -length], [-d + 2, d + flare - 2], b - 1, { along: 'y' });
		g.both(s => { for (let i = 0; i < grooves; i++) g.box('grip_groove', groove, [s * (w - 1), s * (w + 0.5)], [-length + 24 + i * 9, -length + 27 + i * 9], [-d * 0.6, d * 0.6], { turn: [-12, 0, 0] }); if (screw) g.screw(s, w - 0.3, -10, 0, 4); });
	});
}
export function trigger(g, y, z, mat = 'steel') { g.box('trigger', mat, [-3, 3], [y - 14, y + 2], [z - 3.5, z + 3.5], { turn: [-6, 0, 0] }); return g.box('trigger', mat, [-2.8, 2.8], [y - 25, y - 11], [z - 6, z], { turn: [20, 0, 0] }); }
// The bow below the trigger: from `z[0]` in front to `z[1]` at the grip.
export function guard(g, mat, y, bottom, [z0, z1], { w = 5.5, front = 8, rear = 10 } = {}) {
	g.box('guard_bottom', mat, [-w, w], [bottom, bottom + 3], [z0 + front, z1 - rear]);
	const leg = (za, zb) => { const L = Math.hypot(zb - za, y - bottom), deg = Math.atan2(y - bottom, zb - za) * 180 / Math.PI; g.at([0, (y + bottom) / 2 + 0.8, (za + zb) / 2], [deg, 0, 0], () => g.box('guard_leg', mat, [-w + 0.1, w - 0.1], [-1.5, 1.5], [-L / 2 - 1, L / 2 + 1])); };
	leg(z0, z0 + front); leg(z1, z1 - rear); return g;
}
// A magazine out of leaning pieces, one below the other. The part that shows starts at `at` = [y, z of the middle].
export function magazine(g, mat, { at: [y, z], turns, lengths, depth = 66, w = 11.5, ribs = [-16, 0, 16], ribMat = mat, base = 'dark', spine, rounds = {}, up = 0, b = 4 }) {
	let at = [0, y + up, z]; const d = depth / 2;
	g.group('magazine', () => {
		turns.forEach((deg, i) => { const L = lengths[i], last = i === turns.length - 1; g.at(at, [deg, 0, 0], () => {
			const v = w - i * 0.08; g.bev('magazine', mat, [-v, v], [-L - (last ? 0 : 3), 2], [-d, d], b, { along: 'y' });
			g.both(s => { for (const c of ribs) { g.box('magazine_rib', ribMat, [s * (v - 1), s * (v + 1.5 - i * 0.12)], [-L - (last ? 0 : 1.6), 0.8], [c - 4, c + 4]); } for (let k = 1; k < ribs.length; k++) { const c = (ribs[k] + ribs[k - 1]) / 2; g.box('magazine_shadow', 'seam', [s * (v - 1), s * (v + 0.35)], [-L - 0.5, 0], [c - 2, c + 2]); } });
			if (spine) g.box('magazine_spine', spine, [-6 + i * 0.1, 6 - i * 0.1], [-L - 2, 0], [d - 1, d + 2 - i * 0.1]);
			if (last) { g.bev('magazine_base', base, [-v - 2.2, v + 2.2], [-L - 6, -L], [-d - 3, d + 3], 4, { along: 'y' }); g.box('magazine_base_lip', 'steel', [-4, 4], [-L - 6.8, -L - 4], [-d + 4, -d + 14]); }
		}); const r = deg * Math.PI / 180; at = [0, at[1] - Math.cos(r) * L, at[2] - Math.sin(r) * L]; });
		if (rounds) g.at([0, y + up + 2, z], [turns[0], 0, 0], () => { g.both(s => g.box('magazine_feed', mat, [s * (w - 4), s * (w - 0.4)], [-1, 5], [-d * 0.55, d - 1])); const o = { r: 5.4, ...rounds }; g.cartridge(-1.8, 5.6, d - 3, o); g.cartridge(3, 0.6, d - 3, o); });
	});
	return g;
}
// The straight barrel nose with slots.
export function birdcage(g, mat, r, [z0, z1]) { g.pipe('flash_hider', mat, r, r * 0.5, [z0, z1]); for (let i = 0; i < 4; i++) g.at([0, 0, 0], [0, 0, i * 45], () => g.box('hider_slot', 'hole', [-1.3, 1.3], [-r - 0.4, r + 0.4], [z0 + 7, z1 - 12])); return g.tube('hider_ring', 'dark', r + 1, [z1 - 7, z1 - 3]); }

// ---- AR-15 family: M4A1, AR-15, HK417 ----
export function arUpper(g, { mat, dark = 'dark', front, x = 17, port = [-172, -110], railTop = 32 }) {
	g.group('upper', () => {
		shell(g, 'upper', mat, { x, y: [-16, railTop - 5], z: [front, -1], b: 7, port: { y: [-9, 9], z: port }, lip: dark });
		rail(g, 'upper_rail', mat, 10.5, railTop, [front + 1, -3]);
		g.at([x, -15.5, (port[0] + port[1]) / 2], [0, 0, -28], () => { g.box('port_door', dark, [-0.5, 1.6], [-14, 0], [-(port[1] - port[0]) / 2, (port[1] - port[0]) / 2]); g.box('port_door_rib', mat, [1.4, 2.3], [-9, -5], [-(port[1] - port[0]) / 2 + 8, (port[1] - port[0]) / 2 - 8]); }); // hangs open
		g.at([x - 2, 1, port[1] + 9], [0, 30, 0], () => g.box('deflector', mat, [0, 8], [-9, 9], [-7, 6]));
		g.at([x - 3, -3, -42], [0, -28, 0], () => { g.tube('forward_assist', mat, 7, [-14, 12], [0, 0]); g.tube('assist_button', 'steel', 5.4, [11, 16], [0, 0]); });
		g.pin(-1, x, 4, port[0] + 10, 2.6); g.pin(-1, x, 4, port[1] + 60, 2.6); g.box('upper_line', 'seam', [-x - 0.3, -x + 1], [-2, -0.6], [front + 14, -16]);
	});
	g.group('ejector', () => bolt(g, { x: [6.2, x - 2.4], y: [-9, 9], z: port }));
	g.group('charging_handle', () => { g.box('handle_bar', dark, [-6, 6], [13.5, 21], [-36, 4]); g.bev('handle_wings', dark, [-20, 20], [13, 21.6], [2, 12], 2.5, { along: 'x' }); g.box('handle_latch', 'steel', [-24, -17], [14, 20.6], [1, 9]); g.both(s => { for (const q of [8, 12, 16]) g.box('handle_ridge', 'seam', [s * q - 0.6, s * q + 0.6], [13.4, 21.2], [11.4, 12.4]); }); });
}
export function arLower(g, { mat, dark = 'dark', well = [-192, -120], x = 16.5, wellBottom = -76, trig = -100, gripZ = -56 }) {
	g.group('lower', () => {
		g.bev('lower', mat, [-x + 0.6, x - 0.6], [-44, -15], [well[0] + 6, -2], 3); g.bev('buffer_tower', mat, [-x + 2, x - 2], [-24, 17], [-12, 5], 6);
		g.bev('magazine_well', mat, [-x, x], [wellBottom, -18], well, 4); g.bev('well_flare', mat, [-x - 1.4, x + 1.4], [wellBottom - 3, wellBottom + 6], [well[0] - 2, well[1] + 2], 4, { along: 'y' }); g.box('well_hole', 'hole', [-12.5, 12.5], [wellBottom - 3.4, wellBottom + 4], [well[0] + 3, well[1] - 3]);
		g.box('takedown_seam', 'seam', [-x - 0.1, x + 0.1], [-16.8, -14.6], [well[0] + 4, -4]);
		g.both(s => {
			g.box('well_panel', dark, [s * (x - 1), s * (x + 0.5)], [wellBottom + 14, -34], [well[0] + 12, well[1] - 14]); g.box('well_panel_lip', 'steel', [s * (x - 1), s * (x + 0.75)], [wellBottom + 12.6, wellBottom + 14], [well[0] + 12, well[1] - 14]);
			g.pin(s, x - 0.7, -24, -14, 3.6, 'steel'); g.pin(s, x, -24, well[0] + 9, 3.6, 'steel'); g.pin(s, x - 0.7, -36, trig - 6, 2.6); g.pin(s, x - 0.7, -34, trig + 24, 2.6);
			g.tube('selector_pivot', 'steel', 5, s > 0 ? [x - 1, x + 1.6] : [-x - 1.6, -x + 1], [-30, -46], { along: 'x' }); g.at([s * (x + 1.4), -30, -46], [s > 0 ? 0 : 0, 0, 0], () => g.box('selector', 'steel', [-0.9, 0.9], [-2.6, 2.6], [-17, 2]));
		});
		g.box('magazine_button', 'steel', [x - 1, x + 2.6], [-40, -31], [well[1] + 4, well[1] + 13]); g.box('button_fence', mat, [x - 1, x + 1.6], [-43, -28], [well[1] - 1, well[1] + 2]);
		g.box('bolt_catch', 'steel', [-x - 2.4, -x + 1], [-34, -18], [well[1] + 2, well[1] + 10]);
	});
	g.group('trigger', () => { trigger(g, -42, trig); guard(g, mat, -44, -70, [well[1], gripZ - 16], { front: 6, rear: 9 }); });
}

// ---- Bolt-action rifles: AWM, MK13 ----
// The action with an open port, and the bolt in it, which turns around the bore. The bolt goes into the group `boltGroup`.
export function boltAction(g, { mat, dark = 'dark', front, rear = -96, port, r = 17, boltGroup, knob = 'dark' }) {
	const top = r;
	g.group('action', () => {
		shell(g, 'action', mat, { x: r, core: -8, y: [-15, top], z: [front, rear], b: 9, port: { y: [-7, 8], z: port }, lip: dark });
		g.box('port_floor', 'steel', [-7, 13], [-7.8, -6.2], [port[0] + 2, port[1] - 2]); g.both(s => { g.pin(s, r, -4, front + 12, 3, 'steel'); g.pin(s, r, -4, rear - 10, 2.6); });
		g.tube('recoil_ring', dark, r + 2, [front - 6, front + 4]);
	});
	g.group(boltGroup, () => {
		g.tube('bolt_body', 'steel', 8.4, [port[0] + 4, rear - 2]); for (let i = 0; i < 4; i++) g.tube('bolt_ring', 'seam', 8.6, [port[0] + 14 + i * 5, port[0] + 16 + i * 5]);
		g.tube('bolt_shroud', dark, 13, [rear + 0.5, rear + 30]); g.tube('bolt_cap', mat, 10.5, [rear + 29, rear + 42]); g.tube('cocking_pin', 'steel', 4, [rear + 41, rear + 47]);
		g.box('bolt_root', 'steel', [6, 19], [-8, 5], [rear + 3, rear + 17]);
		g.at([17, -3, rear + 10], [0, 0, -34], () => { g.tube('bolt_arm', 'steel', 4, [-2, 25], [0, 0], { along: 'x' }); g.tube('bolt_collar', dark, 5, [22, 26], [0, 0], { along: 'x' }); g.tube('bolt_knob', knob, 8, [27, 39], [0, 0], { along: 'x' }); g.tube('bolt_knob', knob, 6, [25.4, 41], [0, 0], { along: 'x' }); });
	});
}
// Where a hand takes the knob.
export const knobPoint = (rear = -96) => [17 + 33 * Math.cos(34 * Math.PI / 180), -3 - 33 * Math.sin(34 * Math.PI / 180), rear + 10];
export function boxMagazine(g, mat, { y: [bottom, top], z: [front, rear], w = 13, rounds = { long: 1.35 } }) {
	const mid = (front + rear) / 2, d = (rear - front) / 2;
	return g.group('magazine', () => g.at([0, top, mid], [4, 0, 0], () => {
		const h = top - bottom; g.bev('magazine', mat, [-w, w], [-h, 0], [-d, d], 4, { along: 'y' }); g.bev('magazine_base', 'dark', [-w - 1.6, w + 1.6], [-h - 5, -h + 1], [-d - 2, d + 2], 4, { along: 'y' }); g.box('magazine_lip', 'steel', [-5, 5], [-h - 6, -h - 3], [d - 14, d - 4]);
		g.both(s => { for (const c of [-d * 0.5, 0, d * 0.5]) g.box('magazine_rib', mat, [s * (w - 1), s * (w + 1.2)], [-h + 6, -6], [c - 3, c + 3]); });
		g.both(s => g.box('magazine_feed', mat, [s * (w - 4), s * (w - 0.6)], [-1, 5], [-d * 0.5, d - 1])); g.cartridge(-1.6, 6, d - 3, { r: 6, ...rounds }); g.cartridge(3, 1, d - 3, { r: 6, ...rounds });
	}));
}
