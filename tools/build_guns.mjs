// Single-command build tool for Simple Arsenal guns.
// Reads packs/data/guns/*.json + Blockbench anchor models and generates/syncs every BP and RP file.
//
// Usage:
//   node tools/build_guns.mjs              sync all definitions + regenerate all anchor animations
//   node tools/build_guns.mjs --no-anim    sync all BP/RP definitions/scripts/controllers only (fast)
//   node tools/build_guns.mjs ak47 p90     sync all definitions + regenerate animations for these guns
//   node tools/build_guns.mjs --check      verify everything is in sync without writing (exit 1 if not)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, BP, RP, SCOPES, loadGuns } from './guns/load.mjs';
import { openStage } from './anchor_animations/lib/settings.mjs';
import { clipsOf, shootArms } from './anchor_animations/lib/build.mjs';
import { extraClips, FLAVORS } from './anchor_animations/lib/extras.mjs';
import { save, saveGun, hookUp, patchShoot, saveFlavors, shortName, SHOOT } from './anchor_animations/lib/write.mjs';
import { parseJson, formatJson } from './anchor_animations/lib/json.mjs';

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
		let displayName = `${g.name}\n§7[Interact to shoot]\n§7Magazine: §7<§a${g.magazine.displayName}§7>`;
		if (g.ability?.type === 'SwitchFiringMode') {
			const label = g.combat.firingMode === 'Semi' ? 'Semi Auto' : g.combat.firingMode === 'Auto' ? 'Full Auto' : g.combat.firingMode;
			displayName += `\n§7Firing Mode: <§a${label}§7>`;
		} else if (g.ability?.type === 'SwitchScopeZoom') {
			displayName += `\n§7Scope Zoom: <§aLevel ${g.scopeStats.slowness}§7>`;
		}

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
					'minecraft:hand_equipped': true,
					'minecraft:max_stack_size': 1,
					'minecraft:allow_off_hand': false,
					'minecraft:display_name': { value: displayName },
					'minecraft:can_destroy_in_creative': false,
					'minecraft:should_despawn': { value: false },
					'minecraft:use_modifiers': { movement_modifier: 1, use_duration: 9999 },
					'minecraft:cooldown': { category: g.itemTypeId, duration: g.cooldownDuration },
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
		return `    ${g.enumKey}: new ${ctor}({
${abilityBlock}        itemTypeId:             Enums.FirearmTypeIds.${g.enumKey},
        normalName:             ${JSON.stringify(g.name + '\n§7[Interact to shoot]')},
        firingMode:             Enums.FiringModes.${c.firingMode},
        firingRate:             ${c.firingRate},
        usesGunUpRun:           ${g.usesGunUpRun},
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
            maxMagazineAmmoCount:       ${m.maxAmmo},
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

	const text = `// Generated by tools/build_guns.mjs from packs/data/guns/*.json. Do not edit by hand.
