// UMP45 with its stock out, 690 mm. New: a charging handle at the front left, as on the real one.
import { Gun } from '../lib.mjs';
import { beam, grip, trigger, guard, shell, bolt, rail, magazine } from '../parts.mjs';
import { ringFront, flipRear } from '../irons.mjs';

export const recipe = {
	id: 'ump45', name: 'UMP45', realLength: 690, class: 'smg', template: 'hk417', scope: 'red_dot_1',
	parts: { magazine: { group: 'magazine' }, charging_handle: { group: 'charging_handle' }, ejector: { group: 'ejector' }, rear_sight: { group: 'rear_sight' }, front_sight: { group: 'front_sight' } },
	points: { muzzle: [0, 0, -381], eject: [17, 18, -140], rail: [0, 48, -130], grip_right: [0, -92, -4], grip_left: [-5, -34, -286], magazine: [0, -212, -202], charge: [-32, 23, -322], iron_rear: [0, 60, -24], iron_front: [0, 60, -330] }, ironEye: 2.55
};
export const definition = text => text.replace('"noSwap": { "preset": "ar.reloadNoSwapLight", "ticks": 15 }\n', '"noSwap": { "preset": "ar.reloadNoSwapLight", "ticks": 15 },\n\t\t"cock": { "preset": "ar.reloadCockLight", "ticks": 20 }\n')
	.replace('"animations": {\n', '"animations": {\n\t\t"charge": { "hand": "left", "travel": 2.2, "along": ["ejector"] },\n');
