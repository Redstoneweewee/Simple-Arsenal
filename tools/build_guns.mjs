// Single-command build tool for Simple Arsenal guns.
// Reads packs/data/guns/*.json + Blockbench anchor models and generates/syncs every BP and RP file.
//
// Usage:
//   node tools/build_guns.mjs              sync all definitions + regenerate all anchor animations
//   node tools/build_guns.mjs --no-anim    sync all BP/RP definitions/scripts/controllers only (fast)
//   node tools/build_guns.mjs ak47 p90     sync all definitions + regenerate animations for these guns
//   node tools/build_guns.mjs --check      verify everything is in sync without writing (exit 1 if not)
// Every mode also builds (or with --check verifies) the spray and end sounds of auto guns through tools/build_shoot_audio.py.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, BP, RP, SCOPES, loadGuns, autoRpmOf, SPRAY_POOL_SIZE } from './guns/load.mjs';
import { droppedScale, groundModel } from './guns/size.mjs';
import { loreOf } from './guns/stats.mjs';
import { recoilBones } from './guns/recoil.mjs';
import { outline, savePicture } from './guns/pictures.mjs';
import { openStage, settingsOf } from './anchor_animations/lib/settings.mjs';
import { geometryFile } from './anchor_animations/lib/guns.mjs';
import { clipsOf, shootArms } from './anchor_animations/lib/build.mjs';
import { extraClips, FLAVORS, SHARED_FLAVORS } from './anchor_animations/lib/extras.mjs';
import { gunPaths } from './anchor_animations/lib/screen_path.mjs';
import { reloadClips, NEEDS_SPARE } from './anchor_animations/lib/timelines.mjs';
import { save, saveGun, hookUp, patchShoot, saveFlavors, saveReloads, shortName, perGun, SHOOT } from './anchor_animations/lib/write.mjs';
import { parseJson, formatJson } from './anchor_animations/lib/json.mjs';

const SHARED_SETTINGS_YAML = path.join(ROOT, 'packs/data/shared_settings/settings.yaml');
const sharedMagKeys = new Set();
if (fs.existsSync(SHARED_SETTINGS_YAML)) {
	const text = fs.readFileSync(SHARED_SETTINGS_YAML, 'utf8');
	let inMags = false;
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.replace(/(^|\s)#.*$/, '').trimEnd();
		if (/^magazines:\s*$/.test(line)) { inMags = true; continue; }
		if (inMags && /^\S/.test(line)) { inMags = false; }
		if (inMags) {
			const m = line.match(/^\s+(\w+):\s*\d+/);
			if (m) sharedMagKeys.add(m[1]);
		}
	}
}

const args = process.argv.slice(2);
const check = args.includes('--check');
const noAnim = args.includes('--no-anim');
const chosen = args.filter(a => !a.startsWith('--'));

const guns = loadGuns({ fresh: true });
const gunIds = guns.map(g => g.id);
const unknown = chosen.filter(g => !gunIds.includes(g));
if (unknown.length) {
	console.error(`Not in packs/data/guns/: ${unknown.join(', ')}. Known: ${gunIds.join(', ')}`);
	process.exit(1);
}

// The true/false player properties that share "yes:flags": the position in the list is the bit
const PLAYER_FLAGS = [...fs.readFileSync(path.join(BP, 'scripts/1Enums/PlayerFlagEnums.js'), 'utf8').match(/const PlayerFlags = \[([^\]]*)\]/)[1].matchAll(/"(\w+)"/g)].map(m => m[1]);
if (PLAYER_FLAGS.length > 24) throw new Error('PlayerFlagEnums.js: Molang numbers are only exact up to 24 bits, so there can be at most 24 flags');
const flagMolang = flag => `math.mod(math.floor(q.property('yes:flags') / ${2 ** PLAYER_FLAGS.indexOf(flag)}), 2)`;

const outOfSync = [];
const writeChecked = (file, text, json = true) => {
	const changed = save(file, text, json, { check });
	if (changed && check) outOfSync.push(path.relative(ROOT, file));
	return changed;
};

// ---------------- 1. BP items & blocks ----------------
function syncItemsAndBlocks() {
	let count = 0;
	for (const g of guns) {
		// The same as FirearmNameUtil.renewFirearmName() gives a gun in someone's inventory, which also adds the stats.
		const zoom = g.ability?.type === 'SwitchScopeZoom' ? `, zoom ${g.scopeStats.slowness}` : '';
		// The stats are in the item's own name for the creative inventory and recipes, which can't show lore.
		// A gun that a player has gets a name of one line and the stats as lore, see FirearmNameUtil.
		const displayName = [`${g.name} §7${g.combat.firingMode}${zoom}`, ...loreOf(g)].join('\n');

		const item = {
			format_version: '1.21.50',
			'minecraft:item': {
				description: {
					identifier: g.itemTypeId,
					menu_category: { category: 'equipment' },
				},
				components: {
					'minecraft:tags': {
						tags: ['yes:is_firearm', g.itemTypeId],
					},
					'minecraft:block_placer': {
						block: g.itemTypeId,
						replace_block_item: true,
						use_on: ['yes:null_block'],
					},
					// A picture in every inventory. The game would also show it in the hand and on the ground, see syncDroppedFirearms().
					'minecraft:icon': `firearm_${g.id}`,
					'minecraft:hand_equipped': true,
					'minecraft:max_stack_size': 1,
					'minecraft:allow_off_hand': false,
					'minecraft:display_name': { value: displayName },
					'minecraft:can_destroy_in_creative': false,
					'minecraft:should_despawn': { value: false },
					'minecraft:use_modifiers': { movement_modifier: 1, use_duration: 9999 },
					// Per-shot cooldown is applied in Shoot.js when a shot fires so holding right-click during swap/reload isn't blocked or penalized.
					'minecraft:cooldown': { category: g.itemTypeId, duration: 0 },
				},
			},
		};
		if (writeChecked(path.join(BP, `items/${g.id}.json`), JSON.stringify(item, null, 4) + '\n')) count++;

		const block = {
			format_version: '1.21.20',
			'minecraft:block': {
				description: {
					identifier: g.itemTypeId,
					menu_category: { category: 'none' },
				},
				components: {
					'minecraft:geometry': `geometry.weeweejuice.${g.id}_ground`,
					'minecraft:material_instances': {
						'*': { render_method: 'alpha_test', texture: g.id },
					},
				},
			},
		};
		if (writeChecked(path.join(BP, `blocks/firearms/${g.id}.json`), JSON.stringify(block, null, '\t') + '\n')) count++;
	}
	return count;
}

// ---------------- 2. BP crafting_item_catalog.json ----------------
function syncItemCatalog() {
	const file = path.join(BP, 'item_catalog/crafting_item_catalog.json');
	const data = parseJson(fs.readFileSync(file, 'utf8'));
	const catOrder = ['ars', 'smgs', 'snipers', 'pistols', 'shotguns'];
	const byCat = Object.fromEntries(catOrder.map(c => [c, []]));
	for (const g of guns) (byCat[g.category] ??= []).push(g.itemTypeId);

	const cats = data['minecraft:crafting_items_catalog'].categories;
	const nonEquipment = cats.filter(c => c.category_name !== 'equipment');
	const existingIcons = new Map();
	for (const c of cats.filter(c => c.category_name === 'equipment')) {
		for (const grp of c.groups || []) {
			if (grp.group_identifier?.name) existingIcons.set(grp.group_identifier.name, grp.group_identifier.icon);
		}
	}
	const equipment = [];
	for (const [cat, items] of Object.entries(byCat)) {
		if (!items.length) continue;
		const groupName = `yes:itemGroup.name.${cat}`;
		const icon = existingIcons.has(groupName) && items.includes(existingIcons.get(groupName)) ? existingIcons.get(groupName) : items[0];
		equipment.push({
			category_name: 'equipment',
			groups: [{ group_identifier: { icon, name: groupName }, items }],
		});
	}
	data['minecraft:crafting_items_catalog'].categories = [...equipment, ...nonEquipment];
	return writeChecked(file, JSON.stringify(data, null, 3) + '\n');
}

// ---------------- 3. BP scripts: FirearmEnums.js ----------------
function syncFirearmEnums() {
	const file = path.join(BP, 'scripts/1Enums/FirearmEnums.js');
	const pad = Math.max(...guns.map(g => g.enumKey.length)) + 1;
	const jsdocLines = guns.map((g, i) => ` * ${(g.enumKey + ':').padEnd(pad)} ${JSON.stringify(g.itemTypeId)}${i < guns.length - 1 ? ',' : ''}`).join('\n');
	const bodyLines = guns.map((g, i) => `    ${(g.enumKey + ':').padEnd(pad)} ${JSON.stringify(g.itemTypeId)}${i < guns.length - 1 ? ',' : ''}`).join('\n');
	const text = `// FirearmTypeIds is generated by tools/build_guns.mjs from packs/data/guns/*.json.

/**
 * @enum {string}
 * @type {{
${jsdocLines}
 * }}
 */
const FirearmTypeIds = {
${bodyLines}
};

/**
 * @enum {import("@minecraft/server").Vector2}
 * @type {{
 * VeryLow:  { x: 0.1, y: 0.1 },
 * Low:      { x: 0.25, y: 0.13 },
 * Medium:   { x: 0.4, y: 0.2 },
 * High:     { x: 0.5, y: 0.25 },
 * VeryHigh: { x: 0.7, y: 0.3 }
 * }}
 */
const KnockbackAmounts = {
    VeryLow:  { x: 0.1, y: 0.1 },
    Low:      { x: 0.25, y: 0.13 },
    Medium:   { x: 0.4, y: 0.2 },
    High:     { x: 0.5, y: 0.25 },
    VeryHigh: { x: 0.7, y: 0.3 }
};

/**
 * @enum {string}
 * @type {{
 * Semi:  "semi",
 * Auto:  "auto",
 * Burst: "burst"
 * }}
 */
const FiringModes = {
    Semi: "semi",
    Auto: "auto",
    Burst: "burst"
};

export { FirearmTypeIds, KnockbackAmounts, FiringModes };
`;
	return writeChecked(file, text, false);
}

