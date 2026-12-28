import { EntityComponentTypes, EntityInventoryComponent, GameMode, ItemLockMode, ItemStack, Player, PlayerCursorInventoryComponent, system } from '@minecraft/server';
import { Explosive, Firearm, Gun } from './2Definitions/FirearmDefinition.js';
import { LoopUtil, ItemUtil, FirearmUtil, FirearmStateUtil, FirearmNameUtil, IdUtil, SoundsUtil, AnimationUtil, FirearmIdUtil, StringUtil, CraftingUtil } from './Utilities.js';
import { Global } from './Global.js';
import { AnimationLink } from './AnimationLink.js';
import { Vector3 } from './Math/Vector3.js';
import { ScaledAnimation, SoundTimeoutIdObject } from './2Definitions/AnimationDefinition.js';
import { AnimationTypes } from './1Enums/AnimationEnums.js';
import { MagazineTypeIds, MagazineTypes } from './1Enums/MagazineEnums.js';
import { ReloadTypes } from './1Enums/ReloadEnums.js';
import { TypeUtil } from './UtilitiesInit.js';
import { ReloadAnimationList } from './3Lists/ReloadAnimationList.js';
import * as ShootDetection from './Detectors/ShootDetection.js';
import { showReload } from './AmmoText.js';
const Vector = new Vector3();

// const ReloadTypes = {
//     /**
//      * In all cases, delete old magazine and have new magazine in offhand
//      * Once reload is finished, old magazine is given back to inv
//      * If swap off gun, new magazine is moved back into inv, old magazine stays in the gun & reload is canceled
//      * If new magazine is moved off offhand before finish, restore old magazine in offhand & reload is canceled
//      */
//     durabilityBased: {
//         //swapping the old empty magazine with the highest ammoCount magazine in the inventory
//         normal: "Normal",
//         //swapping the old magazine with the highest ammoCount magazine in the inventory, but must be higher
//         tactical: "Tactical",
//         /**
//          * the old magazine could either be moved to the player's cursorInv, anywhere in the inventory, or in the 2x2 crafting area
//          * If curesorInv,      just remove old mag                  & give back once reload is finished
//          * If in inv,          clear inv for 1 of old mag itemstack & give back once reload is finished
//          * If in 2x2 crafting, set a loop to clear the old mag
//          *                     if player exits inv, item goes into inv & is cleared, therefore give back once reload is finished
//          *                     if not exit inv, item stays in 2x2 crafting, so no need to give back item cuz it was never cleared
//          */
//         manualSwap: "ManualSwap" 
//     },
//     /**
//      * If swap off gun, (item amount - ammoCount) number of items are moved into inv, other go with the gun
//      * If item amount is changed during reload, common sense
//      */
//     stackBased: {
//         //increasing offhand item amount as much as possible. If gun ammoCount is less than offhand item amount, keep reloading
//         normal: "Normal",
//         //same as normal
//         tactical: "Tactical",
//         /**
//          * If offhand item amount goes down, set ammoCount to new amount
//          * If offhand item amount goes up, do the same thing as above
//          */
//         manualSwap: "ManualSwap" 
//     }
// }


/**
 * Ran in a loop to figure out if the player is manually reloading
 * Done
 * @param {Player} player 
 */
