import { CommandPermissionLevel, Player, PlayerPermissionLevel, system, world } from "@minecraft/server";
import * as ui from "@minecraft/server-ui";
import { FormTitles } from "./FormStyle.js";
import { GoBack, openPage } from "./FormStack.js";
import { showSettingsForm } from "./SettingsMessage.js";
import { showCraftingGuide } from "./FirearmsWorkbenchMessages.js";

const address = "wardenmods.com/guns";

/** @type {Set<string>} ids of the players who are in the world and were greeted: a player can be in the list below and spawn after it */
const greeted = new Set();
world.afterEvents.playerSpawn.subscribe(eventData => {
    if(eventData.initialSpawn) { greet(eventData.player); }
});
world.afterEvents.playerLeave.subscribe(eventData => { greeted.delete(eventData.playerId); });
world.getAllPlayers().forEach(greet);

/**
 * The premium form, every time a player joins. It stops when the full version replaces this pack, which doesn't have this file.
 * @param {Player} player 
 */
function greet(player) {
    if(greeted.has(player.id)) { return; }
    greeted.add(player.id);
    const start = player.getViewDirection();
    //Waits until the player moves or looks around: before that, the world is still loading on their side
    const intervalID = system.runInterval(() => {
        if(!player.isValid) { system.clearRun(intervalID); return; }
        const speed = player.getVelocity(), view = player.getViewDirection();
        if(!speed.x && !speed.y && !speed.z && start.x === view.x && start.y === view.y && start.z === view.z) { return; }
        system.clearRun(intervalID);
        showPremiumForm(player);
    });
}

/**
 * The look is in packs/RP/ui/server_form.json. It shows the third button as a text box: on a PC the address can be copied from there.
 * @param {Player} player 
 */
function showPremiumForm(player) {
    openPage(player, {
        build: () => new ui.ActionFormData()
            .title(FormTitles.Premium)
            .body("Download the FREE upgrade to craft every gun in survival!")
            .button("Gun guide!")
            .button("Settings!")
            .button(address)
            .button("Got it!"),
        answer: ({ selection }) => {
            if(selection === 0) { showCraftingGuide(player); }
            else if(selection === 1 && canChangeSettings(player)) { showSettingsForm(player); }
            else if(selection === 1) { player.sendMessage("Only operators can change the settings of this world."); return GoBack; }
            else if(selection === 3) { return GoBack; }
            //Where our look is missing, because another add-on has its own, the address is a plain button that does nothing
        },
        onClose: hasPrevious => {
            if(!hasPrevious && player.isValid) {
                player.sendMessage("§e[Simple Arsenal]§r Custom commands use §a/sa:§r — use §a/sa:guide§r for the crafting guide and §a/sa:menu§r to see the menu again!");
            }
        }
    });
}

/**
 * The same players who can use /sa:settings
 * @param {Player} player 
 */
function canChangeSettings(player) {
    return player.commandPermissionLevel >= CommandPermissionLevel.GameDirectors || player.playerPermissionLevel === PlayerPermissionLevel.Operator;
}

export { showPremiumForm };
