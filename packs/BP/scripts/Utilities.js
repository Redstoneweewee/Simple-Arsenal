import { Entity, EntityDamageCause, EntityHealthComponent, EntityInventoryComponent, GameMode, ContainerSlot, Player, system, ItemStack, ItemDurabilityComponent, EntityEquippableComponent, EquipmentSlot, EntityComponentTypes, ItemComponentTypes, world, EntityTypeFamilyComponent } from '@minecraft/server';
import { Vector3 } from './Math/Vector3.js';
import { Global } from './Global.js';
import { Firearm, Gun, Explosive, GunWithAbility } from './2Definitions/FirearmDefinition.js';
import { FirearmTypeIds, FiringModes } from './1Enums/FirearmEnums.js';
import { Magazine } from './2Definitions/MagazineDefinition.js';
import { DurabilityMagazineClasses, MagazineClasses, MagazineTypeIds, MagazineTypes, StackMagazineClasses } from './1Enums/MagazineEnums.js';
//import { startReloadCooldown } from './Reload.js';
import { AnimationLink } from './AnimationLink.js';
import { SwitchFiringModeAttribute, SwitchScopeZoomAttribute } from './2Definitions/LeftClickAbilityDefinition.js';
import { NormalAnimation, ScaledAnimation, SoundTimeoutIdObject } from './2Definitions/AnimationDefinition.js';
import { AnimationTypes } from './1Enums/AnimationEnums.js';
import { Crafting } from './2Definitions/CraftingDefinition.js';
import { MaxHeap } from './Imports/MaxHeap.js';
import { AmmoMap } from './3Lists/AmmoList.js';
import { AmmoTypes } from './1Enums/AmmoEnums.js';
import { AmmoClasses } from './1Enums/AmmoEnums.js';
import { TypeUtil } from './UtilitiesInit.js';
import { SprayEndAgesMs, SprayWarmUpSoundIds } from './3Lists/SprayEndList.js';
//import { settingsList, SettingsTypes } from './Lists/SettingsList.js';
const Vector = new Vector3();

class NumberUtil {
    /**
     * @param {Number} min 
     * @param {Number} max 
     * @returns {Number}
     */
    static getRandomInteger(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    /**
     * @param {Number} min 
     * @param {Number} max 
     * @returns {Number}
     */
    static getRandomFloat(min, max) {
        return Math.random() * (max - min) + min;
      }
}

export { NumberUtil };

class StringUtil {

    /**
     * @param {string|undefined} text
     * @param {string} color - a section sign color, like §a, §c
     * @returns {string}
     */
    static forceTextColor(text, color) {
        if(text === undefined) { return ""; }
        let newText = "";
        let split = text.split('§');
        for(let i=0; i<split.length; i++) {
            if(i != 0) {
                split[i] = split[i].substring(1);
            }
            newText += split[i];
        }
        newText = color + newText;
        return newText;
    }


    /**
     * @param {string|undefined} text
     * @param {string|undefined} color - a section sign color, like §a, §c
     * @param {boolean} removeNewLines
     * @returns {string}
     */
    static reformat(text, color, removeNewLines = false) {
        if(text === undefined) { return ""; }
        let output = "";
        if(color !== undefined) {
            output = StringUtil.forceTextColor(text, color);
        }
        if(removeNewLines) {
            output = output.split('\n').join(' ');
        }
        return output;
    }
}

export { StringUtil };
class IdUtil {

    /**
     * @returns {Number}
     */
    static getRandomId() {
        return NumberUtil.getRandomInteger(Math.pow(2,-32), Math.pow(2,32));
    }

}

export { IdUtil };

class MapUtil {
    /**
     * @param {Map} map
     */
    static printMap(map) {
        const output = this.getMapAsString(map)
        console.log(output);
    }
    /**
     * @param {Map} map
     * @returns {string}
     */
    static getMapAsString(map) {
        let output = "";
        for(const entry of map) {
            output += `key: ${entry[0]}, value: ${entry[1]}\n`;
        }
        return output;
    }
}

export { MapUtil };




class LoopUtil {

    /**
     * @param {Player} player
     * @param {Map} map - A Global map. Must be a `Global.playerShootingLoopIds`
     * @param {function} func
     * @param {number} deltaTime
     */
    static startAsyncLoop(player, map, func, deltaTime) {
        //if(Global.playerShootingLoopIds.get(player.id) != -1) {
        //    console.warn(`player ${player.name} is already shooting with loop ID ${Global.playerShootingLoopIds.get(player.id)}!`);
        //    return;
        //}
        func(); 
        const loopId = system.runInterval(() => {
            func();
        }, deltaTime);
        this.#addId(player, map, loopId);
    }

    /**
     * @param {Player} player
     * @param {Map} map - A Global map.
     */
    static stopAsyncLoop(player, map) {
        const loopIds = map.get(player.id);
        //console.log(loopIds);
        if(loopIds === undefined) { return; }
        loopIds.forEach(e => {
            system.clearRun(e);
        });
        map.set(player.id, []);
    }


    /**
     * @param {Player} player
     * @param {Map} map - A Global map. Must be a `Global.playerShootingLoopIds`
     * @param {number} id
     */
    static #addId(player, map, id) {
        const newIds = map.get(player.id)? Array.prototype.concat(id, map.get(player.id)) : [id];
        map.set(player.id, newIds);
    }


    /**
     * @param {Number} mainLoopId
     * @param {function} func
     */
    static startMainLoop(mainLoopId, func) {
        Global.mainLoops.set(mainLoopId, func);
    }

    
    /**
     * @param {Number} mainLoopId
     */
    static stopMainLoop(mainLoopId) {
        Global.mainLoops.delete(mainLoopId);
    }
}

export { LoopUtil };




class ItemUtil {
    /*
     * Performance: the held item is read 15-20 times per player per tick. Looking up the inventory
     * component and container each time was ~40% of the addon's script time, so the container and
     * offhand slot handles are cached per player (they are live views and stay valid while the
     * player entity exists), and the held item's typeId is memoized for the current tick.
     */
    /** @type {Map<string, import('@minecraft/server').Container>} */
    static #containers = new Map();
    /** @type {Map<string, ContainerSlot>} */
    static #offhandSlots = new Map();
    /** @type {Map<string, {tick: number, slot: number, typeId: string|undefined}>} */
    static #heldTypeIds = new Map();

