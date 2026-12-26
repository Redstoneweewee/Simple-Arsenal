// The stat panel of a gun: ten bars of five blocks, written into the item's lore. The hotbar popup doesn't show lore, only the inventory does.
// The icons come from packs/RP/font/glyph_E2.png, which tools/build_stat_icons.py draws. Both have to agree on the cells.

const AUTO_RELOAD_DELAY = 5;   // ticks from the last shot to the reload, scheduleAutoReloadOnEmpty() in Shoot.js
const CLICKS_PER_SECOND = 5;   // assumed for semi-auto guns
const HEADSHOTS = 0.2;         // assumed share of hits, the same as in the balance report

/** Raw numbers of a gun from its definition. */
export function statsOf(g) {
	const c = g.combat, m = g.magazine, r = g.reload;
	const perShell = m.maxAmmo === 1 && m.maxStackAmount > 1;
	const ammo = perShell ? m.maxStackAmount : m.maxAmmo;
	const reload = (perShell ? ammo : 1) * r.swap.ticks;
	const gap = Math.max(1, Math.round(20 / CLICKS_PER_SECOND), Math.round((g.cooldownDuration ?? 0) * 20));
	const lastShot = c.firingMode === 'Auto' ? Math.ceil((ammo - 1) * 1200 / c.firingRate - 1e-6) : (ammo - 1) * gap;
	const perShot = c.bulletsPerShot * (c.normalBulletDamage * (1 - HEADSHOTS) + c.headshotBulletDamage * HEADSHOTS);
	return {
		dps: perShot * ammo / ((lastShot + AUTO_RELOAD_DELAY + reload + (r.cock?.ticks ?? 0)) / 20),
		body: c.normalBulletDamage * c.bulletsPerShot,
		head: c.headshotBulletDamage * c.bulletsPerShot,
		accuracy: c.maxSpreadDegrees,
		control: g.recoil.amountPerShot,
		ammo,
		reload,
		draw: g.equip.draw,
		// percent of walking speed: the slowness of the sight and the speed that makes up for it, both 0-based levels, while sneaking
		aimMove: (1 - 0.15 * (g.scopeStats.slowness + 1)) * (1 + 0.2 * (g.scopeStats.speed + 1)) * 30,
		quiet: g.shoot.soundRange,
	};
}

const above = (v, limits) => 1 + limits.filter(x => v > x).length;
// How many of the five blocks are filled. A full head bar means that one headshot kills a player.
const BLOCKS = {
	dps: v => above(v, [10, 15, 17.5, 20]),
	body: v => above(v, [1.5, 3, 6, 12]),
	head: v => v >= 20 ? 5 : above(v, [6, 9.5, 11]),
	accuracy: v => 6 - above(v, [0, 0.3, 0.8, 1]),
	control: v => 6 - above(v, [2, 5, 10, 30]),
	ammo: v => above(v, [3, 8, 15, 30]),
	reload: v => 6 - above(v, [15, 26, 30, 35]),
	draw: v => 6 - above(v, [0.3, 0.34, 0.38, 0.42]),
	aimMove: v => above(v, [42, 53, 73, 85]),
	quiet: v => 6 - above(v, [80, 115, 155, 190]),
};
export const blocksOf = stats => Object.fromEntries(Object.entries(BLOCKS).map(([k, f]) => [k, f(stats[k])]));

// Cells of glyph_E2.png
const cell = (row, column) => String.fromCharCode(0xE200 + row * 16 + column);
const ICONS = ['dps', 'body', 'head', 'accuracy', 'control', 'ammo', 'reload', 'draw', 'aimMove', 'quiet'];
const [GREEN, YELLOW, RED, EMPTY] = [0, 1, 2, 3].map(i => cell(1, i));
const bar = n => (n <= 1 ? RED : n <= 3 ? YELLOW : GREEN).repeat(n) + EMPTY.repeat(5 - n);

// Width of a letter in the game's font, in interface pixels, with the gap after it
const NARROW = { ' ': 4, i: 2, l: 3, t: 4, I: 4, f: 5, k: 5 };
const width = text => [...text].reduce((w, ch) => w + (NARROW[ch] ?? 6), 0);
// Invisible spacers, 2 to 17 wide with their gap
const space = w => {
	let out = '';
	while (w > 17) { const step = Math.min(17, w - 2); out += cell(2, step - 2); w -= step; }
	return w >= 2 ? out + cell(2, w - 2) : out;
};

const ROWS = [
	['dps', 'DPS', 'ammo', 'Ammo'],
	['body', 'Body DMG', 'reload', 'Reload'],
	['head', 'Head DMG', 'draw', 'Draw'],
	['accuracy', 'Accuracy', 'aimMove', 'Aim move'],
	['control', 'Control', 'quiet', 'Quiet'],
];
const LABEL_WIDTH = [1, 3].map(i => Math.max(...ROWS.map(r => width(r[i]))));

/** The lines of lore for a gun. */
export function loreOf(g) {
	const blocks = blocksOf(statsOf(g));
	const part = (id, label, column) => cell(0, ICONS.indexOf(id)) + space(2) + label + space(LABEL_WIDTH[column] - width(label) + 3) + bar(blocks[id]);
	const lines = ROWS.map(([a, la, b, lb]) => `§r§7${part(a, la, 0)}${space(8)}${part(b, lb, 1)}`);
	// Older versions of the game only take 50 characters per line.
	const long = lines.find(l => l.length > 50);
	if (long) throw new Error(`${g.id}: a line of the stat panel has ${long.length} characters, the most is 50`);
	return lines;
}
