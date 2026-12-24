import { world, system, Player, ItemStack, EffectTypes } from '@minecraft/server';
import { Global } from '../Global.js';
import { MapUtil, LoopUtil, ItemUtil, FirearmUtil, FirearmStateUtil, SoundsUtil } from "../Utilities.js";
import { AnimationLink } from '../AnimationLink.js';
import { shoot } from '../Shoot.js';
import { FiringModes } from '../1Enums/FirearmEnums.js';

//import { shoot } from "../Shoot.js";
//import { FiringModes, GunWithAbility } from '../Definitions/FirearmDefinition.js';
//import { SwitchFiringModeAttributes } from '../Definitions/LeftClickAbilityDefinition.js';

/** Seconds per main loop tick (tickAutoFire runs once per tick) */
const tickSec = 0.05;

/**
 * Automatic fire state per player.id. `accumSec` carries the fractional part of the period between ticks,
 * `nextAllowedMs` keeps rapid re-taps from firing faster than the gun's RPM, `startTick` is the tick shot #1 fired on.
 * Bullet k of a burst fires on the first tick at least k periods after shot #1, the tick the spray sound plays shot k on or right after
 * (SoundsUtil counts on that to pick the end sound).
 * @type {Map<string, { firing: boolean, firearmTypeId: string, periodSec: number, accumSec: number, nextAllowedMs: number, startTick: number }>}
 */
const playerAutoFire = new Map();

/**
 * Tracks players currently holding right-click on a firearm (`itemStartUse` received, `itemStopUse` not yet received).
 * Lets shooting start automatically once equip or reload finishes if the trigger is still held.
 * `semiConsumed` becomes true after this hold has fired its single semi-auto shot.
 * @type {Map<string, { firearmTypeId: string, slot: number, semiConsumed: boolean }>}
 */
const playerTriggerHold = new Map();

//Adds new players to the shootingID dictionary
world.afterEvents.playerSpawn.subscribe((eventData) => {
    const player = eventData.player;
    if(eventData.initialSpawn) {
        Global.playerShootingLoopIds.set(player.id, []);
        //once the client has settled in: load the spray and end sounds now, not on their first (late) play
        system.runTimeout(() => { if(player.isValid()) { SoundsUtil.warmUpSprays(player); } }, 60);
        //MapUtil.printMap(Global.playerShootingLoopIds);
    }
});

//Deletes dictionary values for players who leave
world.beforeEvents.playerLeave.subscribe((eventData) => {
    const player = eventData.player;
    system.run(() => {
        Global.playerShootingLoopIds.delete(player.id);
        playerAutoFire.delete(player.id);
        playerTriggerHold.delete(player.id);
        //MapUtil.printMap(Global.playerShootingLoopIds);
    });
});


/**
 * True while the player cannot fire yet because they are reloading, equipping, or mid-slot-switch.
 * @param {Player} player
 * @returns {boolean}
 */
function isPlayerBusy(player) {
    return Boolean(
        player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading) ||
        player.getDynamicProperty(Global.PlayerDynamicProperties.script.isEquipping) ||
        FirearmUtil.isSwitchingFirearm(player) ||
        !player.getDynamicProperty(Global.PlayerDynamicProperties.script.loadedOffhandMagazine)
    );
}

/**
 * Starts automatic (or non-semi) firing and fires shot #1 immediately when RPM allows.
 * @param {Player} player
 * @param {ItemStack} itemStack
 * @param {import('../2Definitions/FirearmDefinition.js').Firearm} firearmObject
 * @param {string} firingMode
 * @returns {boolean}
 */
function startAutoFire(player, itemStack, firearmObject, firingMode) {
    if(firingMode !== FiringModes.Auto) {
        setIsShooting(player, true);
        return true;
    }

    //Automatic fire: shot #1 fires right here, so a quick click and release always fires a real bullet. tickAutoFire fires the rest
    const fireRate = Number(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.firearm_fire_rate)) || firearmObject.firingRate || 0;
    if(fireRate <= 0) {
        setIsShooting(player, true);
        shoot(player, firearmObject);
        return true;
    }
    const periodSec = 60 / fireRate;
    const now = Date.now();

    const prev = playerAutoFire.get(player.id);
    if(prev && prev.firearmTypeId === itemStack.typeId && now < prev.nextAllowedMs) {
        //Re-tapped faster than the gun's RPM: don't fire early and don't set `is_shooting` yet (no shoot animation without a bullet).
        //If the player keeps holding, tickAutoFire fires as soon as the cooldown runs out
        prev.firing    = true;
        prev.periodSec = periodSec;
        prev.accumSec  = Math.max(0, periodSec - (prev.nextAllowedMs - now) / 1000);
        return true;
    }

    setIsShooting(player, true);
    const state = { firing: true, firearmTypeId: itemStack.typeId, periodSec, accumSec: 0, nextAllowedMs: now + periodSec * 1000, startTick: system.currentTick };
    playerAutoFire.set(player.id, state);
    shoot(player, firearmObject);
    if((FirearmUtil.getAmmoCountFromOffhand(player)??0) <= 0) { state.firing = false; }
    return true;
}