// ---------------- 4. BP scripts: AnimationList.js (StaticShootAnimations) ----------------
function syncAnimationList() {
	const file = path.join(BP, 'scripts/3Lists/AnimationList.js');
	const old = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

	const shootEntries = [];
	for (const g of guns) {
		if (g.shoot.splitOutOfAmmo) {
			const withSounds = [
				{ soundId: g.shoot.sound, timeout: 0, soundRange: g.shoot.soundRange },
				...g.shoot.extraWithAmmoSounds,
			];
			const outSounds = [{ soundId: g.shoot.sound, timeout: 0, soundRange: g.shoot.soundRange }];
			shootEntries.push(formatShootAnim(`${g.id}_with_ammo`, 'ShootWithAmmo', withSounds, `animation.${g.id}_shoot_with_ammo`));
			shootEntries.push(formatShootAnim(`${g.id}_out_of_ammo`, 'ShootOutOfAmmo', outSounds, `animation.${g.id}_shoot_out_of_ammo`));
		} else {
			const sounds = [{ soundId: g.shoot.sound, timeout: 0, soundRange: g.shoot.soundRange }];
			shootEntries.push(formatShootAnim(g.id, 'Shoot', sounds, `animation.${g.id}_shoot`));
		}
	}
	// Preserve legacy non-gun explosive shoot animations
	shootEntries.push(formatShootAnim('rpg7', 'Shoot', [{ soundId: 'firearm.rpg7_shoot', timeout: 0, soundRange: 281.25 }], 'animation.rpg7_shoot'));
	shootEntries.push(formatShootAnim('javelin', 'Shoot', [{ soundId: 'firearm.javelin_shoot', timeout: 0, soundRange: 281.25 }], 'animation.javelin_shoot'));

	const markerStart = '// <GENERATED_SHOOT_ANIMATIONS_START>';
	const markerEnd = '// <GENERATED_SHOOT_ANIMATIONS_END>';
	const generatedBlock = `${markerStart}
// Generated by tools/build_guns.mjs from packs/data/guns/*.json. Do not edit by hand.
/** @type {Record<string, Def.StaticAnimation>} */
const StaticShootAnimations = {
${shootEntries.join(',\n')}
};
${markerEnd}`;

	let next;
	if (old.includes(markerStart) && old.includes(markerEnd)) {
		next = old.replace(new RegExp(`${markerStart}[\\s\\S]*?${markerEnd}`), generatedBlock);
	} else {
		// First-time migration: replace old StaticShootAnimations JSDoc + object up to StaticOtherAnimations JSDoc
		const startIdx = old.indexOf('const StaticShootAnimations = {');
		const jsdocIdx = old.lastIndexOf('/**', startIdx - 1);
		const endIdx = old.indexOf('const StaticOtherAnimations = {');
		const otherJsdocIdx = old.lastIndexOf('/**', endIdx - 1);
		if (startIdx < 0 || otherJsdocIdx < 0) throw new Error('Could not locate StaticShootAnimations block in AnimationList.js');
		// Walk back across the multi-typedef comment above StaticShootAnimations
		let blockStart = jsdocIdx;
		const before = old.slice(0, blockStart).trimEnd();
		if (before.endsWith('*/')) {
			const prevComment = before.lastIndexOf('/**');
			if (prevComment >= 0 && before.slice(prevComment).includes('ShootAnimations')) blockStart = prevComment;
		}
		next = old.slice(0, blockStart) + generatedBlock + '\n\n\n' + old.slice(otherJsdocIdx);
	}
	return writeChecked(file, next, false);
}

function formatShootAnim(key, type, sounds, animationId) {
	const soundLines = sounds.map(s => `            { soundId: ${JSON.stringify(s.soundId)}, timeout: ${s.timeout}, soundRange: ${s.soundRange} }`).join(',\n');
	return `    ${JSON.stringify(key)}: new Def.StaticAnimation({
        duration: 30, // in ticks
        type:     Enums.AnimationTypes.${type},
        animationSounds: [
${soundLines}
        ],
        animationId: ${JSON.stringify(animationId)}
    })`;
}

// ---------------- 5. BP scripts: FirearmsList.js ----------------
function syncFirearmsList() {
	const file = path.join(BP, 'scripts/3Lists/FirearmsList.js');
	const formatAmmo = list => '[' + list.map(a => {
		const [kind, cls] = a.split(':');
		return kind === 'ShotgunShell' ? `ShotgunShellClasses.${cls}` : `BulletClasses.${cls}`;
	}).join(', ') + ']';

	const entries = guns.map(g => {
		const animAttrs = [];
		if (g.reload.swap) animAttrs.push(`            new ScaledAnimation({ staticAnimation: StaticReloadAnimations.${g.reload.swap.preset}, scaleDurationToValue: ${g.reload.swap.ticks} })`);
		if (g.reload.noSwap) animAttrs.push(`            new ScaledAnimation({ staticAnimation: StaticReloadAnimations.${g.reload.noSwap.preset}, scaleDurationToValue: ${g.reload.noSwap.ticks} })`);
		if (g.reload.cock) animAttrs.push(`            new ScaledAnimation({ staticAnimation: StaticReloadAnimations.${g.reload.cock.preset}, scaleDurationToValue: ${g.reload.cock.ticks} })`);
		if (g.shoot.splitOutOfAmmo) {
			animAttrs.push(`            new NormalAnimation({ staticAnimation: StaticShootAnimations[${JSON.stringify(g.id + '_with_ammo')}] })`);
			animAttrs.push(`            new NormalAnimation({ staticAnimation: StaticShootAnimations[${JSON.stringify(g.id + '_out_of_ammo')}] })`);
		} else {
			animAttrs.push(`            new NormalAnimation({ staticAnimation: StaticShootAnimations[${JSON.stringify(g.id)}] })`);
		}
		if (g.ability?.type === 'SwitchFiringMode') {
			animAttrs.push(`            new NormalAnimation({ staticAnimation: StaticOtherAnimations.switchFiringModeToSemi })`);
			animAttrs.push(`            new NormalAnimation({ staticAnimation: StaticOtherAnimations.switchFiringModeToAuto })`);
		} else if (g.ability?.type === 'SwitchScopeZoom') {
			animAttrs.push(`            new NormalAnimation({ staticAnimation: StaticOtherAnimations.switchScopeZoomToDefault })`);
			animAttrs.push(`            new NormalAnimation({ staticAnimation: StaticOtherAnimations.switchScopeZoomToAlternate })`);
		}

		let ctor = 'Def.Gun';
		let abilityBlock = '';
		if (g.ability?.type === 'SwitchFiringMode') {
			ctor = 'Def.GunWithAbility';
			abilityBlock = `        leftClickAbilityAttribute: new SwitchFiringModeAttribute({
            leftClickAbilityType: LeftClickAbilityTypes.SwitchFiringMode,
            alternateFiringMode:  Enums.FiringModes.${g.ability.alternateFiringMode},
            alternateFiringRate:  ${g.ability.alternateFiringRate}
        }),\n`;
		} else if (g.ability?.type === 'SwitchScopeZoom') {
			ctor = 'Def.GunWithAbility';
			const alt = g.ability.alternateScopeStats;
			abilityBlock = `        leftClickAbilityAttribute: new SwitchScopeZoomAttribute({
            leftClickAbilityType: LeftClickAbilityTypes.SwitchScopeZoom,
            alternateScopeAttribute: new Def.ScopeAttribute({
                slowness:          ${alt.slowness},
                speed:             ${alt.speed},
                recoilMultiplier:  ${alt.recoilMultiplier},
                stopAimOnCooldown: ${alt.stopAimOnCooldown}
            })
        }),\n`;
		}

		const c = g.combat, m = g.magazine, sc = g.scopeStats, r = g.recoil;
		const mainShake = r.mainCameraShake, resShake = r.residualCameraShake;
		const magShortId = m.defaultMagazineTypeId.replace(/^yes:/, '');
		const maxAmmoExpr = sharedMagKeys.has(magShortId) ? `SharedSettings.magazines.${magShortId}` : String(m.maxAmmo);
		return `    ${g.enumKey}: new ${ctor}({
${abilityBlock}        itemTypeId:             Enums.FirearmTypeIds.${g.enumKey},
        normalName:             ${JSON.stringify(g.name)},
        statLore: [
${loreOf(g).map(l => `            ${JSON.stringify(l).replace(/[\ue000-\uf8ff]/g, c => '\\u' + c.charCodeAt(0).toString(16))}`).join(',\n')}
        ],
        firingMode:             Enums.FiringModes.${c.firingMode},
        firingRate:             ${c.firingRate},
        usesGunUpRun:           ${g.usesGunUpRun},
        holsterDuration:        ${g.equip.holster},
        drawDuration:           ${g.equip.draw},
        cooldownDuration:       ${g.cooldownDuration},
        bulletsPerShot:         ${c.bulletsPerShot},
        normalBulletDamage:     ${c.normalBulletDamage},
        headshotBulletDamage:   ${c.headshotBulletDamage},
        pierce:                 ${c.pierce},
        knockbackAmount:        Enums.KnockbackAmounts.${c.knockback},
        range:                  ${c.range},
        minSpreadDegrees:       ${c.minSpreadDegrees},
        maxSpreadDegrees:       ${c.maxSpreadDegrees},
        animationAttributes: [
${animAttrs.join(',\n')}
        ],
        magazineAttribute: new Def.MagazineAttribute({
            magazineClass:              MagazineClasses.${m.magazineClass},
            usableAmmoClasses:          ${formatAmmo(m.usableAmmoClasses)},
            maxMagazineItemStackAmount: ${m.maxStackAmount},
            maxMagazineAmmoCount:       ${maxAmmoExpr},
            defaultMagazine:            MagazineObjects.${m.defaultMagazine}
        }),
        scopeAttribute: new Def.ScopeAttribute({
            slowness:          ${sc.slowness},
            speed:             ${sc.speed},
            recoilMultiplier:  ${sc.recoilMultiplier},
            stopAimOnCooldown: ${sc.stopAimOnCooldown}
        }),
        recoilAttribute: new Def.RecoilAttribute({
            amountPerShot: ${r.amountPerShot},
            mainCamerashakeAttribute: new Def.CamerashakeAttribute({
                minCamerashake:     ${mainShake.min},
                maxCamerashake:     ${mainShake.max},
                minCamerashakeTime: ${mainShake.minTime},
                maxCamerashakeTime: ${mainShake.maxTime}
            }),
            residualCamerashakeAttribute: new Def.CamerashakeAttribute({
                minCamerashake:     ${resShake.min},
                maxCamerashake:     ${resShake.max},
                minCamerashakeTime: ${resShake.minTime},
                maxCamerashakeTime: ${resShake.maxTime}
            })
        })
    })`;
	});

	const sharedImport = sharedMagKeys.size ? `import { SharedSettings } from '../SharedSettings.js';\n` : '';
	const text = `// Generated by tools/build_guns.mjs from packs/data/guns/*.json. Do not edit by hand.
import { Global } from '../Global.js';
${sharedImport}import * as Def from '../2Definitions/FirearmDefinition.js';
import * as Enums from "../1Enums/FirearmEnums.js";
import { SwitchFiringModeAttribute, SwitchScopeZoomAttribute } from '../2Definitions/LeftClickAbilityDefinition.js';
import { MagazineObjects } from './MagazinesList.js';
import { BulletClasses, ShotgunShellClasses } from '../1Enums/AmmoEnums.js';
import { MagazineClasses } from '../1Enums/MagazineEnums.js';
import { LeftClickAbilityTypes } from '../1Enums/LeftClickAbilityEnums.js';
import { NormalAnimation, ScaledAnimation } from '../2Definitions/AnimationDefinition.js';
import { StaticReloadAnimations, StaticShootAnimations, StaticOtherAnimations } from './AnimationList.js';
import { TypeUtil } from '../UtilitiesInit.js';

/**
 * @enum {Def.Firearm}
 * @type {Record<keyof typeof Enums.FirearmTypeIds, Def.Firearm>}
 */
const FirearmObjects = {
${entries.join(',\n')}
};

for (const [type, typeId] of TypeUtil.getIterable(Enums.FirearmTypeIds)) {
    Global.firearms.set(typeId, FirearmObjects[type]);
}

console.log("Firearms initialized with no errors.");
`;
	return writeChecked(file, text, false);
}

