import { Player, system } from "@minecraft/server";
import * as ui from "@minecraft/server-ui";

/**
 * Our own look for forms: packs/RP/ui/server_form.json draws a form by its title and by the marks in its texts.
 * That file is made by tools/build_form_ui.py, which has the same titles, marks and button order.
 */

const FormTitles = {
    Premium:   "Simple Arsenal Premium",
    Settings:  "Simple Arsenal Settings",
    Workbench: "Firearms Workbench",
    Materials: "Simple Arsenal Materials",
    Graph:     "Simple Arsenal Steps",
    Guide:     "Simple Arsenal Guide"
};

/** Color codes that the layout reads and hides. */
const FormMarks = {
    Selected: "§l", //the open tab, the selected item
    Ready:    "§a", //all materials are there
    Bright:   "§f", //not craftable, but not dimmed either
    Fixed:    "§o", //a setting that is always on
    Locked:   "§m", //a setting that needs the full version
    NoTitle:  "§r"  //a second row of the same group, its title stays empty
};

/**
 * Shows a form as soon as the player has no other screen open. After a chat command, the chat is often still closing.
 * @template {ui.ActionFormData | ui.ModalFormData} T
 * @param {Player} player 
 * @param {T} form 
 * @returns {Promise<Awaited<ReturnType<T["show"]>>>} the last answer, "UserBusy" if the player never got free
 */
async function showWhenFree(player, form) {
    let response = await form.show(player);
    for(let i=0; i<40 && response.cancelationReason === ui.FormCancelationReason.UserBusy; i++) {
        await new Promise(resolve => system.runTimeout(() => resolve(undefined), 5));
        if(!player.isValid()) { break; }
        response = await form.show(player);
    }
    return response;
}

export { FormTitles, FormMarks, showWhenFree };
