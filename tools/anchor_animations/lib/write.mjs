// Puts generated animations where the game finds them.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, RP } from './guns.mjs';
import { loadGuns } from '../../guns/load.mjs';
import { openStage, settingsOf } from './settings.mjs';
import { reloadClips, SPARE_APPEARS, SPARE_GONE } from './timelines.mjs';
import { heldScale } from '../../guns/size.mjs';
import { FLAVORS, FIRST_FIDGET, SHARED_FLAVORS } from './extras.mjs';
import { formatJson, parseJson, readJson } from './json.mjs';

const ENTITY = path.join(RP, 'entity/player.entity.json');
const CONTROLLER = path.join(RP, 'animation_controllers/controller.animation.firearms.json');
const LAYERS = path.join(RP, 'animation_controllers/controller.animation.firearm_layers.json');
const FLAVOR_LIST = path.join(ROOT, 'packs/BP/scripts/3Lists/FlavorList.js');
const RELOAD_LIST = path.join(ROOT, 'packs/BP/scripts/3Lists/ReloadAnimationList.js');
export const SHOOT = path.join(RP, 'animations/firearm/animation.shoot.json');
export const generatedFile = gun => path.join(RP, 'animations/firearm', `generated.${gun}.json`);
export const controllerStates = () => readJson(CONTROLLER).animation_controllers['controller.animation.firearms'].states;
export const USUAL_SPEED = 1.25; // how fast reloads play in game, roughly; it depends on the gun
const NAMES = { hold: 'hold', run: 'hold_run', run_high: 'run_high', hipfire: 'hipfire', aim: 'aim', draw: 'draw', ...Object.fromEntries(FLAVORS.map(f => [f, f])) };
export const shortName = (gun, clip, person) => `${gun}_${NAMES[clip] || 'reload_' + clip}_${person}_person`;

// Writes only if something changed, with the line ends the file already has. Returns true if it did.
export function save(file, text, json = true, { check = false } = {}) {
	const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
	if (old?.includes('\r\n')) text = text.replace(/\r?\n/g, '\r\n');
	if (old === text) return false;
	if (json) parseJson(text); // never leave a broken file behind
	if (!check) {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, text);
	}
	return true;
}

export const saveGun = (gun, animations, opts) => save(generatedFile(gun), formatJson({
	format_version: '1.8.0',
	animations: Object.fromEntries(Object.entries(animations).map(([name, a]) => ['animation.' + name, a]))
}) + '\n', true, opts);

// Replaces the lines that match `owned` by `lines`, in the place of the first one.
function replaceLines(text, owned, lines, what) {
	const all = text.split(/\r?\n/), at = all.findIndex(l => owned.test(l));
	if (at < 0) throw new Error(`Found no place for ${what}`);
	const last = all.findLastIndex(l => owned.test(l)), lastHadComma = /,\s*$/.test(all[last]);
	const kept = all.filter((l, i) => i < at || !owned.test(l));
	const indent = all[at].match(/^\s*/)[0];
	kept.splice(at, 0, ...lines.map((l, i) => indent + l + (i < lines.length - 1 || lastHadComma ? ',' : '')));
	return kept.join('\n');
}

const or = a => a.join('|');

// The extras that have a clip per gun and a state of their own. The shared ones play on top of whatever the gun does. The numbers change with the order of FLAVORS.
const OWN_FLAVOR = '(' + FLAVORS.map((f, i) => SHARED_FLAVORS.includes(f) ? '' : `v.flavor == ${i + 1}`).filter(Boolean).join(' || ') + ')';
const ANY_FLAVORS = /\(v\.flavor == \d+(?: \|\| v\.flavor == \d+)*\)/g;

// Molang that gives each gun its own value, from the values in gun order. Guns with the same value share one term:
// with a repeated number, as in 8*(index == 2) + 8*(index == 3), the game gets the sum wrong.
export function perGun(values) {
	const held = new Map();
	values.forEach((value, i) => { if (value) held.set(value, [...held.get(value) ?? [], `v.firearm_index == ${i + 1}`]); });
	return [...held].map(([value, guns]) => `${value}*(${guns.join(' || ')})`).join(' + ') || '0';
}

