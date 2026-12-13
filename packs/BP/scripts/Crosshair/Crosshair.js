import { Entity, GameMode, HudElement, HudVisibility, Player, system, world } from '@minecraft/server';
import { Global } from '../Global.js';
import { SharedSettings } from '../SharedSettings.js';
import { Vector3 } from '../Math/Vector3.js';
import { Firearm } from '../2Definitions/FirearmDefinition.js';
import { FirearmTypeIds } from '../1Enums/FirearmEnums.js';
import { FirearmUtil, ItemUtil } from '../Utilities.js';
import { TypeUtil } from '../UtilitiesInit.js';
import { CrosshairProperties, followPlayer, hideCrosshairEntities } from './CrosshairEntity.js';
import { BobStates, CrosshairConfig, createMotionState, getSeenOffset, stepMotion } from './CrosshairMotion.js';

/**
 * Floating crosshair: it trails behind when turning, swings when moving, and its size is the bullet spread.
 * The resource pack draws it (RP/entity/crosshair_entity.json), this file tells the bullets where it is.
 */

/** The same as CrosshairProperties.sway, but on the player: the gun swings with it (v.swing_phase in RP/entity/player.entity.json) */
const gunSwingProperty = "yes:gun_swing";

const secondsPerTick = 0.05;
const resetAfterTicks = 5;       //too long without an update (just pulled out the gun): start from the center
//smaller changes aren't visible and aren't worth a packet
const degreeStep = 0.02;
const strideStep = 0.01;
const swaySyncTicks = 10;        //the client swings on its own, it only needs a correction sometimes
const minMoveSpeed = 0.03;       //blocks per tick

/**
 * @typedef {{
 * motion: import('./CrosshairMotion.js').CrosshairMotionState,
 * tick: number,
 * location: {x: number, z: number},
 * spread: number,
 * entityIds: string,
 * sent: Map<string, number>,
 * sentBob: number,
 * sentSwayTick: number
 * }} PlayerCrosshair
 */

/** @type {Map<string, PlayerCrosshair>} */
const crosshairs = new Map();
/** @type {Map<string, boolean>} if the vanilla crosshair is hidden */
const vanillaHidden = new Map();

world.afterEvents.playerLeave.subscribe(eventData => {
    crosshairs.delete(eventData.playerId);
    vanillaHidden.delete(eventData.playerId);
});


/**
 * Runs every tick for every player
 * @param {Player} player
 */
function crosshairDetection(player) {
    const isHolding = FirearmUtil.isHoldingFirearm(player);
    if(vanillaHidden.get(player.id) !== isHolding) {
        player.onScreenDisplay.setHudVisibility(isHolding ? HudVisibility.Hide : HudVisibility.Reset, [HudElement.Crosshair]);
        vanillaHidden.set(player.id, isHolding);
    }
    if(!isHolding) {
        crosshairs.delete(player.id);
        hideCrosshairEntities(player.id);
        return;
    }
    const firearm = TypeUtil.getValueFromMap(Global.firearms, FirearmTypeIds, ItemUtil.getSelectedItemTypeId(player) ?? "");
    if(firearm !== undefined) { renewCrosshair(player, firearm); }
}

/**
 * @param {Player} player
 * @param {Firearm} firearm
 * @returns {PlayerCrosshair}
 */
function renewCrosshair(player, firearm) {
    const tick = system.currentTick;
    const rotation = player.getRotation();
    let crosshair = crosshairs.get(player.id);
    if(crosshair !== undefined && crosshair.tick === tick) { return crosshair; }
    if(crosshair === undefined || tick - crosshair.tick > resetAfterTicks) {
        crosshair = { motion: createMotionState(rotation.y, rotation.x), tick: tick-1, location: player.location, spread: 0, entityIds: "", sent: new Map(), sentBob: -1, sentSwayTick: 0 };
        crosshairs.set(player.id, crosshair);
    }

    const isAiming = isAimingFirearm(player);
    const isOnGround = player.isOnGround;
    const velocity = player.getVelocity();
    const isMoving = velocity.x*velocity.x + velocity.z*velocity.z > minMoveSpeed*minMoveSpeed;
    const movement = !isMoving ? BobStates.none : player.isSprinting ? BobStates.run : BobStates.walk;

    const ticks = tick - crosshair.tick;
    const location = player.location;
    const distance = Math.hypot(location.x - crosshair.location.x, location.z - crosshair.location.z);

    let movementSpread = 0;
    if(!isAiming) {
        movementSpread = CrosshairConfig.movementSpreadDegrees[movement];
        if(!isOnGround && !player.isFlying && !player.isInWater) { movementSpread = Math.max(movementSpread, CrosshairConfig.airborneSpreadDegrees); }
    }
    stepMotion(crosshair.motion, {
        yaw: rotation.y,
        pitch: rotation.x,
        bobState: !isOnGround ? BobStates.none : movement === BobStates.run && !isInSprintPose(player) ? BobStates.walk : movement,
        blocksPerTick: distance/ticks,
        movementSpread: movementSpread
    }, ticks*secondsPerTick);
    crosshair.tick = tick;
    crosshair.location = location;
    crosshair.spread = getFirearmSpread(player, firearm, isAiming) + crosshair.motion.movementSpread;

    sendToClient(player, crosshair, !isAiming);
    return crosshair;
}