import { Global } from '../Global.js';
import * as Def from '../2Definitions/FirearmDefinition.js';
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
		next[`controller.render.${g.id}`] = {
			textures: [`Texture.${g.id}`],
			geometry: `Geometry.${g.id}`,
			materials: [{ '*': 'Material.firearm' }],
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

// ---------------- 9. RP player.entity.json (textures, geometry, scope vars, render_controllers) ----------------
function syncPlayerEntity() {
	const file = path.join(RP, 'entity/player.entity.json');
	let text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

	const replaceBlockEntries = (blockKey, isGunLine, newLines) => {
		const blockStart = text.indexOf(`"${blockKey}"`);
		if (blockStart < 0) throw new Error(`player.entity.json missing "${blockKey}"`);
		const open = text.indexOf(blockKey === 'render_controllers' ? '[' : '{', blockStart);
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
		// Ensure previous non-empty line ends with a comma
		for (let i = insertAt - 1; i >= 0; i--) {
			if (kept[i].trim() !== '') {
				if (!kept[i].trimEnd().endsWith(',')) kept[i] = kept[i].replace(/(\s*)$/, ',$1');
				break;
			}
		}
		const hasTrailing = kept.slice(insertAt).some(l => l.trim() !== '');
		const formatted = newLines.map((l, i) => indent + l + (i < newLines.length - 1 || hasTrailing ? ',' : ''));
		kept.splice(insertAt, 0, ...formatted);
		text = text.slice(0, open + 1) + kept.join('\n') + text.slice(end);
	};

	const nonGunTextures = new Set(['cape', 'normal_hit_marker', 'headshot_hit_marker', 'gold_outline', 'blue_outline', 'iron_sight', 'red_dot_scope', 'acog', 'sniper_scope']);
	replaceBlockEntries(
		'textures',
		l => { const m = l.match(/^\s*"([a-z0-9_]+)"\s*:/); return Boolean(m && !nonGunTextures.has(m[1])); },
		guns.map(g => `"${g.id}": ${JSON.stringify(g.textures.entity)}`)
	);

	const nonGunGeos = new Set(['default', 'arms', 'screen_display', 'cape', 'outline', 'outline_vanilla', 'akm_iron_sight', 'm4a1_iron_sight', 'red_dot_scope', 'acog', 'sniper_scope']);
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
		'controller.render.red_dot_scope', 'controller.render.acog', 'controller.render.sniper_scope',
	]);
	replaceBlockEntries(
		'render_controllers',
		l => { const m = l.match(/^\s*\{\s*"(controller\.render\.[a-z0-9_.]+)"/); return Boolean(m && !nonGunControllers.has(m[1])); },
		guns.map(g => `{ "controller.render.${g.id}": "q.equipped_item_any_tag('slot.weapon.mainhand', 'yes:${g.id}') && !query.is_spectator" }`)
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
		if (varName && scopeGroups[varName]) scopeGroups[varName].push(`'yes:${g.id}'`);
	}
	for (const [varName, tags] of Object.entries(scopeGroups)) {
		const expr = tags.length ? `q.equipped_item_any_tag('slot.weapon.mainhand', ${tags.join(', ')})` : '0';
		const re = new RegExp(`("v\\.${varName}\\s*=\\s*)[^"]+(")`);
		if (!re.test(text)) throw new Error(`player.entity.json missing v.${varName}`);
		text = text.replace(re, `$1${expr};$2`);
	}

	// Update v.firearm_index and v.locks_slide_open
	const idxExpr = guns.map((g, i) => `${i + 1}*q.equipped_item_any_tag('slot.weapon.mainhand', 'yes:${g.id}')`).join(' + ');
	text = text.replace(/("v\.firearm_index\s*=\s*)[^"]+(")/, `$1${idxExpr};$2`);
	const slideLock = guns.filter(g => g.locksSlideOpen).map(g => `'yes:${g.id}'`);
	const slideExpr = slideLock.length ? `q.equipped_item_any_tag('slot.weapon.mainhand', ${slideLock.join(', ')})` : '0';
	text = text.replace(/("v\.locks_slide_open\s*=\s*)[^"]+(")/, `$1${slideExpr};$2`);

	return writeChecked(file, text);
}

// ---------------- 10. RP animation.shoot.json (ensure every gun has a shoot animation) ----------------
function ensureShootAnimations() {
	const data = parseJson(fs.readFileSync(SHOOT, 'utf8'));
	let added = false;
	const makeDefaultShoot = (g, withEject = true) => ({
		animation_length: 1.5,
		override_previous_animation: true,
		anim_time_update: 'q.is_in_ui || (v.is_paperdoll??0) ? 999999999 : q.anim_time + q.delta_time',
		particle_effects: {
			'0.0': [
				...(withEject ? [{ effect: 'bullet_casing', locator: `${g.id}_shell_eject` }] : []),
				{ effect: 'muzzle_blast', locator: `${g.id}_muzzle` },
				{ effect: 'muzzle_flash', locator: `${g.id}_muzzle` },
			],
		},
		bones: {
			recoil_pivot: {
				rotation: {
					'0.0': [0, 0, 0],
					'0.02': ['-v.recoil/70*(math.pow(((q.anim_time-1.5 > 0 ? 0 : q.anim_time-1.5)/-1.5),4))', 0, 0],
				},
				position: {
					'0.0': [0, 0, 0],
					'0.02': [
						0,
						'v.is_first_person ? 0.02*(v.recoil < 40 ? 40 : v.recoil)*(math.pow(((q.anim_time-1.5 > 0 ? 0 : q.anim_time-1.5)/-1.5),8)) : 0',
						'(!v.is_first_person) ? 0.02*(v.recoil < 40 ? 40 : v.recoil)*(math.pow(((q.anim_time-1.5 > 0 ? 0 : q.anim_time-1.5)/-1.5),8)) : 0',
					],
				},
			},
			firearm: {
				position: {
					'0.0': [0, 0, 0],
					'0.02': [0, 0, '0.002*(v.recoil < 40 ? 40 : v.recoil)*(math.pow(((q.anim_time-1.5 > 0 ? 0 : q.anim_time-1.5)/-1.5),8))'],
				},
			},
		},
	});

	for (const g of guns) {
		const needed = g.shoot.splitOutOfAmmo ? [`animation.${g.id}_shoot_with_ammo`, `animation.${g.id}_shoot_out_of_ammo`] : [`animation.${g.id}_shoot`];
		for (const key of needed) {
			if (!data.animations[key]) {
				data.animations[key] = makeDefaultShoot(g, !key.endsWith('_out_of_ammo'));
				added = true;
			}
		}
	}
	if (!added) return false;
	return writeChecked(SHOOT, formatJson(data) + '\n');
}

// ---------------- 11. Test manifest (tests/gametest_bp/scripts/generated_guns.js) ----------------
function syncTestManifest() {
	const file = path.join(ROOT, 'tests/gametest_bp/scripts/generated_guns.js');
	const gunMags = Object.fromEntries(guns.map(g => [g.itemTypeId, g.magazine.defaultMagazineTypeId]));
	const gunUpRun = Object.fromEntries(guns.map(g => [g.itemTypeId, g.usesGunUpRun]));
	const text = `// Generated by tools/build_guns.mjs from packs/data/guns/*.json. Do not edit by hand.
export const GUNS = ${JSON.stringify(gunMags, null, 4)};

export const GUN_UP_RUN = ${JSON.stringify(gunUpRun, null, 4)};
`;
	return writeChecked(file, text, false);
}

// ---------------- 12. Anchor animations ----------------
function syncAnchorAnimations() {
	const names = {}, flavors = {};
	let failed = false, animChanges = 0;
	for (const g of guns) {
		try {
			const stages = ['first', 'third'].map(p => openStage(g.id, p));
			const extras = extraClips(stages[0]), { sounds } = stages[0].settings;
			flavors[g.id] = Object.fromEntries(FLAVORS.map(f => [f, {
				ticks: Math.round(extras[f].length * 20),
				sounds: extras[f].sounds.map(({ t, sound }) => {
					if (!sounds[sound]) throw new Error(`missing flavor sound "${sound}" in settings/gun definition`);
					return [Math.round(t * 20), sounds[sound]];
				}),
			}]));
			names[g.id] = Object.keys(clipsOf(stages[0], true));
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
	if (hookUp(names, { check }) && check) outOfSync.push('packs/RP/entity/player.entity.json or animation controllers');
	return animChanges;
}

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
const testChanged = syncTestManifest();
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
		testChanged && 'generated_guns.js',
		animChanged && `${animChanged} gun animation pack(s)`,
	].filter(Boolean);
	console.log(summary.length ? `Built ${guns.length} guns — updated: ${summary.join(', ')}` : `Built ${guns.length} guns — everything already up to date`);
}
