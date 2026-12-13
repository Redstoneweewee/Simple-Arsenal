// Checks that the crosshair on screen (calculated by Molang in RP/entity/crosshair_entity.json) is where the
// bullets go (getSeenOffset in BP/scripts/Crosshair/CrosshairMotion.js) at the moment the player clicks.
// Also checks that the gun swings together with it (v.swing_phase in RP/entity/player.entity.json).
// Runs the real Molang lines, at several framerates, with the real server code at 20 ticks per second.
//   node tests/crosshair/compare.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const settings = read("packs/BP/scripts/SharedSettings.js").replace(/^export.*$/m, ""); // a data: url can't import other files
const M = await import("data:text/javascript," + encodeURIComponent(read("packs/BP/scripts/Crosshair/CrosshairMotion.js").replace(/^import .*SharedSettings.*$/m, () => settings)));

// ---- Molang -> JS
const readScripts = (p) => JSON.parse(read(p).replace(/^\s*\/\/.*$/gm, ""))["minecraft:client_entity"].description.scripts;
const scripts = readScripts("packs/RP/entity/crosshair_entity.json"), player = readScripts("packs/RP/entity/player.entity.json");
const D = Math.PI / 180;
const math = {
    ...Object.fromEntries(["exp", "sqrt", "abs", "min", "max", "floor"].map((k) => [k, Math[k]])),
    sin: (x) => Math.sin(x * D), cos: (x) => Math.cos(x * D), mod: (a, b) => a % b,
    clamp: (x, a, b) => Math.min(Math.max(x, a), b), min_angle: M.minAngle,
};
const compile = (ls) => new Function("v", "q", "math", "const t = {};" + ls.map((l) => l.replace(/^(.*?) \? \{(.*)\};$/, "if($1) {$2}")).join("\n"));
const init = compile(scripts.initialize), frame = compile(scripts.pre_animation);
// the gun: only the lines for its swing
const initGun = compile(player.initialize.filter((l) => /^v\.(set|frame|swing)_/.test(l)));
const frameGun = compile(player.pre_animation.filter((l) => /^v\.frame_|^variable\.tcos02?_fast|^variable\.tcos0_fast/.test(l)).map((l) => l.replaceAll("variable.", "v.").replaceAll("query.", "q.")));

// ---- what the player does: [yaw, pitch, bob state] over time
const scenarios = {
    "slow turn":          (t) => [30 * t, 0, 0],
    "fast turn + stop":   (t) => [t < 1 ? 300 * t : 300, 0, 0],
    "flick over 180":     (t) => [t < 1 ? 170 : 170 + Math.min(1, (t - 1) / 0.1) * 60, 0, 0],
    "look up and down":   (t) => [0, 30 * Math.sin(3 * t), 0],
    "walk":               (t) => [0, 0, t > 0.5 ? 1 : 0],
    "run, turn, stop":    (t) => [40 * Math.sin(2 * t), 5 * Math.sin(5 * t), t > 0.5 && t < 6 ? 2 : 0],
    "walk/run/jump mix":  (t) => [60 * Math.sin(t), 0, [1, 2, 0, 2, 1][Math.floor(t * 1.7) % 5]],
};

