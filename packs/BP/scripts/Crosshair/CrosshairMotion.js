import { SharedSettings } from '../SharedSettings.js';
import { GunPaths } from './GunPaths.js';

/**
 * The motion of the floating crosshair, as plain math (no Minecraft imports, so it can be tested in Node).
 *
 * The server runs this every tick to know where the bullets go. The client runs the SAME math every frame to draw
 * the crosshair (RP/entity/crosshair_entity.json), so it doesn't have to wait for the server.
 * The numbers for both are in packs/data/shared_settings/settings.yaml. tests/crosshair/compare.mjs checks that they match.
 *
 * Offsets are in degrees from the center of the screen: +x is right, +y is up.
 */

/** Only used by the server */
const CrosshairConfig = {
    /**
     * Bullets have to use what the player saw when clicking. The swing is corrected by the server: that gets to the
     * client 1 tick later, and the click needs 1 tick to get back here. Turning has no delay, it arrives with the click.
     */
    bobDelaySteps: 2,

    //---------- the client swings on its own, it only needs a correction sometimes ----------
    syncTicks: 10,
    //While the speed changes it's needed more often: the gun starts to swing before the server knows that the player moves
    syncTicksFast: 3,
    syncStrideChange: 0.1,
    minSwing: 0.01,                         //slower than this it doesn't swing

    //---------- added to the spread of the gun while hipfiring (server only, the client gets the total) ----------
    movementSpreadDegrees: [0, 0.6, 1.4],   //index: 0 = standing still, 1 = walking, 2 = running
    airborneSpreadDegrees: 2,
    spreadSmoothSeconds: 0.1
}

/** The animation that the gun plays. It moves differently on the screen in each one, see GunPaths.js */
const GunClips = {
    hold:    0,
    hipfire: 1,   //after shooting
    run:     2,
    runHigh: 3    //sprinting with the gun up
}
const clipCount = 4;

/**
 * @typedef {{
 * yaw: number,
 * pitch: number,
 * lagX: number,
 * lagY: number,
 * clip: number | undefined,
 * isSprinting: boolean,
 * swings: number[],
 * phase: number,
 * strideSpeed: number,
 * strideWeight: number,
 * history: {x: number, y: number}[],
 * movementSpread: number
 * }} CrosshairMotionState swings: how much of each clip is in the swing, in degrees. history: the swing of the last steps
 */

/**
 * @param {number} yaw
 * @param {number} pitch
 * @returns {CrosshairMotionState}
 */
function createMotionState(yaw, pitch) {
    return { yaw, pitch, lagX: 0, lagY: 0, clip: undefined, isSprinting: false, swings: [0, 0, 0, 0], phase: 0, strideSpeed: 0, strideWeight: 0, history: [], movementSpread: 0 };
}

/**
 * Wraps an angle into [-180, 180)
 * @param {number} degrees
 */
function minAngle(degrees) {
    return ((degrees + 180) % 360 + 360) % 360 - 180;
}

const secondsPerTick = 0.05;

/**
 * query.modified_move_speed: how fast the player moves. The game smooths it, and caps it at a bit above walking speed.
 * @param {number} strideSpeed from the tick before
 * @param {number} blocksPerTick
 */
function nextStrideSpeed(strideSpeed, blocksPerTick) {
    return strideSpeed + (Math.min(blocksPerTick*4, 1) - strideSpeed)*0.4;
}

/**
 * Moves the crosshair forward in time.
 * Every part is an exact solution instead of a "+= 0.1 per tick", so a skipped tick doesn't change the result.
 * @param {CrosshairMotionState} state
 * @param {{yaw: number, pitch: number, clip: number, isSprinting: boolean, blocksPerTick: number, movementSpread: number}} input clip is one of GunClips, blocksPerTick is horizontal
 * @param {number} seconds
 */