function tryManualReload(player) {
    if(!FirearmUtil.isHoldingFirearm(player)) { return; }
    const firearmContainerSlot = ItemUtil.getSelectedContainerSlot(player);
    if(firearmContainerSlot === null) { return; }
    const firearmItemStack = firearmContainerSlot.getItem();
    if(firearmItemStack === undefined) { return; }
    //cannot manually reload if just shot (prevent mobile accidental reloads) not tested yet
    if(Number(player.getDynamicProperty(Global.PlayerDynamicProperties.script.lastShootTick)) >= system.currentTick) { 
        return; 
    }
    const firearmId = FirearmIdUtil.getFirearmId(firearmItemStack);
    const currentMagazineTypeId = TypeUtil.getValueFromList(MagazineTypeIds, FirearmStateUtil.getMagazineTypeId(firearmItemStack));
    FirearmUtil.tryCopyFirearmAmmoToWorld(player);
    const oldAmmoCount = FirearmUtil.getWorldAmmoUsingId(firearmId)??0; //Must use world ammo because dynamic prop doesn't change until you stop shooting
    const isOldMagazineEmpty = FirearmStateUtil.isMagazineEmpty(firearmContainerSlot);
    const newMagazineItemStack = ItemUtil.getPlayerOffhandContainerSlot(player)?.getItem();
    const oldMagazineTypeId = FirearmStateUtil.getMagazineTypeId(firearmContainerSlot);
    const newMagazineTypeId = newMagazineItemStack ? FirearmUtil.getMagazineObjectFromItemStackBoth(newMagazineItemStack)?.itemTypeId??undefined : undefined;
    if(FirearmUtil.isOffhandMagazineEmptyButCorrect(player) && newMagazineTypeId && (!isOldMagazineEmpty || oldMagazineTypeId !== newMagazineTypeId)) {
        //Only used when OldMagazine == any && newMagazine == empty
        //console.log(`${FirearmUtil.isOffhandMagazineEmptyButCorrect(player)}, ${isOldMagazineEmpty}, ${oldMagazineTypeId}, ${newMagazineTypeId}`);
        FirearmUtil.setFirearmMagazineToEmpty(player, newMagazineTypeId, firearmContainerSlot, firearmId);
        return;
    }
    else if(!FirearmUtil.isOffhandMagazineCorrect(player)) {
        if((oldAmmoCount !== 0 || currentMagazineTypeId !== MagazineTypeIds.None) && !FirearmUtil.isOffhandMagazineEmptyButCorrect(player)) {
            //Only used when OldMagazine == any && newMagazine == none
            FirearmUtil.setFirearmMagazineToNone(player, firearmContainerSlot, firearmId, false);
        }
        return;
    }
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading)) { return; }
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.script.isEquipping)) { return; }
    if(newMagazineItemStack === undefined) { return; }


    const newMagazineAmmoCount = FirearmUtil.getAmmoCountFromOffhand(player);
    if(newMagazineAmmoCount === undefined || currentMagazineTypeId === undefined || newMagazineTypeId === undefined) { return; }
    if(newMagazineAmmoCount === oldAmmoCount && currentMagazineTypeId === newMagazineTypeId) { return; }

    const newMagazineObject = FirearmUtil.getMagazineObjectFromItemStack(newMagazineItemStack);
    if(newMagazineObject === undefined) { return; }

    if(newMagazineObject.magazineType === MagazineTypes.StackBased && newMagazineAmmoCount < oldAmmoCount) {
        FirearmUtil.setFirearmMagazineToAmmoCount(player, newMagazineTypeId, firearmContainerSlot, firearmId, newMagazineAmmoCount);
        return;
    }

    const oldMagazineName = isOldMagazineEmpty ? oldMagazineTypeId+"_empty" : oldMagazineTypeId;
    /** @type {ItemStack|undefined} */
    const oldMagazineItemStack = oldMagazineName === MagazineTypeIds.None ? undefined : new ItemStack(oldMagazineName);
    if(oldMagazineItemStack != undefined) {
        const oldMagazineObject = FirearmUtil.getMagazineObjectFromItemStackBoth(oldMagazineItemStack);
        if(oldMagazineObject === undefined) { return; }
        if(oldMagazineObject.magazineType === MagazineTypes.DurabilityBased) {
            ItemUtil.trySetDurability(oldMagazineItemStack, oldAmmoCount);
        }
        else if(oldMagazineObject.magazineType === MagazineTypes.StackBased) {
            oldMagazineItemStack.amount = oldAmmoCount;
        }
        else {
            console.error(`undefined magazineType in tryManualReload(): ${oldMagazineObject.magazineType} on magazine ${isOldMagazineEmpty ? oldMagazineTypeId+"_empty" : oldMagazineTypeId}`);
            return;
        }
    }
    //the only time it goes through to manual reload
    //console.log("maual reload");
    handleBeforeReload(player, ReloadTypes.ManualSwap, oldMagazineItemStack, newMagazineItemStack);
}

/**
 * Call this function when a possible reload sequence is called (right click on empty, left click on tactical)
 * Replaces automaticMagazineSwap function
 * Not done
 * @param {Player} player 
 * @param {typeof ReloadTypes[keyof typeof ReloadTypes]} reloadType
 */
