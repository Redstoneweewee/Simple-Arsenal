import { EntityComponentTypes, EntityInventoryComponent, ItemLockMode, ItemStack, Player, system, world } from '@minecraft/server';
import { FirearmIdUtil, FirearmNameUtil, FirearmStateUtil, FirearmUtil, ItemUtil, SoundsUtil } from "../Utilities.js";
import * as FirearmInit from '../FirearmInitialization.js';
import { Global } from '../Global.js';
import { Vector3 } from '../Math/Vector3.js';
import { hideAmmoCount, renewAmmoCount } from '../AmmoText.js';
import { AnimationLink } from '../AnimationLink.js';
import { convertHeldFirearm } from '../Deprecation.js';
import { AnimationTypes } from '../1Enums/AnimationEnums.js';
import { MagazineTypeIds, MagazineTypes } from '../1Enums/MagazineEnums.js';
import * as ShootDetection from './ShootDetection.js';



/**
 * 
 * @param {Player} player 
 */
function holdingFirearmDetectionPart1(player) {
    if(FirearmUtil.isSwitchingFirearm(player)) {
        tryResetOffhandItem(player, true);
    }
    if(!FirearmUtil.isHoldingFirearm(player)) {
        tryResetOffhandItem(player, false);
        return;
    }

    //console.log("is saving");
    FirearmUtil.tryRenewReloadAnimationMultipliers(player);
    FirearmUtil.tryCopyFirearmAmmoToWorld(player);
    FirearmInit.tryInitializeFirearm(player);
    tryReplaceOffhandItem(player);
}

/**
 * 
 * @param {Player} player 
 */
function holdingFirearmDetectionPart2(player) {
    if(FirearmUtil.isSwitchingFirearm(player)) {
        tryResetCurrentFirearmId(player);
        tryResetCurrentFirearmItemStack(player);
    }
    if(!FirearmUtil.isHoldingFirearm(player)) {
        tryResetCurrentFirearmId(player);
        tryResetCurrentFirearmItemStack(player);
        hideAmmoCount(player);
        return;
    }
    //console.log("is saving");
    tryRenewAmmoCount(player);
    trySaveCurrentFirearmId(player);
    trySaveCurrentFirearmItemStack(player);
    updateEquipCompletion(player);
}

//---------------------- Ran in Main.js ----------------------
export { holdingFirearmDetectionPart1, holdingFirearmDetectionPart2 };
//---------------------- Ran in Main.js ----------------------


/**
 * 
 * @param {Player} player 
 */
function tryRenewAmmoCount(player) {
    if(!player.getDynamicProperty(Global.PlayerDynamicProperties.script.currentFirearmIdSaved)) { return; }
    renewAmmoCount(player);
}

/**
 * 
 * @param {Player} player 
 */
function tryResetCurrentFirearmId(player) {
    if(!player.getDynamicProperty(Global.PlayerDynamicProperties.script.currentFirearmIdSaved)) { return; }
    player.setDynamicProperty(Global.PlayerDynamicProperties.script.currentFirearmIdSaved, false);
    //wait one tick to save for other functions to test for item switch
    system.runTimeout(() => {
        Global.playerCurrentFirearmId.delete(player.id);
    });
}


/**
 * 
 * @param {Player} player 
 */
function trySaveCurrentFirearmId(player) {
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.script.currentFirearmIdSaved)) { return; }
    player.setDynamicProperty(Global.PlayerDynamicProperties.script.currentFirearmIdSaved, true);
    const firearmItemStack = ItemUtil.getSelectedItemStack(player);
    if(firearmItemStack === undefined) { return; }
    const firearmId = FirearmIdUtil.getFirearmId(firearmItemStack);
    //wait one tick to save for other functions to test for item switch
    system.runTimeout(() => {
        Global.playerCurrentFirearmId.set(player.id, firearmId);
    });
}



/**
 * 
 * @param {Player} player 
 */
function tryResetCurrentFirearmItemStack(player) {
    if(!player.getDynamicProperty(Global.PlayerDynamicProperties.script.currentFirearmItemStackSaved)) { return; }
    player.setDynamicProperty(Global.PlayerDynamicProperties.script.currentFirearmItemStackSaved, false);
    Global.playerCurrentFirearmItemStack.delete(player.id);
}


/**
 * 
 * @param {Player} player 
 */
