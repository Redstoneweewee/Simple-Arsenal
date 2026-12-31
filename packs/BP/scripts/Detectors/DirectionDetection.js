import { Player, system } from '@minecraft/server';
import { Global } from '../Global.js';
import { SharedSettings } from '../SharedSettings.js';
import { AnimationLink } from "../AnimationLink.js";

const hipfireStayTime = SharedSettings.hipfire.stay_seconds*20; //in ticks

const threshold = 0.1; //A higher threshold = more of it will be center
const maxSpeed = 0.3;
const thresholdSpeed = threshold * maxSpeed;

const Directions = {
    left: "left",
    center: "center",
    right: "right"
};

/**
 * 
 * @param {Player} player 
 */
function directionDetection(player, tick = system.currentTick) {
    if(!player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_aiming) && 
       tick - Number(player.getDynamicProperty(Global.PlayerDynamicProperties.script.lastShootTick)) > hipfireStayTime) { return; }
    const view = player.getViewDirection();
    const vel = player.getVelocity();
    const viewLen = Math.hypot(view.x, view.z);
    // (vel_norm x view_norm).y * speed == (vel.z * view.x - vel.x * view.z) / viewLen
    let crossLength = viewLen > 0 ? Math.round(((vel.z * view.x - vel.x * view.z) / viewLen) * 100) / 100 : 0;
    if(crossLength > 1) { crossLength = 1; }
    else if(crossLength < -1) { crossLength = -1; }

    const direction = crossLength < -thresholdSpeed ? Directions.left
        : crossLength > thresholdSpeed ? Directions.right
        : Directions.center;

    const anim = Global.PlayerDynamicProperties.animation;
    if(player.getDynamicProperty(anim.movement_direction) !== direction) {
        AnimationLink.setAndRenew(player, anim.movement_direction, direction);
    }
    if(Number(player.getDynamicProperty(anim.movement_direction_value)) !== crossLength) {
        AnimationLink.setAndRenew(player, anim.movement_direction_value, crossLength);
    }
}

export { Directions, directionDetection };