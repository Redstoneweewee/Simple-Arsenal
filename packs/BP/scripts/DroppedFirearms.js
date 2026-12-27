import { EntityComponentTypes, Entity, GameMode, ItemStack, Player, system, world } from "@minecraft/server";
import { FirearmTypeIds } from "./1Enums/FirearmEnums.js";
import { AttachmentSlots, getAttachments, getAttachmentNumber } from "./Attachments.js";

/*
 * A gun has a picture as its icon, and the game would show that flat picture on the ground too. So a dropped gun becomes an entity of our own that carries the item:
 * packs/BP/entities/dropped_firearm.json, drawn by packs/RP/entity/dropped_firearm.json as the 3D model with the attachments that are on it. Picking it up is done here.
 */
const DROPPED_FIREARM = "yes:dropped_firearm";
const FIREARM_IDS = Object.values(FirearmTypeIds);
const CHECK_INTERVAL_TICKS = 2;
const PICKUP_DELAY_TICKS = 10;
const THROWN_PICKUP_DELAY_TICKS = 40;  // or it comes right back to the player who threw it
const THROW_FURTHER = 1.75, THROW_HIGHER = 0.12; // an entity falls faster than an item: with these a thrown gun lands as far away as a thrown item (2.6 blocks)
const REACH = 1.425, REACH_DOWN = 0.75, REACH_UP = 2.3; // blocks from the player's feet, like for other items

/** @type {Map<string, { entity: Entity, readyTick: number }>} every dropped gun in loaded chunks, per entity.id */
const dropped = new Map();

/**
 * @param {Entity} itemEntity
 */
function replaceItemEntity(itemEntity) {
    const itemStack = itemEntity.getComponent(EntityComponentTypes.Item)?.itemStack;
    if(itemStack === undefined || !FIREARM_IDS.includes(itemStack.typeId)) { return; }
    const velocity = itemEntity.getVelocity();
    const entity = itemEntity.dimension.spawnEntity(DROPPED_FIREARM, itemEntity.location);
    entity.getComponent(EntityComponentTypes.Inventory).container.setItem(0, itemStack);
    showFirearm(entity, itemStack);
    const isThrown = Math.hypot(velocity.x, velocity.z) > 0.15;
    entity.applyImpulse(isThrown ? { x: velocity.x * THROW_FURTHER, y: velocity.y + THROW_HIGHER, z: velocity.z * THROW_FURTHER } : velocity);
    itemEntity.remove();
    dropped.set(entity.id, { entity, readyTick: system.currentTick + (isThrown ? THROWN_PICKUP_DELAY_TICKS : PICKUP_DELAY_TICKS) });
}

/**
 * @param {Entity} entity
 * @param {ItemStack} itemStack
 */
function showFirearm(entity, itemStack) {
    entity.setProperty("yes:gun", FIREARM_IDS.indexOf(itemStack.typeId));
    const attachments = getAttachments(itemStack);
    AttachmentSlots.forEach((slot, i) => entity.setProperty(`yes:${slot}`, getAttachmentNumber(attachments[i])));
}

/**
 * @param {Entity} entity from a chunk that was just loaded
 */
function remember(entity) {
    const itemStack = entity.getComponent(EntityComponentTypes.Inventory)?.container?.getItem(0);
    if(itemStack !== undefined) { showFirearm(entity, itemStack); } // the numbers of the guns can be others after an update
    dropped.set(entity.id, { entity, readyTick: system.currentTick });
}

/**
 * @param {Player} player
 * @param {Entity} entity
 * @returns {boolean}
 */
function canReach(player, entity) {
    if(player.dimension.id !== entity.dimension.id) { return false; }
    const from = player.location, to = entity.location;
    return Math.abs(to.x - from.x) <= REACH && Math.abs(to.z - from.z) <= REACH && to.y >= from.y - REACH_DOWN && to.y <= from.y + REACH_UP
        && player.getGameMode() !== GameMode.spectator && player.getComponent(EntityComponentTypes.Health)?.currentValue > 0;
}

function tickDroppedFirearms() {
    if(dropped.size === 0) { return; }
    const players = world.getAllPlayers();
    for(const [id, { entity, readyTick }] of dropped) {
        if(!entity.isValid()) { dropped.delete(id); continue; }
        if(entity.getComponent(EntityComponentTypes.Health)?.currentValue <= 0) { continue; } // removed by /kill or the void, but still falling over
        const container = entity.getComponent(EntityComponentTypes.Inventory).container;
        const itemStack = container.getItem(0);
        if(itemStack === undefined) { entity.remove(); dropped.delete(id); continue; } // a hopper took it
        if(system.currentTick < readyTick) { continue; }
        for(const player of players) {
            if(!player.isValid() || !canReach(player, entity)) { continue; }
            const leftOver = player.getComponent(EntityComponentTypes.Inventory).container.addItem(itemStack);
            if(leftOver !== undefined) { continue; } // a full inventory
            container.setItem(0, undefined);
            player.dimension.playSound("random.pop", player.location, { volume: 0.25, pitch: 1.4 + Math.random() * 0.7 });
            entity.remove();
            dropped.delete(id);
            break;
        }
    }
}

world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    if(entity.isValid() && entity.typeId === "minecraft:item") { replaceItemEntity(entity); }
});
world.afterEvents.entityLoad.subscribe(({ entity }) => {
    if(!entity.isValid()) { return; }
    if(entity.typeId === "minecraft:item") { replaceItemEntity(entity); } // dropped before guns had an entity of their own
    else if(entity.typeId === DROPPED_FIREARM) { remember(entity); }
});
system.run(() => { // after /reload the chunks are loaded already
    for(const dimensionId of ["overworld", "nether", "the_end"]) { world.getDimension(dimensionId).getEntities({ type: DROPPED_FIREARM }).forEach(remember); }
});
system.runInterval(tickDroppedFirearms, CHECK_INTERVAL_TICKS);
