// Puts generated animations where the game finds them.
import fs from 'node:fs';
import path from 'node:path';
import { RP } from './guns.mjs';
import { formatJson, parseJson, readJson } from './json.mjs';

const ENTITY = path.join(RP, 'entity/player.entity.json');
const CONTROLLER = path.join(RP, 'animation_controllers/controller.animation.firearms.json');
export const SHOOT = path.join(RP, 'animations/firearm/animation.shoot.json');
export const generatedFile = gun => path.join(RP, 'animations/firearm', `generated.${gun}.json`);
export const controllerStates = () => readJson(CONTROLLER).animation_controllers['controller.animation.firearms'].states;
export const USUAL_SPEED = 1.25; // how fast reloads play in game, roughly; it depends on the gun
const STATIC = { hold: 'hold', run: 'hold_run', hipfire: 'hipfire', aim: 'aim' };
export const shortName = (gun, clip, person) => `${gun}_${STATIC[clip] || 'reload_' + clip}_${person}_person`;

// Writes only if something changed, with the line ends the file already has. Returns true if it did.
export function save(file, text) {
	const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
	if (old?.includes('\r\n')) text = text.replace(/\r?\n/g, '\r\n');
	if (old === text) return false;
	parseJson(text); // never leave a broken file behind
	fs.writeFileSync(file, text);
	return true;
}

export const saveGun = (gun, animations) => save(generatedFile(gun), formatJson({
	format_version: '1.8.0',
	animations: Object.fromEntries(Object.entries(animations).map(([name, a]) => ['animation.' + name, a]))
}) + '\n');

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
// clips: { gun: ['hold', 'run', ..., 'swap', 'cock'] } with the guns in the order of settings.json
export function hookUp(clips) {
	const guns = Object.keys(clips), persons = ['first', 'third'];
	let text = fs.readFileSync(ENTITY, 'utf8');
	text = replaceLines(text, /"v\.firearm_index\s*=/, ['"v.firearm_index = ' + guns.map((g, i) => `${i + 1}*q.equipped_item_any_tag('slot.weapon.mainhand', 'yes:${g}')`).join(' + ') + ';"'], 'v.firearm_index');
	const owned = new RegExp(`^\\s*"(${or(guns)})_(${or(Object.values(STATIC))}|reload_\\w+)_(first|third)_person"`);
	text = replaceLines(text, owned, guns.flatMap(g => persons.flatMap(p => clips[g].map(c => { const n = shortName(g, c, p); return `"${n}": "animation.${n}"`; }))), 'the animation names');
	let changed = save(ENTITY, text);

	const rows = (clip, extra = '') => guns.flatMap((g, i) => clips[g].includes(clip) ? persons.map(p =>
		`{ "${shortName(g, clip, p)}": "${p === 'first' ? ' ' : '!'}v.is_first_person && v.firearm_index == ${i + 1}${extra}" }`) : []);
	const reload = guns.flatMap((g, i) => {
		const has = c => clips[g].includes(c), out = [];
		for (const clip of ['swap', 'no_swap']) for (const empty of [false, true]) {
			const name = clip + (empty ? '_empty' : '');
			if (!has(name)) continue;
			const when = [`v.firearm_index == ${i + 1}`];
			if (has('no_swap')) when.push((clip === 'swap' ? '' : '!') + 'v.is_holding_offhand_magazine');
			if (has(clip + '_empty')) when.push((empty ? '' : '!') + 'v.should_cock_on_reload');
			for (const p of persons) out.push(`{ "${shortName(g, name, p)}": "${p === 'first' ? ' ' : '!'}v.is_first_person && ${when.join(' && ')}" }`);
		}
		return out;
	});
	const states = {
		hold_state: rows('hold'), hold_run_state: rows('run'),
		hipfire_fast_transition_state: [...rows('hold', ' && !v.is_running'), ...rows('run', ' && v.is_running')],
		hipfire_state: rows('hipfire'), aim_state: rows('aim'), reload_state: reload, reload_cock_state: rows('cock'),
		hold_to_reload_state: rows('hold'), run_to_reload_state: rows('run'), hipfire_to_reload_state: rows('hipfire'),
		aim_to_reload_state: rows('aim'), reload_to_cock_state: rows('cock')
	};
	text = fs.readFileSync(CONTROLLER, 'utf8');
	for (const [state, list] of Object.entries(states)) {
		const start = text.search(new RegExp(`"${state}"\\s*:\\s*\\{`)), open = text.indexOf('[', text.indexOf('"animations"', start));
		const close = text.indexOf('\n\t\t\t\t\t]', open);
		if (start < 0 || open < start || close < open) throw new Error(`The controller has no list of animations in ${state}`);
		text = text.slice(0, open + 1) + '\n' + list.map(l => '\t\t\t\t\t\t' + l).join(',\n') + text.slice(close);
	}
	return save(CONTROLLER, text) || changed;
}

// Sets members of "bones" in one animation of animation.shoot.json and leaves the rest of the file as it is.
export function patchShoot(name, bones) {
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
	return save(SHOOT, text);
}
