import { Entity, Player, system, world } from '@minecraft/server';

/**
 * The helper entities that draw the floating crosshair of a player (RP/entity/crosshair_entity.json).
 * It can't be drawn by the player itself: in first person Molang doesn't know where the player looks, but in other
 * entities it does. The client moves the model in front of the camera every frame, so they only have to be nearby.
 *
 * Every player has two that take turns. When an entity is teleported, the client slides it there for a few frames and
 * the crosshair would jump. So the hidden one is moved to the player, and once it has arrived they swap.
 */

const crosshairEntityId = "yes:crosshair_entity";

const CrosshairProperties = {
    visible:     "yes:visible",
    spread:      "yes:spread",       //degrees, the radius of the gap in the middle
    sway:        "yes:sway",         //the phase of the swing in degrees + 360*GunClips + 1440 while sprinting
    strideSpeed: "yes:stride_speed"  //how fast it swings, see nextStrideSpeed() in CrosshairMotion.js
}

const heightAboveHead = 5;       //blocks
const minDistance = 3.5;         //the game fades out entities that are within 2 blocks of the camera
const maxDistance = 12;          //the client stops drawing it at 32 blocks (visible_bounds in its geometry)
const arriveTicks = 10;
const removeAfterTicks = 40;     //after putting the gun away. Not at once, so switching guns doesn't need new ones
//the client hides them when it didn't hear that it's the owner for 4 seconds
const ownerAnimation = "animation.weeweejuice.crosshair_mine";
const ownerRenewTicks = 30;
const ownerRenewTicksNew = 3;    //more often at first, the client may not know the entities yet
const newTicks = 20;

/**
 * @typedef {{
 * visible: Entity,
 * hidden: Entity,
 * spawnTick: number,
 * ownerTick: number,
 * swapTick: number | undefined,
 * putAwayTick: number | undefined
 * }} CrosshairEntities
 */

/** @type {Map<string, CrosshairEntities>} key is the player id */
const entities = new Map();

/**
 * @param {Entity} entity
 */
function tryRemove(entity) {
    try { if(entity.isValid()) { entity.remove(); } }
    catch { }
}

/**
 * @param {string} playerId
 */
function removeCrosshairEntities(playerId) {
    const data = entities.get(playerId);
    if(data === undefined) { return; }
    entities.delete(playerId);
    tryRemove(data.visible);
    tryRemove(data.hidden);
}

/**
 * @param {Player} player
 * @param {{x: number, y: number, z: number}} location
 */
function spawn(player, location) {
    const entity = player.dimension.spawnEntity(crosshairEntityId, location);
    entity.teleport(location, { rotation: { x: 0, y: 0 } }); //the client expects that it isn't rotated
    return entity;
}

/**
 * @param {{x: number, y: number, z: number}} a
 * @param {{x: number, y: number, z: number}} b
 */
function getDistance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Runs every tick while the player is holding a gun. Spawns the entities if needed, and keeps them close to the player
 * @param {Player} player
 * @returns {CrosshairEntities | undefined} undefined if they can't exist here
 */
function followPlayer(player) {
    const tick = system.currentTick;
    const head = player.getHeadLocation();
    const location = { x: head.x, y: head.y + heightAboveHead, z: head.z };
    let data = entities.get(player.id);

    if(data !== undefined && [data.visible, data.hidden].some(entity => !entity.isValid() || entity.dimension.id !== player.dimension.id)) {
        removeCrosshairEntities(player.id);
        data = undefined;
    }
    try {
        if(data === undefined) {
            const visible = spawn(player, location);
            let hidden;
            try { hidden = spawn(player, location); }
            catch(error) { tryRemove(visible); throw error; }
            data = { visible, hidden, spawnTick: tick, ownerTick: -Infinity, swapTick: undefined, putAwayTick: undefined };
            entities.set(player.id, data);
        }
        else if(data.swapTick !== undefined) {
            if(tick >= data.swapTick) {
                [data.visible, data.hidden] = [data.hidden, data.visible];
                data.swapTick = undefined;
            }
        }
        else if(getDistance(data.visible.location, location) > maxDistance || getDistance(data.visible.location, head) < minDistance) {
            data.hidden.teleport(location, { rotation: { x: 0, y: 0 } });
            data.swapTick = tick + arriveTicks;
        }
    }
    catch { return undefined; } //outside of the world or the chunk isn't loaded

    data.putAwayTick = undefined;
    if(tick - data.ownerTick >= (tick - data.spawnTick < newTicks ? ownerRenewTicksNew : ownerRenewTicks)) {
        data.visible.playAnimation(ownerAnimation, { players: [player.name] });
        data.hidden.playAnimation(ownerAnimation, { players: [player.name] });
        data.ownerTick = tick;
    }
    return data;
}

/**
 * Runs every tick while the player isn't holding a gun
 * @param {string} playerId
 */
function hideCrosshairEntities(playerId) {
    const data = entities.get(playerId);
    if(data === undefined) { return; }
    if(data.putAwayTick === undefined) {
        data.putAwayTick = system.currentTick;
        if(data.visible.isValid()) { data.visible.setProperty(CrosshairProperties.visible, false); }
    }
    else if(system.currentTick - data.putAwayTick > removeAfterTicks) { removeCrosshairEntities(playerId); }
}

world.afterEvents.playerLeave.subscribe(eventData => { removeCrosshairEntities(eventData.playerId); });

//---------- the ones that were saved with the world have no owner anymore ----------
/**
 * @param {Entity} entity
 */
function removeIfNotOwned(entity) {
    for(const data of entities.values()) { if(data.visible.id === entity.id || data.hidden.id === entity.id) { return; } }
    tryRemove(entity);
}
world.afterEvents.entityLoad.subscribe(eventData => {
    if(eventData.entity.isValid() && eventData.entity.typeId === crosshairEntityId) { removeIfNotOwned(eventData.entity); }
});
system.run(() => {
    for(const dimension of ["overworld", "nether", "the_end"]) {
        world.getDimension(dimension).getEntities({ type: crosshairEntityId }).forEach(removeIfNotOwned);
    }
});

export { CrosshairProperties, followPlayer, hideCrosshairEntities };