function tryAutomaticReload(player, reloadType) {
    if(!FirearmUtil.isHoldingFirearm(player)) { return; }
    const firearmItemStack = ItemUtil.getSelectedContainerSlot(player)?.getItem();
    if(firearmItemStack === undefined) { return; }
    const firearmObject = FirearmUtil.getFirearmObjectFromItemStack(firearmItemStack);
    if(firearmObject === undefined) { return; }
    const firearmId = Number(firearmItemStack.getDynamicProperty(Global.FirearmDynamicProperties.id));
    if(Number.isNaN(firearmId)) { return; }
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading)) { return; }
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.script.isEquipping)) { return; }
    
    const ammoCount = FirearmUtil.getWorldAmmoUsingId(firearmId);
    const oldMagazineItemStack = ItemUtil.getPlayerOffhandContainerSlot(player)?.getItem();
    const oldMagazineObject = FirearmUtil.getMagazineObjectFromItemStackBoth(oldMagazineItemStack);
    if(ammoCount === undefined) { return; }
    if(reloadType === ReloadTypes.Normal && ammoCount > 0) { return; } //right-click reload would stop here if not empty
    if(firearmObject.magazineAttribute.defaultMagazine.magazineType === MagazineTypes.DurabilityBased && 
       reloadType === ReloadTypes.Tactical && ammoCount === oldMagazineObject?.maxAmmo) { return; } //left-click reload would stop here if full mag
    if(firearmObject.magazineAttribute.defaultMagazine.magazineType === MagazineTypes.StackBased && 
        reloadType === ReloadTypes.Tactical && ammoCount === firearmObject.magazineAttribute.maxMagazineItemStackAmount) { return; } //left-click reload would stop here if full mag

    //console.log("automatic reload");

    const magazineType = firearmObject.magazineAttribute.defaultMagazine.magazineType;
    const isOldMagazineCorrect = FirearmUtil.isOffhandMagazineCorrect(player); //or it is something else, like a shield

    if(magazineType === MagazineTypes.DurabilityBased) {
        let newMagazineItemStack = FirearmUtil.tryGetBestDurabilityMagazineItemStackForReload(player, ammoCount);
    
        //If the player is in creative, use the full counterpart of the empty one as a replacement
        if(player.getGameMode() === GameMode.creative) {
            if(oldMagazineItemStack !== undefined && isOldMagazineCorrect) {
                newMagazineItemStack = FirearmUtil.getMagazineObjectFromItemStackBoth(oldMagazineItemStack)?.itemStack;
            }
            if(newMagazineItemStack !== undefined) {
                handleBeforeReload(player, reloadType, oldMagazineItemStack, newMagazineItemStack);
            }
            return;
        }
        else {
            
            //If newMagazineItemStack === undefined, then could not find usable magazine
            if(newMagazineItemStack === undefined) { 
                console.log("could not find any usable magazines."); 
                return; 
            }
            handleBeforeReload(player, reloadType, oldMagazineItemStack, newMagazineItemStack);
        }
    }

    else if(magazineType === MagazineTypes.StackBased) {
        if(oldMagazineItemStack !== undefined && isOldMagazineCorrect) {
            if(player.getGameMode() === GameMode.creative) {
                const newMagazineItemStack = new ItemStack(oldMagazineItemStack.typeId, oldMagazineItemStack.amount);
                newMagazineItemStack.amount = firearmObject.magazineAttribute.maxMagazineItemStackAmount;
                handleBeforeReload(player, reloadType, oldMagazineItemStack, newMagazineItemStack);
            }
            else {
                let additionalAmmoCount = FirearmUtil.tryGetBestStackMagazineForReload(player, oldMagazineItemStack)?.amount;
                if(additionalAmmoCount === undefined || additionalAmmoCount === 0) { return; }
                //if(oldMagazineItemStack.amount + additionalAmmoCount <= firearmObject.maxMagazineItemStackAmount) {
                const addAmount = (oldMagazineItemStack.amount + additionalAmmoCount > firearmObject.magazineAttribute.maxMagazineItemStackAmount) ? (firearmObject.magazineAttribute.maxMagazineItemStackAmount - oldMagazineItemStack.amount) : (additionalAmmoCount);
                const newMagazineItemStack = new ItemStack(oldMagazineItemStack.typeId, oldMagazineItemStack.amount + addAmount);
                const removeItemStack = new ItemStack(oldMagazineItemStack.typeId, addAmount);
                ItemUtil.removeItemStackFromInventory(player, removeItemStack);
                handleBeforeReload(player, reloadType, oldMagazineItemStack, newMagazineItemStack);
            }
        }
        else {
            //need to change this to test for all usable magazines for the firearm and use the first one
            let bestMagazineTypeIdAndAmount = FirearmUtil.tryGetBestStackMagazineForReload(player, undefined);
            if(player.getGameMode() === GameMode.creative) {
                /**@type {ItemStack} */
                let newMagazineItemStack;
                if(bestMagazineTypeIdAndAmount === undefined) {
                    newMagazineItemStack = new ItemStack(firearmObject.magazineAttribute.defaultMagazine.itemTypeId, firearmObject.magazineAttribute.maxMagazineItemStackAmount);
                    handleBeforeReload(player, reloadType, oldMagazineItemStack, newMagazineItemStack);
                }
                else {
                    newMagazineItemStack = new ItemStack(bestMagazineTypeIdAndAmount.magazineTypeId, firearmObject.magazineAttribute.maxMagazineItemStackAmount);
                    handleBeforeReload(player, reloadType, oldMagazineItemStack, newMagazineItemStack);
                }
            }
            else {
                if(bestMagazineTypeIdAndAmount === undefined) { return; }
                //... not tested
                const addAmount = bestMagazineTypeIdAndAmount.amount > firearmObject.magazineAttribute.maxMagazineItemStackAmount ? firearmObject.magazineAttribute.maxMagazineItemStackAmount : bestMagazineTypeIdAndAmount.amount;
                const newMagazineItemStack = new ItemStack(bestMagazineTypeIdAndAmount.magazineTypeId, addAmount);
                const removeItemStack = new ItemStack(bestMagazineTypeIdAndAmount.magazineTypeId, addAmount);
                ItemUtil.removeItemStackFromInventory(player, removeItemStack);
                handleBeforeReload(player, reloadType, oldMagazineItemStack, newMagazineItemStack);
            }
        }
    }
}



/**
 * In creative a reload makes the new magazine from nothing and the old one is gone, except for the player's own ones.
 * @param {Player} player 
 * @param {typeof ReloadTypes[keyof typeof ReloadTypes]} reloadType 
 * @returns {boolean}
 */
function isOldMagazineGivenBack(player, reloadType) {
    return player.getGameMode() !== GameMode.creative || reloadType === ReloadTypes.ManualSwap;
}

/**
 * Takes a magazine from the cursor (dragged out of the offhand) or from the inventory (put there directly).
 * @param {Player} player 
 * @param {ItemStack|undefined} magazineItemStack 
 * @returns {boolean} - false if the player has no such magazine
 */
