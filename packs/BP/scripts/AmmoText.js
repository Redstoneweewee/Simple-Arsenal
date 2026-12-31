import { GameMode, Player, world, system } from "@minecraft/server";
import { Global } from './Global.js';
import { Firearm } from './2Definitions/FirearmDefinition.js';
import { ItemUtil, FirearmUtil, FirearmStateUtil } from './Utilities.js';
import { MagazineTypes } from "./1Enums/MagazineEnums.js";
import { FirearmTypeIds } from "./1Enums/FirearmEnums.js";
import { getAttachments } from "./Attachments.js";

/*
 * The ammo display next to the hotbar. It is sent as a title that packs/RP/ui/hud_screen.json (made by tools/build_ammo_hud.py) hides and takes apart by position, so other packs can use the
 * action bar. A title from another pack still shows, and the display keeps its last text meanwhile.
 *
 * "sa:" + count (4 characters, a color letter first) + picture (3) + reload bar (3) + the gun (3) + its attachments (7, one for each slot) + the line below. Spaces fill up a short count.
 * Every part has to start with a letter or a color code: the game turns text that starts with a digit into a number. It counts § as two characters.
 */
const NO_PICTURE = "non";
const HIDDEN = `sa:f   ${NO_PICTURE}${NO_PICTURE}`;
const INFINITE = "\ue230"; // in packs/RP/font/glyph_E2.png
const FIREARM_OUTLINES = new Map(Object.values(FirearmTypeIds).map((id, i) => [id, `g${String(i).padStart(2, "0")}`]));
const SPARE_ROUNDS_REFRESH_TICKS = 10;

/** @type {Map<string, string>} what every player's display shows, per player.id */
const lastText = new Map();
/** @type {Map<string, { typeId: string, firearmId: number, ammoCount: number, maxAmmo: number, line: string, reloadPicture: string }>} */
const lastState = new Map();
/** @type {Map<string, { count: number, itemTypeId: string, tick: number }>} per player.id */
const spareRounds = new Map();

/**
 * Runs every tick for every player who holds a gun.
 * @param {Player} player
 */
function renewAmmoCount(player) {
    const firearm = FirearmUtil.getSelectedFirearm(player);
    if(firearm === undefined) { hideAmmoCount(player); return; }
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading)) { return; }
    const firearmItemStack = ItemUtil.getSelectedItemStack(player);
    if(firearmItemStack === undefined) { return; }

    const firearmId = ItemUtil.getSelectedFirearmId(player);
    if(Number.isNaN(firearmId)) { return; }
    const ammoCount = FirearmUtil.getWorldAmmoUsingId(firearmId);
    if(ammoCount === undefined) { return; }
    const magazineObject = FirearmUtil.getMagazineObjectFromTypeIdBoth(ItemUtil.getOffhandItemTypeId(player));
    if(magazineObject === undefined) {
        const isStackBased = firearm.magazineAttribute.defaultMagazine.magazineType === MagazineTypes.StackBased; // the offhand is empty after the last shell
        showAmmo(player, firearm, 0, isStackBased ? getSpareText(player, firearm) : "§cNo mag", NO_PICTURE, firearmItemStack, firearmId, undefined);
    }
    else if(firearm.magazineAttribute.magazineClass !== magazineObject.magazineClass) {
        showAmmo(player, firearm, 0, "§cWrong mag", NO_PICTURE, firearmItemStack, firearmId, magazineObject);
    }
    else {
        showAmmo(player, firearm, FirearmStateUtil.isMagazineEmpty(firearmItemStack) ? 0 : ammoCount, getSpareText(player, firearm), NO_PICTURE, firearmItemStack, firearmId, magazineObject);
    }
}

/**
 * @param {Player} player
 * @param {Firearm} firearm
 * @param {number} ammoCount before the reload
 * @param {number} progress 0 to 1
 */
function showReload(player, firearm, ammoCount, progress) {
    const step = Math.floor(Math.min(1, Math.max(0, progress)) * 20);
    showAmmo(player, firearm, ammoCount, "§7Reloading", `p${twoDigits(step)}`);
    if(progress >= 1) { spareRounds.delete(player.id); }
}

/**
 * @param {Player} player
 */
function hideAmmoCount(player) {
    if(lastText.has(player.id)) {
        lastState.delete(player.id);
        send(player, HIDDEN);
    }
}

