import { system, world } from "@minecraft/server";
import { Global } from './Global.js';
import { FirearmIdUtil, FirearmUtil, ItemUtil, SoundsUtil } from './Utilities.js';
import { AnimationLink } from "./AnimationLink.js";

/** @param {import("@minecraft/server").Player} player */
function resetTransientProperties(player) {
    const persistentValues = new Map();
    for(const property in Global.PersistentPlayerDynamicProperties) {
        persistentValues.set(property, player.getDynamicProperty(property));
    }
    player.clearDynamicProperties();
    for(const [key, value] of persistentValues) {
        player.setDynamicProperty(key, value);
    }
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading, false);
    //the client's value is saved with the player: whoever left while firing would come back firing
    AnimationLink.setAndRenew(player, Global.PlayerDynamicProperties.animation.is_shooting, false);
    player.setDynamicProperty(Global.PlayerDynamicProperties.script.isEquipping, false);
    ItemUtil.giveBackTakenMagazine(player);
}

world.afterEvents.playerSpawn.subscribe(eventData => {
    if(eventData.initialSpawn) { resetTransientProperties(eventData.player); }
});

world.beforeEvents.playerLeave.subscribe(eventData => {
    const id = eventData.player.id;
    const equip = Global.playerEquipState.get(id);
    if(equip?.drawSoundTimeoutId !== undefined) { system.clearRun(equip.drawSoundTimeoutId); }
    Global.playerEquipState.delete(id);
    const autoId = Global.playerAutoReloadTimeoutIds.get(id);
    if(autoId !== undefined) { system.clearRun(autoId); }
    Global.playerAutoReloadTimeoutIds.delete(id);
    //runCommand is not allowed in a before event, so stop the spray for the listeners next tick
    system.run(() => SoundsUtil.stopAutoSprayById(id, undefined, false));
});

for(const player of world.getAllPlayers()) {
    resetTransientProperties(player);
    for(const entity of player.dimension.getEntities({ type: "yes:left_click_ability_entity" })) {
        entity.remove();
    }
    system.runTimeout(() => { if(player.isValid) { SoundsUtil.warmUpSprays(player); } }, 20);
}

/**
 * Clears firearm id + ammoCount dynamic properties because those are already saved on the firearm item.
 */
FirearmUtil.clearWorldAmmoCache();
for(const property of world.getDynamicPropertyIds()) {
    if(property.includes("firearmId:")) {
        world.setDynamicProperty(property, undefined);
    }
}

console.log("world Init");
FirearmIdUtil.printFirearmIds();