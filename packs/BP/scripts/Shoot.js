import { Direction, Entity, EntityComponentTypes, EntityHealthComponent, MolangVariableMap, Player, system, world } from '@minecraft/server';
import * as FirearmDef from './2Definitions/FirearmDefinition.js';
import { DamageUtil, FirearmIdUtil, FirearmUtil, ItemUtil, NumberUtil, SoundsUtil } from './Utilities.js';
import { Global } from './Global.js';
//import { automaticMagazineSwap } from './Detectors/AutoMagSwapDetection.js';
import * as Reload from './Reload.js';
import { renewAmmoCount } from './AmmoText.js';
import { glassBlocks } from './1Enums/GlassBlockArrays.js';
import { AnimationTypes } from './1Enums/AnimationEnums.js';
import { FiringModes } from './1Enums/FirearmEnums.js';
import { Vector3 } from './Math/Vector3.js';
import { Mat3, RandVec } from './Math/MADLAD/index.js';
import { AnimationLink } from './AnimationLink.js';
import { excludedFamilies, excludedGameModes, excludedTypes } from './1Enums/HitExclusionArrays.js';
import { ReloadTypes } from './1Enums/ReloadEnums.js';
import { SettingsTypes } from './1Enums/SettingsEnums.js';
import { SettingsUtil } from './UtilitiesInit.js';
//import { Mat3, RandVec } from '@madlad3718/mcveclib';


const humanoidHeadSize = 0.5;
const playerHeadSize = 0.5;
const glassBlockSet = new Set(glassBlocks);
const shootAnimationTypes = [AnimationTypes.Shoot, AnimationTypes.ShootWithAmmo, AnimationTypes.ShootOutOfAmmo];

const HitMarkerVariants = {
    none: "none",
    normal: "normal",
    headshot: "headshot"
};

/**
 * 
 * @param {Player} player 
 * @param {FirearmDef.Firearm} firearm
 */
function shoot(player, firearm) {
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.script.isEquipping)) { return; }
    const ammoCount = FirearmUtil.getAmmoCountFromOffhand(player);
    if(ammoCount === undefined || ammoCount <= 0 || player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading)) { 
        //LoopUtil.stopAsyncLoop(player, Global.playerShootingLoopIds);
        const firearmItemStack = ItemUtil.getSelectedItemStack(player);
        if(firearmItemStack !== undefined) { //Need this here for when the player right-clicks when the magazine is empty & they weren't shooting just before
            Reload.tryAutomaticReload(player, ReloadTypes.Normal);
        }
        renewAmmoCount(player);
        console.log("out of ammo");
        return;
    }
    //console.log(`ammoCount: ${ammoCount}, isReloading: ${player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading)}`);


    FirearmUtil.tryIncreaseRecoil(player, firearm);
    player.setDynamicProperty(Global.PlayerDynamicProperties.script.lastShootTick, system.currentTick);
    if(firearm.cooldownDuration > 0) {
        player.startItemCooldown(firearm.itemTypeId, Math.max(1, Math.round(firearm.cooldownDuration * 20)));
    }
    if(firearm instanceof FirearmDef.Gun)            { shootGun(player, firearm); }
    else if(firearm instanceof FirearmDef.Explosive) { shootExplosive(player, firearm); }
    else {
        console.error(`Could not find firearmObject of type ${typeof(firearm)} in Shoot()`);
    }
    renewAmmoCount(player);
}   

/**
 * 
 * @param {Player} player 
 * @param {FirearmDef.Gun} gun
 */
