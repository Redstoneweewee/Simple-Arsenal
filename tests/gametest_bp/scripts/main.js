import { system, world } from "@minecraft/server";
import { runTests, log } from "./lib.js";
import { load, unload, stats } from "./load.js";
import "./tests/firearms.test.js";
import "./tests/magazines.test.js";
import "./tests/crosshair.test.js";
import "./tests/dropped.test.js";
import "./tests/commands.test.js";

// Driven from the BDS console by tests/harness/bds.py:
//   scriptevent satest:run [nameFilter]
//   scriptevent satest:load <players> <idle|hold|fire|mixed> [x y z]
//   scriptevent satest:stats <begin|end>
//   scriptevent satest:unload
system.afterEvents.scriptEventReceive.subscribe((e) => {
    const arg = e.message.trim();
    try {
        switch (e.id) {
            case "satest:run": runTests(world.getDimension("overworld"), arg); break;
            case "satest:load": {
                const [n, sc, x, y, z] = arg.split(/\s+/);
                const origin = z !== undefined ? { x: Number(x), y: Number(y), z: Number(z) } : undefined;
                load(Number(n) || 8, sc || "mixed", origin);
                break;
            }
            case "satest:stats": stats(arg); break;
            case "satest:unload": unload(); log("UNLOADED"); break;
        }
    } catch (err) {
        log(`ERROR ${e.id}: ${err?.stack ?? err}`);
    }
});

log("tests pack loaded");

