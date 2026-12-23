// Checks that the crosshair on screen (calculated by Molang in RP/entity/crosshair_entity.json) is where the
// bullets go (getSeenOffset in BP/scripts/Crosshair/CrosshairMotion.js) at the moment the player clicks.
// Also checks that the gun swings together with it: the same clock (v.stride_angle in RP/entity/player.entity.json), and the
// same way as the player sees the gun move in its generated animations.
// Runs the real Molang lines, at several framerates, with the real server code at 20 ticks per second.
//   node tests/crosshair/compare.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { openStage, GUN_LIST } from "../../tools/anchor_animations/lib/settings.mjs";
import { gunOnScreen } from "../../tools/anchor_animations/lib/screen_path.mjs";
import { getGun } from "../../tools/guns/load.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const settings = ["SharedSettings.js", "Crosshair/GunPaths.js"].map((f) => read("packs/BP/scripts/" + f).replace(/^export.*$/m, "")).join("\n"); // a data: url can't import other files
const M = await import("data:text/javascript," + encodeURIComponent(read("packs/BP/scripts/Crosshair/CrosshairMotion.js").replace(/^import .*$/gm, "").replace(/^/, () => settings)));

// ---- Molang -> JS
const readScripts = (p) => JSON.parse(read(p).replace(/^\s*\/\/.*$/gm, ""))["minecraft:client_entity"].description.scripts;
const scripts = readScripts("packs/RP/entity/crosshair_entity.json"), player = readScripts("packs/RP/entity/player.entity.json");
const D = Math.PI / 180;
const math = {
    ...Object.fromEntries(["exp", "sqrt", "abs", "min", "max", "floor"].map((k) => [k, Math[k]])),
    sin: (x) => Math.sin(x * D), cos: (x) => Math.cos(x * D), mod: (a, b) => a % b, lerp: (a, b, f) => a + (b - a) * f,
    clamp: (x, a, b) => Math.min(Math.max(x, a), b), min_angle: M.minAngle,
};
const compile = (ls) => new Function("v", "q", "math", "const t = {};" + ls.map((l) => l.replace(/^(.*?) \? \{(.*)\};$/, "if($1) {$2}")).join("\n"));
const init = compile(scripts.initialize), frame = compile(scripts.pre_animation);
// the gun: only the lines for its swing
const initGun = compile(player.initialize.filter((l) => /^v\.(set|stride|swing)_/.test(l)));
const frameGun = compile(player.pre_animation.filter((l) => /^v\.(stride|step|swing)_/.test(l)));

// ---- what the player does: [yaw, pitch, clip, sprinting, blocks per tick] over time
const { hold, hipfire, run, runHigh } = M.GunClips;
const STAND = [hold, 0, 0], WALK = [hold, 0, 0.2159], SHOOT = [hipfire, 0, 0.2159], RUN = [run, 1, 0.2806], RUN_HIGH = [runHigh, 1, 0.2806];
const after = (t, move) => t > 0.5 ? move : STAND;
const scenarios = {
    "slow turn":          (t) => [30 * t, 0, ...STAND],
    "fast turn + stop":   (t) => [t < 1 ? 300 * t : 300, 0, ...STAND],
    "flick over 180":     (t) => [t < 1 ? 170 : 170 + Math.min(1, (t - 1) / 0.1) * 60, 0, ...STAND],
    "look up and down":   (t) => [0, 30 * Math.sin(3 * t), ...STAND],
    "walk":               (t) => [0, 0, ...after(t, WALK)],
    "walk after a shot":  (t) => [0, 0, ...after(t, SHOOT)],
    "run":                (t) => [0, 0, ...after(t, RUN)],
    "run with gun up":    (t) => [0, 0, ...(t > 1.5 ? RUN_HIGH : after(t, RUN))],
    "run, turn, stop":    (t) => [40 * Math.sin(2 * t), 5 * Math.sin(5 * t), ...(t < 6 ? after(t, RUN) : STAND)],
    "walk/run/shoot mix": (t) => [60 * Math.sin(t), 0, ...[WALK, RUN, STAND, RUN_HIGH, SHOOT][Math.floor(t * 1.7) % 5]],
};

// ---- the gun, played from the generated animations
const CLIPS = { [hold]: "hold", [hipfire]: "hipfire", [run]: "hold_run", [runHigh]: "run_high" };
const guns = GUN_LIST.map((id) => {
    const animations = JSON.parse(read(`packs/RP/animations/firearm/generated.${id}.json`)).animations;
    return { id, stage: openStage(id), clip: (clip) => animations[`animation.${id}_${CLIPS[clip]}_first_person`], usesGunUpRun: getGun(id).usesGunUpRun };
});
// How much two paths go the same way at the same moments: 1 = exactly, 0 = nothing in common, -1 = opposite
function alike(a, b) {
    const flat = (path) => { const mean = [0, 1].map((k) => path.reduce((s, p) => s + p[k], 0) / path.length); return path.flatMap((p) => [p[0] - mean[0], p[1] - mean[1]]); };
    const dot = (p, q) => p.reduce((s, v, i) => s + v * q[i], 0), [p, q] = [flat(a), flat(b)];
    return dot(p, q) / Math.sqrt(dot(p, p) * dot(q, q));
}