function shootGun(player, gun) {
    //console.log("shooting a gun weapon.");
    let anyHits = false;
    let anyHeadshots = false;
    for(let i=0; i<gun.bulletsPerShot; i++) {
        const obj = doShootRayCasts(player, gun);
        if(obj[0]) { anyHits = true; }
        if(obj[1]) { anyHeadshots = true; }
    }
    playHitSounds(player, anyHits, anyHeadshots);

    const newAmmoCount = FirearmUtil.tryConsumeFirearmAmmo(player, gun, 1);
    FirearmUtil.tryAddScreenshakeRecoil(player, gun);
    
    const shootAttributes = gun.animationAttributes.find(attributes => shootAnimationTypes.includes(attributes.staticAnimation.type));
    const primarySound = shootAttributes?.staticAnimation.animationSounds[0];

    //The RP client controller owns the shoot animations, close/mid-range sounds, and muzzle/casing particles.
    //Semi-auto shots are signalled to it through `shot_seq`
    const firingMode = player.getDynamicProperty(Global.PlayerDynamicProperties.animation.firearm_firing_mode) ?? gun.firingMode;
    if(firingMode === FiringModes.Auto) {
        //Shot #1 plays the uncut single-shot sound so single taps never get cut by stopsound.
        //If the trigger stays held, Shot #2 starts the sample-accurate spray sound (stopped with a tail on release).
        const gunKey = gun.itemTypeId.split(":")[1];
        const soundRange = primarySound?.soundRange ?? 150;
        const singleShotSoundId = primarySound?.soundId ?? `firearm.${gunKey}_shoot`;
        if(!SoundsUtil.isAutoSpraying(player)) {
            if(newAmmoCount === 0) {
                //Only one round left (or final round on Shot #2): uncut single shot, no spray started
                SoundsUtil.stopAutoSpray(player, false);
                signalSingleShot(player, primarySound, soundRange);
            }
            else if(!SoundsUtil.hasPendingAutoSpray(player)) {
                SoundsUtil.playAutoFirstShot(player, gunKey, singleShotSoundId, soundRange);
            }
            else {
                const fireRate = Number(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.firearm_fire_rate)) || gun.firingRate || 0;
                SoundsUtil.startAutoSpray(player, gunKey, soundRange, fireRate > 0 ? 60000 / fireRate : 0);
            }
        }
        else {
            SoundsUtil.countAutoSprayShot(player);
            if(newAmmoCount === 0) { SoundsUtil.stopAutoSpray(player, true); } //magazine ran dry mid-spray
        }
    }
    else {
        signalSingleShot(player, primarySound, primarySound?.soundRange ?? 150);
    }

    if(newAmmoCount === 0) {
        scheduleAutoReloadOnEmpty(player);
    }
    //player.setDynamicProperty(Global.PlayerDynamicProperties.script.isFirstShot, false);
}

//A spray stopped on the tick it started (a quick tap): the client never saw `is_shooting`, so the shot goes through `shot_seq` like a semi-auto one
SoundsUtil.onSprayCancelled = (player, soundId, soundRange) => {
    if(!FirearmUtil.isHoldingFirearm(player)) { return false; }
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading)) { return false; }
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.script.isEquipping)) { return false; }
    signalSingleShot(player, { soundId, soundRange }, soundRange);
    return true;
};

/**
 * Signals one shot to the RP client controller through `shot_seq`: it plays the single-shot clip with its sound, recoil, muzzle flash and casing.
 * @param {Player} player
 * @param {{ soundId: string, soundRange: number } | undefined} primarySound
 * @param {number} soundRange
 */
function signalSingleShot(player, primarySound, soundRange) {
    //Count on from what the client sees. That value is saved with the player, the dynamic one is cleared on joining: a counter starting over looked like many shots at once
    const nextSeq = ((Number(player.getProperty("yes:" + Global.PlayerDynamicProperties.animation.shot_seq)) || 0) + 1) % 64;
    AnimationLink.setAndRenew(player, Global.PlayerDynamicProperties.animation.shot_seq, nextSeq);

    //Fallback gunshot for remote players too far for the client-side sounds
    if(primarySound !== undefined && soundRange > 64) {
        SoundsUtil.playDistantSound(player, primarySound.soundId, player.getHeadLocation(), 64, soundRange, 1, 0.9, 1.1);
    }
}

/**
 * Automatically reloads shortly after the final round is fired, if a usable magazine is available.
 * Clears `is_shooting` before reload; if the trigger stays held, ShootDetection resumes firing once reload finishes.
 * @param {Player} player
 */