// ---------------- 6. BP scripts: CraftingList.js (FirearmCraftingObjects) ----------------
function syncCraftingList() {
	const file = path.join(BP, 'scripts/3Lists/CraftingList.js');
	if (!fs.existsSync(file)) return false; // the base pack has no crafting recipes
	const old = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
	const craftEntries = guns.filter(g => g.crafting?.length).map(g => {
		const items = g.crafting.map(c => `            new Def.CraftingItem({ customMaterial: CustomMaterials.${c.material}, amount: ${c.amount} })`).join(',\n');
		return `    new Def.Crafting({
        itemTypeId: ${JSON.stringify(g.itemTypeId)},
        name: ${JSON.stringify(g.name)},
        imagePath: ${JSON.stringify(g.textures.ui)},
        amount: 1,
        craftingItems: [
${items}
        ]
    })`;
	});

	const markerStart = '// <GENERATED_FIREARM_CRAFTING_START>';
	const markerEnd = '// <GENERATED_FIREARM_CRAFTING_END>';
	const generatedBlock = `${markerStart}
// Generated by tools/build_guns.mjs from packs/data/guns/*.json. Do not edit by hand.
/** @type {Def.Crafting[]} */
const FirearmCraftingObjects = [
${craftEntries.join(',\n')}
];
${markerEnd}`;

	let next;
	if (old.includes(markerStart) && old.includes(markerEnd)) {
		next = old.replace(new RegExp(`${markerStart}[\\s\\S]*?${markerEnd}`), generatedBlock);
	} else {
		const startIdx = old.indexOf('//Firearm crafting');
		const endIdx = old.indexOf('//Magazine crafting');
		if (startIdx < 0 || endIdx < 0) throw new Error('Could not locate FirearmCraftingObjects in CraftingList.js');
		next = old.slice(0, startIdx) + generatedBlock + '\n\n\n' + old.slice(endIdx);
	}
	return writeChecked(file, next, false);
}

// ---------------- 7. RP controller.render.firearms.json ----------------
function syncFirearmRenderControllers() {
	const file = path.join(RP, 'render_controllers/firearms/controller.render.firearms.json');
	const data = parseJson(fs.readFileSync(file, 'utf8'));
	const existing = data.render_controllers || {};
	const next = {};
	for (const g of guns) {
		// The scope controller draws the lit artwork. Hide the copy included
		// in the gun for editing in Blockbench, even if its pivot differs.
		// Ray tracing has no scope mask to hide the gun behind the lens: only the ring is drawn there once fully aimed.
		const scoped = g.scope === 'acog' || g.scope === 'sniper_scope';
		const visibility = [{ '*': scoped ? '!v.scope_only' : true }];
		if (scoped) visibility.push({ scope_ads_ring: true });
		if (g.scope.startsWith('red_dot_') || g.scope === 'acog') visibility.push({ 'dot*': false });
		// Ray tracing draws no particles behind the glass, however clear it is, so the muzzle flash would be cut out in its shape.
		if (!g.scope.endsWith('_iron_sight')) visibility.push({ 'hologram*': "!q.graphics_mode_is_any('raytraced')" });
		if (g.scope === 'm4a1_iron_sight') visibility.push({ FrontSight: false });
		next[`controller.render.${g.id}`] = {
			textures: [`Texture.${g.id}`],
			geometry: `Geometry.${g.id}`,
			materials: [{ '*': 'Material.firearm' }],
			...(visibility.length > 1 ? { part_visibility: visibility } : {}),
		};
	}
	// Preserve extra non-gun entries (e.g. famas, rpg7, javelin)
	for (const [k, v] of Object.entries(existing)) {
		if (!(k in next)) next[k] = v;
	}
	data.render_controllers = next;
	return writeChecked(file, JSON.stringify(data, null, '\t') + '\n');
}

// ---------------- 8. RP terrain_texture.json ----------------
function syncTerrainTextures() {
	const file = path.join(RP, 'textures/terrain_texture.json');
	const data = parseJson(fs.readFileSync(file, 'utf8'));
	for (const g of guns) {
		data.texture_data[g.id] = { textures: [g.textures.ground] };
	}
	return writeChecked(file, JSON.stringify(data, null, 2) + '\n');
}

// The shoot clips of a gun and when the shoot controller plays them, v.shot_gun being the gun's firearm_index.
const shootClips = (g, i) => g.shoot.splitOutOfAmmo
	? [[`${g.id}_shoot_with_ammo`, `v.shot_gun == ${i + 1} && v.shot_had_ammo`], [`${g.id}_shoot_out_of_ammo`, `v.shot_gun == ${i + 1} && !v.shot_had_ammo`]]
	: [[`${g.id}_shoot`, `v.shot_gun == ${i + 1}`]];