    /**
     * @param {Player} player
     * @param {boolean} refresh - drop the cached handle first
     * @returns {import('@minecraft/server').Container|undefined}
     */
    static #getContainer(player, refresh = false) {
        if(!refresh) {
            const cached = ItemUtil.#containers.get(player.id);
            if(cached !== undefined) { return cached; }
        }
        ItemUtil.#containers.delete(player.id);
        const inv = player.getComponent(EntityComponentTypes.Inventory);
        if(!(inv instanceof EntityInventoryComponent)) { return; }
        const container = inv.container;
        if(container === undefined) { return; }
        ItemUtil.#containers.set(player.id, container);
        return container;
    }

    /** Forget cached handles of a player who left (ids can come back as a new entity). */
    static forgetPlayer(playerId) {
        ItemUtil.#containers.delete(playerId);
        ItemUtil.#offhandSlots.delete(playerId);
        ItemUtil.#heldTypeIds.delete(playerId);
    }

    /**
     * Call after script code changes items in a player's inventory, so this tick's memoized
     * held-item typeId is not reused.
     * @param {Player} player
     */
    static invalidateHeldItem(player) {
        ItemUtil.#heldTypeIds.delete(player.id);
    }

    /**
     * @param {Player} player
     * @returns {ItemStack|undefined}
     */
    static getSelectedItemStack(player) {
        const container = ItemUtil.#getContainer(player);
        if(container === undefined) { return; }
        try { return container.getItem(player.selectedSlotIndex); }
        catch { return ItemUtil.#getContainer(player, true)?.getItem(player.selectedSlotIndex); } // stale handle
    }

    /**
     * typeId of the held item, read at most once per tick per selected slot.
     * @param {Player} player
     * @returns {string|undefined}
     */
    static getSelectedItemTypeId(player) {
        const tick = system.currentTick;
        const slot = player.selectedSlotIndex;
        const memo = ItemUtil.#heldTypeIds.get(player.id);
        if(memo !== undefined && memo.tick === tick && memo.slot === slot) { return memo.typeId; }
        const typeId = ItemUtil.getSelectedItemStack(player)?.typeId;
        ItemUtil.#heldTypeIds.set(player.id, { tick, slot, typeId });
        return typeId;
    }

    /**
     * Only use ContainerSlot when needing to .getItem() or .setItem(). Do not alter directly.
     * @param {Player} player
     * @returns {ContainerSlot?}
     */
    static getSelectedContainerSlot(player) {
        let container = ItemUtil.#getContainer(player);
        if(container !== undefined && !container.isValid) { container = ItemUtil.#getContainer(player, true); }
        if(container === undefined) { return null; }
        return container.getSlot(player.selectedSlotIndex)??null;
    }

    /**
     * 
     * @param {ItemStack} itemStack 
     * @returns {number|undefined}
     */
    static tryGetDurability(itemStack) {
        const durabilityComponent = itemStack.getComponent(ItemComponentTypes.Durability);
        if(!(durabilityComponent instanceof ItemDurabilityComponent)) { return; }
        return durabilityComponent.maxDurability - durabilityComponent.damage;
    }

    /**
     * 
     * @param {ItemStack} itemStack 
     * @param {number} durability 
     * @returns {ItemStack|undefined}
     */
    static trySetDurability(itemStack, durability) {
        const durabilityComponent = itemStack.getComponent(ItemComponentTypes.Durability);
        if(!(durabilityComponent instanceof ItemDurabilityComponent)) { return; }
        if(durabilityComponent.maxDurability - durability < 0) { return; }
        durabilityComponent.damage = durabilityComponent.maxDurability - durability;
        return itemStack;
    }
    
    /**
     * @param {Player} player 
     * @param {number} damage
     * @returns {number|undefined} - Returns the durability (ammo count) of the magazine
     */
    static tryDealDurabilityDamageToOffhandMagazine(player, damage) {
        if(!FirearmUtil.isOffhandMagazineTypeValid(player)) { return; }
        const magazineItemStack = this.getPlayerOffhandContainerSlot(player)?.getItem();
        if(magazineItemStack === undefined) { return; }
        const durabilityComponent = magazineItemStack.getComponent(ItemComponentTypes.Durability);
        if(!(durabilityComponent instanceof ItemDurabilityComponent)) { return; }
        const durability = durabilityComponent.maxDurability - durabilityComponent.damage;

        let output = durability - damage;
        if(durability >= damage) {
            durabilityComponent.damage = durabilityComponent.damage + damage;
        }
        const magazineContainerSlot = this.getPlayerOffhandContainerSlot(player);
        if(magazineContainerSlot === null) { return; }
        if(durabilityComponent.damage === durabilityComponent.maxDurability) {
            try {
                //console.log(`set magazine to ${itemStack.typeId}_empty`);
                const emptyMagazineItemStack = new ItemStack(magazineItemStack.typeId+"_empty", 1);
                magazineContainerSlot.setItem(emptyMagazineItemStack);
                const magazineTypeId = TypeUtil.getValueFromList(MagazineTypeIds, magazineItemStack.typeId);
                const firearmContainerSlot = ItemUtil.getSelectedContainerSlot(player);
                const firearmItemStack = firearmContainerSlot?.getItem();
                if(magazineTypeId === undefined || firearmContainerSlot === null || firearmItemStack === undefined) { return; }
                const firearmId = FirearmIdUtil.getFirearmId(firearmItemStack);
                FirearmUtil.setFirearmMagazineToEmpty(player, magazineTypeId, firearmContainerSlot, firearmId);
            }
            catch {
                console.error(`Magazine ${magazineItemStack.typeId} does not have an empty counterpart.`);
            }
            output = 0;
        }
        else {
            if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.firearm_has_ammo) === undefined ||
               player.getDynamicProperty(Global.PlayerDynamicProperties.animation.firearm_has_ammo) === false) {
                FirearmUtil.setMagazineAnimationState(player, true, true);
            }
            FirearmNameUtil.renewMagazineName(magazineItemStack, (durabilityComponent.maxDurability-durabilityComponent.damage));
            magazineContainerSlot.setItem(magazineItemStack);
        }
        return output;
    }



    /**
     * @param {Player} player 
     * @param {Firearm} firearm
     * @param {number} damage
     * @returns {number|undefined} - Returns the new ammo count of the magazine
     */
    static tryRemoveStackAmountForOffhandMagazine(player, firearm, damage) {
        if(!FirearmUtil.isOffhandMagazineTypeValid(player)) { return; }
        const magazineContainerSlot = this.getPlayerOffhandContainerSlot(player);
        if(magazineContainerSlot === null) { return; }
        const magazineItemStack = magazineContainerSlot.getItem();
        if(magazineItemStack === undefined) { return; }
        if(magazineItemStack.amount === 1) {
            magazineContainerSlot.setItem();
            const magazineTypeId = TypeUtil.getValueFromList(MagazineTypeIds, magazineItemStack.typeId);
            const firearmContainerSlot = ItemUtil.getSelectedContainerSlot(player);
            const firearmItemStack = firearmContainerSlot?.getItem();
            if(magazineTypeId === undefined || firearmContainerSlot === null || firearmItemStack === undefined) { return; }
            const firearmId = FirearmIdUtil.getFirearmId(firearmItemStack);
            FirearmUtil.setFirearmMagazineToEmpty(player, magazineTypeId, firearmContainerSlot, firearmId);
            return 0;
        }
        else {
            magazineItemStack.amount -= 1;
            magazineContainerSlot.setItem(magazineItemStack);
            return magazineItemStack.amount;
        }
    }

    /**
     * Only use ContainerSlot when needing to .getItem() or .setItem(). Do not alter directly.
     * @param {Player} player 
     * @returns {ContainerSlot?}
     */
    static getPlayerOffhandContainerSlot(player) {
        const cached = ItemUtil.#offhandSlots.get(player.id);
        if(cached !== undefined && cached.isValid) { return cached; }
        ItemUtil.#offhandSlots.delete(player.id);
        const equippable = player.getComponent(EntityComponentTypes.Equippable);
        if(equippable === undefined) { return null; }
        if(!(equippable instanceof EntityEquippableComponent)) { return null; }
        const offhand = equippable.getEquipmentSlot(EquipmentSlot.Offhand);
        if(offhand) { ItemUtil.#offhandSlots.set(player.id, offhand); }
        return offhand??null;
    }

    /**
     * 
     * @param {Player} player 
     * @param {number} keepAmount
     */
    static moveOldOffhandItemOff(player, keepAmount = 0) {
        const offhandSlot = ItemUtil.getPlayerOffhandContainerSlot(player);
        const oldItem = offhandSlot?.getItem();
        if(oldItem === undefined) { return; }
            console.log(`keepAmount: ${keepAmount}`);

        if(keepAmount == 0) {
            ItemUtil.addItemStackIntoInventory(player, oldItem);
        }
        else {
            oldItem.amount = oldItem.amount-keepAmount;
            ItemUtil.addItemStackIntoInventory(player, oldItem);
            oldItem.amount = keepAmount;
            offhandSlot?.setItem(oldItem);
        }
    }

    /**
     * 
     * @param {Player} player 
     * @param {ItemStack|undefined} itemStack 
     */
    static addItemStackIntoInventory(player, itemStack) {
        if(itemStack === undefined) { return; }
        ItemUtil.invalidateHeldItem(player);
        const inv = player.getComponent(EntityComponentTypes.Inventory);
        if(!(inv instanceof EntityInventoryComponent)) { return; }
        const container = inv.container;
        if(container === undefined) { return; }
        let fillSlot = -1;
        
        //find stackable in inv before hotbar
        for(let i=9; i<container.size; i++) {
            const slotItemStack = container.getSlot(i).getItem();
            if(slotItemStack === undefined) { 
                if(fillSlot === -1) { fillSlot = i; }
                continue; 
            }
            if(slotItemStack.isStackableWith(itemStack)) {
                if(slotItemStack.amount + itemStack.amount <= slotItemStack.maxAmount) {
                    slotItemStack.amount += itemStack.amount;
                    container.getSlot(i).setItem(slotItemStack);
                    return;
                }
                else {
                    const addAmount = slotItemStack.maxAmount - slotItemStack.amount;
                    slotItemStack.amount += addAmount;
                    itemStack.amount -= addAmount;
                    container.getSlot(i).setItem(slotItemStack);
                }
            }
        }
        
        //find stackable in hotbar
        for(let i=0; i<9; i++) {
            const slotItemStack = container.getSlot(i).getItem();
            if(slotItemStack === undefined) { 
                if(fillSlot === -1) { fillSlot = i; }
                continue; 
            }
            if(slotItemStack.isStackableWith(itemStack)) {
                if(slotItemStack.amount + itemStack.amount <= slotItemStack.maxAmount) {
                    slotItemStack.amount += itemStack.amount;
                    container.getSlot(i).setItem(slotItemStack);
                    return;
                }
                else {
                    const addAmount = slotItemStack.maxAmount - slotItemStack.amount;
                    slotItemStack.amount += addAmount;
                    itemStack.amount -= addAmount;
                    container.getSlot(i).setItem(slotItemStack);
                }
            }
        }

        //if items left, set to fillSlot
        if(fillSlot !== -1) {
            container.getSlot(fillSlot).setItem(itemStack);
        }
        //if no fillSlot (no space), just use add
        else {
            const offset = 2.5;
            const spawnLocation = new Vector3(player.getHeadLocation().x+player.getViewDirection().x*offset,
                                            player.getHeadLocation().y+player.getViewDirection().y*offset,
                                            player.getHeadLocation().z+player.getViewDirection().z*offset, );
            const itemEntity = player.dimension.spawnItem(itemStack, spawnLocation);
            itemEntity.applyImpulse(new Vector3(player.getViewDirection().x*0.3,player.getViewDirection().y*0.3,player.getViewDirection().z*0.3));
        }
    }

    /**
     * The old magazine is nowhere while the new one is loaded. It is remembered here in case the player leaves before the reload is over
     * @param {Player} player
     * @param {ItemStack|undefined} magazineItemStack - nothing when the reload is over
     */
    static rememberTakenMagazine(player, magazineItemStack) {
        const value = magazineItemStack && `${magazineItemStack.typeId} ${ItemUtil.tryGetDurability(magazineItemStack) ?? 0}`;
        player.setDynamicProperty(Global.PlayerDynamicProperties.script.takenMagazine, value);
    }

    /**
     * For players who left (or a server that stopped) during a reload
     * @param {Player} player
     */
    static giveBackTakenMagazine(player) {
        const value = player.getDynamicProperty(Global.PlayerDynamicProperties.script.takenMagazine);
        if(typeof value !== "string") { return; }
        ItemUtil.rememberTakenMagazine(player, undefined);
        const [typeId, rounds] = value.split(" ");
        const magazineItemStack = new ItemStack(typeId, 1);
        ItemUtil.trySetDurability(magazineItemStack, Number(rounds));
        FirearmNameUtil.renewMagazineName(magazineItemStack, Number(rounds));
        ItemUtil.addItemStackIntoInventory(player, magazineItemStack);
    }

    /**
     * @param {Player} player
     * @param {number} firearmId
     * @returns {ContainerSlot|undefined}
     */
    static findFirearmSlot(player, firearmId) {
        const container = ItemUtil.#getContainer(player, true);
        if(container === undefined) { return; }
        for(let i=0; i<container.size; i++) {
            if(Number(container.getItem(i)?.getDynamicProperty(Global.FirearmDynamicProperties.id)) === firearmId) { return container.getSlot(i); }
        }
    }

    /**
     * Same type and rounds left, whatever the name and the amount
     * @param {ItemStack} a
     * @param {ItemStack} b
     * @returns {boolean}
     */
    static isSameItem(a, b) {
        return a.typeId === b.typeId && ItemUtil.tryGetDurability(a) === ItemUtil.tryGetDurability(b);
    }

    /**
     * @param {Player} player 
     * @param {ItemStack|undefined} itemStack 
     * @returns {boolean} - false if there was not enough of it
     */
    static removeItemStackFromInventory(player, itemStack) {
        if(itemStack === undefined) { return false; }
        ItemUtil.invalidateHeldItem(player);
        const inv = player.getComponent(EntityComponentTypes.Inventory);
        if(!(inv instanceof EntityInventoryComponent)) { return false; }
        const container = inv.container;
        if(container === undefined) { return false; }
        let amountLeft = itemStack.amount; //the item itself stays as it is, the caller still uses it
        
        //find stackable in inv before hotbar
        for(let i=9; i<container.size; i++) {
            const slotItemStack = container.getSlot(i).getItem();
            if(slotItemStack === undefined) { continue; }
            if(ItemUtil.isSameItem(slotItemStack, itemStack)) {
                if(slotItemStack.amount > amountLeft) {
                    slotItemStack.amount -= amountLeft;
                    container.getSlot(i).setItem(slotItemStack);
                    return true;
                }
                else if(slotItemStack.amount === amountLeft) {
                    container.getSlot(i).setItem();
                    return true;
                }
                else {
                    const removeAmount = slotItemStack.amount;
                    container.getSlot(i).setItem();
                    amountLeft -= removeAmount;
                }
            }
        }
        for(let i=0; i<9; i++) {
            const slotItemStack = container.getSlot(i).getItem();
            if(slotItemStack === undefined) { continue; }
            if(ItemUtil.isSameItem(slotItemStack, itemStack)) {
                if(slotItemStack.amount > amountLeft) {
                    slotItemStack.amount -= amountLeft;
                    container.getSlot(i).setItem(slotItemStack);
                    return true;
                }
                else if(slotItemStack.amount === amountLeft) {
                    container.getSlot(i).setItem();
                    return true;
                }
                else {
                    const removeAmount = slotItemStack.amount;
                    container.getSlot(i).setItem();
                    amountLeft -= removeAmount;
                }
            }
        }
        return false;
    }
}

export { ItemUtil };
world.afterEvents.playerLeave.subscribe(eventData => ItemUtil.forgetPlayer(eventData.playerId));



/**
 * The magazine of a gun (its type, and if it is empty), the ammo count and the name are saved on the gun item.
 * Changing the item in the player's hand right when they let go of right-click makes the server drop that release (the client still names
 * the old item in it), and the gun would then keep firing or fire by itself after a reload. So while the trigger is held, and shortly after,
 * changes are only remembered here and written to the item later. Read the magazine of a gun with the functions below, not from the item.
 */
class FirearmStateUtil {
    /** How long after the last click or release the item is left alone. Has to be longer than the ping, for quick taps */
    static #quietTicks = 10;
    /** @type {Map<number, { playerId: string, magazineTypeId: string, isMagazineEmpty: boolean }>} per firearm id */
    static #unsaved = new Map();
    /** @type {Map<string, { held: boolean, tick: number }>} per player.id */
    static #triggers = new Map();

    /**
     * @param {Player} player
     * @param {boolean} held
     */
    static setTriggerHeld(player, held) {
        FirearmStateUtil.#triggers.set(player.id, { held, tick: system.currentTick });
    }

    /**
     * @param {Player} player
     * @returns {boolean}
     */
    static #canWriteHeldItem(player) {
        const trigger = FirearmStateUtil.#triggers.get(player.id);
        return trigger === undefined || (!trigger.held && system.currentTick - trigger.tick >= FirearmStateUtil.#quietTicks);
    }

    /**
     * @param {ItemStack|ContainerSlot} firearmItem
     * @returns {string}
     */
    static getMagazineTypeId(firearmItem) {
        const unsaved = FirearmStateUtil.#unsaved.get(Number(firearmItem.getDynamicProperty(Global.FirearmDynamicProperties.id)));
        return unsaved?.magazineTypeId ?? String(firearmItem.getDynamicProperty(Global.FirearmDynamicProperties.magazineTypeId));
    }

    /**
     * @param {ItemStack|ContainerSlot} firearmItem
     * @returns {boolean}
     */
    static isMagazineEmpty(firearmItem) {
        const unsaved = FirearmStateUtil.#unsaved.get(Number(firearmItem.getDynamicProperty(Global.FirearmDynamicProperties.id)));
        return unsaved?.isMagazineEmpty ?? Boolean(firearmItem.getDynamicProperty(Global.FirearmDynamicProperties.isMagazineEmpty));
    }