function scheduleAutoReloadOnEmpty(player) {
    const existing = Global.playerAutoReloadTimeoutIds.get(player.id);
    if(existing !== undefined) { system.clearRun(existing); }
    const expectedFirearmId = ItemUtil.getSelectedFirearmId(player);
    if(Number.isNaN(expectedFirearmId)) { return; }
    const timeoutId = system.runTimeout(() => {
        Global.playerAutoReloadTimeoutIds.delete(player.id);
        if(!player.isValid || !FirearmUtil.isHoldingFirearm(player)) { return; }
        if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading)) { return; }
        if(player.getDynamicProperty(Global.PlayerDynamicProperties.script.isEquipping)) { return; }
        if(ItemUtil.getSelectedFirearmId(player) !== expectedFirearmId) { return; }
        if((FirearmUtil.getAmmoCountFromOffhand(player) ?? 0) > 0) { return; }
        AnimationLink.setAndRenew(player, Global.PlayerDynamicProperties.animation.is_shooting, false);
        Reload.tryAutomaticReload(player, ReloadTypes.Normal);
    }, 5);
    Global.playerAutoReloadTimeoutIds.set(player.id, timeoutId);
}

/**
 * @param {Player} player 
 * @param {FirearmDef.Explosive} explosive
 */
function shootExplosive(player, explosive) {
    console.log("shooting an explosive weapon.");
}


/**
 * 
 * @param {Player} player 
 * @param {FirearmDef.Gun} gun 
 * @returns {[boolean, boolean]}
 */
function doShootRayCasts(player, gun) {
    const dim = player.dimension;
    const headLocation = player.getHeadLocation();
    const view = player.getViewDirection();
    const shootDirection = calculateShootDirection(player, gun, view);
    const rayOpts = { maxDistance: gun.range, includeLiquidBlocks: false, includePassableBlocks: false };

    let brokeGlass = false;
    let blockRayCast = dim.getBlockFromRay(headLocation, shootDirection, rayOpts);

    if(blockRayCast !== undefined && SettingsUtil.getSettingsValue(SettingsTypes.GunBreakBlocks) === 1) {
        const glassBlock = blockRayCast.block;
        try {
            if(glassBlockSet.has(glassBlock.typeId)) {
                dim.runCommand(`setblock ${glassBlock.location.x} ${glassBlock.location.y} ${glassBlock.location.z} air destroy`);
                brokeGlass = true;
            }
        }
        catch {}
    }

    const lastBlockRayCast = brokeGlass ? dim.getBlockFromRay(headLocation, shootDirection, rayOpts) : blockRayCast;

    let hitPosition;
    let hitBlock = false;
    let blockDirection = null;
    if(lastBlockRayCast !== undefined) {
        hitBlock = true;
        blockDirection = lastBlockRayCast.face;
        //the middle of the screen is a little above the head location that bullets start from: show the hit where the player aimed, if that is the same kind of face
        const eye = { x: headLocation.x, y: headLocation.y + 0.1, z: headLocation.z };
        const seenRayCast = dim.getBlockFromRay(eye, shootDirection, rayOpts);
        hitPosition = getSurfacePosition(seenRayCast?.face === blockDirection ? seenRayCast : lastBlockRayCast);
    }

    const entityRayCast = dim.getEntitiesFromRay(headLocation, shootDirection, {
        includeLiquidBlocks: false,
        includePassableBlocks: false,
        maxDistance: gun.range,
        excludeFamilies: excludedFamilies,
        excludeTypes: excludedTypes
    });

    let numHit = 0;
    let anyHits = false;
    let anyHeadshots = false;
    for(const rayCastHit of entityRayCast) {
        if(numHit >= gun.pierce) { break; }
        const target = rayCastHit.entity;
        if(target === player) { continue; }
        if(target instanceof Player && (excludedGameModes.includes(target.getGameMode()) || world.gameRules.pvp === false)) { continue; }
        const healthComponent = target.getComponent(EntityComponentTypes.Health);
        if(healthComponent instanceof EntityHealthComponent && healthComponent.currentValue <= 0) { continue; }

        hitBlock = false;
        hitPosition = new Vector3(
            headLocation.x + shootDirection.x * rayCastHit.distance,
            headLocation.y + shootDirection.y * rayCastHit.distance,
            headLocation.z + shootDirection.z * rayCastHit.distance
        );
        const isHeadshotVar = isHeadshot(hitPosition, target, target.getHeadLocation());
        if(isHeadshotVar) {
            DamageUtil.dealDamageWithMultiplier(player, target, gun.headshotBulletDamage);
            anyHeadshots = true;
        }
        else { DamageUtil.dealDamageWithMultiplier(player, target, gun.normalBulletDamage); }
        DamageUtil.dealKnockbackUsingGun(player, target, gun, true);
        drawHitEntityParticle(dim, shootDirection, hitPosition, isHeadshotVar);
        numHit++;
        anyHits = true;
    }

    drawBulletTrace(dim, headLocation, view, shootDirection);

    if(hitBlock && lastBlockRayCast !== undefined && hitPosition !== undefined) {
        let isGlassBlock = false;
        try { isGlassBlock = glassBlockSet.has(lastBlockRayCast.block.typeId); }
        catch {}
        if(!isGlassBlock) {
            drawSparkParticle(dim, shootDirection, hitPosition);
            drawShootHoleParticle(dim, blockDirection, hitPosition);
        }
    }

    return [anyHits, anyHeadshots];
}

