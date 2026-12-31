import { HudElement, HudVisibility, Player } from '@minecraft/server';
import { Global } from '../Global.js';
import { AnimationLink } from "../AnimationLink.js";
import { FirearmUtil, ItemUtil } from '../Utilities.js';
import { Firearm, GunWithAbility } from '../2Definitions/FirearmDefinition.js';
import { SwitchScopeZoomAttribute } from '../2Definitions/LeftClickAbilityDefinition.js';
import * as Flavor from '../Flavor.js';

/**
 * 
 * @param {Player} player 
 */
function aimDetection(player) {
    const firearmObject = FirearmUtil.getSelectedFirearm(player);
    if(firearmObject === undefined) {
        tryRemoveScopeZoom(player);
        return;
    }

    if(player.isSneaking && 
       !Flavor.keepsFromAiming(player) && 
       !player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading) && 
       (!firearmObject.scopeAttribute.stopAimOnCooldown || player.getItemCooldown(firearmObject.itemTypeId) === 0)) {
        //Aiming goes on while the guns are swapped: the new one comes up straight into the sights, with its own zoom
        if(FirearmUtil.isSwitchingFirearm(player)) { renewScopeZoom(player, firearmObject); }
        else { tryAddScopeZoom(player, firearmObject); }
    }
    else {
        tryRemoveScopeZoom(player);
    }
}

/**
 * 
 * @param {Player} player 
 * @param {Firearm|undefined} firearmObject 
 */
function tryAddScopeZoom(player, firearmObject) {
    if(firearmObject === undefined) {
        tryRemoveScopeZoom(player);
        return;
    }
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_aiming) === true) { return; }
    renewScopeZoom(player, firearmObject);
}

/**
 * 
 * @param {Player} player 
 * @param {Firearm|undefined} firearmObject 
 */
function renewScopeZoom(player, firearmObject) {
    if(firearmObject === undefined) {
        tryRemoveScopeZoom(player);
        return;
    }
    player.removeEffect("speed");
    player.removeEffect("slowness");
    player.onScreenDisplay.setHudVisibility(HudVisibility.Hide, [HudElement.Crosshair]);

    let scope = firearmObject.scopeAttribute;
    if(firearmObject instanceof GunWithAbility && firearmObject.leftClickAbilityAttribute instanceof SwitchScopeZoomAttribute) {
        const firearmContainerSlot = ItemUtil.getSelectedContainerSlot(player);
        const zoomLevel = firearmContainerSlot?.getDynamicProperty(Global.ItemAbilityDynamicProperties.currentScopeZoom);
        if(firearmContainerSlot !== null && zoomLevel === 2) {
            scope = firearmObject.leftClickAbilityAttribute.alternateScopeAttribute;
        }
        else if(firearmContainerSlot === null || (zoomLevel !== 1 && zoomLevel !== undefined)) {
            console.error(`left click ability scope zoom does not support a third zoom level at this moment. currentScopeZoom: ${zoomLevel}`);
            return;
        }
    }
    player.addEffect("speed", 20000000, { amplifier: scope.speed, showParticles: false });
    player.addEffect("slowness", 20000000, { amplifier: scope.slowness, showParticles: false });
    AnimationLink.setAndRenew(player, Global.PlayerDynamicProperties.animation.is_aiming, true);
}

/**
 * 
 * @param {Player} player 
 */
function tryRemoveScopeZoom(player) {
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_aiming) === false) { return; }
    player.removeEffect("speed");
    player.removeEffect("slowness");
    player.onScreenDisplay.setHudVisibility(HudVisibility.Reset, [HudElement.Crosshair]);
    AnimationLink.setAndRenew(player, Global.PlayerDynamicProperties.animation.is_aiming, false);
}

export { aimDetection };