    /**
     * Sets the magazine of the gun in the player's hand. The ammo count has to be set in the world before
     * @param {Player} player
     * @param {ContainerSlot} firearmContainerSlot
     * @param {string} magazineTypeId
     * @param {boolean} isMagazineEmpty
     */
    static setMagazine(player, firearmContainerSlot, magazineTypeId, isMagazineEmpty) {
        const state = { playerId: player.id, magazineTypeId, isMagazineEmpty };
        const firearmId = Number(firearmContainerSlot.getDynamicProperty(Global.FirearmDynamicProperties.id));
        if(Number.isNaN(firearmId) || FirearmStateUtil.#canWriteHeldItem(player)) {
            FirearmStateUtil.#unsaved.delete(firearmId);
            FirearmStateUtil.#write(firearmContainerSlot, state);
            return;
        }
        FirearmStateUtil.#unsaved.set(firearmId, state);
    }

    /**
     * Copies the ammo count of the gun in the player's hand to the item as soon as that is safe
     * @param {Player} player
     */
    static saveAmmoLater(player) {
        const firearmItemStack = ItemUtil.getSelectedItemStack(player);
        if(firearmItemStack === undefined) { return; }
        const firearmId = FirearmIdUtil.getFirearmId(firearmItemStack);
        if(Number.isNaN(firearmId) || FirearmStateUtil.#unsaved.has(firearmId)) { return; }
        FirearmStateUtil.#unsaved.set(firearmId, {
            playerId: player.id,
            magazineTypeId: FirearmStateUtil.getMagazineTypeId(firearmItemStack),
            isMagazineEmpty: FirearmStateUtil.isMagazineEmpty(firearmItemStack)
        });
    }

    /**
     * Writes what is remembered to the player's guns: the one in the hand once the trigger is quiet, others right away. Ran once per tick in Main.js
     * @param {Player} player
     */
    static trySave(player) {
        if(FirearmStateUtil.#unsaved.size === 0) { return; }
        let heldId;
        for(const [firearmId, state] of FirearmStateUtil.#unsaved) {
            if(state.playerId !== player.id) { continue; }
            const heldSlot = ItemUtil.getSelectedContainerSlot(player);
            heldId ??= Number(heldSlot?.getItem()?.getDynamicProperty(Global.FirearmDynamicProperties.id));
            let slot;
            if(heldId === firearmId) {
                if(!FirearmStateUtil.#canWriteHeldItem(player)) { continue; }
                slot = heldSlot;
            }
            else if(system.currentTick % 10 === 0) { slot = ItemUtil.findFirearmSlot(player, firearmId); }
            //not in the inventory (dropped, or in a chest): stays remembered until a player holds it again
            if(!slot) { continue; }
            FirearmStateUtil.#unsaved.delete(firearmId);
            FirearmStateUtil.#write(slot, state);
            if(heldId === firearmId) { Global.playerCurrentFirearmItemStack.set(player.id, slot.getItem()); }
        }
    }

    /**
     * A gun with something remembered that another player picked up is saved by them from now on
     * @param {Player} player
     * @param {number} firearmId
     */
    static takeOver(player, firearmId) {
        const state = FirearmStateUtil.#unsaved.get(firearmId);
        if(state !== undefined) { state.playerId = player.id; }
    }

    /**
     * @param {ContainerSlot} slot
     * @param {{ magazineTypeId: string, isMagazineEmpty: boolean }} state
     */
    static #write(slot, state) {
        const properties = Global.FirearmDynamicProperties;
        FirearmUtil.tryCopyWorldAmmoToMainhandFirearm(slot);
        if(slot.getDynamicProperty(properties.magazineTypeId) === state.magazineTypeId &&
           slot.getDynamicProperty(properties.isMagazineEmpty) === state.isMagazineEmpty) { return; }
        slot.setDynamicProperty(properties.magazineTypeId, state.magazineTypeId);
        slot.setDynamicProperty(properties.isMagazineEmpty, state.isMagazineEmpty);
        const firearmObject = FirearmUtil.getFirearmObjectFromItemStack(slot.getItem());
        if(firearmObject !== undefined) { FirearmNameUtil.renewFirearmName(slot, firearmObject); }
    }

    /** @param {string} playerId */
    static forgetPlayer(playerId) {
        FirearmStateUtil.#triggers.delete(playerId);
    }
}

export { FirearmStateUtil };
world.afterEvents.playerLeave.subscribe(eventData => FirearmStateUtil.forgetPlayer(eventData.playerId));


class FirearmUtil {

