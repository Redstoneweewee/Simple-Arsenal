import { Entity, GameMode, HudElement, HudVisibility, Player, system, world } from '@minecraft/server';
import { Global } from '../Global.js';
import { SharedSettings } from '../SharedSettings.js';
import { Vector3 } from '../Math/Vector3.js';
import { Firearm } from '../2Definitions/FirearmDefinition.js';
import { FirearmTypeIds } from '../1Enums/FirearmEnums.js';
import { FirearmUtil, ItemUtil } from '../Utilities.js';
import { SettingsUtil, TypeUtil } from '../UtilitiesInit.js';
import { SettingsTypes } from '../1Enums/SettingsEnums.js';
import { CrosshairProperties, followPlayer, hideCrosshairEntities } from './CrosshairEntity.js';
import { CrosshairConfig, GunClips, createMotionState, getSeenOffset, getSwayToSend, stepMotion } from './CrosshairMotion.js';

/**
 * Floating crosshair: it trails behind when turning, swings when moving, and its size is the bullet spread.
 * The resource pack draws it (RP/entity/crosshair_entity.json), this file tells the bullets where it is.
 * When it's turned off in the settings, players get the vanilla crosshair and bullets go to the center of the screen.
 */

/** The same as CrosshairProperties.sway, but on the player: the gun swings with it (v.stride_angle in RP/entity/player.entity.json) */
const gunSwingProperty = "yes:gun_swing";

const secondsPerTick = 0.05;
const resetAfterTicks = 5;       //too long without an update (just pulled out the gun): start from the center
//smaller changes aren't visible and aren't worth a packet
const degreeStep = 0.02;
const strideStep = 0.01;
const minMoveSpeed = 0.03;       //blocks per tick
//The client lifts the gun after sprinting for 1 second (v.run_time). It takes 2 ticks to hear that it sprints and to answer
const gunUpAfterSeconds = 0.9;

/**
 * @typedef {{
 * motion: import('./CrosshairMotion.js').CrosshairMotionState,
 * tick: number,
 * location: {x: number, z: number},
 * spread: number,
 * entityIds: string,
 * sent: Map<string, number>,
 * sprintSeconds: number,
 * sentSway: import('./CrosshairMotion.js').SentSway | undefined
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
    const firearm = isHolding ? TypeUtil.getValueFromMap(Global.firearms, FirearmTypeIds, ItemUtil.getSelectedItemTypeId(player) ?? "") : undefined;
    const crosshair = firearm !== undefined ? renewCrosshair(player, firearm) : undefined;
    if(crosshair === undefined) {
        crosshairs.delete(player.id);
        hideCrosshairEntities(player.id);
    }
    const hideVanilla = crosshair !== undefined || (isHolding && isAimingFirearm(player));
    if(vanillaHidden.get(player.id) !== hideVanilla) {
        player.onScreenDisplay.setHudVisibility(hideVanilla ? HudVisibility.Hide : HudVisibility.Reset, [HudElement.Crosshair]);
        vanillaHidden.set(player.id, hideVanilla);
    }
}

/**
 * @param {Player} player
 * @param {Firearm} firearm
 * @returns {PlayerCrosshair | undefined} undefined if it's turned off in the settings
 */
function renewCrosshair(player, firearm) {
    if(SettingsUtil.getSettingsValue(SettingsTypes.DynamicCrosshair) !== 1) { return undefined; }
    const tick = system.currentTick;
    const rotation = player.getRotation();
    let crosshair = crosshairs.get(player.id);
    if(crosshair !== undefined && crosshair.tick === tick) { return crosshair; }
    if(crosshair === undefined || tick - crosshair.tick > resetAfterTicks) {
        crosshair = { motion: createMotionState(rotation.y, rotation.x), tick: tick-1, location: player.location, spread: 0, entityIds: "", sent: new Map(), sprintSeconds: 0, sentSway: undefined };
        crosshairs.set(player.id, crosshair);
    }

    const isAiming = isAimingFirearm(player);
    const isOnGround = player.isOnGround;
    const velocity = player.getVelocity();
    const isMoving = velocity.x*velocity.x + velocity.z*velocity.z > minMoveSpeed*minMoveSpeed;
    const movement = !isMoving ? 0 : player.isSprinting ? 2 : 1;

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
        clip: getGunClip(player, firearm, crosshair, ticks*secondsPerTick),
        isSprinting: player.isSprinting,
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
        crosshair.sentSway = undefined;
    }
    const visible = isVisible && player.getGameMode() !== GameMode.spectator;
    for(const entity of both) {
        const show = visible && entity === entities.visible;
        if(entity.getProperty(CrosshairProperties.visible) !== show) { entity.setProperty(CrosshairProperties.visible, show); }
    }
    sendIfChanged(both, crosshair, CrosshairProperties.spread, crosshair.spread, degreeStep);
    sendIfChanged(both, crosshair, CrosshairProperties.strideSpeed, crosshair.motion.strideSpeed, strideStep);

    const next = getSwayToSend(crosshair.motion, crosshair.sentSway, crosshair.tick);
    if(next !== undefined) {
        both.forEach(entity => entity.setProperty(CrosshairProperties.sway, next.sway));
        player.setProperty(gunSwingProperty, next.sway); //in the same tick, so the gun and the crosshair stay together
        crosshair.sentSway = next.sent;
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
 * Which animation the gun plays, with the same rules as the states in controller.animation.firearms.json
 * @param {Player} player
 * @param {Firearm} firearm
 * @param {PlayerCrosshair} crosshair
 * @param {number} seconds since the last time
 * @returns {number} one of GunClips
 */
function getGunClip(player, firearm, crosshair, seconds) {
    const properties = Global.PlayerDynamicProperties;
    const isReloading = player.getDynamicProperty(properties.animation.is_reloading) === true;
    const ticksSinceShot = system.currentTick - Number(player.getDynamicProperty(properties.script.lastShootTick) ?? -Infinity);
    const isUp = ticksSinceShot <= SharedSettings.hipfire.stay_seconds*20 || player.getDynamicProperty(properties.animation.is_shooting) === true;

    if(isReloading || isUp || !player.isSprinting || !firearm.usesGunUpRun || isAimingFirearm(player)) { crosshair.sprintSeconds = 0; }
    //a gun that's being pulled out isn't lifted before that is done
    else if(crosshair.sprintSeconds >= gunUpAfterSeconds || player.getDynamicProperty(properties.script.isEquipping) !== true) { crosshair.sprintSeconds += seconds; }

    if(isReloading)       { return GunClips.hold; }
    if(isUp)              { return GunClips.hipfire; }
    if(!player.isSprinting) { return GunClips.hold; }
    return crosshair.sprintSeconds >= gunUpAfterSeconds ? GunClips.runHigh : GunClips.run;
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
 * Aiming down sights uses the center of the screen, hipfiring uses the crosshair (also the center if it's turned off).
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

    const isAiming = isAimingFirearm(player);
    const crosshair = isAiming ? undefined : renewCrosshair(player, firearm);
    if(crosshair === undefined) {
        return { direction, right, up, spreadDegrees: getFirearmSpread(player, firearm, isAiming) };
    }
    const offset = getSeenOffset(crosshair.motion);
    direction.add(right.clone().multiplyScalar(offset.x/180*Math.PI))
             .add(up.clone().multiplyScalar(offset.y/180*Math.PI))
             .normalize();
    return { direction, right, up, spreadDegrees: crosshair.spread };
}

export { crosshairDetection, renewCrosshair, getFirearmAim };
