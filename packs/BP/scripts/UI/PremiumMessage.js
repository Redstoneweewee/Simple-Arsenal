import { Player, system, world } from "@minecraft/server";
import * as ui from "@minecraft/server-ui";
import { FormTitles, showWhenFree } from "./FormStyle.js";
import { showSettingsForm } from "./SettingsMessage.js";

const address = "wardenmods.com/guns";
const SHOWN = "yes:premium_form_shown"; //on the world

let greeted = false;
world.afterEvents.playerSpawn.subscribe(eventData => {
    if(eventData.initialSpawn) { greet(eventData.player); }
});
world.getAllPlayers().forEach(greet);

/**
 * For the first player who joins: the premium form once per world, after that only a line in the chat.
 * @param {Player} player 
 */
function greet(player) {
    if(greeted) { return; }
    greeted = true;
    const start = player.getViewDirection();
    //Waits until the player moves or looks around: before that, the world is still loading on their side
    const intervalID = system.runInterval(() => {
        if(!player.isValid) { system.clearRun(intervalID); return; }
        const speed = player.getVelocity(), view = player.getViewDirection();
        if(!speed.x && !speed.y && !speed.z && start.x === view.x && start.y === view.y && start.z === view.z) { return; }
        system.clearRun(intervalID);
        if(world.getDynamicProperty(SHOWN)) {
            player.sendMessage(`Craft every gun in survival with the full version. It's free: §6${address}`);
            return;
        }
        showPremiumForm(player).then(shown => { if(shown) { world.setDynamicProperty(SHOWN, true); } });
    });
}

/**
 * The look is in packs/RP/ui/server_form.json. The text field is the address: on a PC it can be copied from there.
 * @param {Player} player 
 * @returns {Promise<boolean>} whether the player got to see it
 */
async function showPremiumForm(player) {
    const response = await showWhenFree(player, new ui.ModalFormData()
        .title(FormTitles.Premium)
        .textField("Craft every gun in survival!\nThe full version is free:", address, { defaultValue: address })
        .submitButton("Settings"));
    if(response.cancelationReason === ui.FormCancelationReason.UserBusy) { return false; }
    if(!response.canceled) { showSettingsForm(player); }
    return true;
}

export { showPremiumForm };