    /**
     * @param {Player} player 
     * @param {Firearm} firearm
     * @param {number} ammoCount 
     * @returns {number|undefined} - Returns the new ammo count of the firearm
     */
    static tryConsumeFirearmAmmo(player, firearm, ammoCount) {
        const firearmItemStack = ItemUtil.getSelectedItemStack(player);
        if(firearmItemStack === undefined) { return; }
        
        const firearmId = FirearmIdUtil.getFirearmId(firearmItemStack);
        this.#consumeAmmoUsingId(firearmId, ammoCount);
        if(firearm.magazineAttribute.defaultMagazine.magazineType === MagazineTypes.DurabilityBased) {
            return ItemUtil.tryDealDurabilityDamageToOffhandMagazine(player, ammoCount);
        }
        else {
            return ItemUtil.tryRemoveStackAmountForOffhandMagazine(player, firearm, ammoCount);
        }
        
    }
    /**
     * 
     * @param {number} id 
     * @param {number} ammoCount 
     */
    static #consumeAmmoUsingId(id, ammoCount) {
        const firearmIdString = FirearmIdUtil.firearmIdToString(id);
        const oldAmmoCount = Number(world.getDynamicProperty(firearmIdString));
        if(Number.isNaN(oldAmmoCount)) {
            console.error(`Firearm with id ${id} has an undefined amount of ammo in #consumeAmmoUsingId()`);
            return;
        } 
        world.setDynamicProperty(firearmIdString, (oldAmmoCount-ammoCount));
    }

    /**
     * 
     * @param {Player} player 
     */
    static tryCopyFirearmAmmoToWorld(player) {
        const firearmItemStack = ItemUtil.getSelectedItemStack(player);
        if(firearmItemStack === undefined) { return; }
        const firearmId = FirearmIdUtil.getFirearmId(firearmItemStack);
        if(Number.isNaN(firearmId)) { return; }
        const firearmIdString = FirearmIdUtil.firearmIdToString(firearmId);
        if(world.getDynamicProperty(firearmIdString) === undefined) {
            const firearmAmmoCount = FirearmUtil.getItemAmmoUsingItemStack(firearmItemStack);
            if(firearmAmmoCount === undefined) { return; }
            world.setDynamicProperty(firearmIdString,  firearmAmmoCount);
            //FirearmIdUtil.printFirearmIds();
        }
    }

    /**
     * 
     * @param {ContainerSlot} containerSlot 
     */
    static tryCopyWorldAmmoToMainhandFirearm(containerSlot) {
        const firearmItemStack = containerSlot.getItem();
        if(firearmItemStack === undefined) { return; }
        const firearmId = FirearmIdUtil.getFirearmId(firearmItemStack);
        const firearmIdString = FirearmIdUtil.firearmIdToString(firearmId);

        const ammoCount = Number(world.getDynamicProperty(firearmIdString));
        if(Number.isNaN(ammoCount)) { return; }
        containerSlot.setDynamicProperty(Global.FirearmDynamicProperties.ammoCount, ammoCount);
        //this.printFirearmDynamicProperties(containerSlot.getItem());
    }
    /**
     * 
     * @param {number} id 
     * @param {number} ammoCount 
     */
    static setWorldAmmoUsingId(id, ammoCount) {
        world.setDynamicProperty(FirearmIdUtil.firearmIdToString(id), ammoCount);
    }
    /**
     * 
     * @param {ItemStack} itemStack
     * @returns {number|undefined}
     */
    static getItemAmmoUsingItemStack(itemStack) {
        const ammoCount = Number(itemStack.getDynamicProperty(Global.FirearmDynamicProperties.ammoCount));
        if(Number.isNaN(ammoCount)) { 
            console.error(`itemDynamicProperty ammoCount of ${itemStack.typeId} is undefined`);
            return;
        }
        return ammoCount;
    }
    /**
     * 
     * @param {Number} id 
     * @returns {Number|undefined}
     */
    static getWorldAmmoUsingId(id) {
        /*
        for(let i=Global.worldFirearmIds.length-1; i>=0; i--) {
            for(const entry of Global.worldFirearmIds[i]) {
                if(entry[0] === id) {
                    return entry[1];
                }
            }
        }
        return null;
        */
        const firearmIdString = FirearmIdUtil.firearmIdToString(id);
        const ammoCount = Number(world.getDynamicProperty(firearmIdString));
        if(Number.isNaN(ammoCount)) {
            console.error(`Firearm with id ${id} has an undefined amount of ammo`);
            return;
        } 
        return ammoCount;
    }

    /**
     * 
     * @param {Player} player 
     * @returns {number|undefined}
     */
    static getAmmoCountFromOffhand(player) {
        const offhandItemStack = ItemUtil.getPlayerOffhandContainerSlot(player)?.getItem();
        if(offhandItemStack === undefined) { return; }
        const magazineObject = this.getMagazineObjectFromItemStack(offhandItemStack);
        if(magazineObject === undefined) { return; }
        if(magazineObject.magazineType === MagazineTypes.DurabilityBased) {
            return ItemUtil.tryGetDurability(offhandItemStack);
        }
        else if(magazineObject.magazineType === MagazineTypes.StackBased) {
            return offhandItemStack.amount;
        }
        return;
    }

    /**
     * 
     * @param {Player} player 
     * @returns {boolean}
     */
    static isOffhandMagazineCorrect(player) {
        const firearmItemStack = ItemUtil.getSelectedItemStack(player);
        const offhandItemStack = ItemUtil.getPlayerOffhandContainerSlot(player)?.getItem();
        if(firearmItemStack === undefined || offhandItemStack === undefined) { return false; }
        const firearmObject = this.getFirearmObjectFromItemStack(firearmItemStack);
        const magazineObject = this.getMagazineObjectFromItemStackBoth(offhandItemStack);
        if(firearmObject === undefined || magazineObject === undefined) { return false; }

        if(firearmObject.magazineAttribute.magazineClass === magazineObject.magazineClass) { return true; }
        return false;
    }
    
    /**
     * 
     * @param {Player} player 
     * @returns {boolean}
     */
    static isOffhandMagazineEmptyButCorrect(player) {
        const firearmItemStack = ItemUtil.getSelectedItemStack(player);
        const offhandItemStack = ItemUtil.getPlayerOffhandContainerSlot(player)?.getItem();
        if(firearmItemStack === undefined) { return false; }
        if(offhandItemStack === undefined) { return false; }
        if(!offhandItemStack.typeId.includes("_empty")) { return false; }
        const firearmObject = this.getFirearmObjectFromItemStack(firearmItemStack);
        const magazineObject = this.getMagazineObjectFromItemStackEmpty(offhandItemStack);
        if(firearmObject === undefined) { return false; }
        if(magazineObject === undefined) { return false; }
        if(firearmObject.magazineAttribute.magazineClass === magazineObject.magazineClass) { return true; }
        return false;
    }

    /**
     * 
     * @param {Firearm} firearmObject 
     * @param {ItemStack} magazineItemStack 
     * @returns {boolean}
     */
    static isUsableMagazine(firearmObject, magazineItemStack) {
        const magazineObject = FirearmUtil.getMagazineObjectFromItemStackBoth(magazineItemStack);
        if(magazineObject === undefined) { return false; }
        if(firearmObject.magazineAttribute.magazineClass !== magazineObject.magazineClass) { return false; }
        //check for magazine ammo type
        const magazineAmmoClass = FirearmUtil.getMagazineAmmoClassFromDynamicProperty(magazineItemStack);
        if(magazineAmmoClass === undefined) { return false; }
        if(!firearmObject.magazineAttribute.usableAmmoClasses.includes(magazineAmmoClass)) { return false; }
        return true;
    }

    /**
     * 
     * @param {Player} player 
     * @returns {boolean}
     */
    static isOffhandMagazineTypeValid(player) {
        const offhandItemStack = ItemUtil.getPlayerOffhandContainerSlot(player)?.getItem();
        if(offhandItemStack === undefined) { return false; }
        const magazineTypeId = TypeUtil.getValueFromList(MagazineTypeIds, offhandItemStack.typeId);
        if(magazineTypeId === undefined) { return false; }
        if(Global.magazines.has(magazineTypeId)) { return true; }
        return false;
    }

    /**
     * @param {ItemStack} magazineItemStack 
     * @returns {typeof AmmoClasses[keyof typeof AmmoClasses]}
     */
    static getMagazineAmmoClassFromDynamicProperty(magazineItemStack) {
        const ammoClassString = String(magazineItemStack.getDynamicProperty(Global.MagazineDynamicProperties.ammoClass));
        const ammoClass = TypeUtil.getValueFromList(AmmoClasses, ammoClassString);
        //for now, just make all undefined "Normal"
        //Later, must make sure all magazines initialize to dynaProp of "Normal"
        //NOTE: Doesn't work with shotgun shells yet cuz they would become "Normal"
        //if(magazineClass === undefined) { return; }
        if(ammoClass === undefined) { return AmmoClasses.Normal; }
        return ammoClass;
    }


    /**
     * @param {Player} player 
     * @returns {boolean}
     */
    static isHoldingFirearm(player) {
        const typeId = ItemUtil.getSelectedItemTypeId(player);
        if(typeId === undefined) { return false; }
        const firearmTypeId = TypeUtil.getValueFromList(FirearmTypeIds, typeId);
        if(firearmTypeId === undefined) { return false; }
        if(Global.firearms.has(firearmTypeId)) { return true; }
        return false;
    }

    /**
     * @param {Player} player 
     * @returns {boolean}
     */
    static isHoldingFirearmWithAbility(player) {
        if(!this.isHoldingFirearm(player)) { return false; }
        const itemStack = ItemUtil.getSelectedItemStack(player);
        const firearmObject = this.getFirearmObjectFromItemStack(itemStack);
        if(firearmObject === undefined) { return false; }
        if(firearmObject instanceof GunWithAbility) { return true; }
        return false;
    }

    

    /**
     * The magazine of a gun leaves the offhand together with the gun. Whatever is in the offhand of a gun without a magazine stays there.
     * @param {Player} player 
     * @returns {boolean}
     */
    static isOffhandClearedWhenPutAway(player) {
        const firearmItemStack = Global.playerCurrentFirearmItemStack.get(player.id);
        return firearmItemStack !== undefined && FirearmStateUtil.getMagazineTypeId(firearmItemStack) !== MagazineTypeIds.None;
    }

    /**
     * @param {Player} player 
     * @returns {boolean}
     */
    static isSwitchingFirearm(player) {
        if(!this.isHoldingFirearm(player)) { return false; }
        const oldFirearmId = Global.playerCurrentFirearmId.get(player.id);
        if(oldFirearmId === undefined) { return false; }
        const itemStack = ItemUtil.getSelectedItemStack(player);
        if(itemStack === undefined) { return false; }
        const newFirearmId = Number(itemStack.getDynamicProperty(Global.FirearmDynamicProperties.id));
        /**
         * if newFirearmId is NaN and not equal to oldFirearmId, then it is still a switch
         * because it means the new firearm has just been initialized
         */
        if(oldFirearmId !== newFirearmId) { return true; }
        return false;
    }

    /**
     * The only place that tells the client what the held firearm looks like: whether the magazine is in it, and whether it ran dry
     * (an open slide, and a cock at the end of the next reload). Every change of the magazine goes through here, for every firearm.
     * The client side is v.magazine_shown and v.slide_open in player.entity.json.
     * @param {Player} player
     * @param {boolean} hasMagazine
     * @param {boolean} hasAmmo
     * @param {boolean} [shouldCock] - only differs from !hasAmmo between the shells of a shotgun
     */
    static setMagazineAnimationState(player, hasMagazine, hasAmmo, shouldCock = !hasAmmo) {
        const properties = Global.PlayerDynamicProperties.animation;
        player.setDynamicProperty(properties.has_offhand_magazine, hasMagazine);
        player.setDynamicProperty(properties.firearm_has_ammo, hasAmmo);
        player.setDynamicProperty(properties.should_cock_on_reload, shouldCock);
        AnimationLink.renewClientAnimationVariable(player, properties.has_offhand_magazine);
        AnimationLink.renewClientAnimationVariable(player, properties.firearm_has_ammo);
        AnimationLink.renewClientAnimationVariable(player, properties.should_cock_on_reload);
    }

    /**
     * 
     * @param {Player} player
     * @param {typeof MagazineTypeIds[keyof typeof MagazineTypeIds]} newMagazineTypeId
     * @param {ContainerSlot} firearmContainerSlot
     * @param {Number} firearmId
     * @param {Number} ammoCount
     */
    static setFirearmMagazineToAmmoCount(player, newMagazineTypeId, firearmContainerSlot, firearmId, ammoCount) {
        if(ammoCount === 0) {
            FirearmUtil.setFirearmMagazineToEmpty(player, newMagazineTypeId, firearmContainerSlot, firearmId);
            return;
        }
        FirearmUtil.setWorldAmmoUsingId(firearmId, ammoCount);
        FirearmStateUtil.setMagazine(player, firearmContainerSlot, newMagazineTypeId, FirearmStateUtil.isMagazineEmpty(firearmContainerSlot));
        const firearmItemStack = firearmContainerSlot.getItem();
        if(firearmItemStack !== undefined) {
            Global.playerCurrentFirearmItemStack.set(player.id, firearmItemStack);
        }
        FirearmUtil.setMagazineAnimationState(player, true, true);
    }
    /**
     * 
     * @param {Player} player
     * @param {typeof MagazineTypeIds[keyof typeof MagazineTypeIds]} newMagazineTypeId
     * @param {ContainerSlot} firearmContainerSlot
     * @param {Number} firearmId
     */
    static setFirearmMagazineToEmpty(player, newMagazineTypeId, firearmContainerSlot, firearmId) {
        FirearmUtil.setWorldAmmoUsingId(firearmId, 0);
        FirearmStateUtil.setMagazine(player, firearmContainerSlot, newMagazineTypeId, true);
        const firearmItemStack = firearmContainerSlot.getItem();
        if(firearmItemStack !== undefined) {
            Global.playerCurrentFirearmItemStack.set(player.id, firearmItemStack);
        }
        player.setDynamicProperty(Global.PlayerDynamicProperties.animation.is_shooting, false);
        AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.is_shooting);
        FirearmUtil.setMagazineAnimationState(player, true, false);
    }
    /**
     * 
     * @param {Player} player 
     * @param {ContainerSlot} firearmContainerSlot
     * @param {Number} firearmId
     * @param {boolean} isSwappingOrReloading
     */
    static setFirearmMagazineToNone(player, firearmContainerSlot, firearmId, isSwappingOrReloading) {

        FirearmUtil.setWorldAmmoUsingId(firearmId, 0);
        FirearmStateUtil.setMagazine(player, firearmContainerSlot, MagazineTypeIds.None, false);
        const firearmItemStack = firearmContainerSlot.getItem();
        if(firearmItemStack !== undefined) {
            Global.playerCurrentFirearmItemStack.set(player.id, firearmItemStack);
        }
        if(!isSwappingOrReloading) {
            player.setDynamicProperty(Global.PlayerDynamicProperties.animation.is_shooting, false);
            AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.is_shooting);
            FirearmUtil.setMagazineAnimationState(player, false, false);
        }

        //this.printFirearmDynamicProperties(firearmContainerSlot.getItem());
    }

    
    /**
     * 
     * @param {ItemStack|undefined} itemStack 
     * @returns {Magazine|undefined}
     */
    static getMagazineObjectFromItemStack(itemStack) {
        if(itemStack === undefined) { return; }
        return TypeUtil.getValueFromMap(Global.magazines, MagazineTypeIds, itemStack.typeId);
    }

    
    /**
     * 
     * @param {ItemStack|undefined} itemStack 
     * @returns {Magazine|undefined}
     */
    static getMagazineObjectFromItemStackEmpty(itemStack) {
        if(itemStack === undefined) { return; }
        const normalName = itemStack.typeId.split("_empty")[0];
        //console.log(`getMagazineObjectFromItemStackEmpty: ${normalName}`);
        //TypeUtil.logStack();
        return TypeUtil.getValueFromMap(Global.magazines, MagazineTypeIds, normalName);
    }

    /**
     * @param {ItemStack} itemStack 
     * @returns {boolean}
     */
    static isMagazineItemStackEmpty(itemStack) {
        if(itemStack.typeId.includes("_empty")) {
            return true;
        }
        return false;
    }

    /**
     * 
     * @param {ItemStack|undefined} itemStack 
     * @returns {Magazine|undefined}
     */
    static getMagazineObjectFromItemStackBoth(itemStack) {
        let magazineObject = FirearmUtil.getMagazineObjectFromItemStack(itemStack);
        if(magazineObject) { return magazineObject; }
        return FirearmUtil.getMagazineObjectFromItemStackEmpty(itemStack);
    }

    /**
     * 
     * @param {ItemStack|undefined} itemStack 
     * @returns {Firearm|undefined}
     */
    static getFirearmObjectFromItemStack(itemStack) {
        if(itemStack === undefined) { return; }
        return TypeUtil.getValueFromMap(Global.firearms, FirearmTypeIds, itemStack.typeId);
    }



    /**
     * 
     * @param {ItemStack} itemStack 
     * @param {Magazine} magazineObject
     * @returns {boolean}
     */
    static isFillableAmmoType(itemStack, magazineObject) {
        let ammoTypeIdEnforced = TypeUtil.getValueFromList(AmmoTypes, itemStack.typeId);
        if(ammoTypeIdEnforced === undefined) { return false; }

        const ammoObject = AmmoMap.get(ammoTypeIdEnforced);
        if(ammoObject === undefined) { console.error(`unrecognized ammo type in isFillableAmmoType(): ${ammoTypeIdEnforced}`); return false; }
        if(magazineObject.fillableByAmmoClasses.includes(ammoObject.type)) {
            return true;
        }
        return false;
    }

    /**
     * @param {Player} player 
     * @param {Firearm} firearm 
     */
    static tryIncreaseRecoil(player, firearm) {
        const addRecoil = firearm.recoilAttribute.amountPerShot;
        let oldRecoil = Number(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.recoil));
        if(oldRecoil === undefined || Number.isNaN(oldRecoil)) {
            oldRecoil = 0;
        }
        let newRecoil = oldRecoil + addRecoil;
        if(newRecoil < 0) {
            newRecoil = 0;
        }
        else if(newRecoil > 130) {
            newRecoil = 130;
        }
        player.setDynamicProperty(Global.PlayerDynamicProperties.animation.recoil, newRecoil);
        AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.recoil);
    }

    /**
     * @param {Player} player 
     */
    static tryDecreaseRecoil(player) {
        let oldRecoil = Number(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.recoil));
        if(oldRecoil === 0) { return; }
        if(oldRecoil === undefined || Number.isNaN(oldRecoil)) {
            oldRecoil = 0;
        }
        let decreaseAmount = 0.0002*Math.pow(oldRecoil, 2)+0.5;
        let newRecoil = oldRecoil - decreaseAmount;
        if(newRecoil < 0) {
            newRecoil = 0;
        }
        else if(newRecoil > 130) {
            newRecoil = 130;
        }
        //console.log(`decreaseAmount: ${decreaseAmount}, newRecoil: ${newRecoil}`);
        player.setDynamicProperty(Global.PlayerDynamicProperties.animation.recoil, newRecoil);
        AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.recoil);
    }

    /**
     * @param {Player} player 
     * @param {Firearm} firearm
     */
    static tryAddScreenshakeRecoil(player, firearm) {
        const recoil = Number(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.recoil));
        if(Number.isNaN(recoil)) { return; }

        let recoilMultiplier = 1.0;
        if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_aiming)) {
            recoilMultiplier = firearm.scopeAttribute.recoilMultiplier;
        }

        const mainMaxS     = firearm.recoilAttribute.mainCamerashakeAttribute.maxCamerashake;
        const mainMinS     = firearm.recoilAttribute.mainCamerashakeAttribute.minCamerashake;
        const mainMaxT     = firearm.recoilAttribute.mainCamerashakeAttribute.maxCamerashakeTime;
        const mainMinT     = firearm.recoilAttribute.mainCamerashakeAttribute.minCamerashakeTime;

        const residualMaxS = firearm.recoilAttribute.residualCamerashakeAttribute.maxCamerashake;
        const residualMinS = firearm.recoilAttribute.residualCamerashakeAttribute.minCamerashake;
        const residualMaxT = firearm.recoilAttribute.residualCamerashakeAttribute.maxCamerashakeTime;
        const residualMinT = firearm.recoilAttribute.residualCamerashakeAttribute.minCamerashakeTime;

        let mainCamerashakeAmount = mainMinS + (mainMaxS-mainMinS)*(recoil/100);
        if(mainCamerashakeAmount > mainMaxS) { mainCamerashakeAmount = mainMaxS; }
        mainCamerashakeAmount = mainCamerashakeAmount*recoilMultiplier;

        
        let residualCamerashakeAmount = residualMinS + (residualMaxS-residualMinS)*(recoil/100);
        if(residualCamerashakeAmount > residualMaxS) { residualCamerashakeAmount = residualMaxS; }
        residualCamerashakeAmount = residualCamerashakeAmount*recoilMultiplier;

        const mainCamerashakeTime     = NumberUtil.getRandomFloat(mainMinT, mainMaxT);
        const residualCamerashakeTime = NumberUtil.getRandomFloat(residualMinT, residualMaxT);
        for(const [amount, time] of [[mainCamerashakeAmount, mainCamerashakeTime], [residualCamerashakeAmount, residualCamerashakeTime]]) {
            //toFixed: commands can't read very small numbers such as 1e-7
            try { player.runCommand(`camerashake add @s ${amount.toFixed(4)} ${time.toFixed(4)} rotational`); } catch {}
        }
    }

    /**
     * 
     * @param {ItemStack | null | undefined} itemStack 
     */
    static printFirearmDynamicProperties(itemStack) {
        if(itemStack === null || itemStack === undefined) { console.error("itemStack is null, cannot print dynamic properties."); return; }
        let output = `Dynamic Properties for ${itemStack.typeId}:\n`;
        const propertyIds = itemStack.getDynamicPropertyIds();
        propertyIds.forEach(propertyId => {
            output += `key: [${propertyId}], value: [${String(itemStack.getDynamicProperty(propertyId))}]\n`;
        });
        console.log(output);
    }
    

    /**
     * 
     * @param {Player} player 
     */
    static tryRenewReloadAnimationMultipliers(player) {
        if(player.getDynamicProperty(Global.PlayerDynamicProperties.script.currentMultipliersSaved) === true) { return; }
        player.setDynamicProperty(Global.PlayerDynamicProperties.script.currentMultipliersSaved, true);
        if(!this.isHoldingFirearm(player)) {
            //this.#trySetReloadNormalAnimationMultiplierValue(player, 1.0);
            //this.#trySetReloadNoSwapAnimationMultiplierValue(player, 1.0);
            //this.#trySetReloadOpenCockAnimationMultiplierValue(player, 1.0);
            //this.#trySetReloadCockAnimationMultiplierValue(player, 1.0);
            //console.log("resetted");
            return;
        }

        const firearmItemStack = ItemUtil.getSelectedItemStack(player);
        const firearmObject = this.getFirearmObjectFromItemStack(firearmItemStack);
        if(firearmObject === undefined) {
            //this.#trySetReloadNormalAnimationMultiplierValue(player, 1.0);
            //this.#trySetReloadNoSwapAnimationMultiplierValue(player, 1.0);
            //this.#trySetReloadOpenCockAnimationMultiplierValue(player, 1.0);
            //this.#trySetReloadCockAnimationMultiplierValue(player, 1.0);
            //console.log("resetted");
            return;
        }
        if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.uses_gun_up_run) !== firearmObject.usesGunUpRun) {
            player.setDynamicProperty(Global.PlayerDynamicProperties.animation.uses_gun_up_run, firearmObject.usesGunUpRun);
            AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.uses_gun_up_run);
        }
        let normalMultiplier = 1;
        let noSwapMultiplier = 1;
        let openCockMultiplier = 1;
        let cockMultiplier = 1;
        firearmObject.animationAttributes.forEach(attributes => {
            if(!(attributes instanceof ScaledAnimation)) { return; }
            if(attributes.staticAnimation.type === AnimationTypes.ReloadSwap || attributes.staticAnimation.type === AnimationTypes.ReloadBoth) {
                normalMultiplier = attributes.staticAnimation.duration/attributes.scaleDurationToValue;
            }
            else if(attributes.staticAnimation.type === AnimationTypes.ReloadNoSwap) {
                noSwapMultiplier = attributes.staticAnimation.duration/attributes.scaleDurationToValue;
            }
            else if(attributes.staticAnimation.type === AnimationTypes.ReloadOpenCock) {
                openCockMultiplier = attributes.staticAnimation.duration/attributes.scaleDurationToValue;
            }
            else if(attributes.staticAnimation.type === AnimationTypes.ReloadCock) {
                cockMultiplier = attributes.staticAnimation.duration/attributes.scaleDurationToValue;
            }
        });
        if(firearmObject instanceof Gun) {
            this.#trySetReloadNormalAnimationMultiplierValue(player, normalMultiplier);
            this.#trySetReloadNoSwapAnimationMultiplierValue(player, noSwapMultiplier);
            this.#trySetReloadOpenCockAnimationMultiplierValue(player, openCockMultiplier);
            this.#trySetReloadCockAnimationMultiplierValue(player, cockMultiplier);
        }
        else if(firearmObject instanceof Explosive) {
            this.#trySetReloadNormalAnimationMultiplierValue(player, normalMultiplier);
            this.#trySetReloadNoSwapAnimationMultiplierValue(player, 1.0);
            this.#trySetReloadOpenCockAnimationMultiplierValue(player, 1.0);
            this.#trySetReloadCockAnimationMultiplierValue(player, 1.0);
        }
        else {
            console.error(`Could not find firearmObject of type ${typeof(firearmObject)} in renewReloadAnimationMultiplier()`);
        }
    }

    /**
     * @param {Player} player 
     * @param {Number} value 
     */
    static #trySetReloadNormalAnimationMultiplierValue(player, value) {
        if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.reload_normal_animation_multiplier) !== value) {
            player.setDynamicProperty(Global.PlayerDynamicProperties.animation.reload_normal_animation_multiplier, value);
            AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.reload_normal_animation_multiplier);
        }
    }
    /**
     * @param {Player} player 
     * @param {Number} value 
     */
    static #trySetReloadNoSwapAnimationMultiplierValue(player, value) {
        if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.reload_no_swap_animation_multiplier) !== value) {
            player.setDynamicProperty(Global.PlayerDynamicProperties.animation.reload_no_swap_animation_multiplier, value);
            AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.reload_no_swap_animation_multiplier);
        }
    }
    /**
     * @param {Player} player 
     * @param {Number} value 
     */
    static #trySetReloadOpenCockAnimationMultiplierValue(player, value) {
        if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.reload_open_cock_animation_multiplier) !== value) {
            player.setDynamicProperty(Global.PlayerDynamicProperties.animation.reload_open_cock_animation_multiplier, value);
            AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.reload_open_cock_animation_multiplier);
        }
    }
    /**
     * @param {Player} player 
     * @param {Number} value 
     */
    static #trySetReloadCockAnimationMultiplierValue(player, value) {
        if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.reload_cock_animation_multiplier) !== value) {
            player.setDynamicProperty(Global.PlayerDynamicProperties.animation.reload_cock_animation_multiplier, value);
            AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.reload_cock_animation_multiplier);
        }
    }


    /**
     * 
     * @param {Player} player 
     * @param {Firearm} firearm 
     * @param {ContainerSlot} firearmContainerSlot
     */
    static setPlayerFiringModeAndfiringRate(player, firearm, firearmContainerSlot) {
        if(firearm instanceof GunWithAbility && firearm.leftClickAbilityAttribute instanceof SwitchFiringModeAttribute) {
            if(firearmContainerSlot.getDynamicProperty(Global.ItemAbilityDynamicProperties.currentFiringMode) === undefined ||
            firearmContainerSlot.getDynamicProperty(Global.ItemAbilityDynamicProperties.currentFiringMode) === firearm.firingMode) {
                this.#setFiringModeAndfiringRateDynamicProperties(player, firearm.firingMode, firearm.firingRate);
            }
            else {
                this.#setFiringModeAndfiringRateDynamicProperties(player, firearm.leftClickAbilityAttribute.alternateFiringMode, firearm.leftClickAbilityAttribute.alternateFiringRate);
            }
        }
        else {
            this.#setFiringModeAndfiringRateDynamicProperties(player, firearm.firingMode, firearm.firingRate);
        }
        AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.firearm_firing_mode);
        AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.firearm_fire_rate);
    }

    /**
     * 
     * @param {Player} player 
     * @param {String} firingMode 
     * @param {Number} firingRate 
     */
    static #setFiringModeAndfiringRateDynamicProperties(player, firingMode, firingRate) {
        if(firingRate < 0) { 
            firingRate = 0;
            console.error("Fire rate cannot be negative.");
        }
        else if(firingRate > 1200) { 
            firingRate = 1200; 
            console.error("The fastest fire rate is 1200 RPM.");
        }
        player.setDynamicProperty(Global.PlayerDynamicProperties.animation.firearm_firing_mode, firingMode);
        player.setDynamicProperty(Global.PlayerDynamicProperties.animation.firearm_fire_rate, firingRate);
    }

    /**
     * @param {Firearm} firearmObject
     * @param {(typeof AnimationTypes[keyof typeof AnimationTypes])[]} animationType
     * @returns {NormalAnimation|undefined}
     */
    static tryGetAnimationAttribute(firearmObject, animationType) {
        for(const attribute of firearmObject.animationAttributes) {
            if(animationType.includes(attribute.staticAnimation.type)) {
                return attribute;
            }
        }
        return undefined;
    }

    //returns magazineItemStack
    /**
     * 
     * @param {Player} player 
     * @param {number} beforeAmmoCount 
     * @returns {ItemStack|undefined}
     */
    static tryGetBestDurabilityMagazineItemStackForReload(player, beforeAmmoCount) {
        const inv = player.getComponent(EntityComponentTypes.Inventory);
        if(!(inv instanceof EntityInventoryComponent)) { return; }
        const container = inv.container;
        if(container === undefined) { return; }
        const firearmObject = FirearmUtil.getFirearmObjectFromItemStack(ItemUtil.getSelectedContainerSlot(player)?.getItem());
        if(firearmObject === undefined) { return; }

        let mostAmmoIndex = -1;
        let mostAmmoCount = beforeAmmoCount;
        for(let i=0; i<inv.inventorySize; i++) {
            const itemStack = container.getItem(i);
            if(itemStack === undefined) { continue; }
            const magazine = FirearmUtil.getMagazineObjectFromItemStack(itemStack);
            //if magazine === null then it's not a magazine
            if(magazine === undefined) { continue; }
            if(firearmObject.magazineAttribute.magazineClass !== magazine.magazineClass) { continue; }

            const magazineAmmoCount = ItemUtil.tryGetDurability(itemStack);
            if(magazineAmmoCount === undefined) { continue; }
            if(magazineAmmoCount > mostAmmoCount) {
                mostAmmoIndex = i;
                mostAmmoCount = magazineAmmoCount;
            }
        } 
        if(mostAmmoIndex === -1) { return; }
        const magazineItemStack = container.getItem(mostAmmoIndex);
        if(magazineItemStack !== undefined) { magazineItemStack.amount = 1; } //full magazines can be in a stack, and a reload takes one
        return magazineItemStack;
    }

    /**
     * The rounds in all magazines of the inventory that fit the gun. The magazine in the offhand is the loaded one and doesn't count.
     * @param {Player} player
     * @param {Firearm} firearm
     * @returns {number}
     */
    static getSpareRounds(player, firearm) {
        const container = player.getComponent(EntityComponentTypes.Inventory)?.container;
        if(container === undefined) { return 0; }
        let rounds = 0;
        for(let i=0; i<container.size; i++) {
            const itemStack = container.getItem(i);
            const magazine = FirearmUtil.getMagazineObjectFromItemStack(itemStack);
            if(itemStack === undefined || magazine === undefined || magazine.magazineClass !== firearm.magazineAttribute.magazineClass) { continue; }
            rounds += itemStack.amount * (magazine.magazineType === MagazineTypes.DurabilityBased ? ItemUtil.tryGetDurability(itemStack) ?? 0 : 1);
        }
        return rounds;
    }

    /**
     * Warning: does not account for magazine dynamic properties
     * @param {Player} player 
     * @param {ItemStack|undefined} oldMagazineItemStack
     * @returns {{
     * magazineTypeId: typeof MagazineTypeIds[keyof typeof MagazineTypeIds],
     * amount: number }|undefined
     * }
     */
    static tryGetBestStackMagazineForReload(player, oldMagazineItemStack) {
        if(oldMagazineItemStack !== undefined) {
            const oldMagazineObject = FirearmUtil.getMagazineObjectFromItemStackBoth(oldMagazineItemStack);
            if(oldMagazineObject === undefined) { return; }
            const magazineTypeId = oldMagazineObject.getMagazineTypeIdEnum();
            if(magazineTypeId === undefined) { return; }
            return {
                magazineTypeId: magazineTypeId,
                amount: CraftingUtil.getItemCountInInventory(player, oldMagazineObject.itemTypeId)
            }
        }

        //else, find stack-based ammo with most amount in inv
        const inv = player.getComponent(EntityComponentTypes.Inventory);
        if(!(inv instanceof EntityInventoryComponent)) { return; }
        const container = inv.container;
        if(container === undefined) { return; }
        const firearmObject = FirearmUtil.getFirearmObjectFromItemStack(ItemUtil.getSelectedContainerSlot(player)?.getItem());
        if(firearmObject === undefined) { return; }

        /** @type {Map<typeof MagazineTypeIds[keyof typeof MagazineTypeIds], number>} */
        let bestMagazineTypeIdAndAmount = new Map();

        for(let i=0; i<inv.inventorySize; i++) {
            const itemStack = container.getItem(i);
            if(itemStack === undefined) { continue; }
            const magazineObject = FirearmUtil.getMagazineObjectFromItemStack(itemStack);
            if(magazineObject === undefined) { continue; }
            if(firearmObject.magazineAttribute.magazineClass !== magazineObject.magazineClass) { continue; }
            //if(!FirearmUtil.isUsableMagazine(firearmObject, itemStack)) { continue; }  //should use this after Dynamic props are added to magazines
            const magazineTypeId = magazineObject.itemTypeId;
            const oldAmount = bestMagazineTypeIdAndAmount.get(magazineTypeId);
            const newAmount = oldAmount === undefined ? itemStack.amount : oldAmount + itemStack.amount;
            bestMagazineTypeIdAndAmount.set(magazineTypeId, newAmount);
        }
        if(bestMagazineTypeIdAndAmount.size === 0) { return; }
        /**
         * @type {{
         * magazineTypeId: typeof MagazineTypeIds[keyof typeof MagazineTypeIds],
         * amount: number }|undefined
         * }
         */
        let bestMagazine = undefined;
        for(const [magazineTypeId, amount] of bestMagazineTypeIdAndAmount.entries()) {
            if(bestMagazine === undefined || bestMagazine.amount < amount) {
                bestMagazine = {
                    magazineTypeId: magazineTypeId,
                    amount: amount
                }
            }
        }
        return bestMagazine;
    }
    
}

