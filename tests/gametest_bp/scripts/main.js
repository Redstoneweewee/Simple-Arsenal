import { system, world } from "@minecraft/server";
import { runTests, log } from "./lib.js";
import { load, unload, stats } from "./load.js";
import "./tests/firearms.test.js";
import "./tests/magazines.test.js";

// Driven from the BDS console by tests/harness/bds.py:
//   scriptevent satest:run [nameFilter]
//   scriptevent satest:load <players> <idle|hold|fire|mixed>
//   scriptevent satest:stats <begin|end>
//   scriptevent satest:unload
system.afterEvents.scriptEventReceive.subscribe((e) => {
    const arg = e.message.trim();
    try {
        switch (e.id) {
            case "satest:run": runTests(world.getDimension("overworld"), arg); break;
            case "satest:load": { const [n, sc] = arg.split(/\s+/); load(Number(n) || 8, sc || "mixed"); break; }
            case "satest:stats": stats(arg); break;
            case "satest:unload": unload(); log("UNLOADED"); break;
        }
    } catch (err) {
        log(`ERROR ${e.id}: ${err?.stack ?? err}`);
    }
});

log("tests pack loaded");

