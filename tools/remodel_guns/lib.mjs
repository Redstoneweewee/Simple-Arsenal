// Builds gun models in the style of the Vintorez out of real measurements, as a Blockbench project for tools/convert_gun.
//
// Units: mm. x to the right, y up (0 = middle of the bore), z towards the shooter (the muzzle points to -z).
// Everything is a cube. Every face gets its own painted patch of the texture, one pixel for 6 mm, like the Vintorez.
import fs from 'node:fs';
import path from 'node:path';
import { chain, translation, apply, IDENTITY, mul, rotationOnly } from '../anchor_animations/lib/math.mjs';
import { bbRotation } from '../convert_gun/lib/source.mjs';
import { element, group, encodePng, idOf } from '../convert_gun/lib/project.mjs';

const MM_PER_PIXEL = 6;
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const clamp = v => Math.max(0, Math.min(255, Math.round(v)));
function random(seed) { let a = 2166136261; for (const ch of seed) a = Math.imul(a ^ ch.charCodeAt(0), 16777619); return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// kind: metal (patches, worn edges), wood (streaks along the longest side), plastic (fine patches), flat
export const MATERIALS = {
	metal: { color: '#464c52', kind: 'metal' }, dark: { color: '#2a2d31', kind: 'metal' }, steel: { color: '#7c8286', kind: 'metal', calm: 0.6 },
	seam: { color: '#191b1d', kind: 'flat' }, hole: { color: '#08090a', kind: 'flat' }, rubber: { color: '#1f2123', kind: 'plastic' },
	wood: { color: '#7a4021', kind: 'wood' }, wooddark: { color: '#33190c', kind: 'wood', calm: 0.5 },
	brass: { color: '#d2a03c', kind: 'metal', calm: 0.5 }, copper: { color: '#b8652f', kind: 'metal', calm: 0.5 }, hull: { color: '#c23f36', kind: 'plastic' }, hulldark: { color: '#96302a', kind: 'plastic' }, white: { color: '#d8d6c8', kind: 'flat' }, green: { color: '#22e022', kind: 'flat' }
};

// Small parts of the sights and scopes that are left out: the user found the version with all of them too busy. Take a name out of here to get that part back.
const PLAIN = {
	sights: /_rib$|_line$|_cut$|_tick$|_edge$|_tooth$|_grip$|_scale$|^(screw|screw_slot|pin|cross_nut|rs_ring_step|rs_knob_mark|rs_drum_(hole|mark)|rs_dot_ring|rs_step|rs_top_screw|rs_clamp_slot|rs_ear_hole|fs_ear_hole|fs_detent|leaf_slot|leaf_mark|notch_corner|ear_hole|drum_mark)$/,
	scopes: /_line$|_cut$|_seam$|_groove$|_mark$|_tick$|_print$|_scale$|_arrow$|_split$|_socket$|^(letter|label|lever_hole|turret_slot|base_rib|button_mark|battery_screw|hood_rib|hood_brace|hood_lip|riser_rib|rear_grip|seam_ring|body_rib|eye_rib|power_rib|power_lever_rib|ring_rib|left_rib|strap|strap_pin|ring_panel|ring_screw|block_panel|level|level_tube)$/
};
export class Gun {
	constructor(id, materials = {}, mmPerPixel = MM_PER_PIXEL) { Object.assign(this, { id, mmPerPixel, cubes: [], frame: IDENTITY, groupName: 'main', materials: { ...MATERIALS, ...materials }, counts: {} }); }
	group(name, build) { const old = this.groupName; this.groupName = name; build(); this.groupName = old; return this; }
	// Everything inside `build` is drawn in a frame that sits at `at` and is turned by `turn` degrees (x: positive lifts the front, then y, z).
	at(at, turn, build) { const old = this.frame; this.frame = chain(old, translation(at), bbRotation(turn)); build(); this.frame = old; return this; }
	// One cube. x, y, z: [from, to]
	box(name, material, x, y, z, { turn, skip = [] } = {}) {
		if ((this.id.startsWith('scope_') ? PLAIN.scopes : /^(rear|front)_sight$/.test(this.groupName) ? PLAIN.sights : /^$/).test(name)) return this;
		const [lo, hi] = [0, 1].map(k => [x, y, z].map(v => k ? Math.max(...v) : Math.min(...v))), mid = lo.map((v, i) => (v + hi[i]) / 2), half = hi.map((v, i) => (v - lo[i]) / 2);
		if (half.some(h => h <= 0)) throw new Error(`${this.id}: the cube ${name} has no thickness`);
		const m = chain(this.frame, translation(mid), turn ? bbRotation(turn) : IDENTITY), center = apply(m, [0, 0, 0]);
		this.cubes.push({
			index: this.cubes.length, name, group: this.groupName, material, size: half.map(h => h * 2), skip, pivot: center,
			from: center.map((v, i) => v - half[i]), to: center.map((v, i) => v + half[i]), matrix: chain(translation(center), rotationOnly(m), translation(mul(center, -1)))
		});
		return this;
	}
	// A box with its four long edges cut off by b. along: the axis the edges run along.
	bev(name, material, x, y, z, b, { along = 'z', corners = [1, 1, 1, 1], turn } = {}) {
		if (turn) { const mid = [x, y, z].map(v => (v[0] + v[1]) / 2), rel = [x, y, z].map((v, i) => v.map(p => p - mid[i])); return this.at(mid, turn, () => this.bev(name, material, ...rel, b, { along, corners })); }
		const axes = { z: [0, 1, 2], y: [0, 2, 1], x: [1, 2, 0] }[along], all = [x, y, z].map(v => [...v].sort((p, q) => p - q)), [u, v, w] = axes.map(i => all[i]);
		const make = (part, a, c, turned) => { const out = []; out[axes[0]] = a; out[axes[1]] = c; out[axes[2]] = w; this.box(name + part, material, ...out, turned ? { turn: turned } : {}); };
		const [tl, tr, bl, br] = corners; // -v... : [low u high v, high u high v, low u low v, high u low v]
		// The middle, and a slab on each side as long as the corners there allow.
		make('_h', [u[0] + b, u[1] - b], v);
		make('_l', [u[0], u[0] + b], [v[0] + (bl ? b : 0), v[1] - (tl ? b : 0)]);
		make('_r', [u[1] - b, u[1]], [v[0] + (br ? b : 0), v[1] - (tr ? b : 0)]);
		const t = b * 0.7, wide = b * Math.SQRT2;
		for (const [on, su, sv] of [[tl, -1, 1], [tr, 1, 1], [bl, -1, -1], [br, 1, -1]]) if (on) {
			const cu = (su < 0 ? u[0] : u[1]) - su * (b / 2 + t / 2 * Math.SQRT1_2), cv = (sv < 0 ? v[0] : v[1]) - sv * (b / 2 + t / 2 * Math.SQRT1_2), angle = su * sv > 0 ? 45 : -45;
			make('_c', [cu - t / 2, cu + t / 2], [cv - wide / 2, cv + wide / 2], { z: [0, 0, angle], y: [0, -angle, 0], x: [angle, 0, 0] }[along]);
		}
		return this;
	}
	// A bar with n sides around the z axis (or along x, y). r: from the middle to a flat side.
	tube(name, material, r, z, [cx, cy] = [0, 0], { n = 8, along = 'z' } = {}) {
		const w = r * Math.tan(Math.PI / n);
		for (let i = 0; i < n / 2; i++) {
			const angle = i * 360 / n, e = i * 0.05; // ends not in one plane, so that they don't flicker
			const [a, b, c] = [[cx - r, cx + r], [cy - w, cy + w], [z[0] + e, z[1] - e]];
			if (along === 'z') this.box(name, material, a, b, c, { turn: [0, 0, angle] });
			else if (along === 'x') this.box(name, material, c, a, b, { turn: [angle, 0, 0] });
			else this.box(name, material, a, c, b, { turn: [0, angle, 0] });
		}
		return this;
	}
	// A pipe with a hole: n plates around it, and a dark floor `deep` mm behind the front end.
	pipe(name, material, r, inner, z, [cx, cy] = [0, 0], { n = 8, deep = 12 } = {}) {
		const w = r * Math.tan(Math.PI / n), t = r - inner;
		for (let i = 0; i < n; i++) this.at([cx, cy, 0], [0, 0, i * 360 / n], () => this.box(name, material, [-w, w], [inner, inner + t], [z[0] + (i % 2) * 0.1, z[1]]));
		return this.tube(name + '_bore', 'hole', inner + 0.3, [Math.min(...z) + deep, Math.max(...z) - 1], [cx, cy], { n });
	}
	// Small parts on one side of the gun: side 1 = right, -1 = left.
	screw(side, x, y, z, r = 4, angle = 35) {
		this.tube('screw', 'steel', r, side > 0 ? [x - 1, x + 1.3] : [-x - 1.3, -x + 1], [y, z], { along: 'x' });
		const s = v => [side * (x - 1), side * (x + v)];
		return this.box('screw_slot', 'seam', s(1.8), [y - r * 0.85, y + r * 0.85], [z - 0.8, z + 0.8], { turn: [angle, 0, 0] });
	}
	pin(side, x, y, z, r = 3, material = 'seam') { return this.box('pin', material, [side * x, side * (x + 0.8)], [y - r, y + r], [z - r, z + r], { turn: [45, 0, 0] }); }
	both(f) { f(1); f(-1); return this; }
	// A cone around the z axis, from radius r0 at z0 to r1 at z1 (z1 in front). Plates that lean inwards.
	cone(name, material, r0, r1, z0, z1, [cx, cy] = [0, 0], { n = 8 } = {}) {
		const long = Math.hypot(z0 - z1, r0 - r1), lean = Math.atan2(r0 - r1, z0 - z1) * 180 / Math.PI, half = (r0 * 0.4 + r1 * 0.6) * Math.tan(Math.PI / n), thick = Math.max(0.4, Math.min(r0, r1) * 0.8);
		for (let i = 0; i < n; i++) this.at([cx, cy, 0], [0, 0, i * 360 / n], () => this.at([0, (r0 + r1) / 2, (z0 + z1) / 2], [-lean, 0, 0], () => this.box(name, material, [-half, half], [-thick, 0], [-long / 2, long / 2])));
		return this;
	}
	// The one cartridge of the whole pack, lying along z with its base at z. long: stretches it for bigger calibres. fine: for the item, which is seen close up.
	cartridge(x, y, z, { long = 1, r = 5.2, fine = false } = {}) {
		const L = v => z - v * long, c = [x, y], n = fine ? 12 : 8;
		this.tube('round_rim', 'brass', r, [L(2), L(0)], c, { n }); this.tube('round_groove', 'copper', r * 0.82, [L(4), L(1)], c, { n }); this.tube('round_case', 'brass', r * 0.97, [L(33), L(3.5)], c, { n });
		if (!fine) {
			this.tube('round_neck', 'brass', r * 0.72, [L(41), L(32)], c); this.tube('round_bullet', 'copper', r * 0.62, [L(50), L(40)], c); this.tube('round_tip', 'copper', r * 0.36, [L(57), L(49)], c);
			return this;
		}
		this.cone('round_shoulder', 'brass', r * 0.97, r * 0.72, L(32.9), L(36), c, { n }); this.tube('round_neck', 'brass', r * 0.72, [L(41.5), L(35.8)], c, { n });
		this.tube('round_bullet', 'copper', r * 0.63, [L(45), L(41)], c, { n }); this.cone('round_ogive', 'copper', r * 0.63, r * 0.52, L(45), L(50), c, { n }); this.cone('round_ogive', 'copper', r * 0.52, r * 0.33, L(50), L(54.5), c, { n }); this.cone('round_ogive', 'copper', r * 0.33, r * 0.14, L(54.5), L(58), c, { n });
		this.tube('round_tip', 'copper', r * 0.13, [L(58.4), L(56)], c); this.tube('primer', 'copper', r * 0.36, [L(0.5), L(-0.25)], c);
		return this;
	}
	// The one shotgun shell, lying along z with its base at z.
	shell(x, y, z, { r = 10.4, length = 63, spent = false } = {}) {
		this.tube('shell_rim', 'brass', r, [z - 2.4, z], [x, y], { n: 12 }); this.tube('shell_groove', 'copper', r * 0.86, [z - 4, z - 2], [x, y], { n: 12 }); this.tube('shell_head', 'brass', r * 0.95, [z - 17, z - 3.6], [x, y], { n: 12 });
		this.tube('shell_ring', 'copper', r * 0.965, [z - 13.4, z - 12.2], [x, y], { n: 12 }); this.tube('primer', 'steel', r * 0.32, [z - 1, z + 0.5], [x, y]);
		if (spent) this.pipe('hull_mouth', 'hull', r * 0.9, r * 0.74, [z - length, z - length + 12], [x, y], { n: 12, deep: 9 });
		this.tube('hull', 'hull', r * 0.9, [z - length + (spent ? 11 : 1.6), z - 16], [x, y], { n: 12 }); this.tube('hull_lip', 'hull', r * 0.93, [z - length + 2.4, z - length + 6], [x, y], { n: 12 });
		for (let i = 0; i < 6; i++) this.at([x, y, 0], [0, 0, i * 30 + 15], () => this.box('hull_rib', 'hulldark', [-0.7, 0.7], [-r * 0.955, r * 0.955], [z - length + 9, z - 20]));
		if (spent) return this;
		this.tube('crimp_rim', 'hull', r * 0.8, [z - length + 0.4, z - length + 3], [x, y], { n: 12 }); this.tube('crimp', 'hulldark', r * 0.62, [z - length, z - length + 2], [x, y], { n: 12 });
		for (let i = 0; i < 3; i++) this.at([x, y, 0], [0, 0, i * 60], () => this.box('crimp_fold', 'hull', [-0.8, 0.8], [-r * 0.6, r * 0.6], [z - length - 0.35 - i * 0.05, z - length + 1]));
		return this;
	}

	// ---- Painting ----
	paint(cube, side) {
		const [sx, sy, sz] = cube.size, flat = side === 'up' || side === 'down', [a, b] = side === 'east' || side === 'west' ? [sz, sy] : flat ? [sx, sz] : [sx, sy];
		const w = Math.max(1, Math.min(120, Math.round(a / this.mmPerPixel))), h = Math.max(1, Math.min(120, Math.round(b / this.mmPerPixel)));
		const m = this.materials[cube.material]; if (!m) throw new Error('no material ' + cube.material);
		const rnd = random(`${this.id}/${cube.index}/${side}`), base = rgb(m.color), calm = m.calm ?? 1, data = [];
		const light = Array.from({ length: h }, () => new Array(w).fill(1));
		// Blotches: runs of 2 to 5 pixels that share one shade.
		const along = m.kind === 'wood' ? (a >= b ? 'x' : 'y') : 'x', depth = { metal: 0.05, plastic: 0.05, wood: 0.16, flat: 0 }[m.kind] * calm;
		const lines = along === 'x' ? h : w, long = along === 'x' ? w : h, set = (line, i, f) => { const [y, x] = along === 'x' ? [line, i] : [i, line]; light[y][x] *= f; };
		const whole = 1 + (rnd() - 0.5) * depth * 1.2;
		for (let l = 0; l < lines; l++) {
			const row = 1 + (rnd() - 0.5) * depth * (m.kind === 'wood' ? 1.6 : 0.8);
			for (let i = 0; i < long;) { const run = Math.min(long - i, m.kind === 'wood' ? 3 + Math.floor(rnd() * 7) : 2 + Math.floor(rnd() * 4)), f = whole * row * (1 + (rnd() - 0.5) * 2 * depth); for (let k = 0; k < run; k++) set(l, i++, f); }
			if (m.kind === 'wood' && lines > 3 && rnd() < 0.2) { const from = Math.floor(rnd() * long * 0.6), n = 2 + Math.floor(rnd() * long * 0.4); for (let i = from; i < Math.min(long, from + n); i++) set(l, i, 0.72); }
		}
		// Light upper edge, dark lower edge, and a few worn spots on metal.
		if (!flat && h > 2 && m.kind !== 'flat') for (let x = 0; x < w; x++) { light[0][x] *= 1.1; light[h - 1][x] *= 0.84; }
		if (m.kind === 'metal' && calm === 1) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const edge = w > 3 && (x === 0 || x === w - 1) || !flat && h > 3 && y === 0; if (edge && rnd() < 0.3) light[y][x] *= 1.18; else if (rnd() < 0.02) light[y][x] *= 0.8; }
		for (const row of light) for (const f of row) data.push(...base.map(c => clamp(c * f)), 255);
		return { w, h, data };
	}
	// The texture: all patches in rows, tallest first. Equal ones are stored once.
	bake() {
		const patches = new Map(), use = [];
		for (const c of this.cubes) for (const side of ['north', 'east', 'south', 'west', 'up', 'down']) {
			if (c.skip.includes(side)) continue;
			const p = this.paint(c, side), key = p.w + 'x' + p.h + ':' + p.data.map(v => v === 255 ? v : v >> 2).join();
			if (!patches.has(key)) patches.set(key, p);
			use.push([c, side, patches.get(key)]);
		}
		const list = [...patches.values()].sort((a, b) => b.h - a.h || b.w - a.w);
		for (let W = 64; ; W *= 2) for (const H of [W / 2, W]) {
			let x = 0, y = 0, rowH = 0, ok = true;
			for (const p of list) { if (x + p.w > W) { x = 0; y += rowH; rowH = 0; } if (y + p.h > H || p.w > W) { ok = false; break; } Object.assign(p, { x, y }); x += p.w; rowH = Math.max(rowH, p.h); }
			if (!ok) continue;
			const data = new Uint8Array(W * H * 4);
			for (const p of list) for (let j = 0; j < p.h; j++) data.set(p.data.slice(j * p.w * 4, (j + 1) * p.w * 4), ((p.y + j) * W + p.x) * 4);
			for (const c of this.cubes) c.faces = {};
			for (const [c, side, p] of use) c.faces[side] = { uv: [p.x, p.y, p.x + p.w, p.y + p.h], texture: 0 };
			return { width: W, height: H, data };
		}
	}
	project() {
		const texture = this.bake(), seed = 'remodel_guns/' + this.id, groups = new Map(), elements = [], png = encodePng(texture);
		for (const c of this.cubes) { const e = element(seed, c, c.name); elements.push(e); if (!groups.has(c.group)) groups.set(c.group, group(seed, c.group, [0, 0, 0])); groups.get(c.group).children.push(e.uuid); }
		return {
			meta: { format_version: '4.10', model_format: 'free', box_uv: false }, name: this.id, resolution: { width: texture.width, height: texture.height }, elements, outliner: [...groups.values()],
			textures: [{ name: this.id + '.png', id: '0', width: texture.width, height: texture.height, uv_width: texture.width, uv_height: texture.height, uuid: idOf(seed + '/texture'), source: 'data:image/png;base64,' + png.toString('base64') }]
		};
	}
	save(file) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(this.project())); console.log(`${this.id}: ${this.cubes.length} cubes, texture ${this.project().resolution.width} x ${this.project().resolution.height}`); }
}
