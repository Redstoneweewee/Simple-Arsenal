// Desert Eagle in steel with a dark frame, 273 mm. The barrel stands still, the slide runs around it.
import { Gun } from '../lib.mjs';
import { rail } from '../parts.mjs';
import { pistolFront, pistolRear } from '../irons.mjs';

export const recipe = {
	id: 'desert_eagle', name: 'Desert Eagle', realLength: 273, class: 'pistol', template: 'desert_eagle', scope: 'red_dot_2', rearSightOn: 'charging_handle',
	parts: { magazine: { group: 'magazine' }, charging_handle: { group: 'charging_handle' }, hammer: { group: 'hammer' }, rear_sight: { group: 'rear_sight' }, front_sight: { group: 'front_sight' } }, pivots: { hammer: [0, -10, 38] },
	points: { muzzle: [0, 0, -222], eject: [14, 8, -62], rail: [0, 21, -125], grip_right: [2, -80, 0], grip_left: [-22, -92, -26], magazine: [0, -134, 12], charge: [0, 10, 24], iron_rear: [0, 29, 24], iron_front: [0, 29, -208] }, ironEye: 2.6
};
export function build() {
	const g = new Gun('desert_eagle', { silver: { color: '#97978d', kind: 'metal', calm: 0.8 }, bright: { color: '#b4b4ab', kind: 'metal', calm: 0.7 }, shade: { color: '#605f56', kind: 'metal', calm: 0.7 }, frame: { color: '#3d3a30', kind: 'metal' }, dark: { color: '#22211b', kind: 'metal' }, rubber: { color: '#2b2923', kind: 'plastic' }, magazine: { color: '#33363a', kind: 'metal' } }, 3);
	g.group('barrel', () => {
		g.bev('barrel', 'silver', [-14, 14], [-9, 15], [-218, -80], 6); g.box('barrel_top', 'bright', [-8.4, 8.4], [10, 17.4], [-219, -82]); rail(g, 'barrel_rail', 'bright', 8.8, 21, [-218, -84], { step: 10, tooth: 5, h: 2.6, base: 2.4 });
		g.pipe('muzzle', 'shade', 9.6, 5.4, [-222, -212]); g.bev('barrel_root', 'silver', [-13.4, 13.4], [-12, 13], [-86, -74], 5); g.box('chamber', 'hole', [-7, 7], [-7, 7], [-74.6, -73.4]); g.box('chamber_ramp', 'steel', [-6, 6], [-13, -7], [-76, -71]);
		g.both(s => { for (let i = 0; i < 4; i++) g.box('barrel_port', 'hole', [s * 13, s * 14.4], [-3, 9], [-211 + i * 11, -205 + i * 11]); g.box('barrel_line', 'seam', [s * 13, s * 14.3], [-5.6, -4.4], [-168, -88]); g.box('barrel_mark', 'shade', [s * 13, s * 14.2], [1, 4], [-150, -106]); });
	});
	g.group('charging_handle', () => {
		g.bev('slide', 'silver', [-15.5, 15.5], [-17, 20], [-73, 42], 6); g.box('slide_top', 'bright', [-8.6, 8.6], [12, 21], [-72.6, 36]); g.box('slide_face', 'shade', [-10, 10], [-9, 12], [-73.8, -72]); g.box('firing_pin', 'hole', [-1.6, 1.6], [-1.6, 1.6], [-74.2, -73]);
		g.both(s => { g.box('slide_arm', 'silver', [s * 9, s * 15.3], [-17, -8.5], [-204, -70]); g.box('slide_arm_edge', 'bright', [s * 12, s * 15.6], [-10, -8.2], [-203, -70]); for (let i = 0; i < 8; i++) g.box('slide_serration', 'shade', [s * 15, s * 16.2], [-12, 13], [2 + i * 4.4, 4.2 + i * 4.4]); g.box('slide_line', 'seam', [s * 15, s * 15.8], [-6, -4.8], [-66, -6]); g.tube('safety', 'dark', 5, s > 0 ? [15, 18.4] : [-18.4, -15], [3, -12], { along: 'x' }); g.box('safety_lever', 'dark', [s * 16, s * 18.2], [0.6, 5.4], [-32, -12]); });
		g.box('extractor', 'steel', [14.8, 16], [4, 8], [-72, -38]); g.box('slide_front', 'shade', [-12, 12], [-17, -9.6], [-207, -200]); g.box('slide_rear', 'shade', [-10, 10], [-10, 12], [41.4, 43]);
	});
	g.group('hammer', () => { g.at([0, -10, 38], [16, 0, 0], () => { g.box('hammer', 'dark', [-3.6, 3.6], [-4, 22], [-3, 6]); g.tube('hammer_spur', 'dark', 5, [-3.8, 3.8], [22, 6], { along: 'x' }); g.box('hammer_spur_line', 'steel', [-3.9, 3.9], [21, 22.4], [8, 11.6]); }); });
	g.group('frame', () => {
		g.bev('frame', 'frame', [-15, 15], [-33, -17.4], [-206, 40], 4); g.box('frame_rail', 'seam', [-13.6, 13.6], [-18, -16.6], [-200, 40]); g.bev('frame_front', 'frame', [-14.4, 14.4], [-31, -17.2], [-212, -204], 4); g.box('frame_well', 'hole', [-8, 8], [-18, -16.4], [-60, -22]);
		g.at([0, -20, 34], [-24, 0, 0], () => g.bev('beavertail', 'frame', [-11, 11], [-7, 2], [-10, 24], 3)); g.box('hammer_cheek', 'frame', [-13, -4.4], [-20, -6], [28, 43]); g.box('hammer_cheek', 'frame', [4.4, 13], [-20, -6], [28, 43]);
		g.both(s => { g.pin(s, 15, -25, -44, 2.6, 'steel'); g.pin(s, 15, -25, -100, 2.6, 'steel'); g.pin(s, 15, -26, 26, 2.2); g.box('frame_line', 'dark', [s * 14, s * 15.4], [-29, -27.4], [-196, -112]); g.box('frame_groove', 'seam', [s * 14, s * 15.5], [-23, -21.8], [-196, -112]); });
		g.box('slide_stop', 'steel', [-17.4, -14], [-24, -19], [-66, -34]); g.box('slide_stop_pad', 'steel', [-18.4, -15], [-23, -16], [-44, -34]); g.tube('takedown', 'steel', 4.4, [14, 17], [-25, -76], { along: 'x' }); g.tube('magazine_button', 'steel', 3.6, [-16, -12], [-42, -28], { along: 'x' });
		g.box('trigger', 'steel', [-3.4, 3.4], [-48, -30], [-60, -53], { turn: [-8, 0, 0] }); g.box('trigger', 'steel', [-3.2, 3.2], [-60, -46], [-62.6, -56.6], { turn: [18, 0, 0] });
		g.box('guard_front', 'frame', [-7, 7], [-66, -30], [-104, -97]); g.box('guard_bottom', 'frame', [-7.2, 7.2], [-70, -64], [-104, -24]); g.box('guard_hook', 'frame', [-6.6, 6.6], [-72, -66], [-108, -98]); g.at([0, -62, -32], [-34, 0, 0], () => g.box('guard_rear', 'frame', [-6.9, 6.9], [-4, 3], [-9, 9]));
	});
	g.group('grip', () => {
		g.at([0, -30, -8], [-12, 0, 0], () => {
			g.bev('grip_frame', 'frame', [-13.5, 13.5], [-102, 2], [-27, 27], 5, { along: 'y' }); g.bev('grip_panel', 'rubber', [-17.4, 17.4], [-98, -8], [-20, 22], 6, { along: 'y' }); g.bev('grip_front', 'rubber', [-13, 13], [-94, -14], [-29.5, -20], 4, { along: 'y' }); g.bev('grip_back', 'rubber', [-13, 13], [-94, -8], [20, 31], 5, { along: 'y' });
			g.both(s => { for (let i = 0; i < 9; i++) g.box('grip_groove', 'seam', [s * 17, s * 17.8], [-90 + i * 8, -87.6 + i * 8], [-14, 16], { turn: [i % 2 ? 7 : -7, 0, 0] }); g.screw(s, 17.2, -13, 2, 3.4); });
			for (let i = 0; i < 3; i++) g.box('finger_groove', 'seam', [-10, 10], [-78 + i * 21, -75.6 + i * 21], [-30, -28.6]);
			g.box('well_rim', 'frame', [-14.4, 14.4], [-104, -99], [-26, 28]); g.box('well_hole', 'hole', [-8.6, 8.6], [-104.4, -98], [-21, 21]);
		});
	});
	g.group('magazine', () => g.at([0, -30, -8], [-12, 0, 0], () => {
		g.bev('magazine', 'magazine', [-8.2, 8.2], [-104, 4], [-20, 20], 3, { along: 'y' }); g.bev('magazine_base', 'dark', [-13.4, 13.4], [-111, -103.8], [-26, 27], 4, { along: 'y' }); g.box('magazine_base_lip', 'steel', [-5, 5], [-112, -108], [-22, -12]); g.both(s => { g.box('magazine_slot', 'seam', [s * 8, s * 8.5], [-92, -8], [-3, 1]); for (let i = 0; i < 5; i++) g.box('magazine_hole', 'brass', [s * 8, s * 8.6], [-86 + i * 16, -81 + i * 16], [6, 11]); });
		g.cartridge(0, 8, 17, { r: 6.4, long: 0.6 });
	}));
	pistolFront(g, 29, 21, -208); pistolRear(g, 29, 21, 24);
	return g;
}