// Guns that can fire full auto, with their firearm_index - 1. Auto fire loops <id>_shoot_auto, letting go plays <id>_shoot_recover.
const autoGuns = () => guns.map((g, i) => [g, i]).filter(([g]) => autoRpmOf(g) > 0);
const autoClips = g => [`${g.id}_shoot_auto`, `${g.id}_shoot_recover`, `${g.id}_shoot_auto_effects`, `${g.id}_shoot_auto_effects_fp`, ...flashClips(`${g.id}_shoot_auto`)];
// The flash of your own gun has two clips of its own, from the hip and aiming. A particle bound to the player lands where the muzzle is in the last view drawn, which in
// Vibrant Visuals is the third person one of the shadow, so those of your own gun are not bound. Then the flash cannot ask the player whether they aim: the shoot controller does.
// It cannot follow the muzzle either, and the gun comes up, kicks and turns while it burns. So it is a row of flashes, each at the muzzle of its moment and gone when the next
// one starts (muzzle_flash_own.particle.json). They get smaller and fade like the one flash everybody else sees (muzzle_flash.particle.json).
// Ray tracing draws it several times bigger than the other graphics modes do. A particle cannot tell whose view it is in, so all of this is only in the first person clips.
const OWN_FLASHES = [0, 0.02, 0.04, 0.06, 0.08], FLASH_LENGTH = 0.1;
// From rest the gun first has to come up (hipfire_fast_transition_state): no flash before it is there.
const GUN_IS_UP = 'v.shot_up_time >= 0.015';
const flashClips = name => [`${name}_flash_fp`, `${name}_flash_fp_aim`];
const pickEffects = (particle_effects, change) => Object.fromEntries(Object.entries(structuredClone(particle_effects)).map(([time, list]) => [time, [list].flat().flatMap(change)]).filter(([, list]) => list.length));
const withoutFlash = particle_effects => pickEffects(particle_effects, p => p.effect === 'muzzle_flash' ? [] : [p]);
const ownFlash = (particle_effects, aiming, length) => {
	const flash = Object.values(particle_effects).flat().find(p => p.effect === 'muzzle_flash');
	if (!flash) return {};
	const [, aimed, hip] = flash.pre_effect_script?.match(/v\.flash_size = [^;]+ \? ([\d.]+) : ([\d.]+);/) ?? [0, 1, 1], size = aiming ? aimed : hip;
	return Object.fromEntries(OWN_FLASHES.filter(time => time < length).map(time => {
		const age = time / FLASH_LENGTH, script = `v.flash_size = ${+(size * (1 - 0.45 * age ** 2)).toFixed(3)} * (q.graphics_mode_is_any('raytraced') ? 0.18 : 1); v.flash_alpha = ${+(1 - age ** 3).toFixed(3)};`;
		return [time.toFixed(time ? 2 : 1), [{ effect: 'muzzle_flash_own', locator: flash.locator, bind_to_actor: false, pre_effect_script: script }]];
	}));
};
// Vibrant Visuals and ray tracing draw a player twice per frame, the second time for the shadow (see v.frame_dt in player.entity.json). Both views play
// the clips, so whatever may only happen once per shot is limited to one of them: the shooter's own view, or from outside the one that moves the clock.
const OWN_VIEW = 'v.is_first_person', OUTSIDE_VIEW = '!v.in_first_person && v.frame_dt > 0';
// The shot clock of player.entity.json. Auto fire holds v.shot_is_auto for as long as the trigger is down,
// semi-auto shots (and the last round of an auto gun) arrive through yes:shot_seq. Ignore duplicate and UI passes.
const SHOT_INITIALIZE = [
	'v.shot_soon = 0.0;',
	'v.shot_ready = 0.0;',
	'v.shot_fire_rate = 0.0;',
	'v.shot_is_auto = 0.0;',
	'v.shot_semi_cooldown = 0.0;',
	'v.shot_seq = 0.0;',
	'v.shot_seq_init = 0.0;',
	'v.shot_seq_last = 0.0;',
	'v.shot_seq_delta = 0.0;',
	'v.shot_pending = 0.0;',
	'v.shot_semi_fired = 0.0;',
	'v.shot_toggle = 0.0;',
	'v.shot_gun = 0.0;',
	'v.shot_had_ammo = 1.0;',
	'v.shot_aimed = 0.0;',
	'v.shot_up_time = 0.0;',
	'v.shot_up_now = 0.0;',
];
const SHOT_CLOCK = [
	// The script lets the player fire when the time for the swap is over, but the pull-out is a few frames late or the shot early. So a single shot is remembered
	// from v.shot_soon on, and shots play from v.shot_ready on, where the gun is almost up. Not earlier: the flash would be beside the screen, and a late shot of the old gun would play with the new one.
	'v.shot_soon = !v.equip_live ? v.shot_soon : v.is_holding_firearm && !v.is_reloading && (v.equip_phase == 0 || (v.equip_phase == 2 && !v.equip_changed && v.draw_time > 0.4));',
	'v.shot_ready = !v.equip_live ? v.shot_ready : v.shot_soon && (v.equip_phase == 0 || v.draw_time > 0.8);',
	"v.shot_fire_rate = !v.equip_live ? v.shot_fire_rate : q.property('yes:firearm_fire_rate');",
	"v.shot_is_auto = !v.equip_live ? v.shot_is_auto : (v.shot_ready && v.is_shooting && v.firearm_has_ammo && q.property('yes:firearm_firing_mode') == 'auto' && v.shot_fire_rate > 0);",
	'v.shot_semi_cooldown = v.stride_dt > 0 ? math.max(0, v.shot_semi_cooldown - v.stride_dt) : v.shot_semi_cooldown;',
	"v.shot_seq = !v.equip_live ? v.shot_seq : q.property('yes:shot_seq');",
	'v.shot_seq_delta = v.stride_dt == 0 ? 0 : (!v.shot_seq_init ? 0 : (!v.shot_is_auto && v.shot_soon ? math.mod(v.shot_seq - v.shot_seq_last + 64, 64) : 0));',
	'v.shot_seq_delta = v.shot_seq_delta > 8 ? 0 : v.shot_seq_delta;', // no gun fires that often between two frames: the counter was only set anew
	'v.shot_seq_last = v.stride_dt == 0 ? v.shot_seq_last : v.shot_seq;',
	'v.shot_seq_init = v.stride_dt == 0 ? v.shot_seq_init : 1;',
	'v.shot_pending = v.stride_dt == 0 ? v.shot_pending : ((!v.shot_soon || v.shot_is_auto) ? 0 : math.min(4, v.shot_pending + v.shot_seq_delta));',
	'v.shot_semi_fired = v.stride_dt == 0 ? v.shot_semi_fired : (v.shot_ready && v.shot_pending > 0 && v.shot_semi_cooldown <= 0);',
	'v.shot_pending = (v.stride_dt > 0 && v.shot_semi_fired) ? (v.shot_pending - 1) : v.shot_pending;',
	'v.shot_semi_cooldown = (v.stride_dt > 0 && v.shot_semi_fired) ? 0.045 : v.shot_semi_cooldown;',
	'v.shot_toggle = (v.stride_dt > 0 && v.shot_semi_fired) ? !v.shot_toggle : v.shot_toggle;',
	'v.shot_gun = (v.stride_dt > 0 && (v.shot_is_auto || v.shot_semi_fired)) ? v.firearm_index : v.shot_gun;',
	'v.shot_had_ammo = (v.stride_dt > 0 && v.shot_semi_fired) ? v.firearm_has_ammo : v.shot_had_ammo;',
	// Kept until the next shot: raising or lowering the gun after a shot must not start the flash clip of the other pose.
	'v.shot_aimed = (v.stride_dt > 0 && (v.shot_is_auto || v.shot_semi_fired)) ? v.is_aiming : v.shot_aimed;',
	// For how long the gun has been coming up or up (v.shot_up_now, -1 while it rests low), and how long it was in the last frame: a flash starts where the muzzle was drawn last.
	'v.shot_up_time = v.stride_dt == 0 ? v.shot_up_time : v.shot_up_now;',
	'v.shot_up_now = v.stride_dt == 0 ? v.shot_up_now : (!v.is_aiming && v.is_not_shooting_increment >= 1) ? -1 : v.shot_up_now < 0 ? 0 : math.min(1, v.shot_up_now + v.stride_dt);',
];
// Animations name sounds by the short names in "sound_effects" of player.entity.json.
const soundEffect = soundId => soundId.replace(/^firearm\./, '');
const shootSounds = () => [...new Set(guns.flatMap(g => [g.shoot.sound, ...g.shoot.extraWithAmmoSounds.map(s => s.soundId)]))];
// The shooter hears the shot clips' sounds through a 2D twin (<sound>_fp, is3D false), so turning the head doesn't swap them
// from ear to ear. Each shot clip has two sound-only clips: <clip>_sound (3D, everybody else) and <clip>_sound_fp (first person).
const fpSound = soundId => soundId + '_fp';
const soundClips = name => [`${name}_sound`, `${name}_sound_fp`];

