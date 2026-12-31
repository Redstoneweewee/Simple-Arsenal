import { Player } from "@minecraft/server";
import { Global } from "./Global";

class AnimationLink {
    /**
     * @param {Player} player
     */
    static renewAllPlayerClientAnimationVariables(player) {
        for(const property in Global.PlayerDynamicProperties.animation) {
            const dynamicValue = player.getDynamicProperty(property);
            if(dynamicValue === undefined) { continue; }
            // @ts-ignore
            player.setProperty("yes:" + property, dynamicValue);
        }
    }

    /**
     * @param {Player} player
     * @param {string} propertyEnum
     * @param {boolean|number|string} [value]
     */
    static renewClientAnimationVariable(player, propertyEnum, value) {
        const dynamicValue = value !== undefined ? value : player.getDynamicProperty(propertyEnum);
        if(dynamicValue === undefined) { return; }
        // @ts-ignore
        player.setProperty("yes:" + propertyEnum, dynamicValue);
    }

    /**
     * Sets both the player dynamic property and its synced client entity property without an extra native read.
     * @param {Player} player
     * @param {string} propertyEnum
     * @param {boolean|number|string} value
     */
    static setAndRenew(player, propertyEnum, value) {
        player.setDynamicProperty(propertyEnum, value);
        // @ts-ignore
        player.setProperty("yes:" + propertyEnum, value);
    }
}

export { AnimationLink };