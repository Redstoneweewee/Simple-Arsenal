import { system, world } from "@minecraft/server";
import { registerCommands } from "./Commands.js";

/**
 * The pack starts here (see manifest.json). While this file loads, the game allows no access to the world yet, only registering.
 * Everything else is loaded by Main.js once the world is there. So nothing here may import other files of the pack at the top.
 *
 * If the Premium Pack is also active in the same world, it broadcasts "sa:premium_active" on worldLoad.
 * When that happens, Base Pack stands down completely (never importing Main.js) and forwards any workbench/command calls
 * it happened to register first over to Premium Pack.
 */
let premiumActive = false;
system.afterEvents.scriptEventReceive.subscribe(eventData => {
    if(eventData.id === "sa:premium_active") { premiumActive = true; }
});

system.beforeEvents.startup.subscribe(eventData => {
    try {
        eventData.blockComponentRegistry.registerCustomComponent("yes:firearms_workbench_interact", {
            onPlayerInteract: e => {
                if(premiumActive) {
                    if(e.player) { system.sendScriptEvent("sa:forward_workbench", e.player.id); }
                    return;
                }
                import("./UI/FirearmsWorkbenchMessages.js").then(messages => messages.onInteract(e));
            }
        });
    }
    catch {}
    registerCommands(eventData.customCommandRegistry, () => premiumActive);
});

world.afterEvents.worldLoad.subscribe(() => {
    //Wait 2 ticks so Premium Pack's "sa:premium_active" signal arrives first regardless of pack stack order
    system.runTimeout(() => {
        if(premiumActive) { return; }
        import("./Main.js").catch(error => console.error(`Simple Arsenal could not start: ${error}\n${error?.stack}`));
    }, 2);
});
