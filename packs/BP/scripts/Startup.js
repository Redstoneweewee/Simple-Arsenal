import { system, world } from "@minecraft/server";
import { registerCommands } from "./Commands.js";

/**
 * The pack starts here (see manifest.json). While this file loads, the game allows no access to the world yet, only registering.
 * Everything else is loaded by Main.js once the world is there. So nothing here may import other files of the pack at the top.
 */

system.beforeEvents.startup.subscribe(eventData => {
    eventData.blockComponentRegistry.registerCustomComponent("yes:firearms_workbench_interact", {
        onPlayerInteract: e => { import("./UI/FirearmsWorkbenchMessages.js").then(messages => messages.onInteract(e)); }
    });
    registerCommands(eventData.customCommandRegistry);
});

world.afterEvents.worldLoad.subscribe(() => {
    import("./Main.js").catch(error => console.error(`Simple Arsenal could not start: ${error}\n${error?.stack}`));
});
