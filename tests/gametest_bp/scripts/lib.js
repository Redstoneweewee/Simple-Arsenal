// Shared test helpers. Tests are black-box: SA's dynamic properties are private to its pack,
// so tests read what any pack can see: items, entity health, and SA's `yes:*` player properties.
import { system, EquipmentSlot, GameMode, ItemStack, EntityComponentTypes } from "@minecraft/server";
import * as gt from "@minecraft/server-gametest";
import { PLAYER_FLAGS } from "./generated_guns.js";

const TAG = "[SATEST]";
export const log = (msg) => console.warn(`${TAG} ${msg}`);

/** name -> { fn, maxTicks } ; filled at import time, run on demand */
export const registry = new Map();

/**
 * Register an async test. The body awaits test.idle()/until() and throws to fail.
 * Results are logged as "[SATEST] PASS|FAIL <name>" so the harness can read them from the console.
 */
export function satest(name, fn, { maxTicks = 200 } = {}) {
    registry.set(name, { maxTicks });
    gt.registerAsync("satest", name, async (test) => {
        try {
            await fn(test);
            report(name, true);
            test.succeed();
        } catch (e) {
            report(name, false, e?.message ?? String(e));
            throw e;
        }
    })
        .structureName("satest:arena")
        .maxTicks(maxTicks)
        .tag("satest");
}

// ---- run bookkeeping. Tests run one at a time in the same spot (each one replaces the
// previous arena), so results never interfere and the harness can tell when all are done.
let queue = [];
let current;
let counts = { pass: 0, fail: 0 };
let dim;

function report(name, ok, msg = "") {
    if (current?.name !== name) { return; }
    system.clearRun(current.timeout);
    current = undefined;
    ok ? counts.pass++ : counts.fail++;
    log(`${ok ? "PASS" : "FAIL"} ${name}${msg ? " :: " + msg : ""}`);
    system.runTimeout(next, 5); // let the framework finish cleaning up first
}

function next() {
    const name = queue.shift();
    if (name === undefined) { log(`DONE pass=${counts.pass} fail=${counts.fail}`); return; }
    // Framework timeouts don't reach our wrapper; report them ourselves.
    const timeout = system.runTimeout(() => report(name, false, "timed out (no result)"), registry.get(name).maxTicks + 100);
    current = { name, timeout };
    // Finished arenas stay in the world and the next one gets stacked on top of them, so clear
    // old arenas and dropped items first.
    dim.runCommand("gametest clearall");
    dim.runCommand("kill @e[type=item]");
    dim.runCommand("kill @e[type=yes:dropped_firearm]");
    dim.runCommand(`execute positioned 16 -60 16 run gametest run satest:${name}`);
}

/** Run every registered test whose name contains `filter`, sequentially. */
export function runTests(dimension, filter = "") {
    queue = [...registry.keys()].filter((n) => n.includes(filter));
    counts = { pass: 0, fail: 0 };
    dim = dimension;
    log(`RUN ${queue.length} test(s)`);
    next();
}

// ---- game helpers
// The arena floor is at relative y=1 (y=0 is the block above the world's ground), so stand on y=2.
export const FLOOR_Y = 1;

/** Spawn a survival SimulatedPlayer holding `itemId` in hotbar slot 0. */
export function spawnHolding(test, itemId, pos = { x: 3, y: FLOOR_Y + 1, z: 8 }, name = "shooter") {
    const sp = test.spawnSimulatedPlayer(pos, name, GameMode.Survival);
    if (itemId) { sp.setItem(new ItemStack(itemId, 1), 0, true); }
    return sp;
}

/** One of the true/false properties that share the number yes:flags, e.g. flag(sp, "is_aiming") */
export function flag(player, name) {
    const bit = PLAYER_FLAGS.indexOf(name);
    if (bit < 0) { throw new Error(`unknown flag ${name}`); }
    return (player.getProperty("yes:flags") >> bit & 1) === 1;
}

export function offhand(player) {
    return player.getComponent(EntityComponentTypes.Equippable)?.getEquipment(EquipmentSlot.Offhand);
}

export function health(entity) {
    return entity.isValid ? entity.getComponent(EntityComponentTypes.Health)?.currentValue ?? 0 : 0;
}

export function eq(actual, expected, what) {
    if (actual !== expected) { throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`); }
}
