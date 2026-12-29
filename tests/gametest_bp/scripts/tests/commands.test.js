import { world } from "@minecraft/server";
import { satest, spawnHolding, eq } from "../lib.js";

// That they work without cheats and for guests can only be seen in the real game: a script runs commands with all rights.
for (const command of ["sa:guide", "sa:settings"]) {
    satest(`command_${command.slice(3)}_is_for_players_only`, async (test) => {
        const sp = spawnHolding(test, "yes:m4a1");
        await test.idle(20);
        eq(sp.runCommand(command).successCount, 1, `${command} by a player`);
        let count = 0;
        try { count = world.getDimension("overworld").runCommand(command).successCount; } catch { /* a refused command may also throw */ }
        eq(count, 0, `${command} by the world`);
        await test.idle(10); // an error while the form is built shows up in the server log
    });
}
