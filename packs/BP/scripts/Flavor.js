import { Player, system, world } from '@minecraft/server';
import { Global } from './Global.js';
import { FirearmUtil, ItemUtil, SoundsUtil } from './Utilities.js';
import { MagazineTypes } from './1Enums/MagazineEnums.js';
import { FidgetNames, FlavorList, FlavorNames } from './3Lists/FlavorList.js';

/**
 * Animations that are only for show: inspecting the gun, checking an empty one, and small movements while standing still.
 * They never hold the player up. Shooting, aiming, reloading, sprinting or switching the item ends them at once.
 * Only the reactions to an empty gun go on while aiming: a flinch plays on top of the aim, and the look into the chamber takes the gun out of it until it is over
 * or the player aims again.
 * The client leaves them by itself in that case (controller.animation.firearms), here only the sounds have to stop.
 *
 * Their lengths and sounds are in 3Lists/FlavorList.js, which tools/anchor_animations writes.
 * Drawing the gun, running with the gun up, jumping and landing need no script.
 */
const flavorProperty = "yes:flavor";
const flinchAgain = FlavorNames.length + 1; //the same flinch from its start: the client only notices a value that changes
const pause = 6;               //ticks between two of them, so that the client notices that a new one starts
const idleCheckInterval = 10;  //ticks between two looks at whether a player stands still
const idleTime = [110, 300];   //ticks of standing still before the next small movement
const idleInspectAfter = 3;    //this many small movements at least before a whole inspect
const idleInspectChance = 0.4;
const flinches = 2;              //so many times the player only flinches when an empty gun doesn't fire. After that they look into the chamber
const whileAiming = ["flinch", "check"];
const soundRange = 12;
const soundVolume = 0.7;

/** @type {Map<string, { name: string, end: number, slot: number, soundIds: number[], done: boolean, next?: string, value: number, canAim: boolean }>} - canAim: aiming ends it, because the player let go of it before */
const playing = new Map();
/** @type {Map<string, { slot: number, typeId: string | undefined, count: number }>} - flinches since the gun had ammunition */
const flinched = new Map();
/** @type {Map<string, { x: number, y: number, z: number, slot: number, next: number, count: number, last?: string }>} */
const idle = new Map();

/**
 * @param {Player} player
 * @param {string} [name] - what is about to play or plays, one of FlavorNames
 * @returns {boolean} - true if the player does something more important than looking at the gun
 */
function isBusy(player, name = "") {
    const animation = Global.PlayerDynamicProperties.animation;
    return Boolean(player.isSprinting ||
        player.getDynamicProperty(animation.is_reloading) ||
        player.getDynamicProperty(Global.PlayerDynamicProperties.script.isEquipping) ||
        player.getDynamicProperty(animation.is_shooting) ||
        (player.getDynamicProperty(animation.is_aiming) && !whileAiming.includes(name)));
}

/**
 * @param {Player} player
 * @returns {boolean} - true while the player looks into an empty gun, until they aim again
 */
function keepsFromAiming(player) {
    const flavor = playing.get(player.id);
    return flavor !== undefined && flavor.name === "check" && !flavor.done && !aimsAgain(player, flavor);
}

/**
 * @param {Player} player
 * @param {{ name: string, canAim: boolean }} flavor
 * @returns {boolean} - true if the player started to aim after the look into the chamber had begun
 */
function aimsAgain(player, flavor) {
    if(!player.isSneaking) { flavor.canAim = true; }
    return flavor.name === "check" && flavor.canAim && player.isSneaking;
}

/**
 * @param {Player} player
 * @param {string} name - one of FlavorNames
 * @param {number} [value] - of the property, if it isn't the usual one of this name
 * @returns {boolean} - true if it was started
 */
function playFlavor(player, name, value = FlavorNames.indexOf(name) + 1) {
    if(playing.has(player.id) || isBusy(player, name) || !FirearmUtil.isHoldingFirearm(player)) { return false; }
    const flavor = FlavorList[ItemUtil.getSelectedItemTypeId(player) ?? ""]?.[name];
    if(flavor === undefined) { return false; }
    player.setProperty(flavorProperty, value);
    const last = name === "flinch" ? flinched.get(player.id) : undefined;
    if(last !== undefined) { last.count++; }
    const soundIds = flavor.sounds.map(([tick, soundId]) => system.runTimeout(() => {
        if(player.isValid) {
            const [minPitch, maxPitch] = soundId === "firearm.magazine_tap" ? [0.7, 1.1] : [0.95, 1.05];
            SoundsUtil.playSound(player, soundId, player.getHeadLocation(), soundRange, soundVolume, minPitch, maxPitch);
        }
    }, tick));
    playing.set(player.id, { name: name, end: system.currentTick + flavor.ticks, slot: player.selectedSlotIndex, soundIds: soundIds, done: false, value: value, canAim: !player.isSneaking });
    return true;
}

/**
 * Shows the whole gun.
 * @param {Player} player
 */
function inspect(player) {
    const current = playing.get(player.id);
    if(current !== undefined && current.name !== "inspect") { current.next = "inspect"; return true; } //takes over from a small movement
    const played = playFlavor(player, "inspect");
    if(played) { idle.delete(player.id); }
    return played;
}

/**
 * Call this after the trigger was pulled and the gun had a chance to reload.
 * @param {Player} player
 */
function tryCheckEmpty(player) {
    if(!FirearmUtil.isHoldingFirearm(player) || (FirearmUtil.getAmmoCountFromOffhand(player) ?? 0) > 0) { return; }
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading)) { return; }
    SoundsUtil.playSound(player, "firearm.dry_fire", player.getHeadLocation(), soundRange, soundVolume, 0.95, 1.05);
    reactToEmpty(player);
}