/**
 * @param {Player} player 
 * @param {ItemStack} itemStack 
 */
function shootDetection(player, itemStack) {
    if(!FirearmUtil.isHoldingFirearm(player)) { return false; }
    const firearmObject = FirearmUtil.getFirearmObjectFromItemStack(itemStack);
    if(firearmObject === undefined) { return false; }

    FirearmStateUtil.setTriggerHeld(player, true); //before the first shot, it may be the last bullet
    const hold = { firearmTypeId: itemStack.typeId, slot: player.selectedSlotIndex, semiConsumed: false };
    playerTriggerHold.set(player.id, hold);

    //Hold right-click during swap or reload: keep the hold buffered so tickAutoFire fires as soon as ready
    if(isPlayerBusy(player)) { return true; }
    if(!FirearmUtil.isOffhandMagazineTypeValid(player))              { console.log("no ammo in offhand"); return false; }
    if(!FirearmUtil.isOffhandMagazineCorrect(player))         { console.log("wrong ammo type"); return false; }
    if((FirearmUtil.getAmmoCountFromOffhand(player)??0) <= 0) { console.log("out of ammo"); return false; }
    if(player.getItemCooldown(itemStack.typeId) > 0) { return true; }

    const firingMode = player.getDynamicProperty(Global.PlayerDynamicProperties.animation.firearm_firing_mode) ?? firearmObject.firingMode;

    //Semi-auto fires directly on each click; bolt/pump guns start their per-shot cooldown inside shoot()
    if(firingMode === FiringModes.Semi) {
        hold.semiConsumed = true;
        setIsShooting(player, true);
        shoot(player, firearmObject);
        return true;
    }
    return startAutoFire(player, itemStack, firearmObject, firingMode);
}

/**
 * If the player kept holding right-click through equip or reload, start firing as soon as the gun is ready.
 * Semi-auto guns fire once and wait for a fresh click; full-auto guns enter continuous fire.
 * @param {Player} player
 */
function tryResumeHeldTrigger(player) {
    const hold = playerTriggerHold.get(player.id);
    if(!hold) { return; }
    if(!player.isValid()) { playerTriggerHold.delete(player.id); return; }

    const itemStack = ItemUtil.getSelectedItemStack(player);
    if(itemStack === undefined || itemStack.typeId !== hold.firearmTypeId || player.selectedSlotIndex !== hold.slot) {
        playerTriggerHold.delete(player.id);
        return;
    }
    if(!FirearmUtil.isHoldingFirearm(player)) { playerTriggerHold.delete(player.id); return; }
    if(isPlayerBusy(player)) { return; }

    const autoState = playerAutoFire.get(player.id);
    if(autoState?.firing) { return; }

    const firearmObject = FirearmUtil.getFirearmObjectFromItemStack(itemStack);
    if(firearmObject === undefined) { playerTriggerHold.delete(player.id); return; }
    if(!FirearmUtil.isOffhandMagazineTypeValid(player)) { return; }
    if(!FirearmUtil.isOffhandMagazineCorrect(player)) { return; }
    if((FirearmUtil.getAmmoCountFromOffhand(player) ?? 0) <= 0) { return; }
    if(player.getItemCooldown(itemStack.typeId) > 0) { return; }

    const firingMode = player.getDynamicProperty(Global.PlayerDynamicProperties.animation.firearm_firing_mode) ?? firearmObject.firingMode;
    if(firingMode === FiringModes.Semi) {
        if(hold.semiConsumed) { return; }
        hold.semiConsumed = true;
        setIsShooting(player, true);
        shoot(player, firearmObject);
        return;
    }
    startAutoFire(player, itemStack, firearmObject, firingMode);
}

/**
 * Fires the following shots of a held automatic gun. Ran once per tick in Main.js
 * @param {Player} player
 */
