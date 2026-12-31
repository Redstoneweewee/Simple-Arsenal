import { Player, world } from '@minecraft/server';
import { FirearmUtil } from '../Utilities.js';

/** Turning this many degrees within one tick gives the full sway. */
const FULL_TURN = 15;

/** @type {Map<string, { yaw: number, sent: number }>} */
const views = new Map();
world.afterEvents.playerLeave.subscribe(({ playerId }) => { views.delete(playerId); });

/**
 * Tells the client how fast the player looks left (-1) or right (1), because it cannot see that itself in first person.
 * The gun lags behind it: v.turn_sway in player.entity.json.
 * @param {Player} player
 */
function turnDetection(player) {
    const yaw = player.getRotation().y;
    const view = views.get(player.id);
    if(!view) {
        views.set(player.id, { yaw, sent: 0 });
        player.setProperty("yes:turn_speed", 0); //it is saved with the player
        return;
    }
    const turned = ((yaw - view.yaw + 540) % 360 + 360) % 360 - 180; //the short way around
    view.yaw = yaw;
    //small steps are rounded away, so that nothing is sent while the player looks at one spot
    const speed = FirearmUtil.isHoldingFirearm(player) ? Math.round(Math.max(-1, Math.min(1, turned / FULL_TURN)) * 50) / 50 : 0;
    if(speed === view.sent) { return; }
    view.sent = speed;
    player.setProperty("yes:turn_speed", speed);
}

export { turnDetection };
