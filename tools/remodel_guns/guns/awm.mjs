// Arctic Warfare Magnum with fluted barrel and thumbhole stock, 1230 mm.
import { Gun } from '../lib.mjs';
import { boltAction, knobPoint, boxMagazine, rail, beam, trigger, guard } from '../parts.mjs';
import { bladeFront, discRear } from '../irons.mjs';

export const recipe = {
	id: 'awm', name: 'AWM', realLength: 1230, class: 'bolt', template: 'awm', scope: 'sniper_scope',
	parts: { magazine: { group: 'magazine' }, bolt: { group: 'bolt' }, rear_sight: { group: 'rear_sight' }, front_sight: { group: 'front_sight' } }, pivots: { bolt: [0, 0, -86] },
	points: { muzzle: [0, 0, -960], eject: [17, 0, -190], rail: [0, 28, -270], grip_right: [0, -106, -22], grip_left: [-5, -54, -440], magazine: [0, -95, -228], charge: knobPoint(), iron_rear: [0, 40, -130], iron_front: [0, 40, -930] }, ironEye: 2.55
};
export function build() {
	const g = new Gun('awm', { metal: { color: '#34363a', kind: 'metal' }, dark: { color: '#202124', kind: 'metal' }, stock: { color: '#7d6a5d', kind: 'plastic' }, stockdark: { color: '#574a41', kind: 'plastic' }, magazine: { color: '#2c2d30', kind: 'metal' } });
	boltAction(g, { mat: 'metal', front: -330, port: [-250, -150], boltGroup: 'bolt' });
	g.group('rail', () => rail(g, 'rail', 'metal', 10.5, 28, [-335, -112], { base: 9 }));
	g.group('barrel', () => {
		g.tube('barrel_shank', 'metal', 14, [-420, -330]); g.cone('barrel_cone', 'metal', 14, 11, -418, -446); g.tube('barrel', 'metal', 11, [-906, -444]);
		for (let i = 0; i < 4; i++) g.at([0, 0, 0], [0, 0, i * 45 + 22.5], () => g.box('flute', 'seam', [-1.7, 1.7], [-11.5, 11.5], [-860, -470]));
		g.tube('brake_ring', 'dark', 13, [-910, -902]); g.bev('brake', 'metal', [-14, 14], [-14, 14], [-958, -909], 5); g.pipe('brake_mouth', 'metal', 11.5, 5.4, [-960, -948]);
		g.both(s => { for (const z of [-950, -934]) { g.box('brake_port', 'hole', [s * 13, s * 14.5], [-7, 7], [z, z + 9]); g.box('brake_port_lip', 'steel', [s * 13, s * 14.7], [-8.4, -7], [z, z + 9]); } });
	});
	bladeFront(g, 40, 12, -930, -130); discRear(g, 40, 28, -130);
	g.group('stock', () => {
		g.bev('forend', 'stock', [-22, 22], [-54, -9], [-580, -226], 9); g.bev('forend_tip', 'stock', [-20.5, 20.5], [-51, -10], [-590, -579], 8); g.bev('middle', 'stock', [-21.5, 21.5], [-60, -12], [-232, -40], 6);
		beam(g, 'forend_low', 'stock', 19, [-330, -53], [-268, -72], 24, 5, { edge: 'bottom' }); g.bev('well', 'stock', [-20, 20], [-74, -40], [-290, -166], 5); g.box('well_hole', 'hole', [-14.5, 14.5], [-74.5, -66], [-278, -178]);
		g.bev('top_beam', 'stock', [-20.6, 20.6], [-46, -14], [-48, 236], 7);
		g.at([0, -38, -50], [-16, 0, 0], () => { g.bev('grip', 'stock', [-17.5, 17.5], [-88, 4], [-19, 21], 7, { along: 'y' }); g.both(s => { for (let i = 0; i < 6; i++) g.box('grip_groove', 'stockdark', [s * 16.6, s * 18], [-74 + i * 9, -71 + i * 9], [-10, 12], { turn: [-10, 0, 0] }); }); });
		g.bev('grip_foot', 'stock', [-18, 18], [-133, -114], [-44, 36], 5); beam(g, 'grip_web', 'stock', 16.6, [28, -132], [78, -112], 22, 4, { edge: 'bottom' });
		g.bev('butt', 'stock', [-20, 20], [-104, -30], [66, 238], 7); g.box('butt_hook', 'stock', [-17, 17], [-118, -98], [196, 238]); beam(g, 'butt_hook', 'stock', 16.8, [150, -103], [198, -118], 16, 4, { edge: 'bottom' });
		g.bev('butt_strap', 'dark', [-22, 22], [-60, -9], [58, 84], 6); g.box('strap_buckle', 'steel', [18, 23], [-40, -28], [66, 76]);
		g.both(s => {
			for (const [y, z] of [[-30, -556], [-30, -452], [-30, -352], [-34, -210], [-30, -70]]) g.screw(s, 21.6, y, z, 4.6, 20 + z % 70);
			for (const [y, z] of [[-26, 34], [-24, 112], [-24, 216], [-84, 112], [-84, 216], [-122, -12]]) g.screw(s, y < -110 ? 17.8 : 20.2, y, z, 4.6, 20 + y % 60);
			g.tube('adjust_wheel', 'dark', 9, s > 0 ? [19, 22] : [-22, -19], [-54, 164], { along: 'x' }); g.tube('adjust_wheel_core', 'steel', 4, s > 0 ? [21, 22.8] : [-22.8, -21], [-54, 164], { along: 'x' });
			g.box('stock_line', 'stockdark', [s * 19, s * 20.4], [-97, -94], [84, 200]); g.box('stock_line', 'stockdark', [s * 21, s * 22.4], [-46, -43], [-560, -340]); g.box('forend_slot', 'hole', [s * 21, s * 22.5], [-26, -22], [-574, -562]); g.box('stock_seam', 'seam', [s * 20, s * 21.9], [-13.4, -11.6], [-226, -42]);
		});
		g.bev('cheek_pad', 'dark', [-15, 15], [-6, 12], [92, 226], 6); for (const z of [116, 200]) g.tube('cheek_post', 'steel', 4, [-16, -4], [0, z], { along: 'y' });
		g.box('spacer', 'dark', [-18, 18], [-106, -16], [237, 243]); g.box('spacer', 'dark', [-18, 18], [-106, -16], [246, 250]); g.box('spacer_core', 'steel', [-15, 15], [-100, -22], [240, 252]);
		g.bev('butt_pad', 'rubber', [-20.6, 20.6], [-122, -8], [250, 270], 6); for (let i = 0; i < 10; i++) g.box('butt_ridge', 'seam', [-15, 15], [-114 + i * 11, -111.6 + i * 11], [269.4, 270.4]);
	});
	g.group('trigger', () => { trigger(g, -56, -96); guard(g, 'metal', -58, -88, [-164, -62], { front: 8, rear: 12 }); g.box('magazine_catch', 'steel', [-6, 6], [-84, -70], [-168, -164]); });
	boxMagazine(g, 'magazine', { y: [-94, -44], z: [-276, -180] });
	return g;
}
