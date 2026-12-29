import { Player, system } from "@minecraft/server";
import { showCraftingGuide } from '../UI/FirearmsWorkbenchMessages.js';

system.afterEvents.scriptEventReceive.subscribe(eventData => {
    const id = eventData.id;
    const player = eventData.sourceEntity;
    if(id === "yes:guide" && player instanceof Player) {
        showCraftingGuide(player);
    }
});