function tryTakeMagazine(player, magazineItemStack) {
    if(magazineItemStack === undefined) { return false; }
    const cursorInv = player.getComponent(EntityComponentTypes.CursorInventory);
    if(cursorInv instanceof PlayerCursorInventoryComponent && cursorInv.item?.amount === 1 && ItemUtil.isSameItem(cursorInv.item, magazineItemStack)) {
        cursorInv.clear();
        return true;
    }
    return ItemUtil.removeItemStackFromInventory(player, magazineItemStack);
}

/**
 * 
 * @param {Player} player 
 * @param {typeof ReloadTypes[keyof typeof ReloadTypes]} reloadType 
 * @param {ItemStack|undefined} oldMagazineItemStack 
 * @param {ItemStack} newMagazineItemStack 
 */
function handleBeforeReload(player, reloadType, oldMagazineItemStack, newMagazineItemStack) {
    const oldIsEmpty = oldMagazineItemStack === undefined ? true : FirearmUtil.isMagazineItemStackEmpty(oldMagazineItemStack);
    const newIsEmpty = FirearmUtil.isMagazineItemStackEmpty(newMagazineItemStack);
    const newMagazineTypeId = FirearmUtil.getMagazineObjectFromItemStackBoth(newMagazineItemStack)?.itemTypeId;
    if(newMagazineTypeId === undefined) { return; }
    //Something else in the offhand makes room for the magazine
    if(reloadType !== ReloadTypes.ManualSwap && oldMagazineItemStack !== undefined && !FirearmUtil.isOffhandMagazineCorrect(player)) {
        ItemUtil.moveOldOffhandItemOff(player);
        oldMagazineItemStack = undefined;
    }
    let oldAmmoCount = 0;
    let newAmmoCount = 0;
    //Count bullets
    //----------------------------
    const newMagazineObject = FirearmUtil.getMagazineObjectFromItemStackBoth(newMagazineItemStack);
    if(newMagazineObject === undefined) { return; }
    const magazineType = newMagazineObject.magazineType;
    if(oldMagazineItemStack === undefined || oldIsEmpty) {
        oldAmmoCount = 0;
    }
    else if(magazineType === MagazineTypes.DurabilityBased) {
        oldAmmoCount = ItemUtil.tryGetDurability(oldMagazineItemStack)??0;
    }
    else if(magazineType === MagazineTypes.StackBased) {
        oldAmmoCount = oldMagazineItemStack.amount;
    }

    
    if(newMagazineItemStack === undefined || newIsEmpty) {
        newAmmoCount = 0;
    }
    else if(magazineType === MagazineTypes.DurabilityBased) {
        newAmmoCount = ItemUtil.tryGetDurability(newMagazineItemStack)??0;
    }
    else if(magazineType === MagazineTypes.StackBased) {
        newAmmoCount = oldMagazineItemStack === undefined ? 1 : oldMagazineItemStack.amount+1; //only +1 cuz every reload is +1 for stack based
    }
    //----------------------------

    //Do before reload things
    if(magazineType === MagazineTypes.DurabilityBased) {
        //remove old magazine if normal or tactical swap
        if(reloadType === ReloadTypes.Normal || reloadType === ReloadTypes.Tactical) {
            if(player.getGameMode() !== GameMode.creative) { ItemUtil.removeItemStackFromInventory(player, newMagazineItemStack); }
            console.log(`cleared  ${newMagazineItemStack.typeId} ${newAmmoCount}`);
            ItemUtil.getPlayerOffhandContainerSlot(player)?.setItem(newMagazineItemStack);
        }
        //On a manual swap the player holds the old magazine. It is taken away until the reload is over, or stays where it is if it can't be found
        if(reloadType === ReloadTypes.ManualSwap && !tryTakeMagazine(player, oldMagazineItemStack)) { oldMagazineItemStack = undefined; }
        if(isOldMagazineGivenBack(player, reloadType)) { ItemUtil.rememberTakenMagazine(player, oldMagazineItemStack); }
        handleReloadAnimation(player, newMagazineTypeId, oldAmmoCount, newAmmoCount, reloadType, oldMagazineItemStack, newMagazineItemStack);

    }
    else if(magazineType === MagazineTypes.StackBased) {
        //     /**
        //      * If swap off gun, (item amount - ammoCount) number of items are moved into inv, other go with the gun
        //      * If item amount is changed during reload, common sense
        //      */
        //     stackBased: {
        //         //increasing offhand item amount as much as possible. If gun ammoCount is less than offhand item amount, keep reloading
        //         normal: "Normal",
        //         //same as normal
        //         tactical: "Tactical",
        //         /**
        //          * If offhand item amount goes down, set ammoCount to new amount
        //          * If offhand item amount goes up, do the same thing as above
        //          */
        //         manualSwap: "ManualSwap" 
        //     }


            //here it should reload 1 bullet at a time

        //removeItemStackFromInventory() is placed in automatic reload because this function is recursively called
        ItemUtil.getPlayerOffhandContainerSlot(player)?.setItem(newMagazineItemStack);
        if(oldMagazineItemStack === undefined) {
            const actualNewMagazineItemStack = new ItemStack(newMagazineItemStack.typeId);
            actualNewMagazineItemStack.amount = 1;
            handleReloadAnimation(player, newMagazineTypeId, oldAmmoCount, newAmmoCount, reloadType, oldMagazineItemStack, actualNewMagazineItemStack, newMagazineItemStack);
        }
        else {
            const actualNewMagazineItemStack = new ItemStack(oldMagazineItemStack.typeId, oldMagazineItemStack.amount);
            actualNewMagazineItemStack.amount += 1;
            handleReloadAnimation(player, newMagazineTypeId, oldAmmoCount, newAmmoCount, reloadType, oldMagazineItemStack, actualNewMagazineItemStack, newMagazineItemStack);
        }
    }
}





