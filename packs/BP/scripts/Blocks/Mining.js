import { world, BlockPermutation, system, Block, ItemStack, ItemComponentTypes, ItemEnchantableComponent, GameMode, Player, Dimension } from "@minecraft/server";
import { CustomBlocksMap } from "../3Lists/CustomBlocksList";
import { PickaxeObjects, EfficiencyObjects, PickaxeTagObjects, noPickaxe, noPickaxeTag } from "../3Lists/PickaxesList";
import { ItemUtil, NumberUtil } from "../Utilities";
import { Vector3 } from "../Math/Vector3";
import { Pickaxe } from "../2Definitions/PickaxeDefinition";
import { BlockLoot, CustomBlock } from "../2Definitions/CustomBlockDefinition";
import { CustomBlockTypes } from "../1Enums/CustomBlockEnums";
import { TypeUtil } from "../UtilitiesInit";


/**
 * 
 * @param {Player} player
 */
export function miningRaycast(player) {
    if(player.getGameMode() !== GameMode.Survival) { return; }
    const itemStack = ItemUtil.getSelectedItemStack(player);
    if(itemStack === undefined) { return; }
    const blockRayCast = player.getBlockFromViewDirection({maxDistance: 12});
    if(blockRayCast === undefined) { return; }
    mining(blockRayCast.block, itemStack);
    const above = blockRayCast.block.above(1);
    if(above !== undefined) { mining(above, itemStack); }
}

const PICKAXE_TIERS = {
    "minecraft:wooden_tier":    { speed: 2,  speedTag: "wooden_pick_diggable" },
    "minecraft:stone_tier":     { speed: 4,  speedTag: "stone_pick_diggable" },
    "minecraft:iron_tier":      { speed: 6,  speedTag: "golden_pick_diggable" },
    "minecraft:golden_tier":    { speed: 8,  speedTag: "iron_pick_diggable" },
    "minecraft:diamond_tier":   { speed: 9,  speedTag: "diamond_pick_diggable" },
    "minecraft:netherite_tier": { speed: 12, speedTag: "netherite_pick_diggable" }
};

/**
 * 
 * @param {ItemStack} itemStack 
 * @returns {boolean}
 */
function tryAddPickaxeIntoList(itemStack) {
    const tags = itemStack.getTags();
    if(!tags.includes("minecraft:is_pickaxe")) { return false; }
    for(const tag of tags) {
        const tier = PICKAXE_TIERS[tag];
        if(tier !== undefined) {
            Pickaxe.addPickaxeToList({ typeId: itemStack.typeId, speed: tier.speed, speedTag: tier.speedTag });
            return true;
        }
    }
    return false;
}

/**
 * 
 * @param {Block} block 
 * @param {ItemStack} itemStack 
 * @returns 
 */
function mining(block, itemStack) {
    const customBlockObject = CustomBlocksMap.get(/** @type {any} */(block.typeId));
    if(customBlockObject === undefined) { return; }

    let pickaxeObject = PickaxeObjects.get(itemStack.typeId);
    if(pickaxeObject === undefined) {
        if(tryAddPickaxeIntoList(itemStack)) {
            pickaxeObject = PickaxeObjects.get(itemStack.typeId);
            if(pickaxeObject === undefined) { console.error(`function tryAddPickaxeIntoList() failed`); return; }
        }
        else {
            pickaxeObject = noPickaxe;
            let highestLevelTag = noPickaxeTag;
            for(const tag of itemStack.getTags()) {
                const candidate = PickaxeTagObjects.get(tag);
                if((candidate?.harvestLevel ?? -1) > (highestLevelTag?.harvestLevel ?? -1)) {
                    highestLevelTag = candidate ?? noPickaxeTag;
                }
            }
            pickaxeObject.speedTag = highestLevelTag.tag;
            if(pickaxeObject.speedTag !== "none") {
                console.warn(`Pickaxe ${itemStack.typeId} is not defined but has speed tag of ${pickaxeObject.speedTag}`);
            }
        }
    }

    const enchantable = itemStack.getComponent(ItemComponentTypes.Enchantable);
    const efficiencyLevel = enchantable instanceof ItemEnchantableComponent ? (enchantable.getEnchantment("efficiency")?.level ?? 0) : 0;
    const efficiencyAdd = EfficiencyObjects.get(efficiencyLevel)?.speedAdd ?? 0;

    let speed = pickaxeObject.speed + efficiencyAdd;
    let harvestable = false;
    const blockTag = PickaxeTagObjects.get(customBlockObject.speedTag);
    const pickaxeTag = PickaxeTagObjects.get(pickaxeObject.speedTag);
    if((pickaxeTag?.harvestLevel ?? -1) >= (blockTag?.harvestLevel ?? 0)) {
        harvestable = true;
    }
    else if(pickaxeTag === undefined && itemStack.hasTag("minecraft:is_pickaxe")) {
        speed = 8 + efficiencyAdd;
        harvestable = true;
    }

    let s1 = 0, s2 = 0, s3 = 0, harv = harvestable;
    if(!(itemStack.typeId.startsWith('minecraft') || itemStack.typeId.startsWith('yes'))) {
        harv = true; s1 = 8 + efficiencyAdd;
    }
    else if(!harvestable) {
        harv = false;
    }
    else if(speed <= 15) { s1 = speed; }
    else if(speed <= 30) { s2 = speed; }
    else if(speed <= 41) { s3 = speed; }
    else { return; }

    const cur = block.permutation;
    if(cur.getState('yes:harvestable') === harv && cur.getState('yes:speed1') === s1 && cur.getState('yes:speed2') === s2 && cur.getState('yes:speed3') === s3) {
        return;
    }
    block.setPermutation(BlockPermutation.resolve(block.typeId, { 'yes:harvestable': harv, 'yes:speed1': s1, 'yes:speed2': s2, 'yes:speed3': s3 }));
}

