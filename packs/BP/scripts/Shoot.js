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
const playerHeightUntilHead = 1.31;

const HitMarkerVariants = {
    none: "none",
    normal: "normal",
    headshot: "headshot"
}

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
    
    const shootAnimationTypes = [AnimationTypes.Shoot, AnimationTypes.ShootWithAmmo, AnimationTypes.ShootOutOfAmmo];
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
    player.setDynamicProperty(Global.PlayerDynamicProperties.animation.shot_seq, nextSeq);
    AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.shot_seq);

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
    const heldItem = ItemUtil.getSelectedItemStack(player);
    if(heldItem === undefined) { return; }
    const expectedFirearmId = FirearmIdUtil.getFirearmId(heldItem);
    const timeoutId = system.runTimeout(() => {
        Global.playerAutoReloadTimeoutIds.delete(player.id);
        if(!player.isValid) { return; }
        if(!FirearmUtil.isHoldingFirearm(player)) { return; }
        if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_reloading)) { return; }
        if(player.getDynamicProperty(Global.PlayerDynamicProperties.script.isEquipping)) { return; }
        const currentItem = ItemUtil.getSelectedItemStack(player);
        if(currentItem === undefined || FirearmIdUtil.getFirearmId(currentItem) !== expectedFirearmId) { return; }
        if((FirearmUtil.getAmmoCountFromOffhand(player) ?? 0) > 0) { return; }
        player.setDynamicProperty(Global.PlayerDynamicProperties.animation.is_shooting, false);
        AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.is_shooting);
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
 * @returns {Array<boolean, boolean>}
 */
function doShootRayCasts(player, gun) {

    const shootDirection = calculateShootDirection(player, gun);
    //console.log(`view: ${player.getViewDirection().x}, ${player.getViewDirection().y}, ${player.getViewDirection().z}`);

    let glassHit = 0;
    let hitPosition = new Vector3(0, 0, 0);
    let hitBlock = false;
    let blockDirection = null;
    const headLocation = player.getHeadLocation();

    const blockRayCast = player.dimension.getBlockFromRay(headLocation, shootDirection, { maxDistance: gun.range, includeLiquidBlocks: false, includePassableBlocks: false });

    if(blockRayCast !== undefined && SettingsUtil.getSettingsValue(SettingsTypes.GunBreakBlocks) === 1) {
        const glassBlock = blockRayCast.block;
        try {
            if(glassBlocks.includes(glassBlock.typeId)) {
                player.dimension.runCommand(`setblock ${glassBlock.location.x} ${glassBlock.location.y} ${glassBlock.location.z} air destroy`);
                glassHit++;
            }
        }
        catch { }
        
    }

    const lastBlockRayCast = player.dimension.getBlockFromRay(headLocation, shootDirection, { maxDistance: gun.range, includeLiquidBlocks: false, includePassableBlocks: false  });

    if(lastBlockRayCast !== undefined) {
        hitBlock = true;
        blockDirection = lastBlockRayCast.face;
        //the middle of the screen is a little above the head location that bullets start from: show the hit where the player aimed, if that is the same kind of face
        const eye = { x: headLocation.x, y: headLocation.y + 0.1, z: headLocation.z };
        const seenRayCast = player.dimension.getBlockFromRay(eye, shootDirection, { maxDistance: gun.range, includeLiquidBlocks: false, includePassableBlocks: false });
        hitPosition = getSurfacePosition(seenRayCast?.face === blockDirection ? seenRayCast : lastBlockRayCast);
    }

    const entityRayCast = player.dimension.getEntitiesFromRay(headLocation, shootDirection, { 
        includeLiquidBlocks: false,
        includePassableBlocks: false,
        maxDistance: gun.range, 
        excludeFamilies: excludedFamilies, 
        excludeTypes: excludedTypes
    });


    let numHit = 0;
    let anyHits = false;
    let anyHeadshots = false;
    entityRayCast.forEach(rayCastHit => {
        if(numHit >= gun.pierce) { return; }
        const target = rayCastHit.entity;
        if(target === player) { return; }
        if(target instanceof Player && (excludedGameModes.includes(target.getGameMode()) || world.gameRules.pvp === false)) { return; }
        const healthComponent = target.getComponent(EntityComponentTypes.Health);
        if(healthComponent instanceof EntityHealthComponent) { 
            if(healthComponent.currentValue <= 0) { return; }
        }

        hitBlock = false;
        hitPosition = new Vector3(headLocation.x, headLocation.y, headLocation.z).add(new Vector3(shootDirection.x, shootDirection.y, shootDirection.z).multiplyScalar(rayCastHit.distance));
        const isHeadshotVar = isHeadshot(new Vector3(hitPosition.x, hitPosition.y, hitPosition.z), target, new Vector3(target.getHeadLocation().x, target.getHeadLocation().y, target.getHeadLocation().z));
        if(isHeadshotVar) { 
            DamageUtil.dealDamageWithMultiplier(player, target, gun.headshotBulletDamage); 
            anyHeadshots = true;
        }
        else { DamageUtil.dealDamageWithMultiplier(player, target, gun.normalBulletDamage); }
        DamageUtil.dealKnockbackUsingGun(player, target, gun, true);
        drawHitEntityParticle(player, shootDirection, hitPosition, isHeadshotVar);
        numHit++;
        anyHits = true;
    });
 

    drawBulletTrace(player, shootDirection);

    if(hitBlock) { 
        const lastBlockRayCast = player.dimension.getBlockFromRay(headLocation, shootDirection, { maxDistance: gun.range, includeLiquidBlocks: false, includePassableBlocks: false  });
        let isGlassBlock = false;
        try {
            if(lastBlockRayCast !== undefined) { isGlassBlock = glassBlocks.includes(lastBlockRayCast.block.typeId); }
        }
        catch {}
        if(!isGlassBlock) {
            drawSparkParticle(player, shootDirection, hitPosition);
            drawShootHoleParticle(player, blockDirection, hitPosition);
        }
    }

    return [anyHits, anyHeadshots];
}