export const shoot = { charging_handle: 'ejector' };
export function build() {
	const g = new Gun('ump45', { poly: { color: '#24262b', kind: 'plastic' }, polylight: { color: '#30333a', kind: 'plastic' }, metal: { color: '#33363c', kind: 'metal' }, dark: { color: '#17181b', kind: 'metal' }, magazine: { color: '#282a2f', kind: 'plastic' } });
	g.group('upper', () => {
		shell(g, 'upper', 'poly', { x: 17, y: [-12, 43], z: [-232, 34], b: 9, port: { y: [6, 30], z: [-176, -104] } }); beam(g, 'upper_tail', 'poly', 16.4, [30, 42], [62, 16], 40, 7);
		// In front the left side is open for the handle.
		g.box('fore_core', 'poly', [-4, 17], [-12, 34], [-352, -231]); g.box('fore_top', 'poly', [-8, 8], [33, 43], [-352, -231]); const t = 6.3; g.both(s => g.box('fore_edge', 'poly', [s * 10.2 - t / 2, s * 10.2 + t / 2], [29.6, 42.4], [-352, -231], { turn: [0, 0, s * 45] })); g.box('fore_wall', 'poly', [-17, -4], [-12, 18], [-352, -231]); g.box('fore_wall', 'poly', [-17, -4], [28, 34], [-352, -231]); g.box('fore_wall', 'poly', [-17, -4], [18, 28], [-352, -334]); g.box('fore_wall', 'poly', [-17, -4], [18, 28], [-242, -231]);
		g.box('handle_slot', 'hole', [-4.8, -4], [18, 28], [-334, -242]); g.box('handle_slot', 'hole', [-16.3, -4], [27.4, 28.2], [-334, -242]); g.box('handle_slot', 'hole', [-16.3, -4], [17.8, 18.6], [-334, -242]); g.box('handle_slot', 'hole', [-16.3, -4], [18, 28], [-242.6, -241.8]); g.box('slot_lip', 'metal', [-17.9, -16], [28, 29.6], [-336, -240]); g.box('slot_lip', 'metal', [-17.9, -16], [16.4, 18], [-336, -240]);
		g.bev('nose', 'polylight', [-15.4, 15.4], [-11, 40], [-359, -350], 8); rail(g, 'rail', 'metal', 10.5, 48, [-344, 18]);
		g.both(s => { g.box('upper_line', 'seam', [s * 16.6, s * 17.4], [-3.4, -2], [-228, 30]); g.box('upper_panel', 'polylight', [s * 16.4, s * 17.7], [2, 12], [-344, -262]); for (let i = 0; i < 5; i++) g.box('upper_rib', 'polylight', [s * 16.4, s * 17.8], [4, 28], [-60 + i * 9, -56 + i * 9]); g.screw(s, 16.8, 14, 12, 3.6); });
	});
	g.group('charging_handle', () => { g.box('handle_root', 'steel', [-14, -5.4], [19.4, 26.6], [-332, -300]); g.box('handle_line', 'seam', [-14.3, -5.4], [19.4, 26.6], [-306, -304]); g.at([-12, 23, -322], [0, -14, 0], () => { g.tube('handle_stem', 'steel', 4, [-12, 2], [0, 0], { along: 'x' }); g.tube('handle_knob', 'metal', 6, [-25, -11], [0, 0], { along: 'x' }); g.tube('handle_end', 'dark', 4.8, [-26.4, -24], [0, 0], { along: 'x' }); }); });
	g.group('ejector', () => bolt(g, { y: [6, 30], z: [-176, -104] }));
	g.group('lower', () => {
		g.bev('fore_grip', 'poly', [-19, 19], [-34, -6], [-352, -238], 7); g.both(s => { for (let i = 0; i < 6; i++) g.box('fore_groove', 'seam', [s * 18.4, s * 19.4], [-28, -13], [-342 + i * 16, -338 + i * 16]); }); beam(g, 'fore_step', 'poly', 16, [-262, -33], [-236, -50], 20, 4, { edge: 'bottom' });
		g.bev('lower', 'poly', [-16, 16], [-46, -8], [-240, 40], 5); g.bev('well', 'polylight', [-17.4, 17.4], [-82, -34], [-244, -158], 5); g.bev('well_rim', 'poly', [-18.6, 18.6], [-86, -78], [-247, -155], 5, { along: 'y' }); g.box('well_hole', 'hole', [-12.6, 12.6], [-86.5, -78], [-236, -166]);
		g.both(s => { g.box('well_panel', 'poly', [s * 17, s * 18], [-70, -46], [-230, -172]); g.box('well_panel_lip', 'metal', [s * 17, s * 18.2], [-71.4, -70], [-230, -172]); g.pin(s, 16, -26, -234, 3.4, 'steel'); g.pin(s, 16, -30, -88, 2.8); g.pin(s, 16, -26, 24, 3.4, 'steel'); g.tube('selector_pivot', 'steel', 5.4, s > 0 ? [15.4, 18] : [-18, -15.4], [-26, -34], { along: 'x' }); g.at([s * 17.8, -26, -34], [18, 0, 0], () => g.box('selector', 'steel', [-0.9, 0.9], [-2.6, 2.6], [-20, 2])); for (const [i, c] of [[0, 'white'], [1, 'hull'], [2, 'hull']]) g.box('selector_mark', c, [s * 15.6, s * 16.5], [-18 - i * 7, -14.4 - i * 7], [-62, -58.4]); });
		g.box('magazine_catch', 'steel', [-6, 6], [-74, -52], [-157, -152]);
	});
	g.group('trigger', () => { trigger(g, -44, -82); guard(g, 'poly', -45, -72, [-152, -44], { front: 8, rear: 10, w: 6 }); });
	g.group('grip', () => grip(g, 'poly', { y: -44, z: -28, lean: 26, w: 14.4, depth: 40, length: 96 }));
	g.group('barrel', () => { g.tube('barrel', 'metal', 8, [-370, -350]); g.pipe('muzzle', 'dark', 9.6, 5.8, [-381, -366]); g.both(s => g.box('muzzle_lug', 'metal', [s * 8, s * 11.6], [-2.6, 2.6], [-376, -370])); });
	ringFront(g, 60, 48, -330, -24, { r: 8.8, wall: 2.6, deep: 11, jaws: false }); flipRear(g, 60, 48, -24);
	g.group('stock', () => {
		g.bev('hinge', 'metal', [-15, 15], [-30, 26], [38, 58], 5, { along: 'y' }); g.tube('hinge_pin', 'steel', 4.4, [-33, 29], [-13, 54], { along: 'y' });
		beam(g, 'stock_top', 'poly', 11.4, [54, 24], [298, 24], 17, 5); beam(g, 'stock_low', 'poly', 11, [54, -28], [298, -106], 17, 5, { edge: 'bottom' }); g.bev('stock_rear', 'poly', [-11.8, 11.8], [-106, 26], [276, 299], 5, { along: 'y' }); beam(g, 'stock_strut', 'poly', 8.6, [150, 12], [178, -58], 15, 3); g.bev('cheek_rest', 'polylight', [-13, 13], [16, 32], [120, 272], 6);
		g.both(s => { g.box('stock_line', 'seam', [s * 11, s * 11.7], [14.6, 16], [64, 118]); g.screw(s, 11.6, -88, 288, 3.6, 20); g.screw(s, 11.6, 14, 288, 3.6, 70); });
		g.bev('butt_pad', 'rubber', [-15, 15], [-112, 32], [298, 309], 5); for (let i = 0; i < 12; i++) g.box('butt_ridge', 'seam', [-11, 11], [-104 + i * 11.2, -101.8 + i * 11.2], [308.4, 309.4]);
	});
	magazine(g, 'magazine', { at: [-34, -198], turns: [8, 8], lengths: [100, 106], depth: 58, w: 11.4, ribs: [-12, 12], ribMat: 'polylight', rounds: { r: 6.2, long: 0.55 } });
	return g;
}
