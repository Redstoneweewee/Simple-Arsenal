// Loads and validates all gun definitions from packs/data/guns/*.json.
// Every gun has ONE definition file; class defaults fill in anything omitted.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const BP = path.join(ROOT, 'packs/BP');
export const RP = path.join(ROOT, 'packs/RP');
export const GUNS_DIR = path.join(ROOT, 'packs/data/guns');

export const SCOPES = {
	akm_iron_sight:  { model: 'akm_iron_sight',  texture: 'iron_sight',    varName: 'is_holding_iron_sight_firearm' },
	m4a1_iron_sight: { model: 'm4a1_iron_sight', texture: 'iron_sight',    varName: 'is_holding_iron_sight_firearm' },
	red_dot_1:       { model: 'red_dot_scope',   texture: 'red_dot_scope', varName: 'is_holding_red_dot_scope_variant_1_firearm' },
	red_dot_2:       { model: 'red_dot_scope',   texture: 'red_dot_scope', varName: 'is_holding_red_dot_scope_variant_2_firearm' },
	acog:            { model: 'acog',            texture: 'acog',          varName: 'is_holding_acog_firearm' },
	sniper_scope:    { model: 'sniper_scope',    texture: 'sniper_scope',  varName: 'is_holding_sniper_scope_firearm' },
	none:            { model: null,              texture: null,            varName: null },
};

export const MAGAZINE_TYPE_IDS = {
	ARMagazine30:    'yes:ar_magazine_30',
	ARMagazine50:    'yes:ar_magazine_50',
	DMRMagazine15:   'yes:dmr_magazine_15',
	SMGMagazine24:   'yes:smg_magazine_24',
	P90Magazine50:   'yes:p90_magazine_50',
	SniperMagazine3: 'yes:sniper_magazine_3',
	SniperMagazine6: 'yes:sniper_magazine_6',
	PistolMagazine8: 'yes:pistol_magazine_8',
	ShotgunShell:    'yes:shotgun_shell',
};

// The rate of full-auto fire, in rounds per minute, also through a switch of the firing mode. 0 if the gun can't fire full auto.
export const autoRpmOf = g =>
	g.combat.firingMode === 'Auto' ? g.combat.firingRate
	: (g.ability?.type === 'SwitchFiringMode' && g.ability.alternateFiringMode === 'Auto' ? g.ability.alternateFiringRate : 0);
// Pooled 3D spray sounds per auto gun, firearm.<id>_spray_0 .. _spray_19. SoundsUtil.SPRAY_POOL_SIZE in Utilities.js has to match.
export const SPRAY_POOL_SIZE = 20;

const DEFAULT_RESIDUAL_SHAKE ={ min: 0.0001, max: 0.0006, minTime: 4, maxTime: 10 };