/**
 * 
 * @param {Player} player 
 * @param {FirearmDef.Firearm} firearm
 * @returns {Vector3}
 */
function calculateShootDirection(player, firearm) {    
    const view = player.getViewDirection();


    let recoil = Number(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.recoil));
    if(Number.isNaN(recoil)) { recoil = 0; }
    
    let recoilMultiplier = 1.0;
    if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_aiming)) {
        recoilMultiplier = firearm.scopeAttribute.recoilMultiplier;
    }

    let degrees = firearm.minSpreadDegrees + (firearm.maxSpreadDegrees-firearm.minSpreadDegrees)*(recoil/100);
    if(degrees > firearm.maxSpreadDegrees) { degrees = firearm.maxSpreadDegrees; }
    degrees = degrees*recoilMultiplier;
    //console.log(`degrees: ${degrees}`);
    

    const theta = NumberUtil.getRandomFloat(-degrees, degrees)/180*Math.PI;
    const randDir2 = RandVec.circle();
    const offset = new Vector3(randDir2.x, 0, randDir2.y);
    const mag = Math.tan(theta);
    offset.multiplyScalar(mag);
    const basis = Mat3.buildTNB(view);

    //const basisStr = `[${basis.m11}, ${basis.m12}, ${basis.m13}]\n[${basis.m21}, ${basis.m22}, ${basis.m23}]\n[${basis.m31}, ${basis.m32}, ${basis.m33}]`
    //console.log(`basis: \n${basisStr}`);
    const offsetVector = Mat3.mul(basis, offset);
    //console.log(`view: ${view.x}, ${view.y}, ${view.z}`);
    return new Vector3(view.x, view.y, view.z).add(offsetVector);
}

/**
 * 
 * @param {Player} player 
 * @param {Vector3} shootDirection 
 */
function drawBulletTrace(player, shootDirection) {
    const normalViewDir = new Vector3(player.getViewDirection().x*0.1, player.getViewDirection().y*0.1+0.1, player.getViewDirection().z*0.1);
    const spawnPosition = new Vector3(player.getHeadLocation().x, player.getHeadLocation().y, player.getHeadLocation().z).add(normalViewDir);
    const vars = new MolangVariableMap();
    vars.setVector3("direction", shootDirection);
    player.dimension.spawnParticle("yes:bullet_trace", spawnPosition, vars);
}

/**
 * 
 * @param {Player}  player 
 * @param {Vector3} direction 
 * @param {Vector3} position 
 */