/**
 * 
 * @param {Player} player 
 * @param {FirearmDef.Firearm} firearm
 * @param {import('@minecraft/server').Vector3} [view]
 * @returns {Vector3}
 */
function calculateShootDirection(player, firearm, view = player.getViewDirection()) {
    const recoil = Number(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.recoil)) || 0;
    const recoilMultiplier = player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_aiming) ? firearm.scopeAttribute.recoilMultiplier : 1.0;

    let degrees = firearm.minSpreadDegrees + (firearm.maxSpreadDegrees - firearm.minSpreadDegrees) * (recoil / 100);
    if(degrees > firearm.maxSpreadDegrees) { degrees = firearm.maxSpreadDegrees; }
    degrees *= recoilMultiplier;

    const theta = NumberUtil.getRandomFloat(-degrees, degrees) / 180 * Math.PI;
    const randDir2 = RandVec.circle();
    const mag = Math.tan(theta);
    const offset = new Vector3(randDir2.x * mag, 0, randDir2.y * mag);
    const offsetVector = Mat3.mul(Mat3.buildTNB(view), offset);
    return new Vector3(view.x + offsetVector.x, view.y + offsetVector.y, view.z + offsetVector.z);
}

/**
 * @param {import('@minecraft/server').Dimension} dim
 * @param {import('@minecraft/server').Vector3} headLocation
 * @param {import('@minecraft/server').Vector3} view
 * @param {Vector3} shootDirection
 */
function drawBulletTrace(dim, headLocation, view, shootDirection) {
    const spawnPosition = { x: headLocation.x + view.x * 0.1, y: headLocation.y + view.y * 0.1 + 0.1, z: headLocation.z + view.z * 0.1 };
    const vars = new MolangVariableMap();
    vars.setVector3("direction", shootDirection);
    dim.spawnParticle("yes:bullet_trace", spawnPosition, vars);
}

/**
 * @param {import('@minecraft/server').Dimension} dim
 * @param {Vector3} direction
 * @param {Vector3} position
 */
function drawSparkParticle(dim, direction, position) {
    const vars = new MolangVariableMap();
    vars.setVector3("direction", { x: -direction.x, y: -direction.y, z: -direction.z });
    try { dim.spawnParticle("yes:bullet_collision", position, vars); }
    catch {}
}
/** Which way each face of a block looks. */
const faceNormals = {
    [Direction.North]: { x: 0, y: 0, z: -1 }, [Direction.South]: { x: 0, y: 0, z: 1 },
    [Direction.Down]: { x: 0, y: -1, z: 0 }, [Direction.Up]: { x: 0, y: 1, z: 0 },
    [Direction.East]: { x: 1, y: 0, z: 0 }, [Direction.West]: { x: -1, y: 0, z: 0 }
};