// recoilMotion is how a type of gun moves when it fires, see tools/guns/recoil.mjs. How strongly comes from the recoil of the gun.
const CLASS_DEFAULTS = {
	ar: {
		recoilMotion: { back: 1.1, rise: 0.4 },
		usesGunUpRun: true,
		locksSlideOpen: false,
		splitOutOfAmmo: false,
		reloadAnimation: 'fling',
		equip: { holster: 0.25, draw: 0.38 },
		reload: {
			swap: { preset: 'ar.reloadSwapMedium', ticks: 32 },
			noSwap: { preset: 'ar.reloadNoSwapMedium', ticks: 16 },
			cock: { preset: 'ar.reloadCockLight', ticks: 8 },
		},
		animationSounds: {
			out: 'firearm.ar_reload_magazine_out_medium',
			in: 'firearm.ar_reload_magazine_in_medium',
		},
	},
	ak: {
		recoilMotion: { back: 1.15, rise: 0.5 },
		usesGunUpRun: true,
		locksSlideOpen: false,
		splitOutOfAmmo: false,
		reloadAnimation: 'knock_away',
		equip: { holster: 0.25, draw: 0.38 },
		reload: {
			swap: { preset: 'ar.reloadSwapMedium', ticks: 32 },
			noSwap: { preset: 'ar.reloadNoSwapMedium', ticks: 16 },
			cock: { preset: 'ar.reloadCockLight', ticks: 8 },
		},
		animationSounds: {
			out: 'firearm.ar_reload_magazine_out_medium',
			in: 'firearm.ar_reload_magazine_in_medium',
		},
	},
	smg: {
		recoilMotion: { back: 1, rise: 0.4 },
		usesGunUpRun: true,
		locksSlideOpen: false,
		splitOutOfAmmo: false,
		reloadAnimation: 'knock_away',
		equip: { holster: 0.2, draw: 0.3 },
		reload: {
			swap: { preset: 'ar.reloadSwapLight', ticks: 26 },
			noSwap: { preset: 'ar.reloadNoSwapLight', ticks: 13 },
		},
		animationSounds: {
			out: 'firearm.ar_reload_magazine_out_light',
			in: 'firearm.ar_reload_magazine_in_light',
		},
	},
	bolt: {
		recoilMotion: { back: 1.5, rise: 0.4, backAimed: 0.3, backClimb: 0.4, backTime: 1 },
		usesGunUpRun: false,
		locksSlideOpen: false,
		splitOutOfAmmo: true,
		reloadAnimation: 'tactical',
		equip: { holster: 0.45, draw: 0.45 },
		reload: {
			swap: { preset: 'ar.reloadSwapHeavy', ticks: 40 },
			noSwap: { preset: 'ar.reloadNoSwapHeavy', ticks: 28 },
			cock: { preset: 'sniper.sniperReloadCock', ticks: 12 },
		},
		animationSounds: {
			back: 'firearm.sniper_reload_bolt_pull_toward',
			forward: 'firearm.sniper_reload_bolt_pull_away',
		},
	},
	p90: {
		recoilMotion: { back: 1.1, rise: 0.3 },
		usesGunUpRun: false,
		locksSlideOpen: false,
		splitOutOfAmmo: false,
		reloadAnimation: 'normal',
		equip: { holster: 0.2, draw: 0.3 },
		reload: {
			swap: { preset: 'smg.p90ReloadSwap', ticks: 34 },
			noSwap: { preset: 'smg.p90ReloadNoSwap', ticks: 17 },
			cock: { preset: 'smg.p90ReloadCock', ticks: 8 },
		},
		animationSounds: {},
	},
	pistol: {
		recoilMotion: { back: 0.8, rise: 7.2, riseClimb: 2.4, riseTime: 0.3, pivot: 'wrist' },
		usesGunUpRun: false,
		locksSlideOpen: true,
		splitOutOfAmmo: true,
		equip: { holster: 0.2, draw: 0.3 },
		reload: {
			swap: { preset: 'pistol.reloadSwap', ticks: 30 },
			noSwap: { preset: 'pistol.reloadNoSwap', ticks: 15 },
			cock: { preset: 'pistol.reloadCock', ticks: 8 },
		},
		animationSounds: {},
	},
	shotgun: {
		recoilMotion: { back: 1.1, rise: 1.5, riseClimb: 0.8, riseTime: 0.8, pivot: 'wrist' },
		usesGunUpRun: false,
		locksSlideOpen: false,
		splitOutOfAmmo: true,
		equip: { holster: 0.35, draw: 0.38 },
		reload: {
			swap: { preset: 'shotgun.shotgunReload', ticks: 15 },
			cock: { preset: 'shotgun.shotgunReloadCock', ticks: 8 },
		},
		animationSounds: {},
	},
};

// The sounds of the bolt while looking into an empty chamber: the same ones as in the reload.
const BOLT_SOUNDS = {
	'ar.reloadCockLight': ['firearm.ar_reload_magazine_cock_toward_light', 'firearm.ar_reload_magazine_cock_away_light'],
	'ar.reloadCockHeavy': ['firearm.ar_reload_magazine_cock_toward_heavy', 'firearm.ar_reload_magazine_cock_away_heavy'],
	'ar.reloadCockPubg': ['firearm.ar_reload_magazine_cock_toward_pubg', 'firearm.ar_reload_magazine_cock_away_pubg'],
	'smg.p90ReloadCock': ['firearm.p90_reload_cock_toward', 'firearm.p90_reload_cock_away'],
	'pistol.reloadCock': ['firearm.pistol_reload_cock_toward', 'firearm.pistol_reload_cock_away'],
	'shotgun.shotgunReloadCock': ['firearm.shotgun_reload_cock_toward', 'firearm.shotgun_reload_cock_away'],
	'sniper.sniperReloadCock': ['firearm.sniper_reload_bolt_pull_toward', 'firearm.sniper_reload_bolt_pull_away'],
	'sniper.awmReloadCock': ['firearm.awm_reload_bolt_pull_toward', 'firearm.awm_reload_bolt_pull_away'],
};

const toPascal = id => id.split('_').map(s => s ? s[0].toUpperCase() + s.slice(1) : '').join('');

