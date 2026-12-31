import { Player, system } from "@minecraft/server";
import * as ui from "@minecraft/server-ui";

/**
 * Every form of the pack opens with openPage(), never with form.show(). The rules are in FORMS.md.
 * The pages of a player lie on top of each other: a page that another page opens comes on top of it, and closing a page shows the one below again.
 */

/**
 * What a page returns from answer() when it is finished, for example after "Got it!". The page below shows again, or none if it was the only one.
 */
const GoBack = Symbol("GoBack");

/**
 * @typedef {ui.ActionFormData | ui.ModalFormData} Form
 *
 * @typedef {{
 * build:  (hasPrevious: boolean) => Form, //runs every time the page shows, so it is always up to date. What the player had selected has to be kept outside of it
 * answer: (response: any) => (typeof GoBack | void), //not called when the player closes the page. Opens other pages with openPage(). If it opens none, the page shows again
 * onClose?: (hasPrevious: boolean) => void //called once when the page finishes (closed or returned GoBack)
 * }} Page
 */

/** @type {Map<string, Page[]>} the pages of the players whose answer is being worked on, by player id */
const answering = new Map();
/** @type {Map<string, number>} how many forms wait for an answer of each player, by player id */
const waiting = new Map();

/**
 * Shows a page, on top of the page that opens it.
 * @param {Player} player 
 * @param {Page} page 
 */
async function openPage(player, page) {
    const below = answering.get(player.id);
    if(below !== undefined) { below.push(page); return; } //the loop below shows it next

    const pages = [page];
    while(pages.length > 0) {
        const current = pages[pages.length - 1];
        const response = await showWhenFree(player, current.build(pages.length > 1));
        if(response === undefined) { return; }

        let isFinished = response.canceled;
        if(!isFinished) {
            answering.set(player.id, pages);
            try { isFinished = current.answer(response) === GoBack; }
            finally { answering.delete(player.id); }
        }
        if(isFinished) {
            pages.splice(pages.indexOf(current), 1);
            current.onClose?.(pages.length > 0);
        }
    }
}

/**
 * Shows a form as soon as the player has no other screen open. After a chat command, the chat is often still closing.
 * @param {Player} player 
 * @param {Form} form 
 * @returns {Promise<any>} undefined if the player never saw it
 */
async function showWhenFree(player, form) {
    for(let i=0; i<40 && player.isValid; i++) {
        const response = await showOnce(player, form);
        if(response?.cancelationReason !== ui.FormCancelationReason.UserBusy) { return response; }
        //One of our own pages is open, for example because the workbench was used twice at once
        if((waiting.get(player.id) ?? 0) > 0) { return undefined; }
        await new Promise(resolve => system.runTimeout(() => resolve(undefined), 5));
    }
    return undefined;
}

/**
 * @param {Player} player 
 * @param {Form} form 
 * @returns {Promise<any>} undefined if the player left the world
 */
async function showOnce(player, form) {
    const id = player.id;
    waiting.set(id, (waiting.get(id) ?? 0) + 1);
    try { return await form.show(player); }
    catch(error) {
        if(error instanceof ui.FormRejectError && error.reason === ui.FormRejectReason.PlayerQuit) { return undefined; }
        throw error;
    }
    finally {
        const left = (waiting.get(id) ?? 1) - 1;
        if(left > 0) { waiting.set(id, left); }
        else { waiting.delete(id); }
    }
}

export { GoBack, openPage };