/**
 * 
 * @param {Player} player 
 * @param {string} newMagazineTypeId
 * @param {Number} oldAmmoCount
 * @param {Number} newAmmoCount
 * @param {typeof ReloadTypes[keyof typeof ReloadTypes]} reloadType
 * @param {ItemStack|undefined} oldMagazineItemStack
 * @param {ItemStack} newMagazineItemStack
 * @param {ItemStack} [finalMagazineItemStack] - used only for stack-based reloading to iterate through until we get to the desire amount of ammo
 */
function handleReloadAnimation(player, newMagazineTypeId, oldAmmoCount, newAmmoCount, reloadType, oldMagazineItemStack, newMagazineItemStack, finalMagazineItemStack) {
    //console.log(`player: ${player.name}, newTypeId: ${newMagazineTypeId}, oldAmmo: ${oldAmmoCount}, newAmmo: ${newAmmoCount}, oldItem: ${oldMagazineItemStack?.typeId}, newItem: ${newMagazineItemStack.typeId}`);
    const firearmItemStack = ItemUtil.getSelectedItemStack(player);
    const firearmObject = FirearmUtil.getFirearmObjectFromItemStack(firearmItemStack);
    if(firearmObject === undefined) { return; }
    let reloadTimeInTicks = 0;
    let magazineReloadTime = 0;
    //let isSwapping = false;
    //let shouldCock = false;
    /**@type {SoundTimeoutIdObject[]} */
    let soundTimeoutIdObjects = [];
    //let reloadTimeMultiplier = 1;
    
    const magazineObject = FirearmUtil.getMagazineObjectFromItemStack(newMagazineItemStack);
    if(magazineObject === undefined) { return; }
    //if(magazineObject.scaleReloadTimeWithAmmo) {
    //    reloadTimeMultiplier = (newAmmoCount-oldAmmoCount)/magazineObject.maxAmmo;
    //    if(reloadTimeMultiplier < 0) {
    //        finishedReloading(null, player, firearmObject, oldMagazineItemStack, newMagazineItemStack, newMagazineTypeId, oldAmmoCount, newAmmoCount, soundTimeoutIdObjects, reloadType);
    //        return;
    //    }
    //}
    const swapClip = ReloadAnimationList[firearmObject.itemTypeId];
    if(firearmObject instanceof Gun) {
        if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.should_open_cock_on_reload) === true) {
            player.setDynamicProperty(Global.PlayerDynamicProperties.animation.should_cock_on_reload, true);
            AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.should_cock_on_reload);

            const attribute = FirearmUtil.tryGetAnimationAttribute(firearmObject, [AnimationTypes.ReloadOpenCock]);
            if(attribute instanceof ScaledAnimation) {
                let openCockMultiplier = Number(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.reload_open_cock_animation_multiplier));
                if(Number.isNaN(openCockMultiplier)) { openCockMultiplier = 1.0; }
                let idObjs = AnimationUtil.playAnimationWithSound(player, firearmObject, AnimationTypes.ReloadOpenCock, openCockMultiplier);
                if(idObjs !== undefined) { soundTimeoutIdObjects = [...soundTimeoutIdObjects, ...idObjs]; }

                magazineReloadTime += attribute.scaleDurationToValue;
                reloadTimeInTicks += attribute.scaleDurationToValue;
            }

        }
        if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.has_offhand_magazine) === true) {
            //isSwapping = true;
            
            const attribute = FirearmUtil.tryGetAnimationAttribute(firearmObject, [AnimationTypes.ReloadBoth, AnimationTypes.ReloadSwap]);
            if(attribute instanceof ScaledAnimation) {
                //Every swap animation has its own length, it is stretched to the reload time of the gun
                const normalMultiplier = (swapClip?.ticks ?? attribute.staticAnimation.duration) / attribute.scaleDurationToValue;
                player.setDynamicProperty(Global.PlayerDynamicProperties.animation.reload_normal_animation_multiplier, normalMultiplier);
                AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.reload_normal_animation_multiplier);
                let idObjs = AnimationUtil.playAnimationWithSound(player, firearmObject, AnimationTypes.ReloadSwap, normalMultiplier, reloadTimeInTicks, swapClip?.sounds);
                if(idObjs !== undefined) { soundTimeoutIdObjects = [...soundTimeoutIdObjects, ...idObjs]; }
                idObjs = AnimationUtil.playAnimationWithSound(player, firearmObject, AnimationTypes.ReloadBoth, normalMultiplier, reloadTimeInTicks);
                if(idObjs !== undefined) { soundTimeoutIdObjects = [...soundTimeoutIdObjects, ...idObjs]; }

                magazineReloadTime += attribute.scaleDurationToValue;//*reloadTimeMultiplier;
                reloadTimeInTicks  += attribute.scaleDurationToValue;//*reloadTimeMultiplier;
            }
            
        }
        else {
            //isSwapping = false;
            
            const attribute = FirearmUtil.tryGetAnimationAttribute(firearmObject, [AnimationTypes.ReloadBoth, AnimationTypes.ReloadNoSwap]);
            if(attribute instanceof ScaledAnimation) {
                let noSwapMultiplier = Number(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.reload_no_swap_animation_multiplier));
                if(Number.isNaN(noSwapMultiplier) ) { noSwapMultiplier = 1.0; }
                let idObjs = AnimationUtil.playAnimationWithSound(player, firearmObject, AnimationTypes.ReloadNoSwap, noSwapMultiplier, reloadTimeInTicks);
                if(idObjs !== undefined) { soundTimeoutIdObjects = [...soundTimeoutIdObjects, ...idObjs]; }
                idObjs = AnimationUtil.playAnimationWithSound(player, firearmObject, AnimationTypes.ReloadBoth, noSwapMultiplier, reloadTimeInTicks);
                if(idObjs !== undefined) { soundTimeoutIdObjects = [...soundTimeoutIdObjects, ...idObjs]; }

                magazineReloadTime += attribute.scaleDurationToValue;//*reloadTimeMultiplier;
                reloadTimeInTicks  += attribute.scaleDurationToValue;//*reloadTimeMultiplier;
            }
        }


        if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.should_cock_on_reload) === true && 
           (magazineObject.magazineType === MagazineTypes.DurabilityBased || 
            magazineObject.magazineType === MagazineTypes.StackBased && newAmmoCount === finalMagazineItemStack?.amount)) {
            //shouldCock = true;
            const attribute = FirearmUtil.tryGetAnimationAttribute(firearmObject, [AnimationTypes.ReloadCock]);
            if(attribute instanceof ScaledAnimation) {
                let cockMultiplier = Number(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.reload_cock_animation_multiplier));
                if(Number.isNaN(cockMultiplier) ) { cockMultiplier = 1.0; }
                let idObjs = AnimationUtil.playAnimationWithSound(player, firearmObject, AnimationTypes.ReloadCock, cockMultiplier, reloadTimeInTicks);
                if(idObjs !== undefined) { soundTimeoutIdObjects = [...soundTimeoutIdObjects, ...idObjs]; }

                reloadTimeInTicks += attribute.scaleDurationToValue;
            }
        }
    }


    else if(firearmObject instanceof Explosive) {
        //untested, probably needs changing once explosives are added
        const attribute = FirearmUtil.tryGetAnimationAttribute(firearmObject, [AnimationTypes.ReloadSwap]);
        if(attribute instanceof ScaledAnimation) {
            let normalMultiplier = Number(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.reload_normal_animation_multiplier));
            if(Number.isNaN(normalMultiplier) ) { normalMultiplier = 1.0; }
            let idObjs = AnimationUtil.playAnimationWithSound(player, firearmObject, AnimationTypes.ReloadSwap, normalMultiplier);
            if(idObjs !== undefined) { soundTimeoutIdObjects = [...soundTimeoutIdObjects, ...idObjs]; }

            magazineReloadTime += attribute.scaleDurationToValue;
            reloadTimeInTicks  += attribute.scaleDurationToValue;
        }
    }
    else {
        console.error(`Could not find firearmObject of type ${typeof(firearmObject)} in handleReloadAnimation()`);
    }


    // Cancel any queued auto-reload-on-empty now that a reload is starting.
    const pendingAutoReload = Global.playerAutoReloadTimeoutIds.get(player.id);
    if(pendingAutoReload !== undefined) {
        system.clearRun(pendingAutoReload);
        Global.playerAutoReloadTimeoutIds.delete(player.id);
    }

    ShootDetection.onReloadStart(player);
    SoundsUtil.stopAutoSpray(player, true);
    // Clear any leftover per-shot bolt/pump cooldown without applying a reload cooldown, so holding right-click during reload buffers cleanly.
    player.startItemCooldown(firearmObject.itemTypeId, 0);
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.is_shooting, false);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.is_shooting);
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading, true);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.is_reloading);
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.should_start_cock, false);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.should_start_cock);
    //A shotgun comes through here once per shell. The client restarts the animation on every change of this value
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.reload_restart, player.getDynamicProperty(Global.PlayerDynamicProperties.animation.reload_restart) !== true);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.reload_restart);

    //


    const startingTick = system.currentTick;
    const newMainLoopId = IdUtil.getRandomId();
    LoopUtil.startMainLoop(newMainLoopId, function() { 
        return reloading(newMainLoopId, player, 
                        firearmObject, reloadTimeInTicks, magazineReloadTime,
                        oldMagazineItemStack, newMagazineItemStack, newMagazineTypeId, oldAmmoCount, newAmmoCount, 
                        startingTick, soundTimeoutIdObjects, reloadType, finalMagazineItemStack); 
    });
}

