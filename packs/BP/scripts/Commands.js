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
 * Runs a registered command by name (used when Base Pack forwards a command to Premium Pack).
 * @param {string} name
 * @param {Player} [player]
 */
function runCommandByName(name, player) {
    const cmd = commands.find(c => c.name === name);
    if(cmd === undefined) { return; }
    if(cmd.forPlayer === undefined) { cmd.forWorld?.(); }
    else if(player instanceof Player && player.isValid) { cmd.forPlayer(player); }
}

/** @param {import("@minecraft/server").CustomCommandRegistry} registry */
function registerCommands(registry) {
    for(const { name, description, permissionLevel, cheatsRequired = false, forPlayer, forWorld } of commands) {
        try {
            registry.registerCommand({ name, description, permissionLevel, cheatsRequired }, origin => {
                const player = origin.sourceEntity;
                if(forPlayer !== undefined && !(player instanceof Player)) {
                    return { status: CustomCommandStatus.Failure, message: "Only a player can use this command." };
                }
                //A command itself may not change anything in the world, so that happens right after it
                system.run(() => {
                    if(forPlayer === undefined) { forWorld?.(); }
                    else if(player instanceof Player && player.isValid) { forPlayer(player); }
                });
                return { status: CustomCommandStatus.Success };
            });
        }
        catch {}
    }
}

export { registerCommands, runCommandByName };
