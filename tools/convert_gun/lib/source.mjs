// Reads any cube-based Blockbench project and turns it into a flat list of cubes in one space, whatever its groups look like.
// Space: as Blockbench shows it (the "scene" space of anchor_animations/lib/math.mjs). Units: Blockbench units. UVs: pixels.
import fs from 'node:fs';
import path from 'node:path';
import { readPng } from '../../anchor_animations/lib/png.mjs';
import { IDENTITY, chain, translation, fileRotation, mul, apply, rotationOnly, toFileRotation } from '../../anchor_animations/lib/math.mjs';

// Blockbench's rotation of a group or cube is the geometry file's with x and y negated.
export const bbRotation = r => fileRotation([-(r?.[0] || 0), -(r?.[1] || 0), r?.[2] || 0]);
export const toBbRotation = m => { const r = toFileRotation(m); return [-r[0], -r[1], r[2]]; };
const about = (pivot, r) => chain(translation(pivot), bbRotation(r), translation(mul(pivot, -1)));

export const SIDES = ['north', 'east', 'south', 'west', 'up', 'down'];
// The faces of a cube with box UV, as Blockbench lays them out.
function boxFaces(e) {
	const [sx, sy, sz] = e.to.map((v, i) => Math.floor(v - e.from[i] + 1e-6)), [u, v] = e.uv_offset || [0, 0];
	const f = { east: [0, sz, sz, sy], west: [sz + sx, sz, sz, sy], up: [sz + sx, sz, -sx, -sz], down: [sz + sx * 2, 0, -sx, sz], south: [sz * 2 + sx, sz, sx, sy], north: [sz, sz, sx, sy] };
	if (e.mirror_uv) {
		[f.east, f.west] = [f.west, f.east];
		for (const k of SIDES) f[k] = [f[k][0] + f[k][2], f[k][1], -f[k][2], f[k][3]];
	}
	return Object.fromEntries(SIDES.map(k => [k, { uv: [u + f[k][0], v + f[k][1], u + f[k][0] + f[k][2], v + f[k][1] + f[k][3]], texture: e.faces?.[k]?.texture === null ? null : e.faces?.[k]?.texture ?? 0 }]));
}

// The nodes of the outliner with their own data, for both project formats (4.x nests groups, 5.x lists them in "groups").
export function outline(project) {
	const byId = new Map((project.groups || []).map(g => [g.uuid, g]));
	const full = n => typeof n === 'string' ? n : { ...byId.get(n.uuid), ...n, children: (n.children || []).map(full) };
	return (project.outliner || []).map(full);
}

export function loadSource(file, scratch) {
	const project = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
	if (!project.elements?.length || !project.outliner) throw new Error(`${file} is not a Blockbench project with elements`);
	const textures = (project.textures || []).map((t, i) => {
		let png;
		if (/^data:image\/png;base64,/.test(t.source || '')) {
			png = path.join(scratch, `source_texture_${i}.png`);
			fs.writeFileSync(png, Buffer.from(t.source.split(',')[1], 'base64'));
		} else png = [t.relative_path && path.resolve(path.dirname(file), t.relative_path), t.path].find(p => p && fs.existsSync(p));
		if (!png) return { name: t.name, missing: true };
		const image = readPng(png);
		// An animated or stacked texture has more pixels than the project says; one UV unit is width / uv_width pixels.
		const w = t.uv_width || project.resolution?.width || image.width, h = t.uv_height || project.resolution?.height || image.height;
		return { name: t.name, ...image, kx: image.width / w, ky: image.height / h };
	});
	const elements = new Map(project.elements.map(e => [e.uuid, e])), cubes = [], meshes = [], skipped = [], placed = new Set();
	const order = new Map(project.elements.map((e, i) => [e.uuid, i]));
	const add = (e, groups, m) => {
		placed.add(e.uuid);
		if (e.type === 'mesh') return void meshes.push({ name: e.name, groups });
		if ((e.type ?? 'cube') !== 'cube') return void skipped.push(`${e.type} "${e.name}"`);
		if (e.export === false) return void skipped.push(`cube "${e.name}" (export is off)`);
		const faces = e.box_uv ?? project.meta?.box_uv ? boxFaces(e) : e.faces || {}, out = {};
		for (const side of SIDES) {
			const f = faces[side];
			if (!f?.uv || f.texture === null || f.texture === undefined || f.texture === false) continue;
			const index = typeof f.texture === 'number' ? f.texture : project.textures.findIndex(t => t.uuid === f.texture), t = textures[index];
			if (!t || t.missing) throw new Error(`cube ${order.get(e.uuid)} "${e.name}" needs texture ${f.texture}${t?.name ? ` (${t.name})` : ''}, which is not in the project file`);
			out[side] = { uv: [f.uv[0] * t.kx, f.uv[1] * t.ky, f.uv[2] * t.kx, f.uv[3] * t.ky], texture: index, ...(f.rotation ? { rotation: f.rotation } : {}) };
		}
		const g = e.inflate || 0, pivot = e.origin || [0, 0, 0], a = e.from.map((v, i) => Math.min(v, e.to[i]) - g), b = e.to.map((v, i) => Math.max(v, e.from[i]) + g);
		cubes.push({ index: order.get(e.uuid), name: e.name || 'cube', groups, from: a, to: b, pivot, matrix: chain(m, about(pivot, e.rotation)), faces: out });
	};
	const walk = (nodes, groups, m) => {
		for (const n of nodes) {
			if (typeof n === 'string') { if (elements.has(n)) add(elements.get(n), groups, m); continue; }
			walk(n.children, [...groups, n.name], chain(m, about(n.origin || [0, 0, 0], n.rotation)));
		}
	};
	walk(outline(project), [], IDENTITY);
	for (const e of project.elements) if (!placed.has(e.uuid)) add(e, [], IDENTITY); // not in the outliner at all
	for (const c of cubes) Object.assign(c, boxOf([c]));
	return { cubes: cubes.sort((a, b) => a.index - b.index), meshes, skipped, textures };
}