/**
 * 
 * @param {Number} mainLoopId 
 * @param {Player} player 
 * @param {Firearm} firearm
 * @param {Number} reloadTimeInTicks
 * @param {Number} magazineReloadTime
 * @param {ItemStack|undefined} oldMagazineItemStack
 * @param {ItemStack} newMagazineItemStack
 * @param {string} newMagazineTypeId
 * @param {Number} oldAmmoCount
 * @param {Number} newAmmoCount
 * @param {Number} startingTick 
 * @param {SoundTimeoutIdObject[]} soundTimeoutIdObjects
 * @param {typeof ReloadTypes[keyof typeof ReloadTypes]} reloadType
 * @param {ItemStack} [finalMagazineItemStack]
 */
function reloading(mainLoopId, player, firearm, reloadTimeInTicks, magazineReloadTime, oldMagazineItemStack, newMagazineItemStack, newMagazineTypeId, oldAmmoCount, newAmmoCount, startingTick, soundTimeoutIdObjects, reloadType, finalMagazineItemStack) {
    if(!player.isValid()) {
        SoundsUtil.stopSounds(soundTimeoutIdObjects);
        if(mainLoopId !== null) { LoopUtil.stopMainLoop(mainLoopId); }
        return;
    }
    if(tryCancelReload(mainLoopId, player, firearm, oldMagazineItemStack, newMagazineItemStack, soundTimeoutIdObjects, reloadType, finalMagazineItemStack)) { return; }
    
    const currentReloadTime = system.currentTick - startingTick;
    const remainingReloadTime = reloadTimeInTicks - currentReloadTime;
    showReload(player, firearm, oldAmmoCount, currentReloadTime / reloadTimeInTicks);
    
    if(remainingReloadTime <= 0) {
        finishedReloading(mainLoopId, player, firearm, oldMagazineItemStack, newMagazineItemStack, newMagazineTypeId, oldAmmoCount, newAmmoCount, soundTimeoutIdObjects, reloadType, finalMagazineItemStack);
    }
    else if((magazineReloadTime - currentReloadTime) <= 0) {
        player.setDynamicProperty(Global.PlayerDynamicProperties.animation.should_start_cock, true);
        AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.should_start_cock);
    }
    if(Math.floor(magazineReloadTime - currentReloadTime) == 0) {
        SoundsUtil.stopSounds(soundTimeoutIdObjects, [AnimationTypes.ReloadBoth, AnimationTypes.ReloadSwap, AnimationTypes.ReloadNoSwap]);
    }
}