/**
 * The first times the player flinches, then looks into the chamber and works the bolt. Every pull shows at once, also during the flinch before it.
 * @param {Player} player
 */
function reactToEmpty(player) {
    if(isBusy(player, "flinch")) { return; }
    const last = isSameGun(player) ? flinched.get(player.id) : undefined;
    const state = last ?? { slot: player.selectedSlotIndex, typeId: ItemUtil.getSelectedItemTypeId(player), count: 0 };
    flinched.set(player.id, state);
    const name = state.count < flinches ? "flinch" : "check";
    const current = playing.get(player.id);
    if(current === undefined || name === "flinch" || current.name === "flinch") {
        current?.soundIds.forEach(id => system.clearRun(id));
        playing.delete(player.id);
        playFlavor(player, name, name === "flinch" && current?.value === FlavorNames.indexOf(name) + 1 ? flinchAgain : undefined);
    }
    else if(current.name !== "check" || current.done) { current.next = name; } //both are in the same state of the client, which has to leave it in between
}

/**
 * @param {Player} player
 * @returns {boolean} - true if it is still the gun that the player flinched with
 */
function isSameGun(player) {
    const last = flinched.get(player.id);
    return last !== undefined && last.slot === player.selectedSlotIndex && last.typeId === ItemUtil.getSelectedItemTypeId(player);
}

/**
 * @param {Player} player
 * @returns {boolean}
 */
function isMagazineFull(player) {
    const ammoCount = FirearmUtil.getAmmoCountFromOffhand(player);
    if(!ammoCount) { return false; }
    const magazine = FirearmUtil.getMagazineObjectFromItemStackBoth(ItemUtil.getPlayerOffhandContainerSlot(player)?.getItem());
    if(magazine?.magazineType === MagazineTypes.StackBased) {
        return ammoCount === FirearmUtil.getFirearmObjectFromItemStack(ItemUtil.getSelectedItemStack(player))?.magazineAttribute.maxMagazineItemStackAmount;
    }
    return ammoCount === magazine?.maxAmmo;
}

export { inspect, isMagazineFull, keepsFromAiming, tryCheckEmpty };


//Ends what is being played. Only looks at players who play something.
system.runInterval(() => {
    for(const [playerId, flavor] of playing) {
        if(flavor.done) {
            if(system.currentTick < flavor.end) { continue; }
            playing.delete(playerId);
            const player = flavor.next === undefined ? undefined : world.getEntity(playerId);
            if(player instanceof Player && player.selectedSlotIndex === flavor.slot) { playFlavor(player, flavor.next); }
            continue;
        }
        const player = world.getEntity(playerId);
        if(!(player instanceof Player)) { playing.delete(playerId); continue; }
        const interrupted = isBusy(player, flavor.name) || aimsAgain(player, flavor) || player.selectedSlotIndex !== flavor.slot || !FirearmUtil.isHoldingFirearm(player);
        if(interrupted) { flavor.next = undefined; }
        if(!interrupted && flavor.next === undefined && system.currentTick < flavor.end) { continue; }
        if(interrupted || flavor.next !== undefined) { flavor.soundIds.forEach(id => system.clearRun(id)); }
        player.setProperty(flavorProperty, 0);
        flavor.done = true;
        flavor.end = system.currentTick + pause;
    }
});

//Small movements of players who stand still.
system.runInterval(() => {
    for(const player of world.getAllPlayers()) {
        if(flinched.has(player.id) && (!isSameGun(player) || (FirearmUtil.getAmmoCountFromOffhand(player) ?? 0) > 0)) { flinched.delete(player.id); }
        if(!FirearmUtil.isHoldingFirearm(player) || isBusy(player)) { idle.delete(player.id); continue; }
        const { x, y, z } = player.location, slot = player.selectedSlotIndex;
        const state = idle.get(player.id);
        if(state === undefined || state.slot !== slot || state.x !== x || state.y !== y || state.z !== z) {
            idle.set(player.id, { x, y, z, slot, next: system.currentTick + getIdleTime(), count: 0 });
            continue;
        }
        if(system.currentTick < state.next) { continue; }
        if(playing.has(player.id)) { continue; }
        const hasMagazine = (FirearmUtil.getAmmoCountFromOffhand(player) ?? 0) > 0;
        const isInspect = hasMagazine && state.count >= idleInspectAfter && Math.random() < idleInspectChance;
        const names = FidgetNames.filter(name => name !== state.last && (hasMagazine || name !== "fidget_tap")); //never the same one twice in a row
        const name = isInspect ? "inspect" : names[Math.floor(Math.random() * names.length)];
        if(!playFlavor(player, name)) { continue; }
        state.count = isInspect ? 0 : state.count + 1;
        state.last = name;
        state.next = system.currentTick + getIdleTime();
    }
}, idleCheckInterval);

function getIdleTime() { return idleTime[0] + Math.floor(Math.random() * (idleTime[1] - idleTime[0])); }

world.afterEvents.playerSpawn.subscribe(eventData => {
    if(!eventData.initialSpawn) { return; }
    playing.delete(eventData.player.id);
    eventData.player.setProperty(flavorProperty, 0);
});
world.afterEvents.playerLeave.subscribe(eventData => {
    playing.delete(eventData.playerId);
    idle.delete(eventData.playerId);
    flinched.delete(eventData.playerId);
});
world.getAllPlayers().forEach(player => player.setProperty(flavorProperty, 0)); //after a reload of the scripts