export { FirearmUtil };



class DamageUtil {
    ///**
    // * @param {Player} attacker 
    // * @param {Entity} target 
    // * @param {number} damage 
    // */
    //static dealDamageNoMultiplier(attacker, target, damage) {
    //    const healthComponent = target.getComponent(EntityComponentTypes.Health);
    //    if(!(healthComponent instanceof EntityHealthComponent)) { return; }

    //    healthComponent.setCurrentValue(healthComponent.currentValue-damage);
    //    target.applyDamage(0.001, {cause: EntityDamageCause.override, damagingEntity: attacker});
    //}

    /**
     * @param {Player} attacker 
     * @param {Entity} target 
     * @param {number} damage 
     */
    static dealDamageWithMultiplier(attacker, target, damage) {
        const healthComponent = target.getComponent(EntityComponentTypes.Health);
        if(!(healthComponent instanceof EntityHealthComponent)) { return; }

        if(target instanceof Player) {
            if(target.getGameMode() !== GameMode.Survival && target.getGameMode() !== GameMode.Adventure) { return; }
            healthComponent.setCurrentValue(Math.max(0, healthComponent.currentValue-damage)); //the game refuses values below 0
        }
        else {
            healthComponent.setCurrentValue(Math.max(0, healthComponent.currentValue-damage*1.5/**mobs get dealt 1.5x dmg from all sources*/));
        }
        target.applyDamage(0.001, {cause: EntityDamageCause.override});
    }

