// Reads and writes anchors: locators named anchor_* in a gun's .bbmodel.
// The .bbmodel is the only source. Saving the project in Blockbench is enough, no export needed.
import fs from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { blockbenchFile } from './guns.mjs';

export const PREFIX = 'anchor_';

// Both project formats: 4.x nests whole groups in the outliner, 5.x keeps them in "groups".
function eachGroup(project, visit) {
	const byId = new Map((project.groups || []).map(g => [g.uuid, g]));
	const walk = nodes => nodes.forEach(n => {
		if (typeof n === 'string') return;
		visit(n, byId.get(n.uuid) || n);
		walk(n.children || []);
	});
	walk(project.outliner);
}

// { grip_right: { bone, position, rotation } } with positions and rotations as in the geometry JSON.
export function readAnchors(gun) {
	const project = JSON.parse(fs.readFileSync(blockbenchFile(gun), 'utf8'));
	const locators = new Map(project.elements.filter(e => e.type === 'locator' && e.name.startsWith(PREFIX)).map(e => [e.uuid, e]));
	const out = {};
	eachGroup(project, (node, group) => {
		for (const id of node.children || []) {
			const l = locators.get(id);
			if (!l) continue;
			const name = l.name.slice(PREFIX.length);
			if (out[name]) throw new Error(`${gun}: there are two locators named ${l.name}`);
			const r = l.rotation || [0, 0, 0];
			out[name] = { bone: group.name, position: [-l.position[0], l.position[1], l.position[2]], rotation: [-r[0] || 0, -r[1] || 0, r[2]] };
		}
	});
	return out;
}

// Adds locators; existing ones stay where they are unless `overwrite`. Returns the names written.
export function writeAnchors(gun, anchors, overwrite = false) {
	const file = blockbenchFile(gun), text = fs.readFileSync(file, 'utf8');
	const project = JSON.parse(text), written = [];
	const current = readAnchors(gun);
	for (const [name, a] of Object.entries(anchors)) {
		if (current[name] && !overwrite) continue;
		const full = PREFIX + name;
		const old = project.elements.find(e => e.type === 'locator' && e.name === full);
		const h = createHash('sha1').update(gun + full).digest('hex'); // the same id on every run
		const uuid = old?.uuid || [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20, 32)].join('-');
		const r = a.rotation || [0, 0, 0];
		const element = {
			name: full, position: [-a.position[0], a.position[1], a.position[2]], rotation: [-r[0] || 0, -r[1] || 0, r[2]],
			ignore_inherited_scale: false, visibility: true, locked: false, uuid, type: 'locator'
		};
		if (old) Object.assign(old, element); else project.elements.push(element);
		let placed = false;
		eachGroup(project, (node, group) => {
			node.children = (node.children || []).filter(c => c !== uuid);
			if (group.name === a.bone) { node.children.push(uuid); placed = true; }
		});
		if (!placed) throw new Error(`${gun}: no bone named ${a.bone} for ${full}`);
		written.push(name);
	}
	if (written.length) fs.writeFileSync(file, JSON.stringify(project));
	return written;
}