// clips: { gun: ['hold', 'run', ..., 'swap', 'cock'] } with the guns in the order of packs/data/guns/
export function hookUp(clips, opts = {}) {
	const guns = Object.keys(clips), persons = ['first', 'third'];
	const defs = loadGuns();
	let text = fs.readFileSync(ENTITY, 'utf8');
	text = replaceLines(text, /"v\.firearm_size\s*=.*firearm_index/, ['"v.firearm_size = v.firearm_index == 0 ? 1 : ' + perGun(guns.map(g => heldScale(g))) + ';"'], 'v.firearm_size');
	// The replicated recoil is cumulative. Keep the shot weight and auto interval when it saturates.
	text = replaceLines(text, /"v\.ads_impact\s*=.*firearm_index/, [`"v.ads_impact = ${perGun(defs.map(d => d.recoil.amountPerShot))};"`], 'v.ads_impact');
	text = replaceLines(text, /"v\.ads_period\s*=.*firearm_index/, [`"v.ads_period = ${perGun(defs.map(d => d.combat.firingRate ? +(60 / d.combat.firingRate).toFixed(5) : 0))};"`], 'v.ads_period');
	const lengths = guns.map(gun => {
		const { swap, no_swap } = reloadClips(openStage(gun));
		return no_swap ? '(v.reload_swaps ? ' + swap.length + ' : ' + no_swap.length + ')' : swap.length;
	});
	text = replaceLines(text, /"v\.reload_clip_length\s*=/, ['"v.reload_clip_length = ' + perGun(lengths) + ';"'], 'reload length');
	text = replaceLines(text, /"v\.reload_arc_width\s*=/, [`"v.reload_arc_width = ${perGun(guns.map(gun => settingsOf(gun).return_arc))};"`], 'reload return arc');
	// When the bone of the old magazine has taken over from the spare one, in seconds of the clip.
	const gone = new Map();
	guns.forEach((gun, i) => {
		const { swap } = reloadClips(openStage(gun));
		if (!swap.spare) return;
		const time = +(swap.magazine.find(k => k.jump).t + SPARE_GONE).toFixed(4);
		gone.set(time, [...gone.get(time) ?? [], `v.firearm_index == ${i + 1}`]);
	});
	const showing = [...gone].map(([time, held]) => `(v.reload_clip_t < ${time} && (${held.join(' || ')}))`).join(' || ') || 0;
	text = replaceLines(text, /"v\.spare_magazine_shown\s*=.*reload_time/, [`"v.spare_magazine_shown = v.equip_live && v.is_reloading && v.reload_swaps && v.reload_time >= ${SPARE_APPEARS} && (${showing});"`], 'v.spare_magazine_shown');
	text = replaceLines(text, /"v\.reload_blend_out\s*=.*flavor_time/, [`"v.reload_blend_out = (v.is_paperdoll || q.is_in_ui) ? v.reload_blend_out : v.is_reloading ? 0.28 : (v.run_time >= 1.0 || (${OWN_FLAVOR} && v.flavor_time > 0.3)) ? 0.2 : math.max(0, v.reload_blend_out - v.frame_dt);"`], 'v.reload_blend_out');
	const owned = new RegExp(`^\\s*"(?!firearm_)[a-z0-9_]+_(${or(Object.values(NAMES))}|reload_\\w+)_(first|third)_person"`);
	text = replaceLines(text, owned, guns.flatMap(g => persons.flatMap(p => clips[g].map(c => { const n = shortName(g, c, p); return `"${n}": "animation.${n}"`; }))), 'the animation names');
	let changed = save(ENTITY, text, true, opts);

	const rows = (clip, extra = '') => guns.flatMap((g, i) => clips[g].includes(clip) ? persons.map(p =>
		`{ "${shortName(g, clip, p)}": "${p === 'first' ? ' ' : '!'}v.is_first_person && v.firearm_index == ${i + 1}${extra}" }`) : []);
	const reload = guns.flatMap((g, i) => {
		const has = c => clips[g].includes(c), out = [];
		for (const clip of ['swap', 'no_swap']) for (const empty of [false, true]) {
			const name = clip + (empty ? '_empty' : '');
			if (!has(name)) continue;
			const when = [`v.firearm_index == ${i + 1}`];
			if (has('no_swap')) when.push((clip === 'swap' ? '' : '!') + 'v.reload_swaps');
			if (has(clip + '_empty')) when.push((empty ? '' : '!') + 'v.should_cock_on_reload');
			for (const p of persons) out.push(`{ "${shortName(g, name, p)}": "${p === 'first' ? ' ' : '!'}v.is_first_person && ${when.join(' && ')}" }`);
		}
		return out;
	});
	const flavor = FLAVORS.flatMap((f, i) => rows(f, ` && v.flavor_shown == ${i + 1}`));
	const states = {
		hold_state: rows('hold'), hold_run_state: rows('run'),
		hipfire_fast_transition_state: [...rows('hold', ' && !v.is_running'), ...rows('run', ' && v.is_running')],
		hipfire_state: rows('hipfire'), aim_state: rows('aim'), reload_state: reload, reload_cock_state: rows('cock'),
		hold_to_aim_state: rows('hold'), run_to_aim_state: rows('run'), hipfire_to_aim_state: rows('hipfire'), aim_to_low_state: rows('aim'),
		hold_to_reload_state: rows('hold'), run_to_reload_state: rows('run'), hipfire_to_reload_state: rows('hipfire'),
		aim_to_reload_state: rows('aim'), reload_to_cock_state: rows('cock'),
		run_to_run_high_state: rows('run'),
		run_high_state: rows('run_high'),
		flavor_state: flavor
	};
	text = fs.readFileSync(CONTROLLER, 'utf8');
	for (const [state, list] of Object.entries(states)) {
		const start = text.search(new RegExp(`"${state}"\\s*:\\s*\\{`)), open = text.indexOf('[', text.indexOf('"animations"', start));
		const close = text.indexOf('\n\t\t\t\t\t]', open);
		if (start < 0 || open < start || close < open) throw new Error(`The controller has no list of animations in ${state}`);
		text = text.slice(0, open + 1) + '\n' + list.map(l => '\t\t\t\t\t\t' + l).join(',\n') + text.slice(close);
	}
	if (text.match(ANY_FLAVORS)?.length !== 4) throw new Error('The controller has to ask for the extras in hold_state, hipfire_state, aim_state and flavor_state');
	text = text.replace(ANY_FLAVORS, OWN_FLAVOR);
	changed = save(CONTROLLER, text, true, opts) || changed;
	// Added on top of the controller above, whatever it plays. The whole file is written here.
	// The first three are the only ones that decide how big a gun is, whether its magazine is drawn and whether its slide is locked open.
	const pair = (name, when) => persons.map(p => '{ "firearm_' + name + '_' + p + '_person": "' +
		(p === 'first' ? ' ' : '!') + 'v.is_first_person && ' + when + ' && !v.is_paperdoll && !q.is_in_ui" }');
	const layers = ['{ "firearm_size": "v.is_holding_firearm" }', '{ "firearm_magazine": "v.is_holding_firearm" }', '{ "firearm_slide_open": "v.slide_open" }',
		'{ "firearm_scope_ads": "v.is_holding_firearm" }',
		...['holster', 'draw'].flatMap((action, i) => [
			...pair(action, 'v.equip_arc == ' + (i + 1) + ' && !v.equip_was_run_high'),
			...pair(action + '_run_high', 'v.equip_arc == ' + (i + 1) + ' && v.equip_was_run_high')
		]),
		// The look into an empty chamber starts with the flinch on top, so that the gun moves as soon as the trigger is pulled
		...SHARED_FLAVORS.flatMap(f => pair(f, 'v.is_holding_firearm && ' + (f === 'flinch' ? `(v.flavor == ${FLAVORS.indexOf(f) + 1} || v.flavor == ${FLAVORS.indexOf('check') + 1})` : 'v.flavor == ' + (FLAVORS.indexOf(f) + 1)))),
		...pair('reload_jitter', 'v.is_reloading'),
		'{ "firearm_jump_first_person": " v.is_first_person && v.is_holding_firearm" }', '{ "firearm_jump_third_person": "!v.is_first_person && v.is_holding_firearm" }',
		'{ "firearm_turn_first_person": " v.is_first_person && v.is_holding_firearm" }',
		'{ "firearm_nudge_first_person": " v.is_first_person && v.is_holding_firearm" }', '{ "firearm_nudge_third_person": "!v.is_first_person && v.is_holding_firearm" }',
		'{ "firearm_ads_third_person": "!v.is_first_person && !v.is_paperdoll && !q.is_in_ui && v.is_holding_firearm && !v.is_reloading" }'];
	return save(LAYERS, `{\n\t"format_version" : "1.10.0",\n\t"animation_controllers" : {\n\t\t"controller.animation.firearm_layers" : {\n\t\t\t"states" : {\n\t\t\t\t"default" : {\n\t\t\t\t\t"animations" : [\n${layers.map(l => '\t\t\t\t\t\t' + l).join(',\n')}\n\t\t\t\t\t]\n\t\t\t\t}\n\t\t\t}\n\t\t}\n\t}\n}\n`, true, opts) || changed;
}

// What the scripts have to know about the clips in extras.mjs. lists: { gun: { inspect: { ticks, sounds: [[tick, id], ...] }, ... } }
export const saveFlavors = (lists, opts) => save(FLAVOR_LIST, `// Written by tools/build_guns.mjs (anchor animations) from lib/extras.mjs. Don't edit it by hand.
// The position in FlavorNames, starting with 1, is the value of the player property yes:flavor.
const FlavorNames = ${JSON.stringify(FLAVORS)};
/** Small movements while standing still. */
const FidgetNames = ${JSON.stringify(FLAVORS.slice(FIRST_FIDGET - 1))};

/**
 * Length in ticks, and the sounds with the tick that they are played at.
 * @type {Record<string, Record<string, { ticks: number, sounds: [number, string][] }>>}
 */
const FlavorList = {
${Object.entries(lists).map(([gun, clips]) => `    "yes:${gun}": {\n${Object.entries(clips).map(([name, c]) => `        ${name}: ${JSON.stringify(c)}`).join(',\n')}\n    }`).join(',\n')}
};

export { FlavorNames, FidgetNames, FlavorList };
`, false, opts);

// Length and sounds of the swaps that are not the normal one. list: { gun: { name, ticks, sounds: [tick, ...] } }
export const saveReloads = (list, opts) => save(RELOAD_LIST, `// Written by tools/build_guns.mjs (anchor animations) from lib/timelines.mjs. Don't edit it by hand.

/**
 * The guns that don't swap their magazine with the normal animation. Chosen by \`reloadAnimation\` in packs/data/guns/.
 * ticks is the length of the animation, sounds are the ticks of the sounds in AnimationList.js, in the same order.
 * @type {Record<string, { name: string, ticks: number, sounds: number[] }>}
 */
const ReloadAnimationList = {
${Object.entries(list).map(([gun, l]) => `    "yes:${gun}": ${JSON.stringify(l)}`).join(',\n')}
};

export { ReloadAnimationList };
`, false, opts);

// Sets members of "bones" in one animation of animation.shoot.json and leaves the rest of the file as it is.
export function patchShoot(name, bones, opts) {
	let text = fs.readFileSync(SHOOT, 'utf8').replace(/\r\n/g, '\n');
	const end = at => { // index after the value that starts at `at`
		let depth = 0, string = false;
		for (let i = at; i < text.length; i++) {
			const c = text[i];
			if (string) { if (c === '\\') i++; else if (c === '"') string = false; }
			else if (c === '"') string = true;
			else if (c === '{' || c === '[') depth++;
			else if (c === '}' || c === ']') { if (--depth === 0) return i + 1; }
		}
		throw new Error('Unbalanced brackets in animation.shoot.json');
	};
	const start = text.search(new RegExp(`"animation\\.${name}"\\s*:`));
	if (start < 0) throw new Error(`animation.shoot.json has no animation.${name}`);
	const open = text.indexOf('{', text.indexOf('"bones"', start));
	for (const [bone, value] of Object.entries(bones)) {
		const stop = end(open), at = text.slice(open, stop).search(new RegExp(`"${bone}"\\s*:`));
		if (at >= 0) {
			const from = open + at, to = end(text.indexOf('{', from));
			if (value) text = text.slice(0, from) + `"${bone}": ` + formatJson(value, '\t\t\t\t') + text.slice(to);
			else { // take the comma before or after it along
				const head = text.slice(0, from).replace(/,\s*$/, ''), dropped = head.length < text.slice(0, from).trimEnd().length;
				text = dropped ? head + text.slice(to) : text.slice(0, from) + text.slice(to).replace(/^\s*,\s*/, '');
			}
		} else if (value) text = text.slice(0, open + 1) + `\n\t\t\t\t"${bone}": ` + formatJson(value, '\t\t\t\t') + ',' + text.slice(open + 1);
	}
	return save(SHOOT, text, true, opts);
}
