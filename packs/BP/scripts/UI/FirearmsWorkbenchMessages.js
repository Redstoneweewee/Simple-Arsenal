import { BlockComponentPlayerInteractEvent } from "@minecraft/server";
import { SettingsList } from "../3Lists/SettingsList.js";
import { SettingsUtil } from "../UtilitiesInit.js";
import { SoundsUtil } from "../Utilities.js";

//exported to Customcomponents/Components.js



/**
 * @param {BlockComponentPlayerInteractEvent} eventData 
 */
function onInteract(eventData) {
    const player = eventData.player;
    if(player === undefined) { return; }
    player.sendMessage(SettingsList.CraftingRecipes.restrictedMessageText);
    SettingsUtil.sendDownloadMessage(player);
    SoundsUtil.playErrorSound(player);
}

export { onInteract };