const UP = 0.05, DOWN = 0.05; // click -> server and server -> screen, about one tick each in singleplayer
const LATE = 2; // the game draws the crosshair entity this many frames later than the gun
function simulate(input, fps, watched) {
    const state = M.createMotionState(input(0)[0], input(0)[1]);
    const spread = 1, history = [], errors = [];
    const props = [];
    let sent, sway = 0;
    for (let k = 0; k <= 160; k++) {
        const t = k * 0.05; // server tick k handles what the player did at time t, and runs at t+UP
        const [yaw, pitch, clip, sprinting, blocksPerTick] = input(t);
        M.stepMotion(state, { yaw, pitch, clip, isSprinting: !!sprinting, blocksPerTick, movementSpread: 0 }, 0.05);
        history.push({ t, ...M.getSeenOffset(state) });
        const next = M.getSwayToSend(state, sent, k);
        if (next) { ({ sway, sent } = next); }
        props.push({ t, speed: state.strideSpeed, at: t + UP + DOWN, stride: Math.round(state.strideSpeed * 100) / 100, sway });
    }
    const v = {}, gun = { is_paperdoll: 0 }, apart = [], gunPath = [], crosshairPath = [];
    initGun(gun, {}, math);
    gun.stride_angle = 123.4; // the client has walked before, so it doesn't start at 0 like the server
    init(v, {}, math);
    let h = 0;
    const drawn = []; // swing of the last frames
    for (let n = 0; n / fps < 7.9; n++) {
        const t = (n + 0.37) / fps; // frames and ticks are never lined up
        const p = props.findLast((p) => p.at <= t) ?? { stride: 0, sway: 0 };
        const values = { "yes:visible": 1, "yes:stride_speed": p.stride, "yes:sway": p.sway, "yes:gun_swing": p.sway, "yes:spread": spread };
        const q = { life_time: t + 5, property: (name) => values[name], camera_rotation: (axis) => input(t)[axis ? 0 : 1], modified_move_speed: props.findLast((p) => p.t <= t)?.speed ?? 0, is_in_ui: 0, rotation_to_camera: () => 0, distance_from_camera: 1 };
        frame(v, q, math);
        frame(v, q, math); // the game may run it more than once per frame
        gun.is_running = input(t)[3]; // the client knows at once
        frameGun(gun, q, math);
        frameGun({ ...gun, is_paperdoll: 1 }, q, math);
        const limit = (lag) => lag / Math.sqrt(1 + lag * lag / v.set_turn_lag_max ** 2);
        const turn = { x: limit(v.lag_x), y: limit(v.lag_y) };
        drawn.push({ x: v.x - turn.x, y: v.y - turn.y, phase: v.sway_shown });
        const seen = drawn.length > LATE ? drawn.shift() : drawn[0];
        const x = turn.x + seen.x, y = turn.y + seen.y;
        // at the start the gun is ahead: it swings before the server knows that the player moves
        const same = t > 1 && input(t).slice(2).join() === input(t - 1).slice(2).join() && input(t).slice(2).join() === input(t - 0.5).slice(2).join();
        if (same && input(t)[4]) { apart.push(Math.abs(M.minAngle(gun.stride_angle - seen.phase))); }
        if (watched && t > 3 && n % Math.round(fps / 30) === 0) { // the crosshair against every gun that plays this animation
            crosshairPath.push([seen.x, seen.y]);
            gunPath.push(watched.map(({ stage, clip }) => gunOnScreen(stage, clip(input(t)[2]), gun.stride_angle / 360)));
        }
        while (history[h + 1] && history[h + 1].t <= t + 1e-9) { h++; }
        const a = history[h], b = history[h + 1], f = (t - a.t) / 0.05; // compare between ticks too
        if (t > 0.2) { errors.push(Math.hypot(x - (a.x + (b.x - a.x) * f), y - (a.y + (b.y - a.y) * f))); }
    }
    errors.sort((a, b) => a - b);
    if (Math.abs(v.gap - spread) > 1e-3) { throw new Error("gap is not the spread"); }
    return { mean: errors.reduce((a, b) => a + b) / errors.length, p95: errors[Math.floor(errors.length * 0.95)], max: errors.at(-1), apart: apart.length ? Math.max(...apart) : 0,
        follows: watched?.map((g, i) => ({ id: g.id, alike: alike(crosshairPath, gunPath.map((p) => p[i])) })).sort((a, b) => a.alike - b.alike)[0] };
}

let failed = false;
for (const [name, input] of Object.entries(scenarios)) {
    for (const fps of [30, 60, 144, 240]) {
        const steady = /^(walk|walk after a shot|run|run with gun up)$/.test(name);
        const { mean, p95, max, apart, follows } = simulate(input, fps, steady ? guns.filter((g) => input(7)[2] !== runHigh || g.usesGunUpRun) : undefined);
        // at 30 fps, 2 frames are 67 ms: a sudden change of speed can't be predicted that far ahead
        const bad = mean > (fps < 60 ? 0.2 : 0.15) || p95 > (fps < 60 ? 0.5 : 0.4) || apart > (fps < 60 ? 20 : 10) || follows?.alike < 0.9;
        failed ||= bad;
        console.log(`${bad ? "FAIL" : "ok  "} ${name.padEnd(18)} ${String(fps).padStart(3)} fps   mean ${mean.toFixed(3)}  95% ${p95.toFixed(3)}  max ${max.toFixed(3)} degrees${apart ? `   gun and crosshair up to ${apart.toFixed(1)} of 360 apart` : ""}${follows ? `   follows the gun: ${follows.alike.toFixed(2)} (worst ${follows.id})` : ""}`);
    }
}
process.exit(failed ? 1 : 0);