export const corners = c => Array.from({ length: 8 }, (_, i) => apply(c.matrix, c.from.map((v, k) => i >> k & 1 ? c.to[k] : v)));
export function boxOf(cubes) {
	const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
	for (const c of cubes) for (const p of corners(c)) p.forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
	return { lo, hi, mid: lo.map((v, k) => (v + hi[k]) / 2) };
}

// Turn, scale and move all cubes: `turn` degrees around the vertical axis, then `scale`, so that the point `from` lands on `to`.
export function placement({ turn = 0, scale = 1, from = [0, 0, 0], to = [0, 0, 0] }) {
	const r = bbRotation([0, turn, 0]), rigid = chain(r, translation(mul(from, -1)));
	const point = p => apply(rigid, p).map((v, i) => v * scale + to[i]);
	const cube = c => {
		const pivot = point(apply(c.matrix, c.pivot)), size = c.from.map((v, i) => [(v - c.pivot[i]) * scale, (c.to[i] - c.pivot[i]) * scale]);
		const matrix = chain(translation(pivot), rotationOnly(chain(r, c.matrix)), translation(mul(pivot, -1)));
		const out = { ...c, pivot, from: size.map((s, i) => pivot[i] + s[0]), to: size.map((s, i) => pivot[i] + s[1]), matrix };
		return Object.assign(out, boxOf([out]));
	};
	return { point, cube };
}

// ---- Picking cubes ----
// A selector is an object; all of its keys have to match. A list of selectors matches what any of them does.
//   group: name of any group above the cube   name: name of the cube   (both with * as wildcard, or a list of names)
//   box: [[x, y, z], [x, y, z]]  the middle of the cube is inside      within: the same, the whole cube is inside
//   cubes: [12, "30-44"]  numbers as `inspect` prints them             not: another selector
const asList = v => Array.isArray(v) ? v : [v];
const wild = p => new RegExp('^' + String(p).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
const inBox = (p, [a, b], e = 1e-4) => p.every((v, i) => v >= Math.min(a[i], b[i]) - e && v <= Math.max(a[i], b[i]) + e);
const KEYS = {
	group: (c, v) => asList(v).some(p => c.groups.some(g => wild(p).test(g))),
	name: (c, v) => asList(v).some(p => wild(p).test(c.name)),
	box: (c, v) => inBox(c.mid, v),
	within: (c, v) => inBox(c.lo, v) && inBox(c.hi, v),
	cubes: (c, v) => asList(v).some(n => { const [a, b = a] = String(n).split('-').map(Number); return c.index >= a && c.index <= b; }),
	not: (c, v) => !matches(c, v)
};
export function matches(cube, selector) {
	if (Array.isArray(selector)) return selector.some(s => matches(cube, s));
	const keys = Object.keys(selector), bad = keys.find(k => !KEYS[k]);
	if (bad || !keys.length) throw new Error(`bad selector ${JSON.stringify(selector)}: use ${Object.keys(KEYS).join(', ')}`);
	return keys.every(k => KEYS[k](cube, selector[k]));
}

// ---- One square texture out of several pictures ----
// pieces: [{ image, rect: [x, y, w, h] }], returns the canvas and where each piece went. The first piece keeps its place at 0, 0.
export function packTexture(pieces) {
	const order = pieces.map((p, i) => i).sort((a, b) => (a !== 0) - (b !== 0) || pieces[b].rect[3] - pieces[a].rect[3]);
	for (let n = 16; n <= 4096; n *= 2) {
		const done = [], at = [];
		const free = (x, y, w, h) => x + w <= n && y + h <= n && done.every(d => x >= d[0] + d[2] || x + w <= d[0] || y >= d[1] + d[3] || y + h <= d[1]);
		const fits = order.every(i => {
			const [, , w, h] = pieces[i].rect, spots = [[0, 0], ...done.flatMap(d => [[d[0], d[1] + d[3]], [d[0] + d[2], d[1]], [0, d[1] + d[3]]])];
			const spot = spots.sort((a, b) => a[1] - b[1] || a[0] - b[0]).find(([x, y]) => free(x, y, w, h));
			if (spot) { at[i] = spot; done.push([...spot, w, h]); }
			return spot;
		});
		if (!fits) continue;
		const canvas = { width: n, height: n, data: new Uint8Array(n * n * 4) };
		pieces.forEach(({ image, rect: [x0, y0, w, h] }, i) => {
			for (let y = 0; y < h; y++) canvas.data.set(image.data.subarray(((y0 + y) * image.width + x0) * 4, ((y0 + y) * image.width + x0 + w) * 4), ((at[i][1] + y) * n + at[i][0]) * 4);
		});
		return { canvas, offsets: at.map(([x, y], i) => [x - pieces[i].rect[0], y - pieces[i].rect[1]]) };
	}
	throw new Error('the textures do not fit into 4096 x 4096');
}
