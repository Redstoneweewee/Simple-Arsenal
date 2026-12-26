// A modern AR-15 with a long smooth handguard and an open stock, 1000 mm.
import { Gun } from '../lib.mjs';
import { arUpper, arLower, grip, magazine, rail, beam } from '../parts.mjs';
import { tulipFront, tulipRear } from '../irons.mjs';

export const recipe = {
	id: 'ar15', name: 'AR-15', realLength: 1000, class: 'ar', template: 'ar15', scope: 'red_dot_1',
	parts: { magazine: { group: 'magazine' }, charging_handle: { group: 'charging_handle' }, ejector: { group: 'ejector' }, rear_sight: { group: 'rear_sight' }, front_sight: { group: 'front_sight' } },
	points: { muzzle: [0, 0, -740], eject: [17, 0, -140], rail: [0, 32, -100], grip_right: [0, -85, -40], grip_left: [-5, -23, -390], magazine: [0, -150, -168], charge: [0, 17, 10], iron_rear: [0, 45, -52], iron_front: [0, 45, -540] }, ironEye: 2.55
};
export const definition = text => text.replace('"animations": {\n', '"animations": {\n\t\t"charge": { "along": ["ejector"] },\n');
export const shoot = { charging_handle: 'ejector' };
export function build() {
	const g = new Gun('ar15', { metal: { color: '#4a5257', kind: 'metal' }, dark: { color: '#22262a', kind: 'metal' }, poly: { color: '#30363a', kind: 'plastic' }, magazine: { color: '#262b2f', kind: 'plastic' }, rib: { color: '#3b4247', kind: 'plastic' } });
	arUpper(g, { mat: 'metal', front: -198 }); arLower(g, { mat: 'metal' });
	g.group('grip', () => grip(g, 'poly', { y: -42, z: -56, lean: 19, w: 13.8, depth: 40, length: 90 }));
	g.group('handguard', () => {
		g.bev('handguard', 'metal', [-19, 19], [-22, 27], [-560, -197], 9); rail(g, 'guard_rail', 'metal', 10.5, 32, [-559, -200]); g.bev('guard_clamp', 'dark', [-19.8, 19.8], [-23, 26], [-216, -200], 9);
		g.both(s => { for (let i = 0; i < 6; i++) { const z = -544 + i * 54; g.box('guard_slot', 'hole', [s * 18, s * 19.5], [-3, 4], [z, z + 38]); g.box('guard_slot_lip', 'steel', [s * 18, s * 19.7], [-4.2, -3], [z, z + 38]); } g.screw(s, 19.6, 16, -208, 3); g.screw(s, 19.6, -12, -208, 3); });
		for (let i = 0; i < 6; i++) g.box('guard_slot', 'hole', [-3.5, 3.5], [-22.6, -21], [-544 + i * 54, -506 + i * 54]);
		g.bev('guard_end', 'dark', [-18, 18], [-21, 26], [-563, -558], 9);
	});
	g.group('barrel', () => {
		g.tube('barrel', 'dark', 9, [-704, -556]); g.tube('barrel_ring', 'metal', 10.6, [-706, -698]); g.bev('brake', 'metal', [-11.5, 11.5], [-11.5, 11.5], [-739, -705], 4); g.pipe('brake_mouth', 'metal', 10.4, 5, [-740, -728]);
		g.both(s => { for (let i = 0; i < 3; i++) g.box('brake_port', 'hole', [s * 10.6, s * 12], [-6, 6], [-734 + i * 9, -729 + i * 9]); });
	});
	tulipFront(g, 45, 32, -540, -52); tulipRear(g, 45, 32, -52);
	g.group('stock', () => {
		g.tube('buffer_tube', 'dark', 15, [2, 206]); g.tube('castle_nut', 'metal', 18, [6, 14]); g.box('end_plate', 'metal', [-13, 13], [-26, 18], [3.5, 7]); g.tube('tube_cap', 'metal', 17, [200, 216]); g.tube('stock_ring', 'metal', 19, [84, 98]); g.tube('stock_ring', 'metal', 19, [176, 190]);
		g.bev('cheek_rest', 'poly', [-14, 14], [16, 32], [86, 200], 6); g.both(s => { g.box('cheek_leg', 'metal', [s * 13.5, s * 17.5], [-6, 24], [124, 138]); g.screw(s, 17.4, 14, 131, 3.4); });
		beam(g, 'stock_strut', 'metal', 11, [94, -14], [240, -98], 17, 4); g.bev('stock_bottom', 'metal', [-11.4, 11.4], [-104, -88], [214, 250], 4); g.bev('stock_rear', 'metal', [-12, 12], [-104, 30], [234, 251], 4, { along: 'y' }); g.box('stock_bridge', 'metal', [-10, 10], [-8, 10], [206, 238]);
		g.both(s => { g.box('strut_line', 'seam', [s * 11.6, s * 12.3], [-78, 18], [241, 244]); g.screw(s, 11.8, -96, 226, 3.6, 10); });
		g.bev('butt_pad', 'rubber', [-16, 16], [-108, 34], [250, 260], 5); for (let i = 0; i < 10; i++) g.box('butt_ridge', 'seam', [-12, 12], [-98 + i * 12, -95.6 + i * 12], [259.4, 260.4]);
	});
	magazine(g, 'magazine', { at: [-40, -157], turns: [3, 9, 15], lengths: [66, 40, 40], depth: 62, w: 11.6, ribMat: 'rib', spine: 'rib' });
	return g;
}
