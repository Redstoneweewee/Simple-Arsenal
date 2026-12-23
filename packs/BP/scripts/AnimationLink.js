import { Player, world } from "@minecraft/server";
import { Global } from "./Global";
import { PlayerFlags } from "./1Enums/PlayerFlagEnums.js";

const flagsProperty = "yes:flags";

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
     */
    static renewClientAnimationVariable(player, propertyEnum) {
        const dynamicValue = player.getDynamicProperty(propertyEnum);
        if(dynamicValue === undefined) { return; }

        const bit = PlayerFlags.indexOf(propertyEnum);
        if(bit === -1) {
            // @ts-ignore
            player.setProperty("yes:"+propertyEnum, dynamicValue);
            return;
        }
        const oldFlags = sentFlags.get(player.id) ?? Number(player.getProperty(flagsProperty));
        const flags = dynamicValue ? oldFlags | (1 << bit) : oldFlags & ~(1 << bit);
        player.setProperty(flagsProperty, flags);
        sentFlags.set(player.id, flags);
    }
}

export { AnimationLink };