// ---------------- 9. RP player.entity.json (textures, geometry, scope vars, render_controllers, shoot clips, sounds) ----------------
function syncPlayerEntity() {
	const file = path.join(RP, 'entity/player.entity.json');
	let text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

	const replaceBlockEntries = (blockKey, isGunLine, newLines) => {
		const blockStart = text.indexOf(`"${blockKey}"`);
		if (blockStart < 0) throw new Error(`player.entity.json missing "${blockKey}"`);
		const open = blockStart + text.slice(blockStart).search(/[[{]/);
		let depth = 0, end = -1;
		for (let i = open; i < text.length; i++) {
			const c = text[i];
			if (c === '{' || c === '[') depth++;
			else if (c === '}' || c === ']') { if (--depth === 0) { end = i; break; } }
		}
		const inside = text.slice(open + 1, end).split('\n');
		const kept = [];
		let insertAt = -1;
		let indent = '        ';
		for (const line of inside) {
			if (isGunLine(line)) {
				if (insertAt < 0) {
					insertAt = kept.length;
					indent = line.match(/^\s*/)[0] || indent;
				}
				continue;
			}
			kept.push(line);
		}
		if (insertAt < 0) insertAt = kept.length;
		// Ensure previous non-empty line ends with a comma (a comment line doesn't count)
		for (let i = insertAt - 1; i >= 0; i--) {
			if (kept[i].trim() !== '' && !kept[i].trim().startsWith('//')) {
				if (!kept[i].trimEnd().endsWith(',')) kept[i] = kept[i].replace(/(\s*)$/, ',$1');
				break;
			}
		}
		const hasTrailing = kept.slice(insertAt).some(l => l.trim() !== '');
		const formatted = newLines.map((l, i) => indent + l + (i < newLines.length - 1 || hasTrailing ? ',' : ''));
		kept.splice(insertAt, 0, ...formatted);
		text = text.slice(0, open + 1) + kept.join('\n') + text.slice(end);
	};

	const nonGunTextures = new Set(['cape', 'normal_hit_marker', 'headshot_hit_marker', 'gold_outline', 'blue_outline', 'iron_sight', 'iron_sight_ray_traced']), reticle = /^(red_dot_scope|acog|sniper_scope)(_|$)/; // the reticles are written by tools/reticles.mjs
	replaceBlockEntries(
		'textures',
		l => { const m = l.match(/^\s*"([a-z0-9_]+)"\s*:/); return Boolean(m && !nonGunTextures.has(m[1]) && !reticle.test(m[1])); },
		guns.map(g => `"${g.id}": ${JSON.stringify(g.textures.entity)}`)
	);

	const nonGunGeos = new Set(['default', 'arms', 'screen_display', 'cape', 'outline', 'outline_vanilla', 'akm_iron_sight', 'm4a1_iron_sight', 'red_dot_scope', 'acog', 'sniper_scope', 'scope_mask']);
	replaceBlockEntries(
		'geometry',
		l => { const m = l.match(/^\s*"([a-z0-9_]+)"\s*:/); return Boolean(m && !nonGunGeos.has(m[1])); },
		guns.map(g => `"${g.id}": "geometry.weeweejuice.${g.id}"`)
	);

	const nonGunControllers = new Set([
		'controller.render.player.first_person_spectator', 'controller.render.player.third_person_spectator',
		'controller.render.player.first_person', 'controller.render.player.third_person',
		'controller.render.player.map', 'controller.render.gold_outline', 'controller.render.blue_outline',
		'controller.render.player.arms', 'controller.render.player.hit_markers',
		'controller.render.akm_iron_sight', 'controller.render.m4a1_iron_sight',
		'controller.render.red_dot_scope', 'controller.render.acog', 'controller.render.sniper_scope', 'controller.render.scope_mask',
	]);
	replaceBlockEntries(
		'render_controllers',
		l => { const m = l.match(/^\s*\{\s*"(controller\.render\.[a-z0-9_.]+)"/); return Boolean(m && !nonGunControllers.has(m[1])); },
		guns.map((g, i) => `{ "controller.render.${g.id}": "v.firearm_index == ${i + 1} && !query.is_spectator" }`)
	);

	// Played by controller.animation.firearm_shoot. "firearm_shoot" itself is the controller.
	replaceBlockEntries(
		'animations',
		l => /^\s*"(?!firearm_)[a-z0-9_]+_shoot(?:_with_ammo|_out_of_ammo|_auto_effects(?:_fp)?|_auto|_recover)?(?:_sound(?:_fp)?|_flash_fp(?:_aim)?)?"\s*:/.test(l),
		guns.flatMap((g, i) => [...shootClips(g, i).flatMap(([name]) => [name, ...soundClips(name), ...flashClips(name)]), ...(autoRpmOf(g) > 0 ? autoClips(g) : [])].map(name => `"${name}": "animation.${name}"`))
	);

	replaceBlockEntries('initialize', l => /^\s*"v\.shot_\w+\s*=/.test(l), SHOT_INITIALIZE.map(l => JSON.stringify(l)));
	replaceBlockEntries('pre_animation', l => /^\s*"v\.shot_\w+\s*=/.test(l), SHOT_CLOCK.map(l => JSON.stringify(l)));

	replaceBlockEntries(
		'sound_effects',
		l => /^\s*"[a-z0-9_.]+"\s*:/.test(l),
		shootSounds().flatMap(id => [`"${soundEffect(id)}": ${JSON.stringify(id)}`, `"${soundEffect(fpSound(id))}": ${JSON.stringify(fpSound(id))}`])
	);

	// Fix operator precedence on red_dot_scope render controller if missing parentheses
	text = text.replace(
		/"v\.is_holding_red_dot_scope_variant_1_firearm \|\| v\.is_holding_red_dot_scope_variant_2_firearm && !query\.is_spectator"/,
		'"(v.is_holding_red_dot_scope_variant_1_firearm || v.is_holding_red_dot_scope_variant_2_firearm) && !query.is_spectator"'
	);

	// Update scope holding tag variables in pre_animation
	const scopeGroups = {
		is_holding_iron_sight_firearm: [],
		is_holding_red_dot_scope_variant_1_firearm: [],
		is_holding_red_dot_scope_variant_2_firearm: [],
		is_holding_acog_firearm: [],
		is_holding_sniper_scope_firearm: [],
	};
	for (const g of guns) {
		const varName = SCOPES[g.scope]?.varName;
		if (varName && scopeGroups[varName]) scopeGroups[varName].push('v.firearm_index == ' + (guns.indexOf(g) + 1));
	}
	for (const [varName, tags] of Object.entries(scopeGroups)) {
		const expr = tags.join(' || ') || '0';
		const re = new RegExp(`("v\\.${varName}\\s*=\\s*)[^"]+(")`);
		if (!re.test(text)) throw new Error(`player.entity.json missing v.${varName}`);
		text = text.replace(re, `$1${expr};$2`);
	}

	// Update v.firearm_index and v.locks_slide_open
	const idxExpr = guns.map((g, i) => `${i + 1}*q.equipped_item_any_tag('slot.weapon.mainhand', 'yes:${g.id}')`).join(' + ');
	text = text.replace(/("v\.equipped_firearm_index\s*=\s*)[^"]+(")/, `$1${idxExpr};$2`);
	const slideExpr = guns.flatMap((g, i) => g.locksSlideOpen ? ['v.firearm_index == ' + (i + 1)] : []).join(' || ') || '0';
	for (const [i, g] of guns.entries()) {
		const sight = new RegExp('("controller\\.render\\.' + g.id + '_iron_sight":\\s*")[^"]+');
		text = text.replace(sight, '$1v.firearm_index == ' + (i + 1) + ' && !query.is_spectator');
	}
	text = text.replace(/("v\.locks_slide_open\s*=\s*)[^"]+(")/, `$1${slideExpr};$2`);

	return writeChecked(file, text);
}

// ---------------- 10. RP animation.shoot.json (ensure every gun has a shoot animation, sync its sounds) ----------------
function ensureShootAnimations() {
	const data = parseJson(fs.readFileSync(SHOOT, 'utf8'));
	// The shot at 0, and after a shot with rounds left the bolt or pump sounds at their tick. fp: the 2D twins.
	const soundsOf = (g, withAmmo, fp = false) => {
		const keys = {};
		for (const [time, soundId] of [['0.0', g.shoot.sound], ...(withAmmo ? g.shoot.extraWithAmmoSounds.map(s => [String(+(s.timeout / 20).toFixed(4)), s.soundId]) : [])])
			(keys[time] ??= []).push({ effect: soundEffect(fp ? fpSound(soundId) : soundId) });
		return Object.fromEntries(Object.entries(keys).map(([t, list]) => [t, list.length === 1 ? list[0] : list]));
	};
	const makeDefaultShoot = (g, withEject = true) => ({
		animation_length: 1.5,
		override_previous_animation: true,
		anim_time_update: 'q.is_in_ui || (v.is_paperdoll??0) ? 999999999 : q.anim_time + q.delta_time',
		particle_effects: {
			'0.0': [
				...(withEject ? [{ effect: 'bullet_casing', locator: `${g.id}_shell_eject` }] : []),
				{ effect: 'muzzle_blast', locator: `${g.id}_muzzle` },
				{ effect: 'muzzle_flash', locator: `${g.id}_muzzle`, pre_effect_script: `v.flash_size = ${flagMolang('is_aiming')} ? 0.35 : 1;` },
			],
		},
		bones: {},
	});

	// The shot clips carry no sounds and no particles: they play from the clips right after each, as long as the shot clip
	// (the shot states leave on q.any_animation_finished) and on the same clock. Edit the particles in the _sound clip, _sound_fp and the _flash_fp clips follow it.
	const flashes = (name, timing, particle_effects) => Object.fromEntries(flashClips(name).map((clip, aiming) => ['animation.' + clip, { ...timing, particle_effects: ownFlash(particle_effects ?? {}, aiming, timing.animation_length) }]));
	const sounding = new Map(), particles = new Map();
	for (const [i, g] of guns.entries()) {
		for (const [name] of shootClips(g, i)) {
			const key = 'animation.' + name;
			data.animations[key] ??= makeDefaultShoot(g, !name.endsWith('_out_of_ammo'));
			const [sound, soundFp] = soundClips(name), withAmmo = name.endsWith('_with_ammo');
			const { sound_effects, particle_effects = data.animations['animation.' + sound]?.particle_effects, ...rest } = data.animations[key];
			rest.bones = { ...rest.bones, ...recoilBones(g) }; // the rest of the bones are the moving parts, made by hand
			data.animations[key] = rest;
			particles.set(key, particle_effects);
			const timing = { animation_length: rest.animation_length ?? 1.5, ...(rest.anim_time_update ? { anim_time_update: rest.anim_time_update } : {}) };
			const clip = fp => ({
				...timing,
				sound_effects: soundsOf(g, withAmmo, fp),
				...(particle_effects ? { particle_effects: fp ? withoutFlash(particle_effects) : structuredClone(particle_effects) } : {}),
			});
			sounding.set(key, { ['animation.' + sound]: clip(false), ['animation.' + soundFp]: clip(true), ...flashes(name, timing, particle_effects) });
		}
	}

	// Full auto: the shot clip looping once per round, with its flash and casing in _auto_effects but without its sound (the script plays the spray).
	// Letting go plays _recover: the recoil of the last round dies away from where it is, and the bolt is left to the pose below.
	const settle = ['recoil_pivot', 'firearm', 'scope_reticle_stay', 'scope_panel_stay'], bolts = ['charging_handle', 'ejector'];
	const derive = (g, shot, particle_effects) => {
		const override = shot.override_previous_animation ? { override_previous_animation: true } : {};
		const recover = {};
		for (const [bone, channels] of Object.entries(shot.bones || {})) if (!bolts.includes(bone))
			recover[bone] = Object.fromEntries(Object.entries(channels).map(([c, track]) => [c, settle.includes(bone) && track?.['0.02'] !== undefined ? { '0.0': structuredClone(track['0.02']) } : structuredClone(track)]));
		const [auto, recovering, effects, effectsFp] = autoClips(g);
		const round = { loop: true, animation_length: +(60 / autoRpmOf(g)).toFixed(5) }, clock = 'q.is_in_ui || (v.is_paperdoll??0) ? 999999999 : q.anim_time + q.delta_time';
		return {
			['animation.' + auto]: {
				...round,
				...override,
				anim_time_update: clock,
				bones: structuredClone(shot.bones || {}),
			},
			['animation.' + effects]: { ...round, anim_time_update: clock, ...(particle_effects ? { particle_effects: structuredClone(particle_effects) } : {}) },
			['animation.' + effectsFp]: { ...round, anim_time_update: clock, ...(particle_effects ? { particle_effects: withoutFlash(particle_effects) } : {}) },
			...flashes(auto, { ...round, anim_time_update: clock }, particle_effects),
			['animation.' + recovering]: {
				animation_length: 1.5,
				...override,
				anim_time_update: clock,
				bones: recover,
			},
		};
	};
	// Each pair right after the clip it comes from. Pairs of guns that no longer fire full auto go.
	const sources = new Map(autoGuns().map(([g, i]) => ['animation.' + shootClips(g, i)[0][0], g]));
	const animations = {};
	for (const [key, a] of Object.entries(data.animations)) {
		if (/^animation\.[a-z0-9_]+_shoot_(?:auto|recover|auto_effects(?:_fp)?|auto_flash_fp(?:_aim)?)$/.test(key)) continue;
		if (/^animation\.[a-z0-9_]+_shoot(?:_with_ammo|_out_of_ammo)?_(?:sound(?:_fp)?|flash_fp(?:_aim)?)$/.test(key)) continue;
		animations[key] = a;
		if (sounding.has(key)) Object.assign(animations, sounding.get(key));
		if (sources.has(key)) Object.assign(animations, derive(sources.get(key), a, particles.get(key)));
	}
	data.animations = animations;
	return writeChecked(SHOOT, formatJson(data) + '\n');
}

// ---------------- 10b. RP controller.animation.firearm_shoot.json (a looping clip for auto fire, one clip per semi-auto shot) ----------------
function syncShootController() {
	const file = path.join(RP, 'animation_controllers/controller.animation.firearm_shoot.json');
	// Each shot clip with its sounds: 2D for the shooter in first person, 3D for everybody else (and the shooter's own third person view).
	const flashes = (name, when) => flashClips(name).map((clip, aiming) => ({ [clip]: `${when} && ${OWN_VIEW} && ${GUN_IS_UP} && ${aiming ? '' : '!'}v.shot_aimed` }));
	const animations = guns.flatMap((g, i) => shootClips(g, i).flatMap(([name, when]) => {
		const [sound, soundFp] = soundClips(name);
		return [{ [name]: when }, { [sound]: `${when} && ${OUTSIDE_VIEW}` }, { [soundFp]: `${when} && ${OWN_VIEW}` }, ...flashes(name, when)];
	}));
	const looping = autoGuns().flatMap(([g, i]) => [{ [autoClips(g)[0]]: `v.shot_gun == ${i + 1}` }, { [autoClips(g)[2]]: `v.shot_gun == ${i + 1} && ${OUTSIDE_VIEW}` }, { [autoClips(g)[3]]: `v.shot_gun == ${i + 1} && ${OWN_VIEW}` }, ...flashes(autoClips(g)[0], `v.shot_gun == ${i + 1}`)]);
	const recovering = autoGuns().map(([g, i]) => ({ [autoClips(g)[1]]: `v.shot_gun == ${i + 1}` }));
	// Two shot states take turns, so each shot enters a state anew and its clip starts again at 0. No blend: a blend would mix in the last shot.
	const leave = { idle: '!v.shot_ready || v.firearm_index != v.shot_gun' };
	const auto = { auto_shooting: 'v.equip_live && v.shot_is_auto' }, done = { idle: 'q.any_animation_finished' };
	const shotA = { shot_a: 'v.equip_live && v.shot_semi_fired && v.shot_toggle' }, shotB = { shot_b: 'v.equip_live && v.shot_semi_fired && !v.shot_toggle' };
	const controller = {
		format_version: '1.10.0',
		animation_controllers: {
			'controller.animation.firearm_shoot': {
				initial_state: 'idle',
				states: {
					idle: { transitions: [auto, shotA, shotB] },
					auto_shooting: { animations: looping, transitions: [leave, { auto_recover: '!v.shot_is_auto' }] },
					auto_recover: { animations: recovering, transitions: [leave, auto, shotA, shotB, done] },
					shot_a: { animations, transitions: [leave, auto, { shot_b: '!v.shot_toggle' }, done] },
					shot_b: { animations, transitions: [leave, auto, { shot_a: 'v.shot_toggle' }, done] },
				},
			},
		},
	};
	return writeChecked(file, formatJson(controller) + '\n');
}

// ---------------- 10c. RP sounds/shoot/<id>_(spray_v<n>|end_<k>).ogg (tools/build_shoot_audio.py, only what is missing or stale) ----------------
const runShootAudio = args => runPython('tools/build_shoot_audio.py', args);
function runPython(script, args) {
	const argv = [path.join(ROOT, script), ...args];
	const run = exe => spawnSync(exe, argv, { cwd: ROOT, encoding: 'utf8' });
	let result = run('python');
	if (result.error?.code === 'ENOENT') result = run('python3');
	if (result.error) throw new Error(`Could not run ${script}: ${result.error.message}`);
	return result;
}

// { <id>: { periodMs, endAgesMs } } of every auto gun: the ages the spray can be cut at, one end sound each (see build_shoot_audio.py).
let audioPlan;
function shootAudioPlan() {
	if (audioPlan) return audioPlan;
	const result = runShootAudio(['--plan']);
	if (result.status !== 0) throw new Error(`tools/build_shoot_audio.py --plan failed:\n${result.stderr || result.stdout}`);
	audioPlan = JSON.parse(result.stdout);
	for (const [g] of autoGuns()) if (!audioPlan[g.id]?.endAgesMs?.length) throw new Error(`tools/build_shoot_audio.py --plan has no end sounds for ${g.id}`);
	return audioPlan;
}

function syncShootAudio() {
	const auto = autoGuns().map(([g]) => g.id), ids = chosen.filter(id => auto.includes(id));
	if (chosen.length && !ids.length) return false;
	const result = runShootAudio([...(check ? ['--check'] : []), ...ids]);
	if (check) {
		if (result.status === 0) return false;
		if (result.stderr) console.error(result.stderr.trimEnd());
		outOfSync.push('packs/RP/sounds/shoot/*_(spray_v<n>|end_<k>).ogg');
		return true;
	}
	if (result.status !== 0) throw new Error(`tools/build_shoot_audio.py failed:\n${result.stderr || result.stdout}`);
	const built = !/already up to date/.test(result.stdout);
	if (built) console.log(result.stdout.trimEnd());
	return built;
}

// ---------------- 10d. RP sound_definitions.json (the spray and end sounds of auto fire, one line each) ----------------
// <id>_spray_v<n>.ogg and <id>_end_<k>.ogg come from tools/build_shoot_audio.py with the base pitch baked in, so they play at pitch 1.
// The shooter hears the _fp ones, everybody else one of the pooled 3D sprays and the 3D end sounds. The rest of the file is left as it is.
function syncSoundDefinitions() {
	const file = path.join(RP, 'sounds/sound_definitions.json');
	const old = fs.readFileSync(file, 'utf8');
	const defs = parseJson(old).sound_definitions;
	const plan = shootAudioPlan();
	const lines = autoGuns().flatMap(([g]) => {
		const volume = defs[g.shoot.sound]?.sounds?.[0]?.volume ?? 1.0, range = g.shoot.soundRange;
		// Several files in one definition: Bedrock picks one of them at random each time it plays (the spray variants).
		const def = (files, max_distance, fp) => ({ max_distance, sounds: files.map(file => ({ name: `sounds/shoot/${file}`, volume, pitch: 1.0, ...(fp ? { is3D: false } : {}) })) });
		const ends = plan[g.id].endAgesMs.map((_, k) => `end_${k}`), sprays = plan[g.id].sprays;
		return [
			[`${g.id}_spray_fp`, def(sprays, 16.0, true)],
			...ends.map(end => [`${g.id}_${end}_fp`, def([`${g.id}_${end}`], 16.0, true)]),
			...ends.map(end => [`${g.id}_${end}`, def([`${g.id}_${end}`], range)]),
			...Array.from({ length: SPRAY_POOL_SIZE }, (_, s) => [`${g.id}_spray_${s}`, def(sprays, range)]),
			// One file each, only for SoundsUtil.warmUpSprays: a sound file loads the first time it plays, late (measured 20-45 ms)
			...sprays.map(spray => [spray, def([spray], 16.0, true)]),
		].map(([key, value]) => `"firearm.${key}" : ${JSON.stringify(value)}`);
	});
	// 2D twins of the sounds the shot clips play, for the shooter in first person: the same variants, is3D false.
	const twins = shootSounds().map(id => {
		const base = defs[id];
		if (!base?.sounds?.length) throw new Error(`sound_definitions.json has no ${id} to make ${fpSound(id)} from`);
		const sounds = base.sounds.map(s => ({ ...(typeof s === 'string' ? { name: s } : s), is3D: false }));
		return `${JSON.stringify(fpSound(id))} : ${JSON.stringify({ ...base, sounds })}`;
	});
	lines.push(...twins);
	const twinIds = new Set(shootSounds().map(fpSound));
	// Take out the old lines (the tails of the older layout too) and put the new ones at the end of "sound_definitions".
	const owned = /^\s*"firearm\.[a-z0-9_]+_(?:spray_fp|end_\d+_fp|end_\d+|tail_shot_fp|tail_shot|tail_fp|tail|spray_\d+|spray_v\d+)"\s*:/;
	const isTwin = l => twinIds.has(l.match(/^\s*"([^"]+)"\s*:/)?.[1]);
	const kept = old.split(/\r?\n/).filter(l => !owned.test(l) && !isTwin(l));
	const close = kept.findLastIndex((l, i) => l.trim() === '}' && kept.slice(i + 1).some(r => r.trim() === '}'));
	const before = kept.findLastIndex((l, i) => i < close && l.trim() !== '');
	kept[before] = kept[before].replace(/,?\s*$/, lines.length ? ',' : '');
	kept.splice(close, 0, ...lines.map((l, i) => '      ' + l + (i < lines.length - 1 ? ',' : '')));
	return writeChecked(file, kept.join('\n'));
}

// ---------------- 10e. BP scripts: SprayEndList.js (the ages of the end sounds, for SoundsUtil to pick from) ----------------
function syncSprayEndList() {
	const file = path.join(BP, 'scripts/3Lists/SprayEndList.js');
	const plan = shootAudioPlan();
	const ends = Object.fromEntries(autoGuns().map(([g]) => [g.id, plan[g.id].endAgesMs]));
	const warm = autoGuns().flatMap(([g]) => [...plan[g.id].sprays.map(spray => `firearm.${spray}`), ...plan[g.id].endAgesMs.map((_, k) => `firearm.${g.id}_end_${k}_fp`)]);
	const text = `// Written by tools/build_guns.mjs from tools/build_shoot_audio.py --plan. Don't edit it by hand.
// For each auto gun (item id without namespace): the ages in ms of the latest shot that the end sounds
// firearm.<gun>_end_<k> (and _end_<k>_fp) start at. The spray is cut on a tick, so the age is always one of these
// or close to one. Age 0 starts with a shot's crack.
const SprayEndAgesMs = ${JSON.stringify(ends, null, 4)};

// Every spray and end sound file, played once at no volume when a player joins: Minecraft loads a sound file the first
// time it plays and starts it late, which left a silent gap between the spray and its end sound.
const SprayWarmUpSoundIds = ${JSON.stringify(warm, null, 4)};

export { SprayEndAgesMs, SprayWarmUpSoundIds };
`;
	return writeChecked(file, text, false);
}

// ---------------- 11. Test manifest (tests/gametest_bp/scripts/generated_guns.js) ----------------
function syncTestManifest() {
	const file = path.join(ROOT, 'tests/gametest_bp/scripts/generated_guns.js');
	const gunMags = Object.fromEntries(guns.map(g => [g.itemTypeId, g.magazine.defaultMagazineTypeId]));
	const gunUpRun = Object.fromEntries(guns.map(g => [g.itemTypeId, g.usesGunUpRun]));
	// How fast the swap has to play to fit the reload time: yes:reload_normal_animation_multiplier
	const swapSpeed = Object.fromEntries(guns.map(g => [g.itemTypeId, +(reloadClips(openStage(g.id)).swap.length * 20 / g.reload.swap.ticks).toFixed(4)]));
	const text = `// Generated by tools/build_guns.mjs from packs/data/guns/*.json. Do not edit by hand.
export const GUNS = ${JSON.stringify(gunMags, null, 4)};

export const GUN_UP_RUN = ${JSON.stringify(gunUpRun, null, 4)};

export const SWAP_SPEED = ${JSON.stringify(swapSpeed, null, 4)};

// The bits of yes:flags, from packs/BP/scripts/1Enums/PlayerFlagEnums.js
export const PLAYER_FLAGS = ${JSON.stringify(PLAYER_FLAGS, null, 4)};
`;
	return writeChecked(file, text, false);
}

// ---------------- 12. The bits of yes:flags in the resource pack, and its range ----------------
function syncPlayerFlags() {
	const FLAG = /math\.mod\(math\.floor\(q\.property\('yes:flags'\) \/ \d+\), 2\)/g;
	const edit = (file, change) => writeChecked(file, change(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')), false);
	const clientNames = { has_offhand_magazine: 'is_holding_offhand_magazine' }; // all others have the same name in the resource pack
	const entity = edit(path.join(RP, 'entity/player.entity.json'), text => {
		for (const flag of PLAYER_FLAGS) {
			const lines = text.match(new RegExp(`^\\s*"v\\.${clientNames[flag] ?? flag}\\s*=.*'yes:flags'.*$`, 'gm')) ?? [];
			if (lines.length !== 1) throw new Error(`player.entity.json: expected 1 line that reads the flag ${flag} from yes:flags, found ${lines.length}`);
			text = text.replace(lines[0], () => lines[0].replace(FLAG, () => flagMolang(flag)));
		}
		return text;
	});
	const shoot = edit(SHOOT, text => text.replace(new RegExp(`(v\\.flash_size = )${FLAG.source}`, 'g'), (_, start) => start + flagMolang('is_aiming')));
	const range = edit(path.join(BP, 'entities/player.json'), text => text.replace(/("yes:flags":\s*\{[^}]*?"range":\s*\[0, )\d+/, (_, start) => start + (2 ** PLAYER_FLAGS.length - 1)));
	return entity || shoot || range;
}

// ---------------- 11a. The way the gun moves on the screen in each animation, for the crosshair ----------------
function syncCrosshairPaths() {
	const paths = gunPaths(guns);
	const text = `// Generated by tools/build_guns.mjs from the first-person animations. Do not edit by hand.
// How the guns move on the screen while walking and sprinting. The crosshair and the bullets move the same way.
// Each list belongs to [cos, sin, cos of 2x, sin of 2x] of v.stride_angle. +x is right, +y is up, the furthest point is 1 away from the middle.
const GunPaths = ${JSON.stringify(paths, null, 4).replace(/\[\s+([^\]]*?)\s+\]/g, (_, list) => `[${list.replace(/\s+/g, ' ')}]`)};

export { GunPaths };
`;
	const script = writeChecked(path.join(BP, 'scripts/Crosshair/GunPaths.js'), text, false);
	const file = path.join(RP, 'entity/crosshair_entity.json');
	let entity = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
	const names = { hold: 'hold', hipfire: 'hipfire', run: 'run', runHigh: 'run_high' }, waves = ['cos', 'sin', 'cos2', 'sin2'];
	for (const axis of ['x', 'y']) {
		const parts = Object.entries(names).map(([clip, name]) => `v.${name}_swing*(${paths[clip][axis].map((n, i) => `${n}*v.sway_${waves[i]}`).join(' + ').replace(/\+ -/g, '- ')})`);
		const line = new RegExp(`"v\\.path_${axis} = (?!0\\.0;)[^"]*"`, 'g');
		if (entity.match(line)?.length !== 1) throw new Error(`crosshair_entity.json: expected 1 line in pre_animation that sets v.path_${axis}`);
		entity = entity.replace(line, () => `"v.path_${axis} = ${parts.join(' + ')};"`);
	}
	return writeChecked(file, entity, false) || script;
}

// ---------------- 12a. The second magazine, for reloads that show two at once: a copy of the bone "magazine" and what hangs on it ----------------
function syncSpareMagazines() {
	let count = 0;
	// A bone from its opening bracket to its closing one, as it is written in the file.
	const find = (text, name) => {
		const at = text.search(new RegExp(`"name":\\s*"${name}"\\s*[,}]`)), from = text.lastIndexOf('{', at);
		for (let i = from, depth = 0; i < text.length; i++) {
			if (text[i] === '{') depth++;
			else if (text[i] === '}' && --depth === 0) return { from, to: i + 1 };
		}
	};
	const bonesOf = text => parseJson(text)['minecraft:geometry'][0].bones;
	for (const g of guns) {
		const file = geometryFile(g.id), old = fs.readFileSync(file, 'utf8');
		let text = old;
		for (const { name } of bonesOf(text)) if (name.endsWith('_spare')) {
			const { from, to } = find(text, name);
			text = text.slice(0, from).replace(/,\s*$/, '') + text.slice(to);
		}
		// Blockbench exports different pivots and bind rotations (including a 180° yaw).
		// Animate a common, unrotated parent. Keep the authored mesh and its children intact.
		const source = bonesOf(text), root = source.find(b => b.name === 'magazine');
		if (root?.parent !== 'leftArm_and_magazine') throw new Error(g.id + ': expected magazine under leftArm_and_magazine');
		if (!source.some(b => b.name === 'magazine_mesh')) {
			const { from } = find(text, 'magazine'), indent = text.slice(0, from).match(/\r?\n[ \t]*$/)?.[0] ?? '';
			const wrapper = { name: 'magazine', parent: root.parent, pivot: [-6, 17, -4] };
			text = text.replace(/("parent":\s*)"magazine"/g, '$1"magazine_mesh"');
			const at = find(text, 'magazine');
			const mesh = text.slice(at.from, at.to).replace(/("name":\s*)"magazine"/, '$1"magazine_mesh"')
				.replace(/("parent":\s*)"leftArm_and_magazine"/, '$1"magazine"');
			text = text.slice(0, at.from) + JSON.stringify(wrapper) + ',' + indent + mesh + text.slice(at.to);
		}
		if (NEEDS_SPARE.includes(settingsOf(g.id).reload)) {
			const bones = bonesOf(text), names = ['magazine'];
			for (const name of names) names.push(...bones.filter(b => b.parent === name).map(b => b.name));
			const { from, to } = find(text, 'magazine'), indent = text.slice(0, from).match(/\r?\n[ \t]*$/)?.[0] ?? '';
			const copies = names.map(name => {
				const at = find(text, name), copy = text.slice(at.from, at.to).replace(/("name":\s*"[^"]+)"/, '$1_spare"');
				return indent + (name === 'magazine' ? copy : copy.replace(/("parent":\s*"[^"]+)"/, '$1_spare"'));
			});
			text = text.slice(0, to) + ',' + copies.join(',') + text.slice(to);
		}
		if (writeChecked(file, text)) count++;
	}
	return count;
}

// ---------------- 12. Anchor animations ----------------
function syncAnchorAnimations() {
	const names = {}, flavors = {}, reloads = {};
	const shared = JSON.parse(fs.readFileSync(path.join(RP, 'animations/firearm/animation.firearm_flavors.json'), 'utf8')).animations;
	let failed = false, animChanges = 0;
	for (const g of guns) {
		try {
			const stages = ['first', 'third'].map(p => openStage(g.id, p));
			const extras = extraClips(stages[0]), { sounds } = stages[0].settings;
			for (const f of SHARED_FLAVORS) extras[f] = { length: shared['animation.firearm_' + f + '_first_person'].animation_length, sounds: [] };
			flavors[g.id] = Object.fromEntries(FLAVORS.map(f => [f, {
				ticks: Math.round(extras[f].length * 20),
				sounds: extras[f].sounds.map(({ t, sound }) => {
					if (!sounds[sound]) throw new Error(`missing flavor sound "${sound}" in settings/gun definition`);
					return [Math.round(t * 20), sounds[sound]];
				}),
			}]));
			names[g.id] = Object.keys(clipsOf(stages[0], true));
			const lines = reloadClips(stages[0]), ticks = t => Math.round(t * 20);
			if (stages[0].settings.reloadAnimation !== 'normal') reloads[g.id] = { name: stages[0].settings.reloadAnimation, ticks: ticks(lines.swap.length), sounds: lines.swap.cues.map(ticks) };
			if (chosen.length && !chosen.includes(g.id)) continue;
			const animations = {};
			for (const stage of stages) {
				for (const [clip, a] of Object.entries(clipsOf(stage))) animations[shortName(g.id, clip, stage.person)] = a;
			}
			let changed = saveGun(g.id, animations, { check });
			if (changed && check) outOfSync.push(`packs/RP/animations/firearm/generated.${g.id}.json`);
			const shoot = shootArms(...stages);
			if (shoot) {
				const sc = patchShoot(shoot.name, shoot.bones, { check });
				if (sc && check) outOfSync.push('packs/RP/animations/firearm/animation.shoot.json');
				changed = sc || changed;
			}
			if (changed) animChanges++;
			if (!check) console.log(`  anim ${g.id}: ${changed ? 'written' : 'no change'}`);
		} catch (e) {
			failed = true;
			console.error(`  anim ${g.id}: ${e.message}`);
		}
	}
	if (failed) {
		console.error('Aborted hookup due to anchor animation errors above.');
		process.exit(1);
	}
	if (saveFlavors(flavors, { check }) && check) outOfSync.push('packs/BP/scripts/3Lists/FlavorList.js');
	if (saveReloads(reloads, { check }) && check) outOfSync.push('packs/BP/scripts/3Lists/ReloadAnimationList.js');
	if (hookUp(names, { check }) && check) outOfSync.push('packs/RP/entity/player.entity.json or animation controllers');
	return animChanges;
}

// ---------------- 13. Dropped guns (the display transform "ground" of their block models) ----------------
function syncDroppedSize() {
	let count = 0;
	for (const g of guns) {
		const { scale, bottom } = droppedScale(g.id), json = groundModel(g.id);
		for (const file of [json, json.replace(/\.json$/, '.bbmodel')]) {
			if (!fs.existsSync(file)) continue;
			const old = fs.readFileSync(file, 'utf8');
			const text = old.replace(/("ground":\s*\{[^{}]*?"translation":\s*\[[^,\]]+,\s*)([-\d.]+)([^\]]*\],\s*"scale":\s*\[)([-\d.]+)(,\s*)[-\d.]+(,\s*)[-\d.]+/, (all, a, y, b, was, c, d) => {
				if (+was === scale) return all;
				// It grows around the middle of the block, 8 pixels up, and has to keep its height above the ground.
				return a + +(+y + (8 - bottom) * (scale - was)).toFixed(2) + b + scale + c + scale + d + scale;
			});
			if (!new RegExp(`"ground":\\s*\\{[^{}]*"scale":\\s*\\[${scale},`).test(text)) throw new Error(`${path.relative(ROOT, file)}: no display transform "ground" with translation and scale`);
			if (writeChecked(file, text)) count++;
		}
	}
	return count;
}

// ---------------- 14. The pictures of the guns: icon, outline beside the ammo count, and what shows the 3D model where the icon would be ----------------
function syncItemTextures() {
	const file = path.join(RP, 'textures/item_texture.json');
	const data = parseJson(fs.readFileSync(file, 'utf8'));
	for (const g of guns) data.texture_data[`firearm_${g.id}`] = { textures: g.textures.ui };
	return writeChecked(file, JSON.stringify(data, null, 4) + '\n');
}

function syncOutlines() {
	let count = 0;
	for (const g of guns) {
		const file = path.join(RP, `textures/ui/sa_gun_${g.id}.png`);
		if (!savePicture(file, outline(g.id), { check })) continue;
		if (check) outOfSync.push(path.relative(ROOT, file));
		count++;
	}
	return count;
}

// The layout of the display beside the hotbar has one element for each gun.
function syncAmmoHud() {
	const result = runPython('tools/build_ammo_hud.py', check ? ['--check'] : []);
	if (result.status !== 0 && !check) throw new Error(`tools/build_ammo_hud.py failed:\n${result.stderr || result.stdout}`);
	if (result.status !== 0) outOfSync.push(`the ammo display (tools/build_ammo_hud.py): ${(result.stdout || result.stderr).trim().replace(/\s*\n\s*/g, ', ')}`);
	return result.stdout.includes('updated');
}

// A dropped gun is an entity (packs/BP/scripts/DroppedFirearms.js) that turns and floats like any item, as big and as high as the block model used to.
// Its number in yes:gun is its place in packs/data/guns/_order.json, from 0.
function syncDroppedFirearms() {
	let count = 0;
	const sizes = guns.map(g => droppedScale(g.id));
	const pivots = guns.map(g => readGround(g.id).bones.find(b => b.name === 'weapon_root').pivot);
	const GROUND = 1, WAVE = 1.6;	// in pixels of the world: the lowest it floats above the ground, and half of how far up and down it goes
	const sum = values => perGun(values.map(v => +v.toFixed(4)));
	const entity = {
		format_version: '1.10.0',
		'minecraft:client_entity': {
			description: {
				identifier: 'yes:dropped_firearm',
				materials: { default: 'entity_alphatest' },
				textures: Object.fromEntries(guns.map(g => [g.id, g.textures.ground])),
				geometry: Object.fromEntries(guns.map(g => [g.id, `geometry.weeweejuice.${g.id}_ground`])),
				animations: { float: 'animation.dropped_firearm.float' },
				scripts: {
					initialize: ['v.start = math.random(0, 360);', 'v.firearm_size = 1;'],
					pre_animation: [
						`v.firearm_index = q.property('yes:gun') + 1;`,
						`v.firearm_size = ${sum(sizes.map(s => s.scale))};`,
						`v.pivot_x = ${sum(pivots.map(p => p[0]))};`,
						`v.pivot_z = ${sum(pivots.map(p => p[2]))};`,
						'v.turn = v.start + q.life_time * 57.3;',
						`v.height = (${GROUND} + ${WAVE} * (1 + math.sin(v.start + q.life_time * 114.6))) / v.firearm_size - (${sum(sizes.map(s => s.bottom))});`,
					],
					scale: 'v.firearm_size',
					animate: ['float'],
				},
				render_controllers: ['controller.render.dropped_firearm'],
			},
		},
	};
	if (writeChecked(path.join(RP, 'entity/dropped_firearm.json'), JSON.stringify(entity, null, '\t') + '\n')) count++;
	const pick = (kind, name) => ({ [`Array.${name}`]: guns.map(g => `${kind}.${g.id}`) });
	const controllers = {
		format_version: '1.8.0',
		render_controllers: {
			'controller.render.dropped_firearm': {
				arrays: { textures: pick('Texture', 'textures'), geometries: pick('Geometry', 'geometries') },
				geometry: "Array.geometries[q.property('yes:gun')]",
				textures: ["Array.textures[q.property('yes:gun')]"],
				materials: [{ '*': 'Material.default' }],
			},
		},
	};
	if (writeChecked(path.join(RP, 'render_controllers/firearms/controller.render.dropped_firearm.json'), JSON.stringify(controllers, null, '\t') + '\n')) count++;
	// The player's own model draws the held gun, so here is nothing to draw, but without an attachable the game would put the icon in the hand.
	// An armor stand or a mob gets the dropped model, laid into the hand of a straight arm.
	for (const g of guns) {
		const attachable = {
			format_version: '1.10.0',
			'minecraft:attachable': {
				description: {
					identifier: g.itemTypeId,
					materials: { default: 'entity_alphatest', enchanted: 'entity_alphatest_glint' },
					textures: { default: g.textures.ground, enchanted: 'textures/misc/enchanted_item_glint' },
					geometry: { default: `geometry.weeweejuice.${g.id}_ground` },
					animations: { hold: 'animation.dropped_firearm.in_hand' },
					scripts: { pre_animation: [`v.firearm_size = ${droppedScale(g.id).scale};`], animate: ['hold'] },
					render_controllers: [{ 'controller.render.item_default': "q.owner_identifier != 'minecraft:player'" }],
				},
			},
		};
		if (writeChecked(path.join(RP, `attachables/firearms/${g.id}.json`), JSON.stringify(attachable, null, '\t') + '\n')) count++;
	}
	return count;
}
const readGround = gun => parseJson(fs.readFileSync(groundModel(gun), 'utf8'))['minecraft:geometry'][0];

// ---------------- Run pipeline ----------------
const itemBlockCount = syncItemsAndBlocks();
const catalogChanged = syncItemCatalog();
const enumsChanged = syncFirearmEnums();
const animListChanged = syncAnimationList();
const firearmsListChanged = syncFirearmsList();
const craftingChanged = syncCraftingList();
const renderChanged = syncFirearmRenderControllers();
const terrainChanged = syncTerrainTextures();
const entityChanged = syncPlayerEntity();
const shootChanged = ensureShootAnimations();
const shootControllerChanged = syncShootController();
const soundsChanged = syncSoundDefinitions();
const sprayEndsChanged = syncSprayEndList();
const audioChanged = syncShootAudio();
const flagsChanged = syncPlayerFlags();
const testChanged = syncTestManifest();
const crosshairChanged = syncCrosshairPaths();
const droppedChanged = syncDroppedSize();
const iconsChanged = syncItemTextures();
const outlinesChanged = syncOutlines();
const hudChanged = syncAmmoHud();
const droppedFirearmsChanged = syncDroppedFirearms();
const spareChanged = syncSpareMagazines();
const animChanged = noAnim ? 0 : syncAnchorAnimations();

if (check) {
	if (outOfSync.length) {
		console.error(`FAIL: ${outOfSync.length} file(s) out of sync with packs/data/guns/*.json:`);
		for (const f of [...new Set(outOfSync)]) console.error(`  - ${f}`);
		console.error('Run: node tools/build_guns.mjs');
		process.exit(1);
	}
	console.log(`ok   ${guns.length} gun definitions and all generated BP/RP files are in sync`);
} else {
	const summary = [
		itemBlockCount && `${itemBlockCount} item/block files`,
		catalogChanged && 'crafting_item_catalog.json',
		enumsChanged && 'FirearmEnums.js',
		animListChanged && 'AnimationList.js',
		firearmsListChanged && 'FirearmsList.js',
		craftingChanged && 'CraftingList.js',
		renderChanged && 'controller.render.firearms.json',
		terrainChanged && 'terrain_texture.json',
		entityChanged && 'player.entity.json',
		shootChanged && 'animation.shoot.json',
		shootControllerChanged && 'controller.animation.firearm_shoot.json',
		soundsChanged && 'sound_definitions.json',
		sprayEndsChanged && 'SprayEndList.js',
		audioChanged && 'spray/end audio',
		flagsChanged && 'bits of yes:flags',
		testChanged && 'generated_guns.js',
		droppedChanged && `${droppedChanged} models of dropped guns`,
		iconsChanged && 'item_texture.json',
		outlinesChanged && `${outlinesChanged} outlines`,
		hudChanged && 'hud_screen.json',
		droppedFirearmsChanged && `${droppedFirearmsChanged} files of dropped guns`,
		spareChanged && `spare magazine in ${spareChanged} models`,
		animChanged && `${animChanged} gun animation pack(s)`,
	].filter(Boolean);
	console.log(summary.length ? `Built ${guns.length} guns — updated: ${summary.join(', ')}` : `Built ${guns.length} guns — everything already up to date`);
}