function normalizeGun(raw, file) {
	const fail = msg => { throw new Error(`${file}: ${msg}`); };
	if (!raw.id || !/^[a-z0-9_]+$/.test(raw.id)) fail('missing or invalid "id" (lowercase letters, digits, underscores)');
	const cls = CLASS_DEFAULTS[raw.class];
	if (!cls) fail(`unknown class "${raw.class}". Expected one of: ${Object.keys(CLASS_DEFAULTS).join(', ')}`);
	const scope = raw.scope ?? 'red_dot_1';
	if (!(scope in SCOPES)) fail(`unknown scope "${scope}". Expected one of: ${Object.keys(SCOPES).join(', ')}`);
	if (!raw.name) fail('missing "name"');
	if (!(raw.realLength > 0)) fail('missing "realLength" (how long the real gun is, in mm, with the stock out)');
	if (!raw.category) fail('missing "category" (ars, smgs, snipers, pistols, shotguns)');
	if (!raw.combat) fail('missing "combat"');
	if (!raw.magazine) fail('missing "magazine"');
	if (!raw.scopeStats) fail('missing "scopeStats"');
	if (!raw.recoil) fail('missing "recoil"');

	const id = raw.id;
	const defaultMagKey = raw.magazine.defaultMagazine;
	if (!MAGAZINE_TYPE_IDS[defaultMagKey]) fail(`unknown defaultMagazine "${defaultMagKey}"`);

	const textures = {
		entity: `textures/entity/${id}_texture`,
		ground: `textures/entity/${id}_texture`,
		ui: `textures/scripting_ui/firearms/${id}`,
		...(raw.textures || {}),
	};

	const reload = raw.reload ?? cls.reload;
	const shoot = {
		sound: `firearm.${id}_shoot`,
		soundRange: 150,
		splitOutOfAmmo: cls.splitOutOfAmmo,
		extraWithAmmoSounds: [],
		...(raw.shoot || {}),
	};

	const anims = raw.animations ? { ...raw.animations } : {};
	const [back, forward] = BOLT_SOUNDS[reload.cock?.preset] ?? BOLT_SOUNDS['ar.reloadCockLight'];
	anims.sounds = { back, forward, ...cls.animationSounds, ...(anims.sounds || {}) };

	return {
		id,
		itemTypeId: `yes:${id}`,
		enumKey: raw.enumKey ?? toPascal(id),
		name: raw.name,
		category: raw.category,
		class: raw.class,
		realLength: raw.realLength,
		scope,
		usesGunUpRun: raw.usesGunUpRun ?? cls.usesGunUpRun,
		locksSlideOpen: raw.locksSlideOpen ?? cls.locksSlideOpen,
		equip: { ...cls.equip, ...(raw.equip || {}) },
		// How the magazine is swapped: a name from LIBRARY in tools/anchor_animations/lib/timelines.mjs.
		reloadAnimation: raw.reloadAnimation ?? cls.reloadAnimation ?? 'normal',
		cooldownDuration: raw.cooldownDuration ?? 0,
		textures,
		combat: {
			firingMode: raw.combat.firingMode,
			firingRate: raw.combat.firingRate ?? 0,
			bulletsPerShot: raw.combat.bulletsPerShot ?? 1,
			normalBulletDamage: raw.combat.normalBulletDamage,
			headshotBulletDamage: raw.combat.headshotBulletDamage,
			pierce: raw.combat.pierce ?? 1,
			knockback: raw.combat.knockback ?? 'Medium',
			range: raw.combat.range ?? 500,
			minSpreadDegrees: raw.combat.minSpreadDegrees ?? 0.2,
			maxSpreadDegrees: raw.combat.maxSpreadDegrees ?? 0.8,
		},
		magazine: {
			magazineClass: raw.magazine.magazineClass,
			usableAmmoClasses: raw.magazine.usableAmmoClasses,
			maxStackAmount: raw.magazine.maxStackAmount ?? 1,
			maxAmmo: raw.magazine.maxAmmo,
			defaultMagazine: defaultMagKey,
			defaultMagazineTypeId: MAGAZINE_TYPE_IDS[defaultMagKey],
			displayName: raw.magazine.displayName ?? `${raw.magazine.maxAmmo} Round Magazine`,
		},
		scopeStats: {
			slowness: raw.scopeStats.slowness,
			speed: raw.scopeStats.speed,
			recoilMultiplier: raw.scopeStats.recoilMultiplier ?? 0.75,
			stopAimOnCooldown: raw.scopeStats.stopAimOnCooldown ?? false,
		},
		recoil: {
			amountPerShot: raw.recoil.amountPerShot,
			mainCameraShake: raw.recoil.mainCameraShake,
			residualCameraShake: { ...DEFAULT_RESIDUAL_SHAKE, ...(raw.recoil.residualCameraShake || {}) },
			motion: { ...cls.recoilMotion, ...(raw.recoil.motion || {}) },
		},
		reload,
		shoot,
		ability: raw.ability ?? null,
		crafting: raw.crafting ?? null,
		animations: anims,
	};
}

let cached = null;
export function loadGuns({ fresh = false } = {}) {
	if (cached && !fresh) return cached;
	const orderFile = path.join(GUNS_DIR, '_order.json');
	const order = fs.existsSync(orderFile) ? JSON.parse(fs.readFileSync(orderFile, 'utf8')) : [];
	const files = fs.readdirSync(GUNS_DIR).filter(f => f.endsWith('.json') && !f.startsWith('_'));
	const byId = new Map();
	for (const file of files) {
		const raw = JSON.parse(fs.readFileSync(path.join(GUNS_DIR, file), 'utf8'));
		const gun = normalizeGun(raw, file);
		if (byId.has(gun.id)) throw new Error(`Duplicate gun id "${gun.id}" in ${file}`);
		byId.set(gun.id, gun);
	}
	const ordered = [];
	for (const id of order) {
		if (byId.has(id)) {
			ordered.push(byId.get(id));
			byId.delete(id);
		}
	}
	for (const id of [...byId.keys()].sort()) ordered.push(byId.get(id));
	cached = ordered;
	return ordered;
}

export function getGun(id) {
	const g = loadGuns().find(x => x.id === id);
	if (!g) throw new Error(`Unknown gun "${id}" in packs/data/guns/`);
	return g;
}