function trySaveCurrentFirearmItemStack(player) {
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.script.currentFirearmItemStackSaved)) { return; }
    player.setDynamicProperty(Global.PlayerDynamicProperties.script.currentFirearmItemStackSaved, true);
    const firearmItemStack = ItemUtil.getSelectedItemStack(player);
    if(firearmItemStack === undefined) { return; }
    Global.playerCurrentFirearmItemStack.set(player.id, firearmItemStack);
    const firearmObject = FirearmUtil.getFirearmObjectFromItemStack(firearmItemStack);
    if(firearmObject === undefined) { return; }
    const firearmContainerSlot = ItemUtil.getSelectedContainerSlot(player);
    if(firearmContainerSlot === null) { return; }
    FirearmUtil.setPlayerFiringModeAndfiringRate(player, firearmObject, firearmContainerSlot);
    //FirearmUtil.printFirearmDynamicProperties(firearmItemStack);
}

/**
 * Cancels any pending auto-reload timer for this player.
 * @param {Player} player
 */
function cancelPendingAutoReload(player) {
    const id = Global.playerAutoReloadTimeoutIds.get(player.id);
    if(id !== undefined) {
        system.clearRun(id);
        Global.playerAutoReloadTimeoutIds.delete(player.id);
    }
}

/**
 * Packs holster and draw durations (seconds) into a single integer entity property (`yes:equip_timing`):
 * `round(holster * 100) * 1000 + round(draw * 100)`.
 * @param {number} holsterSec
 * @param {number} drawSec
 * @returns {number}
 */
function packEquipTiming(holsterSec, drawSec) {
    const h = Math.max(5, Math.min(500, Math.round(holsterSec * 100)));
    const d = Math.max(5, Math.min(500, Math.round(drawSec * 100)));
    return h * 1000 + d;
}

/**
 * Begins the 2-part equip timing (optional put-away of previous gun + pull-out of new gun).
 * Blocks shooting via `script.isEquipping` until pull-out finishes.
 * @param {Player} player
 * @param {import('../2Definitions/FirearmDefinition.js').Firearm} firearmObject
 */
function startEquip(player, firearmObject) {
    const anim = Global.PlayerDynamicProperties.animation;
    const script = Global.PlayerDynamicProperties.script;
    const prev = Global.playerEquipState.get(player.id);
    if(prev?.drawSoundTimeoutId !== undefined) {
        system.clearRun(prev.drawSoundTimeoutId);
    }
    const remainingHolsterTicks = prev && prev.holsterEndTick > system.currentTick
        ? prev.holsterEndTick - system.currentTick
        : 0;
    const drawDuration = firearmObject.drawDuration ?? 0.21;
    const holsterDuration = remainingHolsterTicks > 0
        ? (prev?.holsterDuration ?? 0.14)
        : (firearmObject.holsterDuration ?? 0.14);
    const drawTicks = Math.max(1, Math.round(drawDuration * 20));
    const readyTick = system.currentTick + remainingHolsterTicks + drawTicks;
    // Equip lockout is enforced via script.isEquipping (not startItemCooldown) so holding right-click during swap buffers cleanly.

    player.setDynamicProperty(anim.equip_timing, packEquipTiming(holsterDuration, drawDuration));
    AnimationLink.renewClientAnimationVariable(player, anim.equip_timing);
    player.setDynamicProperty(anim.is_shooting, false);
    AnimationLink.renewClientAnimationVariable(player, anim.is_shooting);
    player.setDynamicProperty(script.isEquipping, true);

    const playDrawSound = () => {
        if(!player.isValid || ItemUtil.getSelectedItemTypeId(player) !== firearmObject.itemTypeId) { return; }
        SoundsUtil.playSound(player, "firearm.draw", player.getHeadLocation(), 12, 0.6, 0.95, 1.05);
        SoundsUtil.warmUpGunSpray(player, firearmObject.itemTypeId.split(":")[1]);
    };
    let drawSoundTimeoutId;
    if(remainingHolsterTicks > 0) {
        drawSoundTimeoutId = system.runTimeout(playDrawSound, remainingHolsterTicks);
    } else {
        playDrawSound();
    }

    Global.playerEquipState.set(player.id, {
        readyTick,
        holsterEndTick: prev?.holsterEndTick ?? 0,
        holsterDuration: firearmObject.holsterDuration ?? 0.14,
        drawDuration,
        drawSoundTimeoutId
    });
}

