import { Player, system, world } from "@minecraft/server";
import { registerCommands, runCommandByName } from "./Commands.js";

/**
 * The pack starts here (see manifest.json). While this file loads, the game allows no access to the world yet, only registering.
 * Everything else is loaded by Main.js once the world is there. So nothing here may import other files of the pack at the top.
 *
 * Broadcasts "sa:premium_active" on worldLoad so any co-installed Base Pack stands down completely,
 * and handles forwarded workbench/command script events in case Base Pack sits higher in the pack stack.
 */

system.beforeEvents.startup.subscribe(eventData => {
    try {
        eventData.blockComponentRegistry.registerCustomComponent("yes:firearms_workbench_interact", {
            onPlayerInteract: e => { import("./UI/FirearmsWorkbenchMessages.js").then(messages => messages.onInteract(e)); }
        });
    }
    catch {}
    registerCommands(eventData.customCommandRegistry);
});

system.afterEvents.scriptEventReceive.subscribe(eventData => {
    if(eventData.id === "sa:forward_workbench") {
        const player = world.getEntity(eventData.message);
        if(player instanceof Player && player.isValid) {
            import("./UI/FirearmsWorkbenchMessages.js").then(messages => messages.onInteract(/** @type {any} */({ player })));
        }
    }
    else if(eventData.id === "sa:forward_cmd") {
        const [name, playerId] = eventData.message.split("|");
        const entity = playerId ? world.getEntity(playerId) : undefined;
        runCommandByName(name, entity instanceof Player ? entity : undefined);
    }
});

world.afterEvents.worldLoad.subscribe(() => {
    //Signal on tick 0 and tick 1 so any co-installed Base Pack stands down before importing Main.js
    system.sendScriptEvent("sa:premium_active", "1");
    system.run(() => system.sendScriptEvent("sa:premium_active", "1"));
    import("./Main.js").catch(error => console.error(`Simple Arsenal could not start: ${error}\n${error?.stack}`));
});