    /**
     * @param {Entity} source 
     * @param {Entity} target 
     * @param {Gun} gun 
     * @param {Boolean} doNotMakeFly 
     */
    static dealKnockbackUsingGun(source, target, gun, doNotMakeFly) {
        const knockbackVectorUnscaled = Vector.subVectors(target.location, source.location);
        knockbackVectorUnscaled.y = 0;
        const distance = knockbackVectorUnscaled.length();
        const strength = distance > 0 ? gun.knockbackAmount.x/distance : 0; //0: both stand in the same place
        const force = {x: knockbackVectorUnscaled.x*strength, z: knockbackVectorUnscaled.z*strength};
        if(doNotMakeFly && !target.isOnGround) {
            target.applyKnockback(force, 0);
        }
        else {
            target.applyKnockback(force, gun.knockbackAmount.y);
        }
    }
}

export { DamageUtil };


class FirearmIdUtil {

    /**
     * 
     * @param {ItemStack} itemStack 
     * @returns {Number}
     */
    static getFirearmId(itemStack) {
        return Number(itemStack.getDynamicProperty(Global.FirearmDynamicProperties.id));
    }

    
    /**
     * 
     * @param {Number} id 
     * @param {ContainerSlot} firearmContainerSlot 
     * @param {Number} ammoCount 
     */
    static initializeFirearmIdAndAmmo(id, firearmContainerSlot, ammoCount) {
        this.#addIdAndAmmoToFirearmContainerSlot(firearmContainerSlot, id, ammoCount);
        this.#addIdAndAmmoToWorld(id, ammoCount);
        //this.addIdAndAmmoToGlobalList(id, ammoCount);
    }

    /**
     * 
     * @param {number} firearmId 
     * @returns {string}
     */
    static firearmIdToString(firearmId) {
        if(Number.isNaN(firearmId)) {
            console.error(`Firearm has an undefined id in firearmIdToString(). Returned empty string.`);
            return "";
        }
        return "firearmId:"+firearmId.toString();
    }

    /**
     * 
     * @param {string} firearmIdString 
     * @returns {number|undefined}
     */
    static firearmIdStringToNumber(firearmIdString) {
        if(!firearmIdString.startsWith("firearmId:")) { return undefined; }
        const firearmId = Number(firearmIdString.split(":")[1]);
        if(Number.isNaN(firearmId)) { return undefined; }
        return firearmId;
    }

    /**
     * 
     * @param {string} stringId 
     * @returns {boolean}
     */
    static isFirearmId(stringId) {
        if(!stringId.startsWith("firearmId:")) { return false; }
        const firearmId = Number(stringId.split(":")[1]);
        if(Number.isNaN(firearmId)) { return false; }
        return true;
    }

    /**
     * 
     * @param {string} firearmIdString 
     * @returns {boolean}
     */
    static isFirearmIdString(firearmIdString) {
        if(firearmIdString.startsWith("firearmId:")) { return true; }
        return false;
    }
    /**
     * 
     * @param {Number} id 
     * @param {Number} ammoCount 
     */
    /*
    static addIdAndAmmoToGlobalList(id, ammoCount) {
        const newMap = new Map();
        newMap.set(id, ammoCount);
        Global.worldFirearmIds.push(newMap);
    }
    */



    /**
     * 
     * @param {Number} id 
     * @param {Number} ammoCount 
     */
    static #addIdAndAmmoToWorld(id, ammoCount) {
        const idString = this.firearmIdToString(id);
        world.setDynamicProperty(idString, ammoCount);
    }


    /**
     * 
     * @param {ContainerSlot} containerSlot 
     * @param {Number} id 
     * @param {Number} ammoCount
     */
    static #addIdAndAmmoToFirearmContainerSlot(containerSlot, id, ammoCount) {
        containerSlot.setDynamicProperty(Global.FirearmDynamicProperties.id, id);
        containerSlot.setDynamicProperty(Global.FirearmDynamicProperties.ammoCount, ammoCount);
    }


    static printFirearmIds() {
        let output = "worldFirearmIds:\n";
        /*
        Global.worldFirearmIds.forEach(e => {
            output += MapUtil.getMapAsString(e);
        });
        */
        const worldProperties = world.getDynamicPropertyIds();
        worldProperties.forEach(property => {
            if(property.includes("firearmId:")) {
                output += `key: ${property}, value: ${world.getDynamicProperty(property)}\n`;
            }
        });
        console.log(output);
    }
}

export { FirearmIdUtil };


class FirearmNameUtil {

    /**
     * The name has the firing mode and the zoom. The stats and the magazine go into the lore, which only shows in the inventory and not above the hotbar.
     * @param {ContainerSlot} firearmContainerSlot 
     * @param {Firearm} firearm
     */
    static renewFirearmName(firearmContainerSlot, firearm) {
        const magazineTypeId = TypeUtil.getValueFromList(MagazineTypeIds, FirearmStateUtil.getMagazineTypeId(firearmContainerSlot));
        const isMagazineEmpty = FirearmStateUtil.isMagazineEmpty(firearmContainerSlot);
        if(magazineTypeId === undefined) { return; }
        firearmContainerSlot.nameTag = this.#getNameText(firearmContainerSlot, firearm);
        firearmContainerSlot.setLore([...firearm.statLore, this.#getMagazineText(magazineTypeId, isMagazineEmpty)]);
    }

    /**
     * Gives a gun its stats if it has none or old ones: new guns, and those from before an update. Not for the held gun,
     * because changing the held item can get in the way of the trigger.
     * @param {ContainerSlot} firearmContainerSlot
     * @param {ItemStack} itemStack the item in that slot
     * @param {Firearm} firearm
     */
    static tryRenewStats(firearmContainerSlot, itemStack, firearm) {
        const lore = itemStack.getLore();
        if(itemStack.nameTag !== undefined && firearm.statLore.every((line, i) => line === lore[i])) { return; }
        if(itemStack.getDynamicProperty(Global.FirearmDynamicProperties.magazineTypeId) !== undefined) { FirearmNameUtil.renewFirearmName(firearmContainerSlot, firearm); }
        else { //never held yet, so it has no magazine
            firearmContainerSlot.nameTag = this.#getNameText(firearmContainerSlot, firearm);
            firearmContainerSlot.setLore(firearm.statLore);
        }
    }

    /**
     * One line, because it shows above the hotbar. The item's own name has the stats in it too, for the creative inventory.
     * @param {ContainerSlot} firearmContainerSlot
     * @param {Firearm} firearm
     * @returns {string}
     */
    static #getNameText(firearmContainerSlot, firearm) {
        return `§r§f${firearm.normalName} §7${this.#getModeText(firearmContainerSlot, firearm)}`;
    }

    /**
     * @param {ContainerSlot} firearmContainerSlot
     * @param {Firearm} firearm
     * @returns {string}
     */
    static #getModeText(firearmContainerSlot, firearm) {
        const modeName = (/** @type {string} */ mode) => mode.charAt(0).toUpperCase() + mode.slice(1);
        const ability = firearm instanceof GunWithAbility ? firearm.leftClickAbilityAttribute : undefined;
        if(ability instanceof SwitchFiringModeAttribute) {
            return modeName(String(firearmContainerSlot.getDynamicProperty(Global.ItemAbilityDynamicProperties.currentFiringMode) ?? firearm.firingMode));
        }
        if(ability instanceof SwitchScopeZoomAttribute) {
            const isAlternate = firearmContainerSlot.getDynamicProperty(Global.ItemAbilityDynamicProperties.currentScopeZoom) === 2;
            const scope = isAlternate ? ability.alternateScopeAttribute : firearm.scopeAttribute;
            return `${modeName(firearm.firingMode)}, zoom ${scope.slowness}`;
        }
        return modeName(firearm.firingMode);
    }