/**
 * @param {Player} player
 * @param {Firearm} firearm
 * @param {number} ammoCount
 * @param {string} line
 * @param {string} [reloadPicture]
 * @param {import("@minecraft/server").ItemStack} [firearmItemStack]
 * @param {number} [firearmId]
 * @param {import("./2Definitions/MagazineDefinition.js").Magazine} [magazineObject]
 */
function showAmmo(player, firearm, ammoCount, line, reloadPicture = NO_PICTURE, firearmItemStack, firearmId, magazineObject) {
    const isStackBased = firearm.magazineAttribute.defaultMagazine.magazineType === MagazineTypes.StackBased;
    const loadedMagazine = magazineObject ?? (firearmItemStack !== undefined ? firearm.magazineAttribute.defaultMagazine : (FirearmUtil.getMagazineObjectFromItemStackBoth(ItemUtil.getOffhandItemStack(player)) ?? firearm.magazineAttribute.defaultMagazine));
    const maxAmmo = isStackBased ? firearm.magazineAttribute.maxMagazineItemStackAmount : loadedMagazine.maxAmmo;
    const id = firearmId ?? ItemUtil.getSelectedFirearmId(player);
    const prev = lastState.get(player.id);
    if(prev !== undefined && prev.typeId === firearm.itemTypeId && prev.firearmId === id && prev.ammoCount === ammoCount && prev.maxAmmo === maxAmmo && prev.line === line && prev.reloadPicture === reloadPicture) {
        return;
    }
    lastState.set(player.id, { typeId: firearm.itemTypeId, firearmId: id, ammoCount, maxAmmo, line, reloadPicture });

    const fullness = Math.min(1, ammoCount / maxAmmo);
    //a magazine for less than ten rounds has a picture of its own with one bullet per round
    const picture = isStackBased ? `s${twoDigits(Math.ceil(fullness * 6))}` : maxAmmo < 10 ? `n${maxAmmo}${Math.min(ammoCount, maxAmmo)}` : `m${twoDigits(Math.ceil(fullness * 10))}`;
    const color = fullness <= 0.2 ? "c" : "f";
    const outline = FIREARM_OUTLINES.get(firearm.itemTypeId) ?? "g00";
    const attachments = getAttachments(firearmItemStack ?? ItemUtil.getSelectedItemStack(player));
    send(player, `sa:${(color + ammoCount).padEnd(4)}${picture}${reloadPicture}${outline}${attachments}${line}`);
}

/**
 * @param {Player} player
 * @param {Firearm} firearm
 * @returns {string}
 */
function getSpareText(player, firearm) {
    if(player.getGameMode() === GameMode.Creative) { return `§7${INFINITE}`; }
    let spare = spareRounds.get(player.id);
    if(spare === undefined || spare.itemTypeId !== firearm.itemTypeId || system.currentTick - spare.tick >= SPARE_ROUNDS_REFRESH_TICKS) {
        spare = { count: FirearmUtil.getSpareRounds(player, firearm), itemTypeId: firearm.itemTypeId, tick: system.currentTick };
        spareRounds.set(player.id, spare);
    }
    return `${spare.count === 0 ? "§c" : "§7"}+${spare.count}`;
}

/**
 * @param {number} value
 * @returns {string}
 */
function twoDigits(value) { return String(value).padStart(2, "0"); }

/**
 * Only when the text changed: every title is a packet, and it would cut off a title of another pack.
 * @param {Player} player
 * @param {string} text
 */
function send(player, text) {
    if(lastText.get(player.id) === text) { return; }
    player.onScreenDisplay.setTitle(text);
    if(text === HIDDEN) { lastText.delete(player.id); }
    else { lastText.set(player.id, text); }
}

world.afterEvents.playerSpawn.subscribe(eventData => { lastText.delete(eventData.player.id); lastState.delete(eventData.player.id); });
world.afterEvents.playerDimensionChange.subscribe(eventData => { lastText.delete(eventData.player.id); lastState.delete(eventData.player.id); });
world.afterEvents.playerLeave.subscribe(eventData => { lastText.delete(eventData.playerId); lastState.delete(eventData.playerId); spareRounds.delete(eventData.playerId); });

export { renewAmmoCount, showReload, hideAmmoCount };