const UP = 0.05, DOWN = 0.05; // click -> server and server -> screen, about one tick each in singleplayer
const LATE = 2; // the game draws the crosshair entity this many frames later than the gun
function simulate(input, fps) {
    const state = M.createMotionState(input(0)[0], input(0)[1]);
    const spread = 1, history = [], errors = [];
    const props = [];
    let sentBob = -1, sentAt = 0, sway = 0;
    for (let k = 0; k <= 160; k++) {
        const t = k * 0.05; // server tick k handles what the player did at time t, and runs at t+UP
        const [yaw, pitch, bobState] = input(t);
        M.stepMotion(state, { yaw, pitch, bobState, blocksPerTick: [0, 0.2159, 0.2806][bobState], movementSpread: 0 }, 0.05);
        history.push({ t, ...M.getSeenOffset(state) });
        if (bobState !== sentBob || (bobState && k - sentAt >= 10)) { // same as sendToClient in Crosshair.js
            sway = Math.floor(state.bobPhase) + 360 * bobState; sentBob = bobState; sentAt = k;
        }
        props.push({ at: t + UP + DOWN, stride: Math.round(state.strideSpeed * 100) / 100, sway });
    }
    const v = {}, gun = { gliding_speed_value: 1, is_paperdoll: 0, map_face_icon: 0 }, apart = [];
    initGun(gun, {}, math);
    let moved = 123.4, lastTime = 0; // the client has walked before, so it doesn't start at 0 like the server
    init(v, {}, math);
    let h = 0;
    const drawn = []; // swing of the last frames
    for (let n = 0; n / fps < 7.9; n++) {
        const t = (n + 0.37) / fps; // frames and ticks are never lined up
        const p = props.findLast((p) => p.at <= t) ?? { stride: 0, sway: 0 };
        moved += p.stride * 20 * (t - lastTime); lastTime = t;
        const values = { "yes:visible": 1, "yes:stride_speed": p.stride, "yes:sway": p.sway, "yes:gun_swing": p.sway, "yes:spread": spread };
        const q = { life_time: t + 5, property: (name) => values[name], camera_rotation: (axis) => input(t)[axis ? 0 : 1], modified_distance_moved: moved, modified_move_speed: 1, is_in_ui: 0, rotation_to_camera: () => 0, distance_from_camera: 1 };
        frame(v, q, math);
        frame(v, q, math); // the game may run it more than once per frame
        frameGun(gun, q, math);
        frameGun({ ...gun, is_paperdoll: 1 }, q, math);
        const limit = (lag) => lag / Math.sqrt(1 + lag * lag / v.set_turn_lag_max ** 2);
        const turn = { x: limit(v.lag_x), y: limit(v.lag_y) };
        drawn.push({ x: v.x - turn.x, y: v.y - turn.y, phase: v.sway_shown });
        const seen = drawn.length > LATE ? drawn.shift() : drawn[0];
        const x = turn.x + seen.x, y = turn.y + seen.y;
        if (t > 1 && p.sway >= 360) { apart.push(Math.abs(M.minAngle(gun.swing_phase - seen.phase))); }
        while (history[h + 1] && history[h + 1].t <= t + 1e-9) { h++; }
        const a = history[h], b = history[h + 1], f = (t - a.t) / 0.05; // compare between ticks too
        if (t > 0.2) { errors.push(Math.hypot(x - (a.x + (b.x - a.x) * f), y - (a.y + (b.y - a.y) * f))); }
    }
    errors.sort((a, b) => a - b);
    if (Math.abs(v.gap - spread) > 1e-3) { throw new Error("gap is not the spread"); }
    return { mean: errors.reduce((a, b) => a + b) / errors.length, p95: errors[Math.floor(errors.length * 0.95)], max: errors.at(-1), apart: apart.length ? Math.max(...apart) : 0 };
}

let failed = false;
for (const [name, input] of Object.entries(scenarios)) {
    for (const fps of [30, 60, 144, 240]) {
        const { mean, p95, max, apart } = simulate(input, fps);
        // at 30 fps, 2 frames are 67 ms: a sudden change of speed can't be predicted that far ahead
        const bad = mean > 0.15 || p95 > (fps < 60 ? 0.5 : 0.4) || apart > (fps < 60 ? 25 : 10);
        failed ||= bad;
        console.log(`${bad ? "FAIL" : "ok  "} ${name.padEnd(18)} ${String(fps).padStart(3)} fps   mean ${mean.toFixed(3)}  95% ${p95.toFixed(3)}  max ${max.toFixed(3)} degrees${apart ? `   gun and crosshair up to ${apart.toFixed(1)} of 360 apart` : ""}`);
    }
}
process.exit(failed ? 1 : 0);