/**
 * Where a ray hit a block, a little in front of the surface.
 * The game gives 0 instead of 1 for a hit on the far edge of a block (its east, south and top face), which is the opposite face.
 * @param {import("@minecraft/server").BlockRaycastHit} hit 
 * @returns {Vector3}
 */
function getSurfacePosition(hit) {
    const { block, faceLocation } = hit, normal = faceNormals[hit.face];
    const loc = block.location;
    return new Vector3(
        loc.x + (normal.x > 0 && faceLocation.x < 0.0001 ? 1 : faceLocation.x) + normal.x * 0.02,
        loc.y + (normal.y > 0 && faceLocation.y < 0.0001 ? 1 : faceLocation.y) + normal.y * 0.02,
        loc.z + (normal.z > 0 && faceLocation.z < 0.0001 ? 1 : faceLocation.z) + normal.z * 0.02
    );
}

/**
 * @param {import('@minecraft/server').Dimension} dim
 * @param {Direction?} blockDirection
 * @param {Vector3} position
 */
function drawShootHoleParticle(dim, blockDirection, position) {
    if(blockDirection === null) { return; }
    const vars = new MolangVariableMap();
    vars.setVector3("direction", faceNormals[blockDirection]);
    try { dim.spawnParticle("yes:bullet_hole", position, vars); }
    catch {}
}

/**
 * @param {import('@minecraft/server').Dimension} dim
 * @param {Vector3} direction
 * @param {Vector3} position
 * @param {boolean} isHeadshotVar
 */
function drawHitEntityParticle(dim, direction, position, isHeadshotVar) {
    const vars = new MolangVariableMap();
    vars.setVector3("direction", direction);
    vars.setFloat("amount", isHeadshotVar ? 100 : 35);
    try { dim.spawnParticle("yes:bullet_hit_entity", position, vars); }
    catch {}
}

/**
 * @param {Vector3} hitPosition
 * @param {Entity} target
 * @param {import('@minecraft/server').Vector3} targetHeadPosition
 * @returns {boolean}
 */
function isHeadshot(hitPosition, target, targetHeadPosition) {
    const distanceFromHead = Math.hypot(hitPosition.x - targetHeadPosition.x, hitPosition.y - targetHeadPosition.y, hitPosition.z - targetHeadPosition.z);
    return distanceFromHead <= (target instanceof Player ? playerHeadSize : humanoidHeadSize);
}

/**
 * 
 * @param {Player} player 
 * @param {boolean} anyHits 
 * @param {boolean} anyHeadshots 
 */
function playHitSounds(player, anyHits, anyHeadshots) {
    if(!anyHits) { return; }
    const pitch = () => NumberUtil.getRandomFloat(0.9, 1.1);
    if(anyHeadshots) {
        player.playSound("firearm.headshot_hit_ping", { pitch: pitch() });
        player.playSound("firearm.headshot_hit", { pitch: pitch() });
    }
    else { player.playSound("firearm.normal_hit", { pitch: pitch() }); }
    const variant = anyHeadshots ? HitMarkerVariants.headshot : HitMarkerVariants.normal;
    const oldId = Global.playerHitMarkerIds.get(player.id);
    if(oldId) {
        system.clearRun(oldId);
        system.runTimeout(() => {
            if(!player.isValid) { return; }
            AnimationLink.setAndRenew(player, Global.PlayerDynamicProperties.animation.hit_marker_variant, variant);
            Global.playerHitMarkerIds.delete(player.id);
        }, 1);
    }
    else {
        AnimationLink.setAndRenew(player, Global.PlayerDynamicProperties.animation.hit_marker_variant, variant);
    }
    const timeoutId = system.runTimeout(() => {
        if(!player.isValid) { return; }
        AnimationLink.setAndRenew(player, Global.PlayerDynamicProperties.animation.hit_marker_variant, HitMarkerVariants.none);
        Global.playerHitMarkerIds.delete(player.id);
    }, anyHeadshots ? 2 : 1);
    Global.playerHitMarkerIds.set(player.id, timeoutId);
}



//Only Shoot() need to be used outside of this file.
export { shoot, HitMarkerVariants };