/**
 * @param {Player} player
 * @param {PlayerCrosshair} crosshair
 * @param {boolean} isVisible
 */
function sendToClient(player, crosshair, isVisible) {
    const entities = followPlayer(player);
    if(entities === undefined) { return; }
    //both always know everything, so nothing changes on the screen when they swap
    const both = [entities.visible, entities.hidden];
    const ids = both.map(entity => entity.id).sort().join();
    if(ids !== crosshair.entityIds) { //new ones don't know anything yet
        crosshair.entityIds = ids;
        crosshair.sent.clear();
        crosshair.sentBob = -1;
    }
    const visible = isVisible && player.getGameMode() !== GameMode.spectator;
    for(const entity of both) {
        const show = visible && entity === entities.visible;
        if(entity.getProperty(CrosshairProperties.visible) !== show) { entity.setProperty(CrosshairProperties.visible, show); }
    }
    sendIfChanged(both, crosshair, CrosshairProperties.spread, crosshair.spread, degreeStep);
    sendIfChanged(both, crosshair, CrosshairProperties.strideSpeed, crosshair.motion.strideSpeed, strideStep);

    const { bobState, bobPhase } = crosshair.motion;
    if(bobState !== crosshair.sentBob || (bobState !== BobStates.none && crosshair.tick - crosshair.sentSwayTick >= swaySyncTicks)) {
        const sway = Math.floor(bobPhase) + 360*bobState;
        both.forEach(entity => entity.setProperty(CrosshairProperties.sway, sway));
        player.setProperty(gunSwingProperty, sway); //in the same tick, so the gun and the crosshair stay together
        crosshair.sentBob = bobState;
        crosshair.sentSwayTick = crosshair.tick;
    }
}

/**
 * @param {Entity[]} entities
 * @param {PlayerCrosshair} crosshair
 * @param {string} property
 * @param {number} value
 * @param {number} step
 */
function sendIfChanged(entities, crosshair, property, value, step) {
    const rounded = Math.round(value/step)*step;
    if(rounded === crosshair.sent.get(property)) { return; }
    entities.forEach(entity => entity.setProperty(property, rounded));
    crosshair.sent.set(property, rounded);
}

/**
 * @param {Player} player
 * @returns {boolean}
 */
function isAimingFirearm(player) {
    return player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_aiming) === true;
}

/**
 * While sprinting, the gun only goes into the sprinting pose when it isn't used (hold_run_state in controller.animation.firearms.json)
 * @param {Player} player
 * @returns {boolean}
 */
function isInSprintPose(player) {
    const properties = Global.PlayerDynamicProperties;
    const ticksSinceShot = system.currentTick - Number(player.getDynamicProperty(properties.script.lastShootTick) ?? -Infinity);
    return ticksSinceShot > SharedSettings.hipfire.stay_seconds*20
        && player.getDynamicProperty(properties.animation.is_shooting) !== true
        && player.getDynamicProperty(properties.animation.is_reloading) !== true;
}

/**
 * The spread from the gun & recoil, without movement
 * @param {Player} player
 * @param {Firearm} firearm
 * @param {boolean} isAiming
 * @returns {number} degrees
 */
function getFirearmSpread(player, firearm, isAiming) {
    let recoil = Number(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.recoil));
    if(Number.isNaN(recoil)) { recoil = 0; }
    const degrees = firearm.minSpreadDegrees + (firearm.maxSpreadDegrees-firearm.minSpreadDegrees)*(recoil/100);
    return Math.min(degrees, firearm.maxSpreadDegrees)*(isAiming ? firearm.scopeAttribute.recoilMultiplier : 1);
}

/**
 * Where the gun points and how far bullets can land from that.
 * Aiming down sights uses the center of the screen, hipfiring uses the crosshair.
 * @param {Player} player
 * @param {Firearm} firearm
 * @returns {{direction: Vector3, right: Vector3, up: Vector3, spreadDegrees: number}}
 */
function getFirearmAim(player, firearm) {
    const view = player.getViewDirection();
    const yaw = player.getRotation().y/180*Math.PI;
    const direction = new Vector3(view.x, view.y, view.z);
    const right = new Vector3(-Math.cos(yaw), 0, -Math.sin(yaw));
    const up = new Vector3().crossVectors(right, direction);

    if(isAimingFirearm(player)) {
        return { direction, right, up, spreadDegrees: getFirearmSpread(player, firearm, true) };
    }
    const crosshair = renewCrosshair(player, firearm);
    const offset = getSeenOffset(crosshair.motion);
    direction.add(right.clone().multiplyScalar(offset.x/180*Math.PI))
             .add(up.clone().multiplyScalar(offset.y/180*Math.PI))
             .normalize();
    return { direction, right, up, spreadDegrees: crosshair.spread };
}

export { crosshairDetection, renewCrosshair, getFirearmAim };
