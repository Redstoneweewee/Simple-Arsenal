// FN P90, 505 mm. The magazine lies on top and shows its rounds through smoky plastic.
import { Gun } from '../lib.mjs';
import { rail, beam, trigger } from '../parts.mjs';
import { wallFront, gapRear } from '../irons.mjs';

export const recipe = {
	id: 'p90', name: 'P90', realLength: 505, class: 'p90', template: 'p90', scope: 'red_dot_2',
	parts: { magazine: { group: 'magazine' }, charging_handle: { group: 'charging_handle' }, rear_sight: { group: 'rear_sight' }, front_sight: { group: 'front_sight' } },
	points: { muzzle: [0, 0, -224], eject: [0, -92, 40], rail: [0, 79.5, -115], grip_right: [0, -57, 0], grip_left: [-6.4, -87.5, -128], magazine: [-50.3, 77.6, 51], smack: [-65.7, 89, 51], charge: [-97.8, -1, -134.7], iron_rear: [0, 91, -52], iron_front: [0, 91, -168] }, ironEye: 2.55
};
export function build() {
	const g = new Gun('p90', { poly: { color: '#30373c', kind: 'plastic' }, polydark: { color: '#20262a', kind: 'plastic' }, metal: { color: '#3b4349', kind: 'metal' }, dark: { color: '#1d2125', kind: 'metal' }, amber: { color: '#575039', kind: 'plastic' }, round: { color: '#8c6b35', kind: 'metal', calm: 0.6 }, tip: { color: '#7a4a2e', kind: 'metal', calm: 0.6 }, amberlight: { color: '#6f6846', kind: 'plastic' } }, 5);
	g.group('body', () => {
		// Upper part. In front it is open on both sides for the charging handle.
		g.bev('upper', 'poly', [-17.4, 17.4], [-18, 13], [-62, 118], 5); g.box('upper_core', 'dark', [-12, 12], [-16, 12], [-160, -60]); g.box('upper_plate', 'poly', [-17.4, 17.4], [6, 13], [-176, -60]); g.box('upper_plate', 'poly', [-17.4, 17.4], [-18, -6], [-176, -60]); g.bev('upper_front', 'poly', [-17.4, 17.4], [-18, 13], [-182, -154], 5);
		g.both(s => { g.box('slot', 'hole', [s * 11.4, s * 12.6], [-6, 6], [-155, -61]); g.box('slot', 'hole', [s * 12, s * 16.8], [5.4, 6.2], [-155, -61]); g.box('slot', 'hole', [s * 12, s * 16.8], [-6.2, -5.4], [-155, -61]); g.box('slot', 'hole', [s * 12, s * 16.8], [-6, 6], [-155, -154]); g.box('slot', 'hole', [s * 12, s * 16.8], [-6, 6], [-62.4, -61.4]);
			g.box('slot_lip', 'metal', [s * 16.8, s * 18], [6, 7.6], [-157, -60]); g.box('slot_lip', 'metal', [s * 16.8, s * 18], [-7.6, -6], [-157, -60]);
			g.box('body_seam', 'seam', [s * 17, s * 17.9], [-12.6, -11.2], [-176, 262]); g.box('body_groove', 'polydark', [s * 17, s * 17.8], [-4, 4], [-44, 84]); for (let i = 0; i < 4; i++) g.box('body_rib', 'polydark', [s * 17, s * 18.2], [-12, 8], [90 + i * 6, 93 + i * 6]); g.pin(s, 17.4, -10, -168, 3, 'steel'); });
		g.box('magazine_bed', 'dark', [-13, 13], [12.4, 14], [-128, 110]);
		// Magazine rails left and right, as long as the bridge.
		g.bev('rear_top', 'poly', [-17.6, 17.6], [-17, 36], [112, 268], 6); g.box('rear_step', 'polydark', [-16, 16], [12, 30], [104, 114]);
	});
	g.group('lower', () => {
		g.bev('stock', 'poly', [-17, 17], [-72, -14], [70, 268], 6); beam(g, 'stock_slope', 'poly', 16.7, [70, -94], [140, -70], 26, 5, { edge: 'bottom' }); g.bev('grip_bottom', 'poly', [-16.8, 16.8], [-94, -58], [-2, 76], 6); beam(g, 'grip_ramp', 'poly', 15.2, [-42, -58], [2, -94], 26, 5, { edge: 'bottom' });
		g.bev('grip_column', 'poly', [-15.4, 15.4], [-68, -12], [-44, 4], 6, { along: 'y' }); g.both(s => { for (let i = 0; i < 5; i++) g.box('grip_groove', 'seam', [s * 15, s * 15.9], [-52 + i * 7, -50 + i * 7], [-34, -8], { turn: [-10, 0, 0] }); });
		g.bev('front_column', 'poly', [-15.4, 15.4], [-68, -12], [-128, -104], 5, { along: 'y' }); g.bev('front_bottom', 'poly', [-15.6, 15.6], [-90, -58], [-108, -62], 6); beam(g, 'front_ramp', 'poly', 15.2, [-130, -58], [-104, -90], 22, 4, { edge: 'bottom' }); g.box('guard_floor', 'polydark', [-13, 13], [-62, -56], [-66, -38]);
		g.bev('front_hook', 'poly', [-14.6, 14.6], [-61, -14], [-184, -160], 5, { along: 'y' }); g.box('front_floor', 'poly', [-14.8, 14.8], [-32, -14], [-164, -124]);
		g.both(s => { g.box('hole_edge', 'polydark', [s * 16, s * 17.5], [-56, -20], [68, 71]); g.box('stock_panel', 'polydark', [s * 16, s * 17.4], [-52, -28], [128, 236]); g.box('stock_panel_lip', 'metal', [s * 16, s * 17.6], [-53.4, -52], [128, 236]); g.screw(s, 16.8, -64, 252, 3.6); g.screw(s, 16.8, -30, 96, 3.6, 70); g.box('hook_line', 'polydark', [s * 14, s * 15], [-54, -22], [-174, -170]); });
		g.box('ejection_chute', 'hole', [-9, 9], [-94.5, -90], [18, 62]); g.box('chute_lip', 'metal', [-11, 11], [-95.2, -92], [14, 18]); g.box('chute_lip', 'metal', [-11, 11], [-95.2, -92], [62, 66]);
		g.bev('butt_pad', 'rubber', [-18, 18], [-79, 37], [266, 281], 5); for (let i = 0; i < 10; i++) g.box('butt_ridge', 'seam', [-14, 14], [-72 + i * 11, -69.8 + i * 11], [280.4, 281.4]);
	});
	g.group('trigger', () => { trigger(g, -20, -62); g.tube('selector', 'steel', 6, [-9, 9], [-55, -58], { along: 'x' }); });
	g.group('barrel', () => { g.tube('barrel', 'metal', 8, [-206, -170]); g.pipe('muzzle', 'dark', 10, 5, [-224, -200]); for (let i = 0; i < 4; i++) g.at([0, 0, 0], [0, 0, i * 45], () => g.box('muzzle_slot', 'hole', [-1, 1], [-10.4, 10.4], [-219, -207])); g.tube('barrel_ring', 'metal', 12, [-190, -180]); });
	g.group('bridge', () => {
		g.bev('bridge_front', 'poly', [-15, 15], [12, 72], [-180, -154], 5, { along: 'y' }); g.at([0, 40, -28], [-14, 0, 0], () => g.both(s => g.box('bridge_leg', 'poly', s > 0 ? [13.6, 17] : [-17, -13.6], [-33, 22], [-17, 7])));
		g.bev('bridge_top', 'poly', [-15.6, 15.6], [50, 73], [-178, -36], 5); g.both(s => { g.box('bridge_panel', 'polydark', [s * 15, s * 16.1], [55, 66], [-150, -62]); g.box('bridge_panel_lip', 'metal', [s * 15, s * 16.3], [53.6, 55], [-150, -62]); g.screw(s, 15.4, 60, -166, 3.2); g.screw(s, 15.4, 60, -48, 3.2, 70); }); rail(g, 'bridge_rail', 'metal', 10.5, 79.5, [-176, -38], { step: 11, tooth: 5.5 });
	});
	g.group('charging_handle', () => { g.both(s => { g.box('bolt', 'steel', [s * 12.2, s * 15.4], [-4.8, 4.8], [-153, -72]); g.box('bolt_line', 'seam', [s * 12.2, s * 15.6], [-4.8, 4.8], [-116, -114]); g.box('bolt_line', 'dark', [s * 12.2, s * 15.55], [-0.8, 0.8], [-114, -74]); g.bev('handle', 'metal', s > 0 ? [14, 25] : [-25, -14], [-5, 5], [-148, -128], 2.5, { along: 'y' }); for (let i = 0; i < 3; i++) g.box('handle_ridge', 'seam', [s * 24.6, s * 25.5], [-4, 4], [-145 + i * 5.6, -143 + i * 5.6]); }); });
	g.group('magazine', () => {
		g.bev('magazine', 'amber', [-14, 14], [15, 37], [-146, 92], 4); g.both(s => { g.box('magazine_rail', 'amberlight', [s * 13, s * 14.7], [32, 35.4], [-142, 88]); g.box('magazine_rail', 'amberlight', [s * 13, s * 14.7], [16.6, 19.6], [-142, 88]); for (let i = 0; i < 17; i++) g.box('magazine_round', 'round', [s * 13, s * 14.4], [22, 29.6], [-134 + i * 13, -126.4 + i * 13]); });
		for (let i = 0; i < 17; i++) g.box('magazine_round', 'round', [-9, 5], [36, 37.35], [-134 + i * 13, -126.4 + i * 13]); for (let i = 0; i < 17; i++) g.box('magazine_tip', 'tip', [5, 9.4], [36, 37.3], [-133 + i * 13, -127.4 + i * 13]);
		g.tube('magazine_turn', 'amber', 14.4, [14.6, 38], [0, 97], { along: 'y', n: 12 }); g.tube('magazine_turn_top', 'amberlight', 9, [37, 38.8], [0, 97], { along: 'y', n: 12 }); g.bev('magazine_front', 'amberlight', [-14.8, 14.8], [14.6, 38], [-148, -141], 4);
	});
	wallFront(g, 91, 79, -168, -52); gapRear(g, 91, 79, -52);
	return g;
}
