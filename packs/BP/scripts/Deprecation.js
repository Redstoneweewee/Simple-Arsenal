import { EntityComponentTypes, EntityInventoryComponent, ItemStack, Player, system, world } from "@minecraft/server";
import { Global } from "./Global.js";
import { FirearmIdUtil, FirearmNameUtil, FirearmStateUtil, FirearmUtil, ItemUtil } from "./Utilities.js";
import { MagazineTypeIds } from "./1Enums/MagazineEnums.js";

/**
 * Items from older versions that are no longer used, and what becomes of them.
 * Their item files must stay (hidden from the creative inventory): the game deletes an item that it no longer knows,
 * before any script can see it.
 * rounds: how many rounds a full one holds. One item of `into` is given per round that is left.
 * @type {Record<string, { into: typeof MagazineTypeIds[keyof typeof MagazineTypeIds], rounds: number }>}
 */
const DeprecatedMagazines = {
    "yes:shotgun_magazine_6":       { into: MagazineTypeIds.ShotgunShell, rounds: 6 },
    "yes:shotgun_magazine_6_empty": { into: MagazineTypeIds.ShotgunShell, rounds: 0 }
};
const SCAN_INTERVAL = 10; //ticks

/** Players whose inventory has been searched since they joined. @type {Set<string>} */
const searchedPlayers = new Set();
world.afterEvents.playerLeave.subscribe(eventData => { searchedPlayers.delete(eventData.playerId); });

/**
 * @param {ItemStack} itemStack
 * @returns {ItemStack|undefined} nothing if there are no rounds left in it
 */
function convertMagazine(itemStack) {
    const { into, rounds } = DeprecatedMagazines[itemStack.typeId];
    const roundsLeft = rounds === 0 ? 0 : Math.min(rounds, ItemUtil.tryGetDurability(itemStack) ?? rounds);
    const amount = roundsLeft * itemStack.amount;
    if(amount <= 0) { return; }
    //a whole stack (10 batches of 6) fits into one stack of shells, so there is never anything left over
    const converted = new ItemStack(into, 1);
    converted.amount = Math.min(amount, converted.maxAmount);
    return converted;
}

/**
 * A firearm remembers which magazine is in it. Changes that too, or it would bring back the old magazine when it is held.
 * Also adds the stats to guns that don't have the current ones yet.
 * @param {Player} player
 * @param {number} slotIndex
 */
function tryConvertFirearm(player, slotIndex) {
    const slot = getContainer(player)?.getSlot(slotIndex);
    const itemStack = slot?.getItem();
    const firearmObject = FirearmUtil.getFirearmObjectFromItemStack(itemStack);
    if(slot === undefined || itemStack === undefined || firearmObject === undefined) { return; }
    const deprecated = DeprecatedMagazines[FirearmStateUtil.getMagazineTypeId(itemStack)];
    if(deprecated === undefined) {
        if(slotIndex !== player.selectedSlotIndex) { FirearmNameUtil.tryRenewStats(slot, itemStack, firearmObject); }
        return;
    }

    const firearmId = FirearmIdUtil.getFirearmId(itemStack);
    const ammoCount = FirearmUtil.getWorldAmmoUsingId(firearmId) ?? FirearmUtil.getItemAmmoUsingItemStack(itemStack) ?? 0;
    const isEmpty = ammoCount <= 0 || FirearmStateUtil.isMagazineEmpty(itemStack);
    if(isEmpty && slotIndex === player.selectedSlotIndex) {
        FirearmUtil.setFirearmMagazineToNone(player, slot, firearmId, false);
        return;
    }
    slot.setDynamicProperty(Global.FirearmDynamicProperties.magazineTypeId, isEmpty ? MagazineTypeIds.None : deprecated.into);
    slot.setDynamicProperty(Global.FirearmDynamicProperties.isMagazineEmpty, false);
    FirearmNameUtil.renewFirearmName(slot, firearmObject);
}

/**
 * @param {Player} player
 */
function getContainer(player) {
    const inventory = player.getComponent(EntityComponentTypes.Inventory);
    return inventory instanceof EntityInventoryComponent ? inventory.container : undefined;
}

/**
 * Has to run before the held firearm puts its magazine into the offhand.
 * @param {Player} player
 */
function convertHeldFirearm(player) {
    tryConvertFirearm(player, player.selectedSlotIndex);
}

/**
 * Converts everything in the inventory and the offhand: right after joining, then twice per second, which also catches what is
 * picked up or taken out of a chest, an ender chest or a shulker box.
 * @param {Player} player
 */
function convertDeprecatedItems(player) {
    if(searchedPlayers.has(player.id) && system.currentTick % SCAN_INTERVAL !== 0) { return; }
    const container = getContainer(player);
    if(container === undefined) { return; }
    searchedPlayers.add(player.id);

    for(let i=0; i<container.size; i++) {
        const itemStack = container.getItem(i);
        if(itemStack === undefined) { continue; }
        if(itemStack.typeId in DeprecatedMagazines) {
            container.setItem(i, convertMagazine(itemStack));
            ItemUtil.invalidateHeldItem(player);
        }
        else { tryConvertFirearm(player, i); }
    }
    const offhandSlot = ItemUtil.getPlayerOffhandContainerSlot(player);
    const offhandItemStack = offhandSlot?.getItem();
    if(offhandItemStack !== undefined && offhandItemStack.typeId in DeprecatedMagazines) {
        offhandSlot?.setItem(convertMagazine(offhandItemStack));
    }
}

//---------------------- Ran in Main.js and HoldDetection.js ----------------------
export { convertDeprecatedItems, convertHeldFirearm };