function stepMotion(state, input, seconds) {
    const config = CrosshairConfig;

    const turnRight = minAngle(input.yaw - state.yaw)/seconds;
    const turnDown  = (input.pitch - state.pitch)/seconds;
    state.lagX += (-turnRight*SharedSettings.crosshair.turn_lag_seconds - state.lagX)*(1-Math.exp(-seconds/SharedSettings.crosshair.turn_smooth_seconds));
    state.lagY += (  turnDown*SharedSettings.crosshair.turn_lag_seconds - state.lagY)*(1-Math.exp(-seconds/SharedSettings.crosshair.turn_smooth_seconds));
    state.yaw   = input.yaw;
    state.pitch = input.pitch;

    //the same as v.stride_weight and v.stride_angle in RP/entity/player.entity.json. The state from the last step was active until now
    const swing = SharedSettings.gun_swing;
    for(let tick = Math.round(seconds/secondsPerTick); tick > 0; tick--) {
        state.strideSpeed = nextStrideSpeed(state.strideSpeed, input.blocksPerTick);
        state.strideWeight += (state.strideSpeed - state.strideWeight)*(1-Math.exp(-swing.start_stop_speed*secondsPerTick));
        state.phase = (state.phase + (state.isSprinting ? swing.sprint_speed : swing.walk_speed)*state.strideWeight*secondsPerTick) % 360;
    }
    const isNew = state.clip === undefined;
    if(isNew) { state.clip = input.clip; }
    const blend = isNew ? 1 : 1-Math.exp(-seconds/SharedSettings.crosshair.swing_smooth_seconds);
    for(let clip = 0; clip < clipCount; clip++) {
        state.swings[clip] += ((state.clip === clip ? getSwingSize(clip) : 0) - state.swings[clip])*blend;
    }
    state.clip = input.clip;
    state.isSprinting = input.isSprinting;

    state.movementSpread += (input.movementSpread - state.movementSpread)*(1-Math.exp(-seconds/config.spreadSmoothSeconds));

    state.history.push(getSwing(state));
    if(state.history.length > config.bobDelaySteps+1) { state.history.shift(); }
}

/**
 * The more it trails, the harder it gets to trail further
 * @param {number} lag
 */
function limitLag(lag) {
    return lag/Math.sqrt(1 + lag*lag/(SharedSettings.crosshair.turn_lag_max_degrees*SharedSettings.crosshair.turn_lag_max_degrees));
}

/**
 * How far the crosshair goes from the middle in an animation of the gun
 * @param {number} clip one of GunClips
 * @returns {number} degrees
 */
function getSwingSize(clip) {
    if(clip === GunClips.run)     { return SharedSettings.crosshair.sprint_swing_degrees; }
    if(clip === GunClips.runHigh) { return SharedSettings.crosshair.gun_up_swing_degrees; }
    return SharedSettings.crosshair.walk_swing_degrees;
}

/**
 * Moves in the same direction as the gun on the screen
 * @param {CrosshairMotionState} state
 * @returns {{x: number, y: number}} degrees
 */
function getSwing(state) {
    const phase = state.phase/180*Math.PI;
    const waves = [Math.cos(phase), Math.sin(phase), Math.cos(2*phase), Math.sin(2*phase)];
    const along = path => state.strideWeight*waves.reduce((sum, wave, i) => sum + wave*path[i], 0);
    const swing = { x: 0, y: 0 };
    for(const [name, clip] of Object.entries(GunClips)) {
        swing.x += state.swings[clip]*along(GunPaths[name].x);
        swing.y += state.swings[clip]*along(GunPaths[name].y);
    }
    return swing;
}

/**
 * @typedef {{playing: number, strideSpeed: number, tick: number}} SentSway
 */

/**
 * What to send to the client now, if anything: phase + 360*clip + 1440 while sprinting
 * @param {CrosshairMotionState} state
 * @param {SentSway | undefined} sent the last time. undefined if the client doesn't know anything yet
 * @param {number} tick
 * @returns {{sway: number, sent: SentSway} | undefined}
 */
function getSwayToSend(state, sent, tick) {
    const config = CrosshairConfig;
    const playing = state.clip + (state.isSprinting ? clipCount : 0);
    if(sent !== undefined && playing === sent.playing) {
        const isChanging = Math.abs(state.strideSpeed - sent.strideSpeed) > config.syncStrideChange;
        if(state.strideWeight <= config.minSwing || tick - sent.tick < (isChanging ? config.syncTicksFast : config.syncTicks)) { return undefined; }
    }
    return { sway: Math.floor(state.phase) + 360*playing, sent: { playing, strideSpeed: state.strideSpeed, tick } };
}

/**
 * Where the crosshair was on the screen of the player when they clicked, this is where bullets go
 * @param {CrosshairMotionState} state
 * @returns {{x: number, y: number}} degrees from the center of the screen
 */
function getSeenOffset(state) {
    if(state.history.length === 0) { return { x: 0, y: 0 }; }
    const swing = state.history[0];
    return { x: limitLag(state.lagX) + swing.x, y: limitLag(state.lagY) + swing.y };
}

export { CrosshairConfig, GunClips, createMotionState, minAngle, stepMotion, getSwayToSend, getSeenOffset };
