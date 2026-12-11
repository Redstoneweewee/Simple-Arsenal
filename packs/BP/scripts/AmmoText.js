import { Player, system, world } from "@minecraft/server";
import { Global } from './Global.js';
import { ItemUtil, FirearmUtil} from './Utilities.js';
import { MagazineTypes } from "./1Enums/MagazineEnums.js";
/**
 * 
 * @param {Player} player 
 */
function renewAmmoCount(player) {
    if(!FirearmUtil.isHoldingFirearm(player)) { return; }
    const isReloading = Boolean(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading));
    if(isReloading) { return; }
    const firearmItemStack = ItemUtil.getSelectedItemStack(player);
    const firearm = FirearmUtil.getFirearmObjectFromItemStack(firearmItemStack);
    if(firearmItemStack === undefined) { return; }
    const firearmId = Number(firearmItemStack.getDynamicProperty(Global.FirearmDynamicProperties.id));

    const magazineItemStack = ItemUtil.getPlayerOffhandContainerSlot(player)?.getItem();
    const magazineObject = FirearmUtil.getMagazineObjectFromItemStack(magazineItemStack);

    const ammoCount = FirearmUtil.getWorldAmmoUsingId(firearmId);
    const isMagazineEmpty = Boolean(firearmItemStack.getDynamicProperty(Global.FirearmDynamicProperties.isMagazineEmpty));
    if(ammoCount === undefined || isMagazineEmpty === undefined) { return; }
    if(isMagazineEmpty) {
        setAmmoText(player, `Ammo: §l§e<§r§eOut of Ammo§e§l>`);
    }
    else if(magazineObject === undefined) {
        setAmmoText(player, `Ammo: §l§e<§r§cNo Magazine§e§l>`);
    }
    else if(firearm?.magazineAttribute.magazineClass !== magazineObject.magazineClass) {
        setAmmoText(player, `Ammo: §l§e<§r§eWrong Magazine Type§e§l>`);
    }
    else {
        const firearmObject = FirearmUtil.getFirearmObjectFromItemStack(firearmItemStack);
        if(firearmObject === undefined) { return; }
        const maxAmmo = magazineObject.magazineType === MagazineTypes.DurabilityBased ? magazineObject.maxAmmo : firearmObject.magazineAttribute.maxMagazineItemStackAmount;
        setAmmoText(player, `Ammo: §l§e<§r§a${ammoCount}/${maxAmmo}§e§l>`);
    }
}

/** @type {Map<string, {text: string, tick: number}>} */
const lastAmmoText = new Map();
const AMMO_TEXT_REFRESH_TICKS = 20; // the action bar fades after a few seconds, so refresh unchanged text this often

/**
 * renewAmmoCount() runs every tick for every player holding a gun. Sending the action bar is a
 * packet each time, so only send when the text changed or the refresh interval passed.
 * @param {Player} player
 * @param {string} text
 */
function setAmmoText(player, text) {
    const last = lastAmmoText.get(player.id);
    const tick = system.currentTick;
    if(last !== undefined && last.text === text && tick - last.tick < AMMO_TEXT_REFRESH_TICKS) { return; }
    player.onScreenDisplay.setActionBar(text);
    lastAmmoText.set(player.id, { text, tick });
}
world.afterEvents.playerLeave.subscribe(eventData => lastAmmoText.delete(eventData.playerId));

export { renewAmmoCount };