/**
 * Clears `script.isEquipping` once the pull-out animation has finished.
 * @param {Player} player
 */
function updateEquipCompletion(player) {
    const anim = Global.PlayerDynamicProperties.animation;
    const script = Global.PlayerDynamicProperties.script;
    if(!player.getDynamicProperty(script.isEquipping)) { return; }
    const state = Global.playerEquipState.get(player.id);
    if(state !== undefined && system.currentTick < state.readyTick) { return; }
    player.setDynamicProperty(script.isEquipping, false);
    if(state !== undefined) {
        player.setDynamicProperty(anim.equip_timing, packEquipTiming(state.holsterDuration, state.drawDuration ?? 0.21));
        AnimationLink.renewClientAnimationVariable(player, anim.equip_timing);
    }
}



/**
 * 
 * @param {Player} player 
 * @param {boolean} switchingToGun
 */
function tryResetOffhandItem(player, switchingToGun = false) {
    ShootDetection.stopAutoFireState(player);
    ShootDetection.clearStaleTriggerHold(player);
    SoundsUtil.stopAutoSpray(player, true);
    if(!player.getDynamicProperty(Global.PlayerDynamicProperties.script.loadedOffhandMagazine)) { return; }
    cancelPendingAutoReload(player);
    player.setDynamicProperty(Global.PlayerDynamicProperties.script.loadedOffhandMagazine, false);
    player.setDynamicProperty(Global.PlayerDynamicProperties.script.currentMultipliersSaved, false);
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.is_shooting, false);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.is_shooting);
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.has_offhand_magazine, false);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.has_offhand_magazine);
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.should_open_cock_on_reload, false);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.should_open_cock_on_reload);
    const offhandSlot = ItemUtil.getPlayerOffhandContainerSlot(player);
    
    const firearmItemStack = Global.playerCurrentFirearmItemStack.get(player.id);
    const prevFirearm = FirearmUtil.getFirearmObjectFromItemStack(firearmItemStack);
    const prevState = Global.playerEquipState.get(player.id);
    if(prevState?.drawSoundTimeoutId !== undefined) {
        system.clearRun(prevState.drawSoundTimeoutId);
    }
    const holsterDuration = prevFirearm?.holsterDuration ?? prevState?.holsterDuration ?? 0.14;
    const drawDuration = prevFirearm?.drawDuration ?? prevState?.drawDuration ?? 0.21;
    const holsterTicks = Math.max(1, Math.round(holsterDuration * 20));
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.equip_timing, packEquipTiming(holsterDuration, drawDuration));
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.equip_timing);
    if(!switchingToGun) {
        player.setDynamicProperty(Global.PlayerDynamicProperties.script.isEquipping, false);
    }
    Global.playerEquipState.set(player.id, {
        readyTick: 0,
        holsterEndTick: system.currentTick + holsterTicks,
        holsterDuration,
        drawDuration
    });

    //if no magazine then don't delete offhand item
    if(!FirearmUtil.isOffhandClearedWhenPutAway(player)) { return; }
    const isDead = (player.getComponent(EntityComponentTypes.Health)?.currentValue ?? 0) <= 0;
    if(isDead && offhandSlot?.getItem() === undefined) { removeDroppedMagazine(player, firearmItemStack); }
    offhandSlot?.setItem();
}

/**
 * A player who dies drops what is in the offhand too. But the magazine of the gun is also in the dropped gun, so the one on the ground is a copy.
 * @param {Player} player
 * @param {ItemStack} firearmItemStack
 */
function removeDroppedMagazine(player, firearmItemStack) {
    const isEmpty = FirearmStateUtil.isMagazineEmpty(firearmItemStack);
    const typeId = FirearmStateUtil.getMagazineTypeId(firearmItemStack) + (isEmpty ? "_empty" : "");
    const rounds = FirearmUtil.getWorldAmmoUsingId(FirearmIdUtil.getFirearmId(firearmItemStack)) ?? 0;
    const isStackBased = FirearmUtil.getFirearmObjectFromItemStack(firearmItemStack)?.magazineAttribute.defaultMagazine.magazineType === MagazineTypes.StackBased;
    //During a reload the new magazine was in the offhand, and only the old one is in the gun. New shells lie on top of the old ones
    if(!isStackBased && player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading)) { return; }

    let amountLeft = isStackBased ? rounds : 1;
    for(const entity of player.dimension.getEntities({ type: "minecraft:item", location: player.location, maxDistance: 4 })) {
        if(amountLeft <= 0) { return; }
        const itemStack = entity.getComponent(EntityComponentTypes.Item)?.itemStack;
        if(itemStack?.typeId !== typeId || (!isStackBased && !isEmpty && ItemUtil.tryGetDurability(itemStack) !== rounds)) { continue; }
        const amount = Math.min(amountLeft, itemStack.amount);
        amountLeft -= amount;
        if(itemStack.amount > amount) {
            itemStack.amount -= amount;
            const velocity = entity.getVelocity();
            const rest = player.dimension.spawnItem(itemStack, entity.location);
            rest.clearVelocity();
            rest.applyImpulse(velocity);
        }
        entity.remove();
    }
}

