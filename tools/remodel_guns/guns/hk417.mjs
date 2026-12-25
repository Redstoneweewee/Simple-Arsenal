// HK417 in tan with a black upper, 985 mm.
import { Gun } from '../lib.mjs';
import { arUpper, arLower, birdcage, grip, magazine, rail, beam } from '../parts.mjs';
import { ringFront, drumRear } from '../irons.mjs';
import { definition as along } from './ar15.mjs';

export const recipe = {
	id: 'hk417', name: 'HK417', realLength: 985, class: 'ar', template: 'hk417', scope: 'acog',
	parts: { magazine: { group: 'magazine' }, charging_handle: { group: 'charging_handle' }, ejector: { group: 'ejector' }, rear_sight: { group: 'rear_sight' }, front_sight: { group: 'front_sight' } },
	points: { muzzle: [0, 0, -715], eject: [18, 0, -160], rail: [0, 33, -120], grip_right: [0, -85, -40], grip_left: [-5, -32, -370], magazine: [0, -138, -178], charge: [0, 17, 10], iron_rear: [0, 45, -58], iron_front: [0, 45, -466] }, ironEye: 2.55
};
export const definition = text => along(text);
export const shoot = { charging_handle: 'ejector' };
export function build() {
	const g = new Gun('hk417', { black: { color: '#3b3a36', kind: 'metal' }, dark: { color: '#26261f', kind: 'metal' }, tan: { color: '#85784f', kind: 'metal', calm: 0.8 }, poly: { color: '#75683f', kind: 'plastic' }, brown: { color: '#4b3d2a', kind: 'plastic' }, magazine: { color: '#46423a', kind: 'metal' }, rib: { color: '#6d6a5f', kind: 'metal' } });
	arUpper(g, { mat: 'black', front: -226, x: 18, port: [-198, -124], railTop: 33 }); arLower(g, { mat: 'tan', well: [-218, -132], x: 17.5, wellBottom: -78, trig: -106, gripZ: -58 });
	g.group('grip', () => grip(g, 'poly', { y: -42, z: -58, lean: 20, w: 14.5, depth: 42, length: 92, cap: 'brown', groove: 'brown' }));
	g.group('handguard', () => {
		g.bev('handguard', 'tan', [-22, 22], [-23, 24], [-484, -225], 8); rail(g, 'guard_rail', 'tan', 10.5, 33, [-483, -228], { base: 7 });
		for (const a of [90, 180, 270]) g.at([0, 0, 0], [0, 0, a], () => rail(g, 'guard_rail', 'tan', 10, a === 180 ? 31 : 30, [-480, -230], { base: 7 }));
		g.both(s => { for (const y of [-15, 15]) for (let i = 0; i < 6; i++) g.box('guard_vent', 'hole', [s * 21, s * 22.4], [y - 2, y + 2], [-466 + i * 40, -442 + i * 40]); g.screw(s, 22, -19, -236, 3); });
		g.bev('guard_end', 'dark', [-21, 21], [-22, 23], [-488, -482], 8);
	});
	g.group('barrel', () => { g.tube('barrel', 'black', 9.6, [-674, -484]); g.tube('barrel_step', 'dark', 11.6, [-560, -548]); g.tube('barrel_step', 'dark', 12.4, [-520, -486]); birdcage(g, 'dark', 12, [-715, -672]); });
	ringFront(g, 45, 33, -466, -58); drumRear(g, 45, 33, -58);
	g.group('stock', () => {
		g.tube('buffer_tube', 'dark', 16, [2, 150]); g.tube('castle_nut', 'black', 19, [6, 16]); g.box('end_plate', 'black', [-14, 14], [-26, 18], [3.5, 7]);
		g.bev('stock', 'poly', [-21, 21], [-24, 24], [78, 258], 9); g.bev('stock_belly', 'poly', [-15, 15], [-52, -18], [96, 256], 5); beam(g, 'stock_low', 'poly', 14.4, [140, -58], [250, -104], 30, 5, { edge: 'bottom' }); g.box('stock_fill', 'poly', [-14, 14], [-88, -46], [214, 256]);
		g.both(s => { g.box('stock_tube', 'tan', [s * 20, s * 22], [-9, 9], [92, 236]); g.box('stock_seam', 'brown', [s * 20, s * 22.3], [-11, -9], [92, 236]); g.box('stock_seam', 'brown', [s * 20, s * 22.3], [9, 11], [92, 236]); g.box('stock_slot', 'hole', [s * 14.6, s * 15.4], [-44, -36], [212, 238]); g.screw(s, 14.6, -40, 122, 4); });
		g.box('stock_lever', 'brown', [-9, 9], [-60, -50], [104, 142]);
		g.bev('butt_pad', 'brown', [-21.6, 21.6], [-110, 26], [256, 270], 6); for (let i = 0; i < 10; i++) g.box('butt_ridge', 'seam', [-15, 15], [-100 + i * 12, -97.6 + i * 12], [269.4, 270.4]);
	});
	magazine(g, 'magazine', { at: [-40, -176], turns: [2, 6, 10], lengths: [70, 34, 30], depth: 76, w: 12.4, ribs: [-22, 0, 22], ribMat: 'rib', base: 'brown', rounds: { long: 1.2 } });
	return g;
}