    /**
     * The magazine in the gun, for the last line of the lore. The icon is from packs/RP/font/glyph_E2.png.
     * @param {typeof MagazineTypeIds[keyof typeof MagazineTypeIds]} magazineTypeId
     * @param {boolean} isMagazineEmpty
     * @returns {string}
     */
    static #getMagazineText(magazineTypeId, isMagazineEmpty) {
        const magazine = Global.magazines.get(magazineTypeId);
        if(magazine === undefined) { return "§r§7\ue205 §cNo magazine"; }
        const name = magazine.magazineType === MagazineTypes.DurabilityBased ? `${magazine.maxAmmo}-round magazine` : "Shotgun shells";
        return `§r§7\ue205 ${isMagazineEmpty ? "§cEmpty§7 " : ""}${name}`;
    }

    /**
     * 
     * @param {ItemStack} magazineItemStack 
     * @param {Number} ammoCount 
     */
    static renewMagazineName(magazineItemStack, ammoCount) {
        if(magazineItemStack === undefined) { return; }
        const magazineObject = FirearmUtil.getMagazineObjectFromItemStackBoth(magazineItemStack);
        if(magazineObject === undefined) { return; }
        const name = magazineObject.name.split("\n")[0];
        if(name === undefined) { return; }
        const numbers = name.match(/\d+/g);
        if(numbers === null) { return; }
        const maxAmmoCount = numbers[numbers.length-1];

        let colorModifiedAmmoCount = String(ammoCount);
        if(ammoCount <= magazineObject.maxAmmo/5) { colorModifiedAmmoCount = "§c"+colorModifiedAmmoCount+"§a"}
        else if(ammoCount <= magazineObject.maxAmmo/3) { colorModifiedAmmoCount = "§6"+colorModifiedAmmoCount+"§a"}
        else if(ammoCount <= magazineObject.maxAmmo/2) { colorModifiedAmmoCount = "§e"+colorModifiedAmmoCount+"§a"}
        const ammoCountIndex = name.substring(0, name.lastIndexOf(maxAmmoCount)).lastIndexOf(maxAmmoCount);
        const endWithOrWithoutS = ammoCount === 1 ? name.substring(ammoCountIndex+maxAmmoCount.length, name.lastIndexOf("s"))+name.substring(name.lastIndexOf("s")+1) : name.substring(ammoCountIndex+maxAmmoCount.length);
        magazineItemStack.nameTag = "§r§f"+name.substring(0, ammoCountIndex)+colorModifiedAmmoCount+endWithOrWithoutS;
        magazineItemStack.nameTag += "\n§7[Interact to load ammo in]";
    }
}

export { FirearmNameUtil };


class SoundsUtil {
    /** Number of pooled 3D spray sounds per gun (`firearm.<gun>_spray_0` .. `_spray_19`). */
    static SPRAY_POOL_SIZE = 20;
    /** @type {Map<string, {gunKey: string, fpSoundId: string, tpSoundId: string, singleShotSoundId: string, slot: number, soundRange: number, startTick: number, periodMs: number, shots: number, listenerIds: Set<string>}>} */
    static #activeSprays = new Map();
    /** @type {Map<string, {gunKey: string, fpSoundId: string, singleShotSoundId: string, soundRange: number, startTick: number, listenerIds: Set<string>}>} tracks Shot #1 of an auto burst so single taps never start/cut a spray */
    static #pendingSprays = new Map();
    /** @type {Map<string, Set<number>>} */
    static #usedSlots = new Map();
    /** @type {Map<string, number>} */
    static #nextFallbackSlot = new Map();
    /**
     * Set by Shoot.js: plays a spray that was stopped on the tick it started as one single shot through the RP (animation, sound, flash, casing).
     * The client never saw `is_shooting`, so without this the shot has a sound but no animation. Returns false when it can't (the gun is gone), then the plain shot sound plays.
     * @type {((player: Player, soundId: string, soundRange: number) => boolean) | undefined}
     */
    static onSprayCancelled = undefined;

    /**
     *
     * @param {Player} fromPlayer
     * @param {string} soundId
     * @param {import('@minecraft/server').Vector3} location 
     * @param {Number} maxDistance
     * @param {Number} maxVolume 
     * @param {Number} minPitch 
     * @param {Number} maxPitch 
     */
    static playSound(fromPlayer, soundId, location, maxDistance, maxVolume, minPitch, maxPitch) {
        const players = fromPlayer.dimension.getPlayers({location: location, maxDistance: maxDistance});
        players.forEach(player => {
            const distanceVector = Vector.subVectors(location, player.getHeadLocation());
            const distance = distanceVector.length();
            const volume = maxVolume*((maxDistance-distance)/maxDistance);
            const playerDirection = new Vector3(player.getViewDirection().x, player.getViewDirection().y, player.getViewDirection().z);
            let playLocation;
            if(fromPlayer.id === player.id) {
                //the sound will always play like this for the player that the sound originated from
                playLocation = Vector.addVectors(player.getHeadLocation(), playerDirection.multiplyScalar(15));
            }
            else {
                //technically it can go up to 16 but not including 16

                //otherwise, the sound will be played directionally
                if(distance <= 15) {
                    playLocation = fromPlayer.getHeadLocation();
                }
                else {
                    //scale the vector down to length = 15 & location = player's position + vector
                    playLocation = distanceVector.divideScalar(distance).multiplyScalar(15).add(player.getHeadLocation());
                }
            }
            player.playSound(soundId, {location: playLocation, volume: volume, pitch: NumberUtil.getRandomFloat(minPitch, maxPitch)});
        });
    }

    /**
     * Plays a sound only for players beyond minDistance (and within maxDistance) of the location, skipping fromPlayer.
     * @param {Player} fromPlayer
     * @param {string} soundId
     * @param {import('@minecraft/server').Vector3} location
     * @param {Number} minDistance
     * @param {Number} maxDistance
     * @param {Number} maxVolume
     * @param {Number} minPitch
     * @param {Number} maxPitch
     */
    static playDistantSound(fromPlayer, soundId, location, minDistance, maxDistance, maxVolume, minPitch, maxPitch) {
        if(maxDistance <= minDistance) { return; }
        const players = fromPlayer.dimension.getPlayers({location: location, minDistance: minDistance, maxDistance: maxDistance});
        players.forEach(player => {
            if(player.id === fromPlayer.id) { return; }
            const distanceVector = Vector.subVectors(location, player.getHeadLocation());
            const distance = distanceVector.length();
            if(distance <= minDistance || distance >= maxDistance) { return; }
            const volume = maxVolume*((maxDistance-distance)/maxDistance);
            const playLocation = distanceVector.divideScalar(distance).multiplyScalar(15).add(player.getHeadLocation());
            player.playSound(soundId, {location: playLocation, volume: volume, pitch: NumberUtil.getRandomFloat(minPitch, maxPitch)});
        });
    }

    /**
     * @param {Player} player
     * @returns {boolean}
     */
    static isAutoSpraying(player) {
        return SoundsUtil.#activeSprays.has(player.id);
    }

    /**
     * @param {Player} player
     * @returns {boolean}
     */
    static hasPendingAutoSpray(player) {
        return SoundsUtil.#pendingSprays.has(player.id);
    }

    /**
     * Plays Shot #1 of an auto trigger pull as an uncut single-shot sound (never cut by stopsound).
     * If the trigger stays held until Shot #2, startAutoSpray() begins the sample-accurate spray from Shot #2 onward.
     * @param {Player} fromPlayer
     * @param {string} gunKey
     * @param {string} singleShotSoundId
     * @param {Number} soundRange
     */
    static playAutoFirstShot(fromPlayer, gunKey, singleShotSoundId, soundRange) {
        const fpSoundId = `firearm.${gunKey}_shoot_fp`;
        try { fromPlayer.playSound(fpSoundId, { volume: 1 }); } catch {}

        const location = fromPlayer.getHeadLocation();
        /** @type {Set<string>} */
        const listenerIds = new Set();
        const players = fromPlayer.dimension.getPlayers({ location, maxDistance: soundRange });
        for(const player of players) {
            if(player.id === fromPlayer.id) { continue; }
            const distanceVector = Vector.subVectors(location, player.getHeadLocation());
            const distance = distanceVector.length();
            if(distance >= soundRange) { continue; }
            const volume = (soundRange - distance) / soundRange;
            const playLocation = distance <= 15 ? location : distanceVector.divideScalar(distance).multiplyScalar(15).add(player.getHeadLocation());
            try { player.playSound(singleShotSoundId, { location: playLocation, volume }); } catch {}
            listenerIds.add(player.id);
        }

        SoundsUtil.#pendingSprays.set(fromPlayer.id, { gunKey, fpSoundId, singleShotSoundId, soundRange, startTick: system.currentTick, listenerIds });
    }

    /**
     * Plays every spray and end sound file once, quietly, for this player's client so FMOD decodes and caches each .ogg.
     * Volume must stay above FMOD's vol0virtualvol (~0.001) or the voice is virtualized without decoding the file; 0.002 (-54 dB)
     * forces a real decode while staying inaudible, and 4 ticks (200 ms) gives the async decoder time to finish before stopsound.
     * @param {Player} player
     * @param {string[]} [soundIds] - subset to warm up (defaults to all SprayWarmUpSoundIds)
     */
    static warmUpSprays(player, soundIds = SprayWarmUpSoundIds) {
        if(!soundIds || soundIds.length === 0) { return; }
        const PER_TICK = 2;
        let next = 0;
        const runId = system.runInterval(() => {
            if(!player.isValid) { system.clearRun(runId); return; }
            const batch = soundIds.slice(next, next + PER_TICK);
            next += PER_TICK;
            for(const soundId of batch) {
                try { player.playSound(soundId, { volume: 0.002 }); } catch {}
            }
            system.runTimeout(() => {
                if(!player.isValid) { return; }
                for(const soundId of batch) {
                    try { player.runCommand(`stopsound @s ${soundId}`); } catch {}
                }
            }, 4);
            if(next >= soundIds.length) { system.clearRun(runId); }
        }, 1);
    }

    /**
     * Re-warms just one auto gun's spray and end sounds when equipped (masked by the draw sound),
     * in case FMOD evicted them from cache since join.
     * @param {Player} player
     * @param {string} gunKey
     */
    static warmUpGunSpray(player, gunKey) {
        const prefix = `firearm.${gunKey}_`;
        const ids = SprayWarmUpSoundIds.filter(id => id.startsWith(prefix));
        if(ids.length > 0) { SoundsUtil.warmUpSprays(player, ids); }
    }

    /**
     * Counts a shot fired during a running spray, so the end sound knows which shot of the spray was the last one.
     * @param {Player} player
     */
    static countAutoSprayShot(player) {
        const state = SoundsUtil.#activeSprays.get(player.id);
        if(state) { state.shots++; }
    }