function drawSparkParticle(player, direction, position) {
    const vars = new MolangVariableMap();
    vars.setVector3("direction", direction.multiplyScalar(-1));
    try {
        player.dimension.spawnParticle("yes:bullet_collision", position, vars);
    }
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
    const along = (/** @type {"x" | "y" | "z"} */ axis) => block.location[axis] + (normal[axis] > 0 && faceLocation[axis] < 0.0001 ? 1 : faceLocation[axis]) + normal[axis]*0.02;
    return new Vector3(along("x"), along("y"), along("z"));
}

/**
 * 
 * @param {Player}  player 
 * @param {Direction?} blockDirection 
 * @param {Vector3} position 
 */
function drawShootHoleParticle(player, blockDirection, position) {
    if(blockDirection === null) { return; }
    const vars = new MolangVariableMap();
    vars.setVector3("direction", faceNormals[blockDirection]);
    try {
        player.dimension.spawnParticle("yes:bullet_hole", position, vars);
    }
    catch {}
}

/**
 * 
 * @param {Player}  player 
 * @param {Vector3} direction 
 * @param {Vector3} position 
 * @param {boolean} isHeadshotVar 
 */
function drawHitEntityParticle(player, direction, position, isHeadshotVar) {
    const vars = new MolangVariableMap();
    let particleAmount = 35;
    if(isHeadshotVar) { particleAmount = 100; }
    vars.setVector3("direction", direction);
    vars.setFloat("amount", particleAmount);
    try {
        player.dimension.spawnParticle("yes:bullet_hit_entity", position, vars);
    }
    catch {}
}



/**
 * 
 * @param {Vector3} hitPosition 
 * @param {Entity} target
 * @param {Vector3} targetHeadPosition 
 * @returns {boolean}
 */
function isHeadshot(hitPosition, target, targetHeadPosition) {
    const distanceFromHead = new Vector3(hitPosition.x, hitPosition.y, hitPosition.z).sub(targetHeadPosition).length();
    const distanceFromBottom = hitPosition.y - target.location.y;
    //console.log(`distanceFromHead: ${distanceFromHead}`);
    //console.log(`distanceFromBottom: ${distanceFromBottom}`);
    if(target instanceof Player) {
        //console.log(`distanceFromHead: ${distanceFromHead}, playerHeadSize: ${playerHeadSize}`);
        if(distanceFromHead <= playerHeadSize) {
            return true;
        }
    }
    else {
        if(distanceFromHead <= humanoidHeadSize) {
            return true;
        }
    }
    return false;
}



/**
 * 
 * @param {Player} player 
 * @param {boolean} anyHits 
 * @param {boolean} anyHeadshots 
 */
function playHitSounds(player, anyHits, anyHeadshots) {
    if(!anyHits) { return; }
    if(anyHeadshots) {
        player.playSound("firearm.headshot_hit_ping", {pitch: NumberUtil.getRandomFloat(0.9, 1.1)});
        player.playSound("firearm.headshot_hit", {pitch: NumberUtil.getRandomFloat(0.9, 1.1)});
    }
    else { player.playSound("firearm.normal_hit", {pitch: NumberUtil.getRandomFloat(0.9, 1.1)}); }
    const oldId = Global.playerHitMarkerIds.get(player.id);
    if(oldId) { 
        system.clearRun(oldId);
        system.runTimeout(() => {
            player.setDynamicProperty(Global.PlayerDynamicProperties.animation.hit_marker_variant, anyHeadshots ? HitMarkerVariants.headshot : HitMarkerVariants.normal);
            AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.hit_marker_variant);
            Global.playerHitMarkerIds.delete(player.id);
        }, 1);
    }
    else {
        player.setDynamicProperty(Global.PlayerDynamicProperties.animation.hit_marker_variant, anyHeadshots ? HitMarkerVariants.headshot : HitMarkerVariants.normal);
        AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.hit_marker_variant);
    }
    const timeoutId = system.runTimeout(() => {
        player.setDynamicProperty(Global.PlayerDynamicProperties.animation.hit_marker_variant, HitMarkerVariants.none);
        AnimationLink.renewClientAnimationVariable(player, Global.PlayerDynamicProperties.animation.hit_marker_variant);
        Global.playerHitMarkerIds.delete(player.id);
    }, anyHeadshots ? 2 : 1);
    Global.playerHitMarkerIds.set(player.id, timeoutId);
}



//Only Shoot() need to be used outside of this file.
export { shoot, HitMarkerVariants };