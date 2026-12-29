import { BlockComponentPlayerInteractEvent } from "@minecraft/server";
import { showPremiumForm } from "./PremiumMessage.js";

//exported to Customcomponents/Components.js

/**
 * @param {BlockComponentPlayerInteractEvent} eventData 
 */
function onInteract(eventData) {
    if(eventData.player !== undefined) { showPremiumForm(eventData.player); }
}

export { onInteract };