    /**
     * Starts the looping spray sound of an automatic gun, for the shot fired right now. The shooter hears a non-3D channel (no panning when turning mid-spray),
     * other players hear one of SPRAY_POOL_SIZE pooled 3D copies, so each spray can be stopped on its own.
     * @param {Player} fromPlayer
     * @param {string} gunKey - item id without namespace, like "ak47"
     * @param {Number} soundRange
     * @param {Number} periodMs - time between shots, 60000 / rpm
     */
    static startAutoSpray(fromPlayer, gunKey, soundRange, periodMs) {
        SoundsUtil.#pendingSprays.delete(fromPlayer.id);
        const existing = SoundsUtil.#activeSprays.get(fromPlayer.id);
        if(existing !== undefined) {
            if(existing.gunKey === gunKey) { return; }
            SoundsUtil.stopAutoSpray(fromPlayer, false);
        }

        let used = SoundsUtil.#usedSlots.get(gunKey);
        if(used === undefined) {
            used = new Set();
            SoundsUtil.#usedSlots.set(gunKey, used);
        }
        let s = -1;
        for(let i=0; i<SoundsUtil.SPRAY_POOL_SIZE; i++) {
            if(!used.has(i)) { s = i; break; }
        }
        if(s === -1) {
            //all slots busy, share one round-robin
            s = (SoundsUtil.#nextFallbackSlot.get(gunKey) ?? 0) % SoundsUtil.SPRAY_POOL_SIZE;
            SoundsUtil.#nextFallbackSlot.set(gunKey, (s + 1) % SoundsUtil.SPRAY_POOL_SIZE);
        }
        used.add(s);

        const fpSoundId = `firearm.${gunKey}_spray_fp`;
        const tpSoundId = `firearm.${gunKey}_spray_${s}`;
        const singleShotSoundId = `firearm.${gunKey}_shoot`;

        fromPlayer.playSound(fpSoundId, { volume: 1, pitch: 1 });

        const location = fromPlayer.getHeadLocation();
        /** @type {Set<string>} */
        const listenerIds = new Set();
        const players = fromPlayer.dimension.getPlayers({ location, maxDistance: soundRange });
        for(const player of players) {
            if(player.id === fromPlayer.id) { continue; }
            const distanceVector = Vector.subVectors(location, player.getHeadLocation());
            const distance = distanceVector.length();
            if(distance >= soundRange) { continue; }
            const volume = (soundRange - distance) / soundRange;
            const playLocation = distance <= 15 ? location : distanceVector.divideScalar(distance).multiplyScalar(15).add(player.getHeadLocation());
            player.playSound(tpSoundId, { location: playLocation, volume, pitch: 1 });
            listenerIds.add(player.id);
        }

        SoundsUtil.#activeSprays.set(fromPlayer.id, {
            gunKey, fpSoundId, tpSoundId, singleShotSoundId, slot: s, soundRange,
            startTick: system.currentTick, periodMs, shots: 1, listenerIds
        });
    }

    /**
     * @param {Player|undefined} fromPlayer
     * @param {boolean} playTail - play the end sound (what is left of the latest shot and its reverb) after stopping the loop
     */
    static stopAutoSpray(fromPlayer, playTail = true) {
        if(!fromPlayer) { return; }
        SoundsUtil.stopAutoSprayById(fromPlayer.id, fromPlayer, playTail);
    }

    /**
     * Stops a spray by player id, also when the shooter is gone (left the game).
     * @param {string} playerId
     * @param {Player} [fromPlayer]
     * @param {boolean} playTail
     */
    static stopAutoSprayById(playerId, fromPlayer = undefined, playTail = false) {
        const pending = SoundsUtil.#pendingSprays.get(playerId);
        if(pending) {
            SoundsUtil.#pendingSprays.delete(playerId);
            //Same-tick tap: client never saw is_shooting, so cancel the script sound and let the RP play the single-shot clip (animation + sound) via shot_seq.
            //If released on a later tick (1-2 ticks), do NOT stopsound — let the uncut single-shot sound ring out naturally!
            if(system.currentTick === pending.startTick && playTail && fromPlayer?.isValid && SoundsUtil.onSprayCancelled?.(fromPlayer, pending.singleShotSoundId, pending.soundRange)) {
                try { fromPlayer.runCommand(`stopsound @s ${pending.fpSoundId}`); } catch {}
                for(const listenerId of pending.listenerIds) {
                    const listener = world.getEntity(listenerId);
                    if(!listener || !(listener instanceof Player) || !listener.isValid) { continue; }
                    try { listener.runCommand(`stopsound @s ${pending.singleShotSoundId}`); } catch {}
                }
            }
        }
        const state = SoundsUtil.#activeSprays.get(playerId);
        if(!state) { return; }
        SoundsUtil.#activeSprays.delete(playerId);

        //the slot can be shared when the pool overflowed, only free it when nobody else uses it
        let slotStillUsed = false;
        for(const other of SoundsUtil.#activeSprays.values()) {
            if(other.gunKey === state.gunKey && other.slot === state.slot) { slotStillUsed = true; break; }
        }
        if(!slotStillUsed) { SoundsUtil.#usedSlots.get(state.gunKey)?.delete(state.slot); }

        //Carry on the spray from where it was cut. It is cut on a tick, so the cut lands a whole number of ticks (not Date.now(), which jitters) after the spray started,
        //and the spray plays shot k exactly k periods in: the age of its latest shot is one of the few ages that have an end sound.
        //On a tick that lands right on a shot, the fired shots tell whether that shot's bullet went off before the cut (end sound with its crack) or not.
        //Same tick as the start -> stopsound cancels the spray before it plays, so play the uncut single shot (no pitch override: keeps the base pitch and variants from sound_definitions)
        let fpEndId = state.singleShotSoundId;
        let tpEndId = state.singleShotSoundId;
        let endOptions = { volume: 1 };
        const cancelled = system.currentTick === state.startTick && state.shots === 1;
        if(cancelled && playTail && fromPlayer?.isValid && SoundsUtil.onSprayCancelled?.(fromPlayer, state.singleShotSoundId, state.soundRange)) {
            playTail = false; //the RP plays the whole shot, sound included, for everybody
        }
        else if(!cancelled) {
            const k = SoundsUtil.sprayEndIndex(state.gunKey, (system.currentTick - state.startTick) * 50, state.shots, state.periodMs);
            fpEndId = `firearm.${state.gunKey}_end_${k}_fp`;
            tpEndId = `firearm.${state.gunKey}_end_${k}`;
            endOptions = { volume: 1, pitch: 1 };
        }

        const shooterValid = fromPlayer?.isValid ?? false;
        const origin = shooterValid ? fromPlayer.getHeadLocation() : undefined;
        if(shooterValid) {
            //Start the end tail before stopping the spray so Bedrock doesn't leave a silent gap between stopsound and playSound
            if(playTail) {
                try { fromPlayer.playSound(fpEndId, endOptions); } catch {}
            }
            try { fromPlayer.runCommand(`stopsound @s ${state.fpSoundId}`); } catch {}
        }

        for(const listenerId of state.listenerIds) {
            const listener = world.getEntity(listenerId);
            if(!listener || !(listener instanceof Player) || !listener.isValid) { continue; }
            if(playTail && origin !== undefined) {
                const distanceVector = Vector.subVectors(origin, listener.getHeadLocation());
                const distance = distanceVector.length();
                if(distance < state.soundRange) {
                    const volume = (state.soundRange - distance) / state.soundRange;
                    const playLocation = distance <= 15 ? origin : distanceVector.divideScalar(distance).multiplyScalar(15).add(listener.getHeadLocation());
                    try { listener.playSound(tpEndId, { ...endOptions, location: playLocation, volume }); } catch {}
                }
            }
            try { listener.runCommand(`stopsound @s ${state.tpSoundId}`); } catch {}
        }
    }

    /**
     * Which end sound `firearm.<gun>_end_<k>` carries on a spray cut `elapsedMs` after it started, with `shots` shots fired: the one whose age is nearest
     * to the age of the spray's latest shot at the cut.
     * @param {string} gunKey
     * @param {number} elapsedMs
     * @param {number} shots
     * @param {number} periodMs
     * @returns {number}
     */
    static sprayEndIndex(gunKey, elapsedMs, shots, periodMs) {
        const ages = SprayEndAgesMs[gunKey];
        if(ages === undefined || ages.length === 0 || !(periodMs > 0)) { return 0; }
        //The end sound carries on what was heard: the spray's own shots, every period from its start
        let ageMs = ((elapsedMs % periodMs) + periodMs) % periodMs;
        if(ageMs < 0.5 || ageMs > periodMs - 0.5) {
            //Cut right on a shot of the spray: it was heard only if its bullet was fired before the cut (age 0, with the crack), else the previous shot is a period old
            ageMs = shots - 1 >= Math.round(elapsedMs / periodMs) ? 0 : periodMs;
        }
        let best = 0;
        for(let k=1; k<ages.length; k++) {
            if(Math.abs(ages[k] - ageMs) < Math.abs(ages[best] - ageMs)) { best = k; }
        }
        return best;
    }

    /**
     *
     * @param {SoundTimeoutIdObject[]} SoundTimeoutIdObjects
     * @param {typeof AnimationTypes[keyof typeof AnimationTypes][]} [animationTypes] 
     */
    static stopSounds(SoundTimeoutIdObjects, animationTypes) {
        SoundTimeoutIdObjects.forEach(obj => {
            if(animationTypes === undefined) {
                system.clearRun(obj.timeoutId);
            }
            else {
                animationTypes.forEach(type => {
                    if(type === obj.animationType) {
                        system.clearRun(obj.timeoutId);
                    }
                });
            }
        });
    }

    /**
     * 
     * @param {Player} player 
     */
    static playErrorSound(player) {
        player.playSound("note.bass");
    }
}

export { SoundsUtil };


class AnimationUtil {
    
    /**
     * 
     * @param {Player} player 
     * @param {Firearm} firearm 
     * @param {typeof AnimationTypes[keyof typeof AnimationTypes]} animationType
     */
    static playAnimation(player, firearm, animationType) {
        let playedAnimation = false;
        firearm.animationAttributes.forEach(attributes => {
            if(attributes.staticAnimation.type === animationType) {
                if(attributes.staticAnimation.animationId === undefined) { return; }
                player.playAnimation(attributes.staticAnimation.animationId);
                playedAnimation = true;
            }
        })
        if(!playedAnimation) {
            console.warn(`animation ${animationType} was not found on firearm ${firearm.itemTypeId}`);
        }
    }

    /**
     * 
     * @param {Player} player 
     * @param {Firearm} firearm 
     * @param {typeof AnimationTypes[keyof typeof AnimationTypes]} animationType
     * @param {Number} timeMultiplier
     * @param {Number} startDelay
     * @param {Number[]} [soundTicks] - when the sounds are played, for an animation with other moments than the normal one
     * @returns {SoundTimeoutIdObject[] | undefined} - returns an array of sound timeoutIds
     */
    static playAnimationWithSound(player, firearm, animationType, timeMultiplier = 1, startDelay = 0, soundTicks) {
        /**@type {SoundTimeoutIdObject[]} */
        let timeoutObjects = [];
        for(let attributes of firearm.animationAttributes) {
            if(attributes.staticAnimation.type !== animationType) { continue; }

            if(startDelay <= 0 && attributes.staticAnimation.animationId != undefined) { player.playAnimation(attributes.staticAnimation.animationId); }
            else {
                const delayId = system.runTimeout(() => {
                    if(!player.isValid) { return; } // player left before the delay ran
                    if(attributes.staticAnimation.animationId != undefined) {
                        player.playAnimation(attributes.staticAnimation.animationId);
                    }
                }, startDelay);
                timeoutObjects.push(new SoundTimeoutIdObject({
                    timeoutId: delayId,
                    animationType: attributes.staticAnimation.type
                }));
            }

            attributes.staticAnimation.animationSounds.forEach((sound, i) => {
                const timeoutTime = Math.floor((soundTicks?.[i] ?? sound.timeout)/timeMultiplier);
                const timeoutId = system.runTimeout(() => {
                    if(!player.isValid) { return; } // player left before the sound was due
                    SoundsUtil.playSound(player, sound.soundId, player.getHeadLocation(), sound.soundRange, 1, 0.9, 1.1);
                }, timeoutTime+startDelay);
                timeoutObjects.push(new SoundTimeoutIdObject({
                    timeoutId: timeoutId,
                    animationType: attributes.staticAnimation.type
                }));
            });
            return timeoutObjects;
        }
        return undefined;
    }

    /**
     * 
     * @param {Player} player 
     * @param {Firearm} firearm 
     * @param {typeof AnimationTypes[keyof typeof AnimationTypes]} animationType
     */
    static stopAllAnimationSounds(player, firearm, animationType) {
        for(let attributes of firearm.animationAttributes) {
            if(attributes.staticAnimation.type !== animationType) { continue; }
            attributes.staticAnimation.animationSounds.forEach(sound => {
                try { player.runCommand(`stopsound @s ${sound.soundId}`); } catch {}
            });
            return;
        }
    }
}
export { AnimationUtil };



class CraftingUtil {

    /**
     * 
     * @param {Player} player 
     * @param {string} itemTypeId 
     * @returns {number}
     */
    static getItemCountInInventory(player, itemTypeId) {
        const inv = player.getComponent(EntityComponentTypes.Inventory);
        if(inv === undefined) { return 0; }
        if(!(inv instanceof EntityInventoryComponent)) { return 0; }
        const container = inv.container;
        if(container === undefined) { return 0; }
        let output = 0;
        for(let i=0; i<container.size; i++) {
            if(container.getSlot(i).getItem() && container.getSlot(i).typeId === itemTypeId) {
                output += container.getSlot(i).amount;
            }
        }
        return output;
    }

    /**
     * Returns false if unsuccessful.
     * @param {Player} player 
     * @param {Crafting|undefined} craftingObject 
     * @returns {boolean}
     */
    static craftItem(player, craftingObject) {
        if(craftingObject === undefined) { return false; }
        for(const craftingItem of craftingObject.craftingItems) {
            if(CraftingUtil.getItemCountInInventory(player, craftingItem.itemTypeId) >= craftingItem.amount) {
                player.runCommand(`clear @s ${craftingItem.itemTypeId} 0 ${craftingItem.amount}`);
            }
            else {
                return false;
            }
        }

        const inv = player.getComponent(EntityComponentTypes.Inventory);
        if(inv === undefined) { return false; }
        if(!(inv instanceof EntityInventoryComponent)) { return false; }
        const container = inv.container;
        if(container === undefined) { return false; }
        container.addItem(new ItemStack(craftingObject.itemTypeId, craftingObject.amount));
        return true;
    }
}

export { CraftingUtil };
