// AK-47 (1950s, milled receiver, smooth dust cover, bare muzzle nut), 880 mm. The AKM is the same build with its own parts, see akm.mjs.
import { Gun } from '../lib.mjs';
import { rail } from '../parts.mjs';
import { knob, blockRear, roundFront, notchRear, closedFront } from '../irons.mjs';

export const recipe = {
	id: 'ak47', name: 'AK-47', realLength: 880, class: 'ak', template: 'ak47', scope: 'red_dot_1',
	parts: { magazine: { group: 'magazine' }, charging_handle: { group: 'charging_handle' }, rear_sight: { group: 'rear_sight' }, front_sight: { group: 'front_sight' } },
	points: { muzzle: [0, 0, -635], eject: [17, 22, -190], rail: [0, 40, -165], grip_right: [0, -83, -45], grip_left: [-5, -27, -345], magazine: [0, -150, -243], charge: [36, 18, -200], iron_rear: [0, 57, -262], iron_front: [0, 57, -583] }, ironEye: 5.5
};

export function build(akm) {
	const g = akm ? new Gun('akm', akm) : new Gun('ak47', { metal: { color: '#4b535d', kind: 'metal' }, wood: { color: '#642d11', kind: 'wood' }, magazine: { color: '#33383f', kind: 'metal' } });
	g.group('receiver', () => {
		g.bev('receiver', 'metal', [-18, 18], [-36, 6], [-250, -2], 4);
		g.box('receiver_rail', 'metal', [-19.2, 19.2], [1, 7], [-236, -8]);
		g.box('receiver_seam', 'seam', [-17.6, 17.6], [6, 9], [-238, -4]);
		g.bev('trunnion', 'metal', [-19.6, 19.6], [-34, 12], [-264, -238], 4);
		g.bev('receiver_rear', 'metal', [-18.8, 18.8], [-37, 10], [-14, 3], 4);
		g.both(s => {
			if (akm) { // pressed out of sheet metal: a small dent and rivets
				g.box('dent', 'dark', [s * 17, s * 18.3], [-24, -15], [-214, -184]); g.box('dent_edge', 'seam', [s * 17, s * 18.5], [-16.2, -15], [-214, -184]);
				for (const [y, z] of [[-8, -246], [-24, -246], [-30, -258], [0, -256], [-24, -16], [-12, -8]]) g.tube('rivet', 'steel', 2.4, s > 0 ? [18, 20.6] : [-20.6, -18], [y, z], { along: 'x' });
				return g.pin(s, 18, -14, -92, 3.2, 'steel').pin(s, 18, -14, -124, 3.2, 'steel').pin(s, 18, -28, -150, 2.6);
			}
			// The cut above the magazine that only the milled receiver has.
			g.box('milled_cut', 'dark', [s * 17, s * 18.4], [-22, -8], [-228, -166]);
			g.box('milled_cut_edge', 'seam', [s * 17, s * 18.7], [-9.5, -8], [-228, -166]); g.box('milled_cut_lip', 'steel', [s * 17, s * 18.8], [-23.2, -22], [-228, -166]);
			g.pin(s, 18, -14, -92, 3.2, 'steel'); g.pin(s, 18, -14, -124, 3.2, 'steel'); g.pin(s, 18, -28, -150, 2.6); g.pin(s, 18.8, -28, -6, 2.4); g.pin(s, 19.6, -24, -252, 3.2, 'steel'); g.pin(s, 19.6, 4, -252, 2.6);
		});
		g.box('magazine_well', 'hole', [-13.5, 13.5], [-36.6, -30], [-236, -164]);
		g.both(s => g.box('magazine_lip', 'metal', [s * 14, s * 18.6], [-39, -33], [-240, -160]));
		// Selector, right side: up = safe
		g.at([19, -4, -52], [5, 0, 0], () => { g.box('selector', 'steel', [0, 1.8], [-3.6, 3.6], [-96, 2]); g.box('selector_tab', 'steel', [0, 6], [-6.5, -1.5], [-96, -86]); g.tube('selector_pivot', 'steel', 6.5, [-1, 3.4], [0, 0], { along: 'x' }); });
		g.box('selector_pivot_slot', 'seam', [22, 23.2], [-9, 1], [-52.9, -51.1], { turn: [40, 0, 0] });
		g.box('selector_notch', 'seam', [17, 18.5], [-20, -15], [-150, -140]);
	});
	g.group('cover', () => {
		const top = 40, b = 9, z = [-263, -6];
		g.box('cover_core', 'metal', [-17, 5], [7, top - b], z); g.box('cover_top', 'metal', [-17 + b, 17 - b], [top - b - 1, top], z);
		g.both(s => g.box('cover_edge', 'metal', [s * 9.7 - 3, s * 9.7 + 3], [32.7 - 6.4, 32.7 + 6.4], z, { turn: [0, 0, s * 45] }));
		// The right wall leaves the ejection port and the slot of the bolt handle open.
		g.box('cover_wall_front', 'metal', [5, 17], [7, top - b], [-263, -229]); g.box('cover_wall_rear', 'metal', [5, 17], [7, top - b], [-101, -6]);
		g.box('cover_wall_over_slot', 'metal', [5, 17], [21, top - b], [-149, -101]); g.box('cover_wall_under', 'metal', [5, 17], [7, 11], [-229, -101]);
		g.box('port', 'hole', [5, 5.8], [11, top - b], [-229, -149]); g.box('port_top', 'hole', [5, 16.2], [top - b - 0.8, top - b + 0.1], [-229, -149]); g.box('port_bottom', 'hole', [5, 16.4], [10.4, 11.4], [-229, -101]);
		g.box('port_front', 'hole', [5, 16.4], [11, top - b], [-229.4, -228.4]); g.box('port_rear', 'hole', [5, 16.4], [21, top - b], [-149.6, -148.6]); g.box('slot', 'hole', [5, 13.4], [11, 21], [-149, -100.6]);
		g.box('port_lip', 'dark', [16, 17.7], [top - b - 1, top - b + 1.2], [-231, -147]); g.box('port_lip', 'dark', [16, 17.7], [9.4, 11], [-231, -99]); g.box('port_lip', 'dark', [16, 17.7], [11, top - b], [-231, -229]); g.box('port_lip', 'dark', [16, 17.7], [20.6, top - b], [-149, -147]);
		g.box('cover_band', 'dark', [-17.5, 17.5], [8, 29], [-14, -11]); g.box('cover_band', 'dark', [-9, 9], [30, 40.5], [-14, -11]);
		if (akm) { // ribs across the cover, and a rail on it
			for (const z of [-246, -84, -66, -48, -30]) { g.box('cover_rib', 'metal', [-17.9, 17.9], [10, 30], [z - 3, z + 3]); g.box('cover_rib', 'metal', [-8.4, 8.4], [30, 41.2], [z - 3, z + 3]); }
			rail(g, 'cover_rail', 'metal', 10, 47, [-255, -20]);
		}
		g.bev('cover_end', 'metal', [-14.5, 14.5], [7, 36], [-7, 1], 6); g.box('recoil_button', 'steel', [-5, 5], [16, 25], [0, 5]);
	});
	g.group('charging_handle', () => {
		g.box('bolt_carrier', 'steel', [6.4, 14.6], [12, 30], [-227, -150]);
		g.box('bolt_line', 'seam', [6.2, 14.9], [12, 30], [-185, -183]); g.box('bolt_line', 'dark', [6.2, 14.85], [20.5, 22], [-227, -185]); g.box('bolt_line', 'seam', [6.2, 14.9], [12, 30], [-166, -164.5]);
		g.box('handle_root', 'steel', [12, 21], [12.5, 20], [-209, -193]); g.tube('handle_stem', 'steel', 3.6, [18, 32], [16, -201], { along: 'x' });
		g.tube('handle_knob', 'steel', 5.4, [30, 41], [17, -201], { along: 'x' }); g.tube('handle_end', 'dark', 4.2, [40, 42.4], [17, -201], { along: 'x' });
	});
	g.group('rear_block', () => {
		g.bev('rear_block', 'metal', [-14.5, 14.5], [6, 43], [-322, -262], 4); g.box('rear_block_step', 'dark', [-15, 15], [12, 16], [-318, -266]);
		g.both(s => { g.pin(s, 14.5, 28, -314, 3, 'steel'); g.box('leaf_wall', 'metal', [s * 8.5, s * 12], [42, 48], [-318, -290]); });
		g.box('gas_lever', 'steel', [14, 17.5], [26, 31], [-318, -284], { turn: [-14, 0, 0] }); g.tube('gas_lever_pivot', 'steel', 4.4, [14, 18.6], [24, -316], { along: 'x' });
	});
	g.group('rear_sight', () => { // the long leaf with its scale, the slider that lifts it, the block with the notch at its end
		g.at([0, 45, -314], [-7, 0, 0], () => {
			g.box('leaf', 'dark', [-7.5, 7.5], [-1.5, 1.5], [0, 50]); g.box('leaf_bed', 'dark', [-4.6, 4.6], [1.3, 1.62], [4, 49]); g.box('leaf_slot', 'seam', [-0.5, 0.5], [1.5, 1.8], [6, 21]); for (let i = 0; i < 9; i++) if (i < 3 || i > 5) for (const s of [-1, 1]) { g.box('leaf_mark', 'white', [s * 2, s * (i % 2 ? 4.2 : 3.4)], [1.5, 1.78], [6 + i * 4.8, 6.6 + i * 4.8]); g.box('leaf_tooth', 'seam', [s * 7, s * 7.7], [-1.6, 1.6], [6 + i * 4.8, 7.4 + i * 4.8]); }
			g.bev('slider', 'dark', [-9.4, 9.4], [-3, 3.6], [22, 31], 1.2); for (let i = 0; i < 3; i++) g.box('slider_rib', 'seam', [-7.6, 7.6], [3.4, 3.85], [23.8 + i * 2.2, 24.7 + i * 2.2]);
			for (const s of [-1, 1]) { g.box('slider_button', 'metal', [s * 9.2, s * 11.2], [-2, 2.4], [23.6, 29.4]); for (let i = 0; i < 3; i++) g.box('slider_grip', 'seam', [s * 10.9, s * 11.35], [-1.8, 2.2], [24.3 + i * 1.8, 24.9 + i * 1.8]); }
			knob(g, 'leaf_pin', 'steel', 2.2, [-10.6, 10.6], [0, 1], { along: 'x', ribs: 4 });
		});
		(akm ? blockRear : notchRear)(g, 57, -259.4);
	});
	g.group('handguard', () => {
		g.bev('guard_low', 'wood', [-19, 19], [-27, 7], [-426, -261], 7); g.bev('guard_up', 'wood', [-15.5, 15.5], [10, 39], [-424, -324], 7);
		if (akm) g.both(s => { g.bev('guard_swell', 'wood', s > 0 ? [10, 23] : [-23, -10], [-25, 3], [-372, -276], 6); g.box('guard_window', 'hole', [s * 13, s * 14.4], [6, 11], [-414, -330]); });
		g.box('guard_gap', 'seam', [-14, 14], [5, 12], [-426, -322]);
		g.both(s => {
			if (!akm) g.box('guard_groove', 'wooddark', [s * 18, s * 19.4], [-14, -9], [-412, -292]); if (!akm) g.box('guard_groove_lip', 'wood', [s * 18, s * 19.9], [-9, -7.4], [-412, -292]);
			if (!akm) for (let i = 0; i < 3; i++) g.box('guard_vent', 'hole', [s * 14.6, s * 15.9], [20, 26], [-410 + i * 27, -395 + i * 27]);
		});
		g.bev('guard_ferrule', 'metal', [-20, 20], [-28, 9], [-434, -425], 7); g.bev('guard_ferrule_up', 'metal', [-16.3, 16.3], [9, 40], [-430, -423], 7); g.bev('guard_ferrule_up', 'metal', [-16.3, 16.3], [9, 40], [-328, -321], 7);
		g.box('ferrule_lever', 'steel', [18, 21.6], [-20, -14], [-433, -426]);
	});
	g.group('barrel', () => {
		g.tube('gas_tube', 'metal', 10, [-456, -426], [0, 25]); if (!akm) for (const s of [1, -1]) for (const z of [-449, -438]) g.box('gas_hole', 'hole', [s * 9, s * 10.4], [22.5, 27.5], [z - 2.5, z + 2.5], { turn: [45, 0, 0] });
		g.tube('barrel', 'metal', 8.2, [-620, -262]);
		g.bev('gas_block', 'metal', [-12.5, 12.5], [-13, 36], [-482, -455], 4); g.box('gas_block_seam', 'seam', [-12.8, 12.8], [10, 12], [-482, -455]);
		g.at([0, 22.5, -492], [-52, 0, 0], () => g.box('gas_ramp', 'metal', [-9.5, 9.5], [-16, 0], [-17, 17]));
		g.both(s => { g.pin(s, 12.5, 0, -468, 3, 'steel'); g.box('sling_eye', 'steel', [s * 12, s * 13.8], [-12, -8], [-474, -462]); });
		g.tube('cleaning_rod', 'steel', 2.7, [-612, -430], [0, -18]); g.tube('rod_tip', 'steel', 3.8, [-618, -606], [0, -18]); g.box('rod_holder', 'metal', [-5, 5], [-23, -6], [-598, -578]);
		g.tube('front_band', 'metal', 13, [-604, -562]); g.tube('front_band_edge', 'dark', 13.6, [-586, -583]);
		if (akm) { // slanted muzzle brake
			g.tube('brake_ring', 'dark', 11.4, [-608, -600]); g.pipe('brake', 'metal', 10.6, 6, [-624, -606]); g.at([0, 0, 0], [0, 0, 180], () => { const w = 10.6 * Math.tan(Math.PI / 8); for (const [a, z] of [[0, -635], [45, -633], [-45, -633], [90, -629], [-90, -629]]) g.at([0, 0, 0], [0, 0, a], () => g.box('brake_lip', 'metal', [-w, w], [6.2, 10.8], [z, -620])); });
			g.both(s => g.box('brake_slot', 'hole', [s * 10, s * 11], [-2.6, 2.6], [-621, -611])); return;
		}
		g.tube('nut_ring', 'dark', 10.4, [-620, -614]); g.pipe('muzzle_nut', 'metal', 11.4, 5.6, [-635, -617]);
		for (let i = 0; i < 4; i++) g.at([0, 0, 0], [0, 0, 45 * i + 22.5], () => g.box('nut_knurl', 'seam', [-0.9, 0.9], [-12.6, 12.6], [-631, -621]));
	});
	g.group('front_tower', () => { g.bev('front_tower', 'metal', [-7.5, 7.5], [10, 42], [-598, -568], 2.5, { along: 'y' }); g.box('tower_window', 'seam', [-7.9, 7.9], [18, 32], [-590, -577]); g.box('tower_foot', 'metal', [-9.5, 9.5], [9, 16], [-602, -564]); });
	g.group('front_sight', () => { (akm ? roundFront : closedFront)(g, 57, 36, -583, -262); g.tube('sight_drum', 'steel', 4.6, [-7.4, 7.4], [42, -583], { along: 'x' }); });
	g.group('trigger', () => {
		g.box('guard_bottom', 'metal', [-5.5, 5.5], [-69, -66], [-142, -100]);
		g.at([0, -52, -149], [66, 0, 0], () => g.box('guard_front', 'metal', [-5.5, 5.5], [-1.5, 1.5], [-18, 18])); g.at([0, -57, -93], [-50, 0, 0], () => g.box('guard_rear', 'metal', [-5.5, 5.5], [-1.5, 1.5], [-16, 16]));
		g.box('trigger', 'steel', [-3, 3], [-49, -34], [-122, -115], { turn: [-6, 0, 0] }); g.box('trigger', 'steel', [-2.8, 2.8], [-60, -47], [-125, -119], { turn: [20, 0, 0] });
		g.at([0, -47, -158], [-14, 0, 0], () => { g.box('magazine_catch', 'steel', [-4.5, 4.5], [-12, 12], [-2, 2.5]); g.box('magazine_catch_foot', 'steel', [-6, 6], [-15, -10], [-4, 2.5]); });
	});
	g.group('grip', () => {
		g.box('grip_frame', 'metal', [-14.5, 14.5], [-40, -34], [-92, -46]);
		g.at([0, -38, -66], [-20, 0, 0], () => {
			g.bev('grip', 'wood', [-15, 15], [-94, 6], [-19, 19], 6, { along: 'y' }); g.bev('grip_heel', 'wood', [-15.7, 15.7], [-97, -78], [-17, 23], 6, { along: 'y' }); g.bev('grip_cap', 'dark', [-14, 14], [-99.5, -96], [-15, 21], 5, { along: 'y' });
			g.both(s => { for (let i = 0; i < 6; i++) g.box('grip_groove', 'wooddark', [s * 14, s * 15.5], [-72 + i * 9, -69 + i * 9], [-11, 11], { turn: [-14, 0, 0] }); g.screw(s, 14.8, -8, 0, 4); });
		});
	});
	g.group('stock', () => {
		g.bev('tang', 'metal', [-9, 9], [2, 7.5], [-4, 38], 1.5); g.tube('tang_screw', 'steel', 3.6, [7, 8.6], [0, 26], { along: 'y' }); g.box('tang_slot', 'seam', [-3.2, 3.2], [8.3, 9], [25.2, 26.8], { turn: [0, 30, 0] });
		g.bev('stock_neck', 'wood', [-16, 16], [-37, 4], [1, 66], 8);
		g.at([0, 4.5, 60], [1.6, 0, 0], () => g.bev('stock_top', 'wood', [-17.5, 17.5], [-42, 0], [0, 178], 7));
		g.at([0, -34, 52], [22.5, 0, 0], () => g.bev('stock_low', 'wood', [-17, 17], [0, 30], [6, 184], 7));
		g.box('stock_fill', 'wood', [-16.6, 16.6], [-66, -28], [128, 236]); g.box('stock_fill', 'wood', [-16.4, 16.4], [-92, -60], [196, 237]); g.box('stock_fill', 'wood', [-16.2, 16.2], [-104, -58], [221, 237]); g.at([0, -34, 52], [22.5, 0, 0], () => g.bev('stock_toe', 'wood', [-16.8, 16.8], [0.2, 13], [150, 200], 5, { corners: [0, 0, 1, 1] }));
		g.bev('butt_plate', 'metal', [-18, 18], [-114, 0], [236.5, 245], 5); g.box('butt_toe', 'metal', [-12, 12], [-4, 1.5], [222, 245]);
		g.box('butt_door', 'dark', [-8, 8], [-74, -40], [244.4, 245.6]); for (const y of [-14, -100]) { g.tube('butt_screw', 'steel', 4, [244.5, 246.3], [0, y]); }
		g.both(s => { g.screw(s, 15.8, -16, 20, 4.4, 20); g.screw(s, 17, -52, 218, 4.4, 60); });
		g.at([0, -84.5, 172], [22.5, 0, 0], () => { g.box('sling_plate', 'steel', [-7, 7], [-1.8, 1.2], [-13, 13]); for (const z of [-7, 7]) g.box('sling_loop', 'steel', [-1.5, 1.5], [-13, 0], [z - 1.5, z + 1.5]); g.box('sling_loop', 'steel', [-1.5, 1.5], [-15, -12], [-8.5, 8.5]); });
	});
	g.group('magazine', () => {
		const turns = [4, 12, 21, 30, 38], lengths = [38, 38, 38, 38, 30]; let at = [0, -20, -200];
		turns.forEach((deg, i) => {
			const L = lengths[i], last = i === turns.length - 1;
			g.at(at, [deg, 0, 0], () => {
				const w = 13 - i * 0.08;
				g.bev('magazine', 'magazine', [-w, w], [-L - 4, 2], [-34, 34], 4, { along: 'y' });
				g.both(s => { for (const z of [-17, 0, 17]) g.box('magazine_rib', 'magazine', [s * 12, s * (14.6 - i * 0.12)], [-L - 2.6, last ? 0 : 1.4], [z - 4, z + 4]); g.box('magazine_shadow', 'seam', [s * 12, s * (13.3 - i * 0.05)], [-L - 1, 0], [-10.5, -6.5]); g.box('magazine_shadow', 'seam', [s * 12, s * (13.3 - i * 0.05)], [-L - 1, 0], [6.5, 10.5]); });
				g.box('magazine_spine', 'metal', [-6 + i * 0.1, 6 - i * 0.1], [-L - 3, 0], [32, 36.5 - i * 0.1]);
				if (last) { g.bev('magazine_base', 'dark', [-15.6, 15.6], [-L - 7, -L - 1], [-38, 38], 4, { along: 'y' }); g.box('magazine_base_lip', 'steel', [-6, 6], [-L - 8, -L - 5], [-30, -18]); }
			});
			const r = deg * Math.PI / 180; at = [0, at[1] - Math.cos(r) * L, at[2] - Math.sin(r) * L];
		});
		g.at([0, -18, -200], [4, 0, 0], () => { g.both(s => g.box('magazine_feed', 'metal', [s * 8.5, s * 12.6], [0, 6], [-20, 33])); g.cartridge(-2, 7, 31, { r: 5.6 }); g.cartridge(3.4, 1.2, 31, { r: 5.6 }); });
	});
	return g;
}
