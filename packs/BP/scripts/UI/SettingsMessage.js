import { Player } from "@minecraft/server";
import { RestrictedSettings } from "../2Definitions/SettingsDefinition";
import * as ui from "@minecraft/server-ui";
import { SettingsList } from "../3Lists/SettingsList";
import { SettingsUtil } from "../UtilitiesInit";
import { FormMarks, FormTitles, showWhenFree } from "./FormStyle.js";

const functionName = `§a/function SAR_settings§r`;

/**
 * Every click is saved at once, and the form comes back until the player closes it. The layout reads what a name ends with (": On", ": Off") and draws a switch for it.
 * @param {Player} player 
 * @param {boolean} [changed]
 */
function showSettingsForm(player, changed = false) {
    const settings = Object.values(SettingsList);
    const form = new ui.ActionFormData().title(FormTitles.Settings);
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
        const setting = settings[response.selection];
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
