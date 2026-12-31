import { Player } from "@minecraft/server";
import { FirearmUtil, ItemUtil } from '../Utilities.js';

/**
 * 
 * @param {Player} player 
 */
function offhandStackCheck(player) {
    const firearmObject = FirearmUtil.getSelectedFirearm(player);
    if(firearmObject === undefined) { return; }
    const offhandItemStack = ItemUtil.getOffhandItemStack(player);
    if(offhandItemStack === undefined) { return; }
    if(offhandItemStack.amount > firearmObject.magazineAttribute.maxMagazineItemStackAmount && !FirearmUtil.isSwitchingFirearm(player)) {
        ItemUtil.moveOldOffhandItemOff(player, firearmObject.magazineAttribute.maxMagazineItemStackAmount);
    }
}

//---------------------- Ran in Main.js ----------------------
export { offhandStackCheck };
//---------------------- Ran in Main.js ----------------------