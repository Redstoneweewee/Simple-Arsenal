import { CommandPermissionLevel, CustomCommandStatus, Player, system, world } from "@minecraft/server";

/**
 * Commands of the pack. They work without cheats, and unlike functions they are suggested in the chat with their description.
 * The other files are imported when a command runs: this file loads before there is a world.
 */

/**
 * @typedef {Object} Command
 * @property {string} name
 * @property {string} description
 * @property {CommandPermissionLevel} permissionLevel
 * @property {boolean} [cheatsRequired] not needed unless set
 * @property {(player: Player) => void} [forPlayer] only a player can run it
 * @property {() => void} [forWorld]
 */

/** @type {Command[]} */
const commands = [
    {
        name: "sa:menu",
        description: "Simple Arsenal: download link of the free full version, gun guide and settings",
        permissionLevel: CommandPermissionLevel.Any,
        forPlayer: player => { import("./UI/PremiumMessage.js").then(ui => ui.showPremiumForm(player)); }
    },
    {
        name: "sa:guide",
        description: "Simple Arsenal: how to make every gun, magazine and ammo",
        permissionLevel: CommandPermissionLevel.Any,
        forPlayer: player => { import("./UI/FirearmsWorkbenchMessages.js").then(ui => ui.showCraftingGuide(player)); }
    },
    {
        //The settings count for the whole world, so guests can't change them
        name: "sa:settings",
        description: "Simple Arsenal: change the settings of this world",
        permissionLevel: CommandPermissionLevel.GameDirectors,
        forPlayer: player => { import("./UI/SettingsMessage.js").then(ui => ui.showSettingsForm(player)); }
    },
    {
        name: "sa:print_ids",
        description: "Simple Arsenal, for testing: write all gun ids to the content log",
        permissionLevel: CommandPermissionLevel.GameDirectors,
        cheatsRequired: true,
        forWorld: () => { import("./Utilities.js").then(({ FirearmIdUtil }) => FirearmIdUtil.printFirearmIds()); }
    },
    {
        name: "sa:reset",
        description: "Simple Arsenal, for testing: delete everything the pack has saved in this world",
        permissionLevel: CommandPermissionLevel.GameDirectors,
        cheatsRequired: true,
        forWorld: () => {
            world.clearDynamicProperties();
            import("./Utilities.js").then(({ FirearmUtil }) => FirearmUtil.clearWorldAmmoCache());
        }
    }
];

/**
 * @param {import("@minecraft/server").CustomCommandRegistry} registry
 * @param {() => boolean} [isOverridden] - true when Premium Pack is active in the same world
 */
function registerCommands(registry, isOverridden) {
    for(const { name, description, permissionLevel, cheatsRequired = false, forPlayer, forWorld } of commands) {
        try {
            registry.registerCommand({ name, description, permissionLevel, cheatsRequired }, origin => {
                const player = origin.sourceEntity;
                if(forPlayer !== undefined && !(player instanceof Player)) {
                    return { status: CustomCommandStatus.Failure, message: "Only a player can use this command." };
                }
                //A command itself may not change anything in the world, so that happens right after it
                system.run(() => {
                    if(isOverridden?.()) {
                        if(name === "sa:menu") {
                            if(player instanceof Player && player.isValid) {
                                player.sendMessage("§aSimple Arsenal Premium Pack is active!§r Use §a/sa:guide§r for the crafting guide or §a/sa:settings§r for settings.");
                            }
                            return;
                        }
                        system.sendScriptEvent("sa:forward_cmd", `${name}|${player instanceof Player ? player.id : ""}`);
                        return;
                    }
                    if(forPlayer === undefined) { forWorld?.(); }
                    else if(player instanceof Player && player.isValid) { forPlayer(player); }
                });
                return { status: CustomCommandStatus.Success };
            });
        }
        catch {}
    }
}

export { registerCommands };
