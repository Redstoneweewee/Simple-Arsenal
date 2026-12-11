// Load generator for profiling: N SimulatedPlayers doing gun things until unloaded.
import { system, world, GameMode, ItemStack } from "@minecraft/server";
import { spawnSimulatedPlayer } from "@minecraft/server-gametest";
import { collectPluginStats, collectRuntimeStats } from "@minecraft/debug-utilities";
import { log } from "./lib.js";

const AUTO = [["yes:ak47", "yes:ar_magazine_30"], ["yes:p90", "yes:p90_magazine_50"], ["yes:ump45", "yes:smg_magazine_24"], ["yes:m4a1", "yes:ar_magazine_30"]];
const SEMI = [["yes:desert_eagle", "yes:pistol_magazine_8"], ["yes:ar15", "yes:dmr_magazine_15"], ["yes:awm", "yes:sniper_magazine_6"], ["yes:remington870", "yes:shotgun_shell"]];
const SCOPED = [["yes:mk13", "yes:sniper_magazine_3"], ["yes:hk417", "yes:dmr_magazine_15"]];

let bots = [];
let loop;

/** roles: idle = empty hands, holder = gun out, aimer = sneaking with scope, auto = holds fire, semi = clicks */
function rolesFor(scenario, i) {
    if (scenario === "idle") { return "idle"; }
    if (scenario === "hold") { return "holder"; }
    if (scenario === "fire") { return i % 2 ? "semi" : "auto"; }
    return ["holder", "aimer", "auto", "semi"][i % 4]; // mixed
}

/** origin: optional {x,y,z}; bots spawn in a small grid there instead of the test area. */
export function load(count, scenario, origin) {
    unload();
    const dim = world.getDimension("overworld");
    for (let i = 0; i < count; i++) {
        const role = rolesFor(scenario, i);
        const loc = origin
            ? { dimension: dim, x: origin.x + (i % 4), y: origin.y, z: origin.z + Math.floor(i / 4) }
            : { dimension: dim, x: 20 + (i % 8) * 4, y: -60, z: 20 + Math.floor(i / 8) * 6 };
        const sp = spawnSimulatedPlayer(loc, `bot${i}`, GameMode.Survival);
        const pool = role === "auto" ? AUTO : role === "aimer" ? SCOPED : SEMI;
        const [gun, mag] = pool[i % pool.length];
        if (role !== "idle") {
            sp.setItem(new ItemStack(gun, 1), 0, true);
            sp.setItem(new ItemStack(mag, mag === "yes:shotgun_shell" ? 32 : 8), 1, false); // spare ammo so reloads happen
        }
        bots.push({ sp, role });
    }
    let t = 0;
    loop = system.runInterval(() => {
        t++;
        for (const { sp, role } of bots) {
            if (!sp.isValid) { continue; }
            // everyone strafes a little so movement/direction code runs
            sp.moveRelative(Math.sin((t + sp.name.length) / 20), 0, 0.5);
            if (role === "aimer") { sp.isSneaking = true; }
            else if (role === "auto") {
                if (t % 60 === 1) { sp.useItemInSlot(0); }       // hold the trigger ~2.5 s
                if (t % 60 === 50) { sp.stopUsingItem(); }
            } else if (role === "semi") {
                if (t % 10 === 1) { sp.useItemInSlot(0); }
                if (t % 10 === 4) { sp.stopUsingItem(); }
            }
        }
    });
    log(`LOAD READY players=${count} scenario=${scenario}`);
}

export function unload() {
    if (loop !== undefined) { system.clearRun(loop); loop = undefined; }
    for (const { sp } of bots) { try { if (sp.isValid) { sp.disconnect(); } } catch { } }
    bots = [];
}

// ---- stats: TPS and worst tick gap over a window, plus per-pack native handle counts
let window;
export function stats(phase) {
    if (phase === "begin") {
        const s = { tick0: system.currentTick, t0: Date.now(), last: Date.now(), gaps: [] };
        s.id = system.runInterval(() => { const now = Date.now(); s.gaps.push(now - s.last); s.last = now; });
        window = s;
        return;
    }
    if (!window) { return; }
    system.clearRun(window.id);
    const ticks = system.currentTick - window.tick0;
    const secs = (Date.now() - window.t0) / 1000;
    const gaps = window.gaps.slice(1).sort((a, b) => a - b);
    const pct = (p) => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))] ?? 0;
    log(`STATS tps=${(ticks / secs).toFixed(2)} ticks=${ticks} secs=${secs.toFixed(1)} tick_ms_p50=${pct(0.5)} p95=${pct(0.95)} max=${gaps.at(-1) ?? 0}`);
    const rt = collectRuntimeStats();
    log(`STATS memory_used_kb=${Math.round(rt.memoryUsedSize / 1024)} objects=${rt.objectCount} strings=${rt.stringCount}`);
    for (const p of collectPluginStats().plugins) {
        const total = Object.values(p.handleCounts).reduce((a, b) => a + b, 0);
        const top = Object.entries(p.handleCounts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k}=${v}`).join(" ");
        log(`STATS handles pack="${p.name}" total=${total} ${top}`);
    }
    window = undefined;
}