/**
 * 
 * @param {Number|null} mainLoopId 
 * @param {Player} player 
 * @param {Firearm} firearm
 * @param {ItemStack|undefined} oldMagazineItemStack
 * @param {ItemStack} newMagazineItemStack
 * @param {string} newMagazineTypeId
 * @param {Number} oldAmmoCount
 * @param {Number} newAmmoCount
 * @param {SoundTimeoutIdObject[]} soundTimeoutIdObjects 
 * @param {typeof ReloadTypes[keyof typeof ReloadTypes]} reloadType 
 * @param {ItemStack} [finalMagazineItemStack]
 */
function finishedReloading(mainLoopId, player, firearm, oldMagazineItemStack, newMagazineItemStack, newMagazineTypeId, oldAmmoCount, newAmmoCount, soundTimeoutIdObjects, reloadType, finalMagazineItemStack) {
    const firearmContainerSlot = ItemUtil.getSelectedContainerSlot(player);
    if(firearmContainerSlot === null) {
        stopReloading(mainLoopId, player, firearm, soundTimeoutIdObjects);
        return;
    }
    const firearmId = Number(firearmContainerSlot.getDynamicProperty(Global.FirearmDynamicProperties.id));
    console.log(`set ammoCount to ${newAmmoCount} and magazineType to ${newMagazineTypeId}`);

    FirearmUtil.setWorldAmmoUsingId(firearmId, newAmmoCount);
    FirearmStateUtil.setMagazine(player, firearmContainerSlot, newMagazineTypeId, false);
    
    const newMagazineObject = FirearmUtil.getMagazineObjectFromItemStackBoth(newMagazineItemStack);
    if(newMagazineObject === undefined) { return; }
    const magazineType = newMagazineObject.magazineType;

    if(oldMagazineItemStack !== undefined) { FirearmNameUtil.renewMagazineName(oldMagazineItemStack, oldAmmoCount); }
    if(magazineType === MagazineTypes.DurabilityBased && isOldMagazineGivenBack(player, reloadType)) {
        ItemUtil.addItemStackIntoInventory(player, oldMagazineItemStack);
    }

    const firearmItemStack = firearmContainerSlot.getItem();
    if(firearmItemStack !== undefined) {
        Global.playerCurrentFirearmItemStack.set(player.id, firearmItemStack);
    }
    //FirearmUtil.printFirearmDynamicProperties(firearmContainerSlot.getItem());
    const firearmObject = FirearmUtil.getFirearmObjectFromItemStack(firearmItemStack);
    if(firearmObject === undefined) { tryCancelReload(mainLoopId, player, firearm, oldMagazineItemStack, newMagazineItemStack, soundTimeoutIdObjects, reloadType, finalMagazineItemStack); return; }

    stopReloading(mainLoopId, player, firearm, soundTimeoutIdObjects);
    const isLastRound = newMagazineObject.magazineType === MagazineTypes.DurabilityBased || newAmmoCount === finalMagazineItemStack?.amount;
    FirearmUtil.setMagazineAnimationState(player, true, true, !isLastRound && player.getDynamicProperty(Global.PlayerDynamicProperties.animation.should_cock_on_reload) === true);
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.should_start_cock, false);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.should_start_cock);

    if(magazineType === MagazineTypes.StackBased && finalMagazineItemStack !== undefined && newMagazineItemStack.amount < finalMagazineItemStack.amount) {
        handleBeforeReload(player, reloadType, newMagazineItemStack, finalMagazineItemStack);
    }
}

