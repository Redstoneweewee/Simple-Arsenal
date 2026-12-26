// Remington 870 with walnut stock and pump, 1060 mm.
import { Gun } from '../lib.mjs';
import { beam, trigger, guard, shell, bolt } from '../parts.mjs';
import { veeRear, beadFront } from '../irons.mjs';

export const recipe = {
	id: 'remington870', name: 'Remington 870', realLength: 1060, class: 'shotgun', template: 'remington870', scope: 'red_dot_2',
	parts: { magazine: { group: 'magazine' }, slide: { group: 'slide' }, loading_port: { group: 'loading_port' }, rear_sight: { group: 'rear_sight' }, front_sight: { group: 'front_sight' } }, pivots: { loading_port: [0, -31, -170] },
	points: { muzzle: [0, 0, -832], eject: [16, 5, -150], rail: [0, 22, -170], grip_right: [0, -88, 0], grip_left: [-5, -46, -430], magazine: [0, -42, -286], shell_port: [0, -44, -199], iron_rear: [0, 31, -76], iron_front: [0, 31, -818] }, ironEye: 5.5
};
export function build() {
	const g = new Gun('remington870', { metal: { color: '#45474a', kind: 'metal' }, dark: { color: '#27292b', kind: 'metal' }, wood: { color: '#5e3b24', kind: 'wood' }, wooddark: { color: '#38200f', kind: 'wood', calm: 0.5 } });
	g.group('receiver', () => {
		shell(g, 'receiver', 'metal', { x: 16.4, core: 2, y: [-34, 22], z: [-262, -66], b: 8, port: { y: [-6, 12], z: [-196, -112] } });
		beam(g, 'receiver_tail', 'metal', 15.8, [-72, 21], [-40, 0], 44, 6); g.bev('receiver_nose', 'metal', [-15.4, 15.4], [-36, 18], [-268, -258], 6);
		g.box('loading_gate', 'hole', [-10.5, 10.5], [-34.6, -30], [-240, -166]); g.both(s => { g.box('gate_lip', 'metal', [s * 10.5, s * 16], [-38, -31], [-244, -160]); g.pin(s, 16, -26, -92, 3, 'steel'); g.pin(s, 16, -26, -148, 3, 'steel'); g.box('receiver_line', 'seam', [s * 16, s * 16.8], [-19, -17.8], [-250, -84]); g.box('receiver_panel', 'dark', [s * 16, s * 16.7], [-15.6, -9], [-248, -204]); });
		g.box('receiver_mark', 'dark', [-17, -16], [-2, 8], [-206, -128]); g.box('receiver_mark_lip', 'steel', [-17.2, -16], [-3.4, -2], [-206, -128]);
		for (let i = 0; i < 12; i++) g.box('top_groove', 'dark', [-7, 7], [21, 22.5], [-250 + i * 14, -245 + i * 14]);
	});
	g.group('barrel', () => {
		g.tube('barrel', 'metal', 10.4, [-822, -262]); g.pipe('muzzle', 'metal', 11, 7.6, [-832, -816]); g.tube('barrel_collar', 'metal', 13, [-292, -264]); g.box('vent_rib', 'dark', [-4, 4], [10, 12.4], [-812, -292]); for (let i = 0; i < 9; i++) g.box('rib_foot', 'metal', [-4.6, 4.6], [9.4, 12], [-800 + i * 60, -788 + i * 60]);
		g.tube('magazine_tube', 'metal', 11.6, [-560, -262], [0, -25]); g.tube('tube_cap', 'dark', 13, [-576, -558], [0, -25]); g.tube('tube_cap_end', 'metal', 9.6, [-581, -575], [0, -25]); for (let i = 0; i < 4; i++) g.at([0, -25, 0], [0, 0, i * 45 + 22.5], () => g.box('cap_knurl', 'seam', [-0.9, 0.9], [-14, 14], [-573, -561]));
		g.bev('barrel_clamp', 'metal', [-9, 9], [-26, 0], [-556, -540], 3, { along: 'y' }); g.tube('barrel_clamp_ring', 'metal', 13.2, [-556, -540], [0, -25]); g.both(s => g.screw(s, 9, -12, -548, 3));
	});
	g.group('slide', () => {
		g.bev('pump', 'wood', [-20, 20], [-46, -5], [-534, -336], 9); g.bev('pump_front', 'dark', [-17, 17], [-43, -8], [-540, -532], 7); g.bev('pump_rear', 'wood', [-17, 17], [-43, -8], [-338, -318], 7);
		g.both(s => { for (let i = 0; i < 9; i++) g.box('pump_groove', 'wooddark', [s * 19, s * 20.5], [-38, -12], [-514 + i * 18, -508 + i * 18]); g.box('action_bar', 'steel', [s * 12, s * 14.4], [-20, -13], [-322, -204]); }); for (let i = 0; i < 9; i++) g.box('pump_groove', 'wooddark', [-11, 11], [-46.5, -45], [-514 + i * 18, -508 + i * 18]);
		bolt(g, { x: [3.2, 14.2], y: [-6, 12], z: [-196, -112] });
	});
	g.group('loading_port', () => { g.box('lifter', 'steel', [-9, 9], [-33, -30.6], [-236, -169]); g.box('lifter_line', 'dark', [-3, 3], [-33.4, -32.4], [-232, -190]); });
	g.group('trigger', () => { g.bev('trigger_plate', 'dark', [-10.4, 10.4], [-41, -32], [-160, -66], 3); trigger(g, -40, -104); guard(g, 'dark', -40, -70, [-152, -72], { front: 12, rear: 14, w: 6 }); g.tube('safety_button', 'steel', 3.4, [-12, 12], [-36, -78], { along: 'x' }); });
	g.group('stock', () => {
		beam(g, 'wrist', 'wood', 15.6, [-56, -2], [18, -38], 42, 8); g.at([0, -46, -6], [-32, 0, 0], () => { g.bev('grip', 'wood', [-15.8, 15.8], [-58, 6], [-19, 21], 8, { along: 'y' }); g.bev('grip_cap', 'dark', [-14, 14], [-62, -57], [-16, 18], 6, { along: 'y' }); g.both(s => { for (let i = 0; i < 5; i++) g.box('grip_groove', 'wooddark', [s * 15, s * 16.4], [-46 + i * 8, -43 + i * 8], [-10, 12], { turn: [-12, 0, 0] }); }); });
		beam(g, 'stock_comb', 'wood', 17.4, [6, -26], [214, -36], 46, 8); beam(g, 'stock_low', 'wood', 16.8, [34, -78], [214, -146], 40, 8, { edge: 'bottom' }); g.box('stock_fill', 'wood', [-16.4, 16.4], [-94, -62], [96, 213]); g.box('stock_fill', 'wood', [-16.2, 16.2], [-124, -88], [168, 213]); g.box('stock_fill', 'wood', [-15.4, 15.4], [-74, -50], [8, 70]);
		g.both(s => { g.screw(s, 16.6, -66, 190, 4.4); g.box('stock_diamond', 'wooddark', [s * 16, s * 17.8], [-61, -53], [98, 106], { turn: [45, 0, 0] }); }); g.at([0, -128, 168], [20.7, 0, 0], () => { g.box('sling_foot', 'steel', [-6, 6], [-4, 2], [-10, 10]); for (const z of [-6, 6]) g.box('sling_loop', 'steel', [-1.4, 1.4], [-15, -2], [z - 1.4, z + 1.4]); g.box('sling_loop', 'steel', [-1.4, 1.4], [-17, -14], [-7.4, 7.4]); });
		g.box('pad_line', 'white', [-17.1, 17.1], [-147, -36], [212, 215]); g.bev('butt_pad', 'rubber', [-17.6, 17.6], [-150, -34], [214, 228], 6); for (let i = 0; i < 10; i++) g.box('butt_ridge', 'seam', [-13, 13], [-142 + i * 11, -139.6 + i * 11], [227.4, 228.4]);
	});
	g.group('rear_sight', () => { g.bev('rs_base', 'dark', [-6.4, 6.4], [20, 24.4], [-92, -68], 1.2); veeRear(g, 31, -74); });
	g.group('front_sight', () => { g.bev('fs_band', 'dark', [-10, 10], [-9, 11], [-830, -806], 3); beadFront(g, 31, 9, -818, -76, { mat: 'dark' }); });
	g.group('magazine', () => g.shell(0, -25, -256, { r: 9.4, length: 56 }));
	return g;
}