world.beforeEvents.playerBreakBlock.subscribe(eventData => {
    const player = eventData.player;
    if(player.getGameMode() === GameMode.Creative || player.getGameMode() === GameMode.Spectator) { return; }
    const block = eventData.block;

    const customBlockObject = TypeUtil.getValueFromMap(CustomBlocksMap, CustomBlockTypes, block.typeId);
    if(customBlockObject === undefined) { return; }


    //console.warn("broke custom block");
    const itemStack = eventData.itemStack;
    if(itemStack === undefined) { return; }
    const blockPremutation = block.permutation;
    const location = block.location;
    const centeredLocation = new Vector3(location.x+0.5, location.y+0.5, location.z+0.5);

    const harvestable = Boolean(blockPremutation.getState(`yes:harvestable`));
    
    const enchantable = itemStack.getComponent(ItemComponentTypes.Enchantable);
    if(!(enchantable instanceof ItemEnchantableComponent)) { return; }
    const silkTouchEnchant = enchantable.getEnchantment("silk_touch");
    let silkTouch = (silkTouchEnchant !== undefined) ? true : false;
    const fortuneEnchant = enchantable.getEnchantment("fortune");
    let fortuneLevel = (fortuneEnchant !== undefined) ? fortuneEnchant.level : 0;

    system.run(() => {
        dropCustomBlockLoot(player.dimension, centeredLocation, customBlockObject, harvestable, silkTouch, fortuneLevel);
    });
});

world.beforeEvents.explosion.subscribe(evenData => {
    const blocks = evenData.getImpactedBlocks();
    const dimension = evenData.dimension;
    blocks.forEach(block => {
        const customBlockObject = TypeUtil.getValueFromMap(CustomBlocksMap, CustomBlockTypes, block.typeId);
        if(customBlockObject === undefined) { return; }
        
        const location = block.location;
        const centeredLocation = new Vector3(location.x+0.5, location.y+0.5, location.z+0.5);

        system.run(() => {
            dropCustomBlockLoot(dimension, centeredLocation, customBlockObject, true, false, 0);
        });
    });
});



//new Vector3(location.x+0.5, location.y+0.5, location.z+0.5)
/**
 * 
 * @param {Dimension} dimension 
 * @param {Vector3} location
 * @param {CustomBlock} customBlockObject 
 * @param {boolean} harvestable 
 * @param {boolean} silkTouch 
 * @param {number} fortuneLevel 
 */
function dropCustomBlockLoot(dimension, location, customBlockObject, harvestable, silkTouch, fortuneLevel) {
    if(harvestable && !silkTouch) {
        customBlockObject.blockLoots.forEach(blockLoot => {
            spawnCustomBlockLoot(dimension, location, blockLoot, fortuneLevel);
        });
        const xpDrop = NumberUtil.getRandomInteger(customBlockObject.xpMin, customBlockObject.xpMax);
        for(let i=0; i<xpDrop; i++) {
            dimension.spawnEntity("minecraft:xp_orb", location);
        }
    }
}

/**
 * @param {Dimension} dimension 
 * @param {Vector3} location 
 * @param {BlockLoot} blockLoot 
 * @param {number} fortuneLevel 
 */
function spawnCustomBlockLoot(dimension, location, blockLoot, fortuneLevel) {
    let multiplier = 1;
    if(blockLoot.affectedByFortune) {   
        switch(fortuneLevel) {
            case 1:
                if(NumberUtil.getRandomInteger(1, 3) === 1) { multiplier = 2; }
                
                break;
            
            case 2:
                if(NumberUtil.getRandomInteger(1, 4) === 1) { multiplier = 2; }
                if(NumberUtil.getRandomInteger(1, 4) === 1) { multiplier = 3; }
                break;
                
            case 3:
                if(NumberUtil.getRandomInteger(1, 5) === 1) { multiplier = 2; }
                if(NumberUtil.getRandomInteger(1, 5) === 1) { multiplier = 3; }
                if(NumberUtil.getRandomInteger(1, 5) === 1) { multiplier = 4; }
                break;
        }
    }
    dimension.spawnItem(new ItemStack(blockLoot.typeId, blockLoot.amount*multiplier), location);
}