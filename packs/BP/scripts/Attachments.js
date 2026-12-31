import { ItemStack } from "@minecraft/server";

/*
 * What is mounted on a gun, as one text that the gun item keeps in its dynamic property "attachments": one character for each slot in the order below, NONE for an empty one.
 * The letters a to z and A to Z number the attachments of a slot. There are none in this version, so every gun has an empty text and shows as it is.
 * The dropped gun (DroppedFirearms.js) and the display beside the hotbar (AmmoText.js) both read it here. ADDING_A_GUN.md says what an attachment needs to appear there.
 */
const PROPERTY = "attachments"; // not in Global.FirearmDynamicProperties, because those have to be set on every gun
const NONE = ".";

/** Also the names of the properties of yes:dropped_firearm ("yes:optic") and part of the names of the HUD pictures. */
const AttachmentSlots = ["optic", "barrel", "under1", "under2", "side1", "side2", "stock"];
const EMPTY_ATTACHMENTS = NONE.repeat(AttachmentSlots.length);

/**
 * @param {ItemStack} itemStack a gun
 * @returns {string} always one character for each slot
 */
function getAttachments(itemStack) {
    const text = itemStack.getDynamicProperty(PROPERTY);
    if(typeof text !== "string" || text.length === 0) { return EMPTY_ATTACHMENTS; }
    return text.replace(/[^a-zA-Z]/g, NONE).padEnd(AttachmentSlots.length, NONE).slice(0, AttachmentSlots.length);
}

/**
 * @param {string} letter
 * @returns {number} a is 1, z is 26, A is 27, an empty slot is 0
 */
function getAttachmentNumber(letter) {
    return letter === NONE ? 0 : letter >= "a" ? letter.charCodeAt(0) - 96 : letter.charCodeAt(0) - 38;
}

export { AttachmentSlots, getAttachments, getAttachmentNumber };
