import { Player, world } from "@minecraft/server";
import { Global } from "./Global";
import { PlayerFlags } from "./1Enums/PlayerFlagEnums.js";

const flagsProperty = "yes:flags";
const PLAYER_FLAG_BITS = new Map(PlayerFlags.map((name, bit) => [name, 1 << bit]));

/**
 * What was last sent as "yes:flags". It has to be remembered here: getProperty() still gives the old
 * value until the next tick, so several flags that change in one tick would overwrite each other.
 * `key: player.id {string}`, `value: flags {number}`
 * @type {Map<string, number>}
 */
const sentFlags = new Map();

world.afterEvents.playerLeave.subscribe(eventData => {
    sentFlags.delete(eventData.playerId);
});

class AnimationLink {
    /**
     * @param {Player} player
     */
    static renewAllPlayerClientAnimationVariables(player) {
        for(const property in Global.PlayerDynamicProperties.animation) {
            AnimationLink.renewClientAnimationVariable(player, property);
        }
    }

    /**
     * Sends a player dynamic property to the resource pack. The ones in PlayerFlags share "yes:flags", all others have their own property.
     * @param {Player} player 
     * @param {string} propertyEnum 
     * @param {boolean|number|string} [value]
     */
    static renewClientAnimationVariable(player, propertyEnum, value) {
        const dynamicValue = value !== undefined ? value : player.getDynamicProperty(propertyEnum);
        if(dynamicValue === undefined) { return; }

        const mask = PLAYER_FLAG_BITS.get(propertyEnum);
        if(mask === undefined) {
            // @ts-ignore
            player.setProperty("yes:" + propertyEnum, dynamicValue);
            return;
        }
        const oldFlags = sentFlags.get(player.id) ?? Number(player.getProperty(flagsProperty));
        const flags = dynamicValue ? oldFlags | mask : oldFlags & ~mask;
        player.setProperty(flagsProperty, flags);
        sentFlags.set(player.id, flags);
    }

    /**
     * Sets both the player dynamic property and its synced client entity property without an extra native read.
     * @param {Player} player
     * @param {string} propertyEnum
     * @param {boolean|number|string} value
     */
    static setAndRenew(player, propertyEnum, value) {
        player.setDynamicProperty(propertyEnum, value);
        AnimationLink.renewClientAnimationVariable(player, propertyEnum, value);
    }
}

export { AnimationLink };
