// Writes Blockbench projects and exports them to Bedrock geometry the way Blockbench does.
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { formatJson } from '../../anchor_animations/lib/json.mjs';
import { bbRotation, toBbRotation, outline } from './source.mjs';

export const round = (v, digits = 5) => { const r = +v.toFixed(digits); return r === 0 ? 0 : r; };
const vec = (a, d) => a.map(v => round(v, d));
// The same id on every run, so a second conversion doesn't rewrite the whole file.
export const idOf = text => { const h = createHash('sha1').update(text).digest('hex'); return [h.slice(0, 8), h.slice(8, 12), '5' + h.slice(13, 16), '8' + h.slice(17, 20), h.slice(20, 32)].join('-'); };

export const group = (seed, name, origin, children = [], rotation) => ({
	name, origin: vec(origin), ...(rotation?.some(v => Math.abs(v) > 1e-4) ? { rotation: vec(rotation) } : {}), bedrock_binding: '', color: 0, uuid: idOf(seed + '/group/' + name),
	export: true, mirror_uv: false, isOpen: false, locked: false, visibility: true, autouv: 0, children
});
export const locator = (seed, name, position, rotation = [0, 0, 0]) => ({ name, position: vec(position, 4), rotation: vec(rotation, 4), ignore_inherited_scale: false, visibility: true, locked: false, uuid: idOf(seed + '/locator/' + name), type: 'locator' });
// A cube of source.mjs as a Blockbench element.
export function element(seed, c, name, color = 0) {
	const rotation = vec(toBbRotation(c.matrix), 4), turned = rotation.some(v => Math.abs(v) > 1e-3);
	const faces = Object.fromEntries(['north', 'east', 'south', 'west', 'up', 'down'].map(s => [s, c.faces[s] ? { uv: vec(c.faces[s].uv), ...(c.faces[s].rotation ? { rotation: c.faces[s].rotation } : {}), texture: 0 } : { uv: [0, 0, 0, 0], texture: null }]));
	return {
		name, box_uv: false, rescale: false, locked: false, light_emission: 0, render_order: 'default', allow_mirror_modeling: true,
		from: vec(c.from), to: vec(c.to), autouv: 0, color, ...(turned ? { rotation } : {}), origin: vec(c.pivot), faces, type: 'cube', uuid: idOf(`${seed}/cube/${c.index}`)
	};
}

// ---- Export ----
const minus = v => v === 0 ? 0 : -v;
const point = p => [minus(p[0]), p[1], p[2]].map(v => round(v)), angle = r => [minus(r[0]), minus(r[1]), r[2]].map(v => round(v));
const turned = r => r?.some(v => v);
// The faces of a cube as the geometry file wants them. `only`: just the ones with this texture.
export function fileFaces(faces, only) {
	const uv = {};
	for (const [side, f] of Object.entries(faces)) {
		if (!f || f.texture === null || (only !== undefined && f.texture !== only)) continue;
		const [a, b, c, d] = f.uv, flat = side === 'up' || side === 'down';
		uv[side] = { uv: (flat ? [c, d] : [a, b]).map(v => round(v)), uv_size: (flat ? [a - c, b - d] : [c - a, d - b]).map(v => round(v)), ...(f.rotation ? { uv_rotation: f.rotation } : {}) };
	}
	return uv;
}
// Without its rotation, for pictures.
export const fileCube = (c, only) => ({ origin: [-c.to[0], c.from[1], c.from[2]], size: c.to.map((v, i) => v - c.from[i]), uv: fileFaces(c.faces, only) });

// extra: { bone: { ...keys added to that bone } }, for the lens meshes copied from the pack's own geometry.
export function exportGeometry(project, { extra = {}, description, version = '1.12.0' } = {}) {
	const elements = new Map(project.elements.map(e => [e.uuid, e])), bones = [];
	const walk = (nodes, parent) => {
		for (const n of nodes) {
			if (typeof n === 'string' || n.export === false) continue;
			const bone = { name: n.name, ...(parent ? { parent } : {}), pivot: point(n.origin || [0, 0, 0]), ...(turned(n.rotation) ? { rotation: angle(n.rotation) } : {}) };
			const own = n.children.filter(c => typeof c === 'string').map(c => elements.get(c)).filter(e => e && e.export !== false);
			const cubes = own.filter(e => (e.type ?? 'cube') === 'cube').map(e => {
				const size = e.to.map((v, i) => round(v - e.from[i])), uv = fileFaces(e.faces);
				return { origin: [round(-e.to[0]), round(e.from[1]), round(e.from[2])], size, ...(e.inflate ? { inflate: e.inflate } : {}), ...(turned(e.rotation) ? { pivot: point(e.origin), rotation: angle(e.rotation) } : {}), uv };
			});
			if (cubes.length) bone.cubes = cubes;
			const locators = own.filter(e => e.type === 'locator');
			if (locators.length) bone.locators = Object.fromEntries(locators.map(l => [l.name, turned(l.rotation) ? { offset: point(l.position), rotation: angle(l.rotation) } : point(l.position)]));
			Object.assign(bone, extra[n.name]);
			bones.push(bone);
			walk(n.children, n.name);
		}
	};
	walk(outline(project));
	const names = bones.map(b => b.name), twice = names.find((n, i) => names.indexOf(n) !== i);
	if (twice) throw new Error(`two bones are named "${twice}"`);
	const [width, height, lift] = project.visible_box || [5, 6, 1];
	return {
		format_version: version,
		'minecraft:geometry': [{
			description: { identifier: `geometry.${project.model_identifier}`, texture_width: project.resolution.width, texture_height: project.resolution.height, visible_bounds_width: width, visible_bounds_height: height, visible_bounds_offset: [0, lift, 0], ...description },
			bones,
			...(project.display ? { item_display_transforms: project.display } : {})
		}]
	};
}
// Cubes keep each face on one line, like Blockbench's own export.
export const geometryText = geometry => formatJson(geometry).replace(/\{\s*"uv": (\[[^\]]*\]),\s*"uv_size": (\[[^\]]*\])(,\s*"uv_rotation": \d+)?\s*\}/g, (_, a, b, c = '') => `{"uv": ${a}, "uv_size": ${b}${c.replace(/\s+/, ' ')}}`) + '\n';

// ---- PNG with transparency (the one in anchor_animations/lib has none) ----
const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = 0xffffffff; for (const v of b) c = table[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function encodePng({ width, height, data }) {
	const raw = Buffer.alloc((width * 4 + 1) * height);
	for (let y = 0; y < height; y++) Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
	const chunk = (type, body) => { const b = Buffer.alloc(body.length + 12); b.writeUInt32BE(body.length, 0); b.write(type, 4, 'latin1'); body.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + body.length)), 8 + body.length); return b; };
	const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 6;
	return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
export { bbRotation };