/**
 * @param {Number|null} mainLoopId 
 * @param {Player} player 
 * @param {Firearm} firearm
 * @param {SoundTimeoutIdObject[]} soundTimeoutIdObjects 
 */
function stopReloading(mainLoopId, player, firearm, soundTimeoutIdObjects) {
    ItemUtil.rememberTakenMagazine(player, undefined);
    player.startItemCooldown(firearm.itemTypeId, 0);
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.is_shooting, false);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.is_shooting);
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading, false);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.is_reloading);
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.should_start_cock, false);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.should_start_cock);
    SoundsUtil.stopSounds(soundTimeoutIdObjects);
    if(mainLoopId !== null) { LoopUtil.stopMainLoop(mainLoopId); }
}



/**
 * 
 * @param {Number|null} mainLoopId 
 * @param {Player} player 
 * @param {Firearm} firearm
 * @param {ItemStack|undefined} oldMagazineItemStack
 * @param {ItemStack} newMagazineItemStack
 * @param {SoundTimeoutIdObject[]} soundTimeoutIdObjects 
 * @param {typeof ReloadTypes[keyof typeof ReloadTypes]} reloadType 
 * @param {ItemStack} [finalMagazineItemStack]
 * @returns {boolean}
 */
function tryCancelReload(mainLoopId, player, firearm, oldMagazineItemStack, newMagazineItemStack, soundTimeoutIdObjects, reloadType, finalMagazineItemStack) {
    const isPutAway = !FirearmUtil.isHoldingFirearm(player) || FirearmUtil.isSwitchingFirearm(player);
    const offhandItemStack = ItemUtil.getPlayerOffhandContainerSlot(player)?.getItem();
    const loadedItemStack = finalMagazineItemStack ?? newMagazineItemStack; //what the reload put into the offhand
    if(!isPutAway && FirearmUtil.isOffhandMagazineCorrect(player) && offhandItemStack?.amount === loadedItemStack.amount && ItemUtil.isSameItem(offhandItemStack, loadedItemStack)) { return false; }

    console.log(`cancelled: ${offhandItemStack?.typeId}, ${loadedItemStack.typeId}`);
    stopReloading(mainLoopId, player, firearm, soundTimeoutIdObjects);

    //Give back only what the player does not have any more, everything else would be a copy
    if(isOldMagazineGivenBack(player, reloadType)) {
        const magazineType = FirearmUtil.getMagazineObjectFromItemStackBoth(newMagazineItemStack)?.magazineType;
        const isDead = (player.getComponent(EntityComponentTypes.Health)?.currentValue ?? 0) <= 0;
        if(!isPutAway || !FirearmUtil.isOffhandClearedWhenPutAway(player)) {
            //The new magazine is still in the offhand or the player took it, only the old one is missing. Shells were never taken away
            if(magazineType === MagazineTypes.DurabilityBased) { ItemUtil.addItemStackIntoInventory(player, oldMagazineItemStack); }
        }
        //The gun was put away with the old magazine, and the new one was cleared from the offhand. If the player died it was dropped with everything else
        else if(!isDead && magazineType === MagazineTypes.DurabilityBased) {
            ItemUtil.addItemStackIntoInventory(player, newMagazineItemStack);
        }
        else if(!isDead && magazineType === MagazineTypes.StackBased) {
            const amount = loadedItemStack.amount - (oldMagazineItemStack?.amount ?? 0); //the old shells stay in the gun
            if(amount > 0) { ItemUtil.addItemStackIntoInventory(player, new ItemStack(loadedItemStack.typeId, amount)); }
        }
    }

    if(!isPutAway) {
        const hasMagazine = FirearmUtil.isOffhandMagazineCorrect(player);
        const firearmId = Number(ItemUtil.getSelectedItemStack(player)?.getDynamicProperty(Global.FirearmDynamicProperties.id));
        FirearmUtil.setMagazineAnimationState(player, hasMagazine, hasMagazine && (FirearmUtil.getWorldAmmoUsingId(firearmId) ?? 0) > 0);
    }
    else if(!FirearmUtil.isSwitchingFirearm(player)) {
        FirearmUtil.setMagazineAnimationState(player, false, false);
    }
    return true;
}

export { tryManualReload, tryAutomaticReload };