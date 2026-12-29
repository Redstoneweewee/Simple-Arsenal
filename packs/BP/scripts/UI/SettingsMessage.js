import { Player, system, world } from "@minecraft/server";
import { RestrictedSettings } from "../2Definitions/SettingsDefinition";
import { Vector3 } from "../Math/Vector3";
import * as ui from "@minecraft/server-ui";
import { SettingsTypes } from "../1Enums/SettingsEnums";
import { SettingsList } from "../3Lists/SettingsList";
import { SettingsUtil } from "../UtilitiesInit";
import { FormMarks, FormTitles, showWhenFree } from "./FormStyle.js";
import { showCraftingGuide } from "./FirearmsWorkbenchMessages.js";

const linkName = `§bwardenmods.com§r`;
const functionName = `§a/function SAR_settings§r`;

let initialMessage = false;
world.afterEvents.playerSpawn.subscribe(evetData => {
    if(!evetData.initialSpawn || initialMessage) { return; }
    const player = evetData.player;
    showSettings(player, initialMessage);
    initialMessage = true;
});
world.getAllPlayers().forEach(player => {
    showSettings(player, initialMessage);
    initialMessage = true;
});


function showSettings(player, initialMessage) {
    const iVD = player.getViewDirection();
    const intervalID = system.runInterval(() => {
        // Player left before moving: stop, or this interval throws every tick forever.
        if(!player.isValid()) { system.clearRun(intervalID); return; }
        const speed = new Vector3(player.getVelocity().x, player.getVelocity().y, player.getVelocity().z).length();
        const vD = player.getViewDirection();
        if(speed > 0 || iVD.x !== vD.x || iVD.y !== vD.y || iVD.z !== vD.z) {
            if(SettingsUtil.getSettingsValue(SettingsTypes.ShowSettingsOnEnterWorld) === 1 && !initialMessage) {
                showSettingsForm(player);
            }
            else {
                player.sendMessage(`Use '${functionName}' to change settings!`);
                player.sendMessage(`More free add-ons: ${linkName}`);
            }
            system.clearRun(intervalID);
        }
    });
}

/**
 * Every click is saved at once, and the form comes back until the player closes it. The layout reads what a name ends with (": On", ": Off" or "...") and draws a switch for it.
 * @param {Player} player 
 * @param {boolean} [changed]
 */
function showSettingsForm(player, changed = false) {
    const settings = Object.values(SettingsList);
    const form = new ui.ActionFormData().title(FormTitles.Settings);
    form.button("How to make guns...");
    for(const setting of settings) {
        const locked = setting instanceof RestrictedSettings && !setting.availabilityTest();
        if(locked) { form.button(FormMarks.Locked + setting.displayName); }
        else if(setting.onlyActive) { form.button(FormMarks.Fixed + setting.displayName); }
        else { form.button(`${setting.displayName}: ${isOn(setting) ? "On" : "Off"}`); }
    }

    showWhenFree(player, form).then(response => {
        if(response.canceled || response.selection === undefined) {
            if(changed) { player.sendMessage(`§aSettings saved.§r Use ${functionName} to change them again.`); }
            return;
        }
        if(response.selection === 0) { showCraftingGuide(player); return; }
        const setting = settings[response.selection - 1];
        //Settings with a mark are no buttons in our look, but they are in the game's own look
        if(setting === undefined || setting.onlyActive) { showSettingsForm(player, changed); return; }
        SettingsUtil.setSettingsValue(setting, setting.type, isOn(setting) ? 0 : 1);
        showSettingsForm(player, true);
    });
}

/** @param {typeof SettingsList[keyof typeof SettingsList]} setting */
function isOn(setting) {
    return SettingsUtil.getSettingsValue(setting.type) === 1;
}

export { showSettingsForm };