/**
 * 
 * @param {Player} player 
 */
function tryReplaceOffhandItem(player) {
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.script.loadedOffhandMagazine)) { return; }
    player.setDynamicProperty(Global.PlayerDynamicProperties.script.loadedOffhandMagazine, true);
    convertHeldFirearm(player);
    const firearmItemStack = ItemUtil.getSelectedItemStack(player);
    if(firearmItemStack === undefined) { return; }
    const offhandContainerSlot = ItemUtil.getPlayerOffhandContainerSlot(player);
    if(offhandContainerSlot === null) { return; }

    const magazineTypeId = FirearmStateUtil.getMagazineTypeId(firearmItemStack);

    const firearmObject = FirearmUtil.getFirearmObjectFromItemStack(firearmItemStack);
    if(firearmObject === undefined) { return; }
    startEquip(player, firearmObject);
    for(const attribute of firearmObject.animationAttributes) {
        if(attribute.staticAnimation.type === AnimationTypes.ReloadOpenCock) {
            player.setDynamicProperty(Global.PlayerDynamicProperties.animation.should_open_cock_on_reload, true);
            AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.should_open_cock_on_reload);
            break;
        }
    }

    //If no magazine then don't do anything
    if(magazineTypeId === MagazineTypeIds.None) {
        player.setDynamicProperty(Global.PlayerDynamicProperties.script.loadedOffhandMagazine, true);

        FirearmUtil.setMagazineAnimationState(player, false, false);
        return;
    }

    ItemUtil.moveOldOffhandItemOff(player);
    
    let magazineItemStack;
    const firearmId = FirearmIdUtil.getFirearmId(firearmItemStack);
    FirearmStateUtil.takeOver(player, firearmId);
    //the ammo count is always up to date. The item is not if the server stopped before FirearmStateUtil could save it
    const isMagazineEmpty = (FirearmUtil.getWorldAmmoUsingId(firearmId) ?? 1) <= 0 || FirearmStateUtil.isMagazineEmpty(firearmItemStack);
    FirearmUtil.setMagazineAnimationState(player, true, !isMagazineEmpty);
    if(!isMagazineEmpty) {
        try { magazineItemStack = new ItemStack(magazineTypeId, firearmObject?.magazineAttribute.maxMagazineItemStackAmount); }
        catch { magazineItemStack = new ItemStack(firearmObject?.magazineAttribute.defaultMagazine.itemTypeId, firearmObject?.magazineAttribute.maxMagazineItemStackAmount); }
    }
    else { 
        try { magazineItemStack = new ItemStack(magazineTypeId+"_empty", 1); }
        catch { console.error(`Magazine ${magazineTypeId} does not have an empty counterpart.`); return; }
    }
    const ammoCount = FirearmUtil.getWorldAmmoUsingId(FirearmIdUtil.getFirearmId(firearmItemStack));
    if(ammoCount === undefined) { return; }
    const magazineObject = FirearmUtil.getMagazineObjectFromItemStackBoth(magazineItemStack);
    if(magazineObject && magazineObject.maxAmmo !== ammoCount) {
        FirearmNameUtil.renewMagazineName(magazineItemStack, ammoCount);
        if(magazineObject.magazineType === MagazineTypes.DurabilityBased) {
            ItemUtil.trySetDurability(magazineItemStack, ammoCount);
        }
        else if(magazineObject.magazineType === MagazineTypes.StackBased && ammoCount === 0) { return; }
        else if(magazineObject.magazineType === MagazineTypes.StackBased) {
            magazineItemStack.amount = ammoCount;
        }
    }
    offhandContainerSlot.setItem(magazineItemStack);
}