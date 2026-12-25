// MK13 Mod 7 in a tan chassis with a suppressor, 1207 mm.
import { Gun } from '../lib.mjs';
import { boltAction, knobPoint, boxMagazine, rail, beam, grip, trigger, guard } from '../parts.mjs';
import { spreadFront, slimRear } from '../irons.mjs';

export const recipe = {
	id: 'mk13', name: 'MK13', realLength: 1207, class: 'bolt', template: 'mk13', scope: 'sniper_scope',
	parts: { magazine: { group: 'magazine' }, charging_handle: { group: 'charging_handle' }, rear_sight: { group: 'rear_sight' }, front_sight: { group: 'front_sight' } }, pivots: { charging_handle: [0, 0, -86] },
	points: { muzzle: [0, 0, -962], eject: [17, 0, -190], rail: [0, 30, -240], grip_right: [0, -90, -32], grip_left: [-5, -28, -374], magazine: [0, -96, -228], charge: knobPoint(), iron_rear: [0, 42, -122], iron_front: [0, 42, -604] }, ironEye: 2.55
};
export function build() {
	const g = new Gun('mk13', { metal: { color: '#3b3b3f', kind: 'metal' }, dark: { color: '#232326', kind: 'metal' }, tan: { color: '#a1835a', kind: 'metal', calm: 0.7 }, tandark: { color: '#6f5a3d', kind: 'metal', calm: 0.7 }, poly: { color: '#8a6f4b', kind: 'plastic' }, barrel: { color: '#747a80', kind: 'metal' }, magazine: { color: '#2a2a2c', kind: 'metal' } });
	boltAction(g, { mat: 'metal', front: -320, port: [-250, -150], boltGroup: 'charging_handle' });
	g.group('handguard', () => {
		g.bev('handguard', 'tan', [-20, 20], [-28, 23], [-622, -322], 8); rail(g, 'rail', 'tan', 10.5, 30, [-620, -108]); g.box('rail_bridge', 'tan', [-7, 7], [16, 24], [-322, -112]);
		g.both(s => { for (const y of [-14, 8]) for (let i = 0; i < 7; i++) { const z = -606 + i * 40; g.box('guard_slot', 'hole', [s * 19, s * 20.5], [y - 2.8, y + 2.8], [z, z + 27]); g.box('guard_slot_lip', 'tandark', [s * 19, s * 20.7], [y - 4.2, y - 2.8], [z, z + 27]); } g.screw(s, 19.8, -3, -332, 3.4); });
		for (let i = 0; i < 7; i++) g.box('guard_slot', 'hole', [-3, 3], [-28.5, -27], [-606 + i * 40, -579 + i * 40]); g.bev('guard_end', 'tandark', [-19, 19], [-27, 22], [-626, -620], 8);
	});
	g.group('barrel', () => {
		g.tube('barrel', 'barrel', 11, [-776, -318]); g.tube('barrel_ring', 'metal', 13, [-772, -762]); g.tube('suppressor', 'tan', 19, [-956, -768], [0, 0], { n: 12 }); g.pipe('suppressor_mouth', 'tandark', 17.4, 6, [-962, -950], [0, 0], { n: 12 });
		for (const z of [-776, -944]) g.tube('suppressor_ring', 'tandark', 19.8, [z, z + 10], [0, 0], { n: 12 }); for (const z of [-900, -852]) g.tube('suppressor_seam', 'seam', 19.2, [z, z + 1.8], [0, 0], { n: 12 });
		for (let i = 0; i < 6; i++) g.at([0, 0, 0], [0, 0, i * 30 + 15], () => g.box('suppressor_grip', 'tandark', [-1.2, 1.2], [-20.2, 20.2], [-820, -782]));
	});
	spreadFront(g, 42, 30, -604, -122); slimRear(g, 42, 30, -122);
	g.group('chassis', () => {
		g.bev('chassis', 'tan', [-19, 19], [-52, -13], [-330, -44], 6); beam(g, 'chassis_front', 'tan', 18, [-352, -30], [-312, -52], 22, 5, { edge: 'bottom' }); g.bev('well', 'tan', [-18, 18], [-72, -46], [-288, -168], 5); g.box('well_hole', 'hole', [-14.2, 14.2], [-72.5, -64], [-278, -178]);
		g.both(s => { g.box('chassis_seam', 'seam', [s * 18, s * 19.3], [-15, -13.2], [-326, -46]); g.box('well_panel', 'tandark', [s * 17, s * 18.4], [-66, -50], [-274, -186]); for (const z of [-308, -150, -62]) g.screw(s, 18.8, -30, z, 4.2, z % 80); g.box('chassis_cut', 'tandark', [s * 18, s * 19.4], [-40, -24], [-262, -190]); g.box('chassis_cut_lip', 'steel', [s * 18, s * 19.6], [-41.4, -40], [-262, -190]); });
		g.box('rear_block', 'tan', [-15, 15], [-46, -14], [-46, -20]);
	});
	g.group('grip', () => grip(g, 'poly', { y: -48, z: -52, lean: 20, w: 14.5, depth: 42, length: 88, cap: 'tandark', groove: 'tandark' }));
	g.group('stock', () => {
		g.bev('hinge', 'tandark', [-16, 16], [-50, -13], [-26, -6], 4); g.tube('hinge_pin', 'steel', 4, [-52, -11], [-14, -16], { along: 'y' }); g.bev('stock_beam', 'tan', [-17, 17], [-48, -14], [-8, 226], 6);
		beam(g, 'stock_brace', 'tan', 13, [88, -46], [150, -86], 26, 5, { edge: 'bottom' }); g.bev('stock_body', 'tan', [-15.6, 15.6], [-98, -40], [142, 226], 6); g.bev('stock_hook', 'tan', [-13, 13], [-112, -92], [174, 222], 5);
		g.bev('cheek_rest', 'poly', [-15, 15], [-7, 12], [74, 196], 6); g.both(s => { for (const z of [102, 168]) g.box('cheek_leg', 'dark', [s * 9, s * 13], [-16, -4], [z - 6, z + 6]); g.tube('cheek_knob', 'dark', 6.6, s > 0 ? [16, 21] : [-21, -16], [-24, 135], { along: 'x' }); g.box('stock_line', 'tandark', [s * 16, s * 17.4], [-39, -36], [10, 200]); g.screw(s, 16.8, -30, 24, 4, 20); g.screw(s, 15.4, -84, 208, 4, 60); g.box('stock_window', 'hole', [s * 15, s * 16], [-74, -60], [160, 192]); });
		g.box('spacer', 'dark', [-13, 13], [-100, -20], [225, 232]); g.bev('butt_pad', 'rubber', [-18, 18], [-114, -6], [231, 245], 5); for (let i = 0; i < 9; i++) g.box('butt_ridge', 'seam', [-13, 13], [-106 + i * 11.4, -103.6 + i * 11.4], [244.4, 245.4]);
	});
	g.group('trigger', () => { trigger(g, -48, -98); guard(g, 'tandark', -50, -80, [-166, -70], { front: 8, rear: 10 }); g.box('magazine_catch', 'steel', [-5, 5], [-78, -66], [-170, -166]); });
	boxMagazine(g, 'magazine', { y: [-98, -42], z: [-275, -181] });
	return g;
}
