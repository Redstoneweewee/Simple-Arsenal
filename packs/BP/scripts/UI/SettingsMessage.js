import { Player, system, world } from "@minecraft/server";
import { RestrictedSettings } from "../2Definitions/SettingsDefinition";
import * as ui from "@minecraft/server-ui";
import { SettingsTypes } from "../1Enums/SettingsEnums";
import { SettingsList } from "../3Lists/SettingsList";
import { SettingsUtil } from "../UtilitiesInit";
import { FormMarks, FormTitles } from "./FormStyle.js";
import { GoBack, openPage } from "./FormStack.js";

const linkName = `§bwardenmods.com§r`;
const commandName = `§a/sa:settings§r`;

let initialMessage = false;
world.afterEvents.playerSpawn.subscribe(eventData => {
    if(!eventData.initialSpawn || initialMessage) { return; }
    showSettings(eventData.player, initialMessage);
    initialMessage = true;
});
for(const player of world.getAllPlayers()) {
    showSettings(player, initialMessage);
    initialMessage = true;
}

/**
 * @param {Player} player
 * @param {boolean} alreadyShown
 */
function showSettings(player, alreadyShown) {
    const start = player.getViewDirection();
    const intervalID = system.runInterval(() => {
        if(!player.isValid) { system.clearRun(intervalID); return; }
        const vel = player.getVelocity(), view = player.getViewDirection();
        if(!vel.x && !vel.y && !vel.z && start.x === view.x && start.y === view.y && start.z === view.z) { return; }
        system.clearRun(intervalID);
        if(SettingsUtil.getSettingsValue(SettingsTypes.ShowSettingsOnEnterWorld) === 1 && !alreadyShown) {
            showSettingsForm(player);
        }
        else {
            player.sendMessage(`Use '${commandName}' to change settings!`);
            player.sendMessage(`More free add-ons: ${linkName}`);
        }
    });
}

/**
 * The switches flip on the player's screen. They are saved when the form closes, whichever way that happens.
 * @param {Player} player 
 */
function showSettingsForm(player) {
    const settings = Object.values(SettingsList);
    /** @type {boolean[]} */
    let before = [];
    openPage(player, {
        build: hasPrevious => {
            before = settings.map(isOn);
            const form = new ui.ModalFormData().title(FormTitles.Settings).submitButton(hasPrevious ? "Back" : "Done!");
            settings.forEach((setting, i) => {
                const locked = setting instanceof RestrictedSettings && !setting.availabilityTest();
                const mark = locked ? FormMarks.Locked : setting.onlyActive ? FormMarks.Fixed : "";
                form.toggle(mark + setting.displayName, { defaultValue: before[i] });
            });
            return form;
        },
        answer: ({ formValues }) => {
            let changed = false;
            settings.forEach((setting, i) => {
                const value = formValues?.[i];
                //Settings with a mark have no switch in our look, but they do in the game's own look
                if(typeof value !== "boolean" || value === before[i] || setting.onlyActive) { return; }
                SettingsUtil.setSettingsValue(setting, setting.type, value ? 1 : 0);
                changed = true;
            });
            if(changed) { player.sendMessage(`§aSettings saved!§r Use ${commandName} to change them again.`); }
            return GoBack;
        }
    });
}

/** @param {typeof SettingsList[keyof typeof SettingsList]} setting */
function isOn(setting) {
    return SettingsUtil.getSettingsValue(setting.type) === 1;
}

export { showSettingsForm };
