import { SharedSettings } from '../SharedSettings.js';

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

    //---------- added to the spread of the gun while hipfiring (server only, the client gets the total) ----------
    movementSpreadDegrees: [0, 0.6, 1.4],   //index: 0 = standing still, 1 = walking, 2 = running
    airborneSpreadDegrees: 2,
    spreadSmoothSeconds: 0.1
}

/** How the gun swings in the animation that it's playing, see getSwing() */
const BobStates = {
    none: 0,
    walk: 1,
    run:  2
}

/**
 * @typedef {{
 * yaw: number,
 * pitch: number,
 * lagX: number,
 * lagY: number,
 * bobState: number,
 * walkSwing: number,
 * sprintSwing: number,
 * bobPhase: number,
 * strideSpeed: number,
 * history: {walkSwing: number, sprintSwing: number, bobPhase: number}[],
 * movementSpread: number
 * }} CrosshairMotionState
 */

/**
 * @param {number} yaw
 * @param {number} pitch
 * @returns {CrosshairMotionState}
 */
function createMotionState(yaw, pitch) {
    return { yaw, pitch, lagX: 0, lagY: 0, bobState: BobStates.none, walkSwing: 0, sprintSwing: 0, bobPhase: 0, strideSpeed: 0, history: [], movementSpread: 0 };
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
 * How much query.modified_distance_moved goes up in a tick. The game smooths it, and caps it at a bit above walking speed.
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
 * @param {{yaw: number, pitch: number, bobState: number, blocksPerTick: number, movementSpread: number}} input blocksPerTick is horizontal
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

    for(let tick = Math.round(seconds/secondsPerTick); tick > 0; tick--) {
        state.strideSpeed = nextStrideSpeed(state.strideSpeed, input.blocksPerTick);
        state.bobPhase = (state.bobPhase + state.strideSpeed*SharedSettings.gun_swing.speed) % 360;
    }
    //the state from the last step was active until now
    const swingSmooth = 1-Math.exp(-seconds/SharedSettings.crosshair.swing_smooth_seconds);
    state.walkSwing   += ((state.bobState === BobStates.walk ? SharedSettings.crosshair.walk_swing_degrees   : 0) - state.walkSwing)*swingSmooth;
    state.sprintSwing += ((state.bobState === BobStates.run  ? SharedSettings.crosshair.sprint_swing_degrees : 0) - state.sprintSwing)*swingSmooth;
    state.bobState = input.bobState;

    state.movementSpread += (input.movementSpread - state.movementSpread)*(1-Math.exp(-seconds/config.spreadSmoothSeconds));

    state.history.push({ walkSwing: state.walkSwing, sprintSwing: state.sprintSwing, bobPhase: state.bobPhase });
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
 * Moves in the same direction as the gun on the screen. That follows from the bob_pivot bone in
 * 1animation.firearm_first_person.json (v.tcos02_fast & v.tcos0_fast):
 *  - walking & hipfiring: up at both sides, down in the middle
 *  - sprinting: the gun hangs sideways and swings diagonally, the other way around
 * @param {{walkSwing: number, sprintSwing: number, bobPhase: number}} swing
 * @returns {{x: number, y: number}} degrees
 */
function getSwing(swing) {
    const phase = swing.bobPhase/180*Math.PI;
    return {
        x: (swing.walkSwing - swing.sprintSwing)*Math.cos(phase),
        y: swing.walkSwing*SharedSettings.crosshair.walk_swing_height*Math.cos(2*phase) - swing.sprintSwing*SharedSettings.crosshair.sprint_swing_height*Math.cos(phase)
    };
}

/**
 * Where the crosshair was on the screen of the player when they clicked, this is where bullets go
 * @param {CrosshairMotionState} state
 * @returns {{x: number, y: number}} degrees from the center of the screen
 */
function getSeenOffset(state) {
    if(state.history.length === 0) { return { x: 0, y: 0 }; }
    const swing = getSwing(state.history[0]);
    return { x: limitLag(state.lagX) + swing.x, y: limitLag(state.lagY) + swing.y };
}

export { CrosshairConfig, BobStates, createMotionState, minAngle, stepMotion, getSeenOffset };