function tickAutoFire(player) {
    tryResumeHeldTrigger(player);
    const state = playerAutoFire.get(player.id);
    if(!state || !state.firing) { return; }

    const itemStack = player.isValid() ? ItemUtil.getSelectedItemStack(player) : undefined;
    const firearmObject = FirearmUtil.getFirearmObjectFromItemStack(itemStack);
    const firingMode = firearmObject === undefined ? undefined : player.getDynamicProperty(Global.PlayerDynamicProperties.animation.firearm_firing_mode) ?? firearmObject.firingMode;
    if(itemStack === undefined || firearmObject === undefined ||
       itemStack.typeId !== state.firearmTypeId ||
       !FirearmUtil.isHoldingFirearm(player) ||
       player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading) ||
       player.getDynamicProperty(Global.PlayerDynamicProperties.script.isEquipping) ||
       (FirearmUtil.getAmmoCountFromOffhand(player)??0) <= 0 ||
       firingMode !== FiringModes.Auto) {
        state.firing = false;
        if(player.isValid()) {
            if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_shooting)) { setIsShooting(player, false); }
            SoundsUtil.stopAutoSpray(player, true);
        }
        return;
    }

    //shot #1 fired on this tick already (itemStartUse can run before this loop in the same tick): the first period starts counting next tick
    if(state.startTick === system.currentTick) { return; }

    state.accumSec += tickSec;
    while(state.accumSec + 1e-6 >= state.periodSec) {
        state.accumSec -= state.periodSec;
        //a re-tap that waited out the cooldown and became a hold only starts the shoot animation now
        if(!player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_shooting)) { setIsShooting(player, true); }
        state.nextAllowedMs = Date.now() + state.periodSec * 1000;
        const startsSpray = !SoundsUtil.isAutoSpraying(player);
        shoot(player, firearmObject);
        //this shot started a new spray (a re-tap that became a hold): count the next periods from it, like the spray does
        if(startsSpray && SoundsUtil.isAutoSpraying(player)) {
            state.accumSec  = 0;
            state.startTick = system.currentTick;
        }
        if((FirearmUtil.getAmmoCountFromOffhand(player)??0) <= 0) {
            state.firing = false;
            break;
        }
    }
}

/**
 * Stops automatic fire. `nextAllowedMs` is kept so rapid re-taps still respect the gun's RPM
 * @param {Player} player
 */
function stopAutoFireState(player) {
    const state = playerAutoFire.get(player.id);
    if(state) { state.firing = false; }
}

/**
 * Called when a reload starts: stops active auto fire while keeping a held trigger buffered (and re-arming semi-auto).
 * @param {Player} player
 */
function onReloadStart(player) {
    stopAutoFireState(player);
    const hold = playerTriggerHold.get(player.id);
    if(hold) { hold.semiConsumed = false; }
}

/**
 * Clears any buffered trigger hold unconditionally.
 * @param {Player} player
 */
function clearTriggerHold(player) {
    playerTriggerHold.delete(player.id);
}

/**
 * Clears a buffered trigger hold if it belongs to a previous slot or firearm, preserving a same-tick hold on the new gun.
 * @param {Player} player
 */
function clearStaleTriggerHold(player) {
    const hold = playerTriggerHold.get(player.id);
    if(!hold) { return; }
    const itemStack = player.isValid() ? ItemUtil.getSelectedItemStack(player) : undefined;
    if(itemStack === undefined || itemStack.typeId !== hold.firearmTypeId || player.selectedSlotIndex !== hold.slot) {
        playerTriggerHold.delete(player.id);
    }
}

/**
 * @param {Player} player
 * @param {boolean} value
 */
function setIsShooting(player, value) {
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.is_shooting, value);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.is_shooting);
}

//---------------------- Ran in Main.js ----------------------
export { shootDetection, tickAutoFire, stopAutoFireState, onReloadStart, clearTriggerHold, clearStaleTriggerHold };
//---------------------- Ran in Main.js ----------------------


world.afterEvents.entityDie.subscribe(eventData => {
    const entity = eventData.deadEntity;
    if(!(entity instanceof Player)) { return; }

    const itemStack = ItemUtil.getSelectedItemStack(entity);
    stopShooting(entity, itemStack, true);
});

world.afterEvents.itemStopUse.subscribe((eventData) => {
    const player    = eventData.source;
	const itemStack = eventData.itemStack;

    FirearmStateUtil.setTriggerHeld(player, false);
    stopShooting(player, itemStack, false);
});

/**
 * 
 * @param {Player} player 
 * @param {ItemStack|undefined} itemStack 
 * @param {boolean} [forceClearHold]
 */
function stopShooting(player, itemStack, forceClearHold = false) {
    if(!player?.isValid()) { return; }
    if(forceClearHold) {
        playerTriggerHold.delete(player.id);
    }
    else {
        const hold = playerTriggerHold.get(player.id);
        if(hold && (itemStack === undefined || hold.slot !== player.selectedSlotIndex || hold.firearmTypeId === itemStack.typeId)) {
            playerTriggerHold.delete(player.id);
        }
    }
    stopAutoFireState(player);
    //LoopUtil.stopAsyncLoop(player, Global.playerShootingLoopIds);
    SoundsUtil.stopAutoSpray(player, true);
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.is_shooting, false);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.is_shooting);
    if(!FirearmUtil.isHoldingFirearm(player)) { return; }
    if(itemStack === undefined) { return; }
    FirearmStateUtil.saveAmmoLater(player);
}