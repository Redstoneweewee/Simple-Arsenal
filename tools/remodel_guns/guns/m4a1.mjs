// Colt M4A1 with the ribbed rail handguard, 838 mm with the stock out.
import { Gun } from '../lib.mjs';
import { arUpper, arLower, birdcage, grip, magazine, rail, beam } from '../parts.mjs';
import { prongFront, plateRear } from '../irons.mjs';

export const recipe = {
	id: 'm4a1', name: 'M4A1', realLength: 838, class: 'ar', template: 'm4a1', scope: 'none',
	parts: { magazine: { group: 'magazine' }, charging_handle: { group: 'charging_handle' }, ejector: { group: 'ejector' }, rear_sight: { group: 'rear_sight' }, front_sight: { group: 'front_sight' } },
	points: { muzzle: [0, 0, -585], eject: [17, 0, -140], rail: [0, 32, -100], grip_right: [0, -85, -36], grip_left: [-5, -31, -296], magazine: [0, -150, -164], charge: [0, 17, 10], iron_rear: [0, 60, -76], iron_front: [0, 60, -411] }, ironEye: 2.55
};
export function build() {
	const g = new Gun('m4a1', { metal: { color: '#3a3b3d', kind: 'metal' }, dark: { color: '#232426', kind: 'metal' }, poly: { color: '#2b2c2e', kind: 'plastic' }, magazine: { color: '#34363a', kind: 'metal' } });
	arUpper(g, { mat: 'metal', front: -196 }); arLower(g, { mat: 'metal' });
	g.group('grip', () => grip(g, 'poly', { y: -42, z: -56, lean: 24, w: 13.5, depth: 38, length: 88 }));
	g.group('handguard', () => {
		g.cone('delta_ring', 'dark', 19.5, 24, -195, -208); g.tube('delta_ring', 'metal', 24.5, [-215, -207]);
		g.bev('handguard', 'poly', [-21, 21], [-22, 23], [-374, -214], 8);
		rail(g, 'guard_rail', 'dark', 10.5, 32, [-373, -216], { base: 7 }); for (const a of [90, 180, 270]) g.at([0, 0, 0], [0, 0, a], () => rail(g, 'guard_rail', 'dark', 10, a === 180 ? 30 : 29, [-370, -218], { base: 7 }));
		g.both(s => { for (const y of [-14, 14]) for (let i = 0; i < 4; i++) g.box('guard_vent', 'hole', [s * 20, s * 21.4], [y - 1.6, y + 1.6], [-358 + i * 36, -336 + i * 36]); });
		g.bev('guard_cap', 'metal', [-22.5, 22.5], [-23.5, 24.5], [-379, -372], 8);
	});
	g.group('barrel', () => {
		g.tube('barrel', 'metal', 8.6, [-548, -372]);
		for (const z of [-502, -446]) g.tube('barrel_ring', 'metal', 9.8, [z - 4, z + 4]); g.tube('barrel_cut', 'dark', 8.8, [-498, -450]);
		g.tube('gas_tube', 'steel', 2.6, [-420, -374], [0, 14]);
		for (const z of [-392, -424]) g.tube('sight_band', 'metal', 12.4, [z - 6, z + 6]);
		g.at([0, 28.5, -397], [56, 0, 0], () => g.box('tower_rear', 'metal', [-6.3, 6.3], [-4, 4], [-23, 23])); g.box('tower_front', 'metal', [-6.2, 6.2], [8, 47], [-428, -419]); g.box('tower_top', 'metal', [-6.5, 6.5], [41, 47], [-428, -404]);
		g.both(s => g.pin(s, 6.4, 44, -414, 2.6, 'steel'));
		g.box('bayonet_lug', 'metal', [-4.5, 4.5], [-22, -8], [-440, -428]); g.box('sling_foot', 'metal', [-4, 4], [-20, -10], [-398, -386]); g.at([0, -20, -392], [18, 0, 0], () => { for (const x of [-14, 14]) g.box('sling_loop', 'steel', [x - 1.4, x + 1.4], [-18, 0], [-1.4, 1.4]); g.box('sling_loop', 'steel', [-15.4, 15.4], [-20.6, -17.6], [-1.5, 1.5]); g.box('sling_loop', 'steel', [-15.4, 15.4], [-1, 2], [-1.5, 1.5]); });
		birdcage(g, 'dark', 11, [-585, -546]);
	});
	prongFront(g, 60, 45, -411, -76, { base: false }); plateRear(g, 60, 32, -76);
	g.group('stock', () => {
		g.tube('buffer_tube', 'dark', 14.6, [2, 182]); g.tube('castle_nut', 'metal', 17.6, [6, 14]); g.box('end_plate', 'metal', [-13, 13], [-26, 18], [3.5, 7]); for (let i = 0; i < 4; i++) g.box('tube_notch', 'hole', [-2.5, 2.5], [-15.2, -13], [30 + i * 14, 36 + i * 14]);
		g.bev('stock', 'poly', [-17.5, 17.5], [-19, 21], [76, 246], 7); beam(g, 'stock_low', 'poly', 12, [104, -36], [236, -98], 17, 4, { edge: 'bottom' }); g.bev('stock_rear', 'poly', [-13, 13], [-98, -14], [216, 246], 4, { along: 'y' }); g.box('stock_web', 'poly', [-8, 8], [-58, -16], [178, 220]); g.bev('stock_front', 'poly', [-12.4, 12.4], [-42, -16], [92, 118], 4, { along: 'y' });
		g.both(s => { g.box('stock_line', 'seam', [s * 17, s * 17.9], [-9, -6.4], [86, 226]); g.box('stock_line', 'seam', [s * 17, s * 17.9], [6.4, 9], [86, 226]); g.screw(s, 13, -62, 231, 4, 50); g.box('stock_slot', 'hole', [s * 16.6, s * 18], [-3.5, 3.5], [196, 222]); });
		g.at([0, -30, 128], [-14, 0, 0], () => { g.box('stock_lever', 'dark', [-10, 10], [-9, -3], [-30, 26]); g.pin(1, 10, -5, 14, 2.4, 'steel'); g.pin(-1, 10, -5, 14, 2.4, 'steel'); });
		g.bev('butt_pad', 'rubber', [-18, 18], [-101, 23], [245, 253], 5); for (let i = 0; i < 9; i++) g.box('butt_ridge', 'seam', [-14, 14], [-92 + i * 12, -89.6 + i * 12], [252.4, 253.4]);
	});
	magazine(g, 'magazine', { at: [-40, -157], turns: [3, 8, 14], lengths: [66, 42, 42], depth: 62, w: 11.4, spine: 'dark' });
	return g;
}
