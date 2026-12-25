// tools/anchor_animations/preview.mjs with bigger pictures, for a temporary copy of the pack. Two things in it are behind the game:
// it does not know v.in_first_person, so it never shows the ring of a scope, and it leaves out the glass of the red dots, which hides the gun behind it.
export function bigger(text, [w, h], columns) {
	const swap = (t, a, b) => { const out = t.replace(a, b); if (out === t) throw new Error('preview.mjs changed: ' + a); return out; };
	text = swap(swap(swap(text, ': 384, HEIGHT', `: ${w}, HEIGHT`), ': 216, COLUMNS', `: ${h}, COLUMNS`), /COLUMNS = .*?;/, `COLUMNS = ${columns};`);
	if (!text.includes('in_first_person')) text = swap(text, 'is_first_person: +!from, equip_live', 'is_first_person: +!from, in_first_person: +!from, equip_live');
	return swap(text, '	for (const [index, part] of model.parts.entries()) {', `	const glass = !from && aim > 0 && { red_dot_1: 'scope_mask_arch', red_dot_2: 'scope_mask_tube' }[scope];
	if (glass) { matrices.set(glass, matrices.get('other_firearm_parts')); drawPart(picture, cam, mask, matrices, { hide: n => n !== glass, color: [120, 150, 180], lit: true }); }
	for (const [index, part] of model.parts.entries()) {`);
}
