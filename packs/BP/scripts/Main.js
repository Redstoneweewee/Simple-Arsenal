import "./WorldInitialization.js";

import "./3Lists/FirearmsList.js";
import "./3Lists/MagazinesList.js";

import "./ScriptEvent/Functions.js";
import "./ScriptEvent/FirearmScriptEvents.js";
import "./Settings.js";
import "./Teams.js";
import "./DroppedFirearms.js";



import { world, system } from '@minecraft/server';
import { Global } from "./Global.js";


import * as ShootDetection from "./Detectors/ShootDetection.js";
import { ReloadTypes } from "./1Enums/ReloadEnums.js";
import * as Reload from "./Reload.js";
import * as Flavor from "./Flavor.js";


world.afterEvents.itemStartUse.subscribe((eventData) => {
    const player = eventData.source;
    const itemStack = eventData.itemStack;
    if(ShootDetection.shootDetection(player, itemStack)) { return; }
    Reload.tryManualReload(player);
    Reload.tryAutomaticReload(player, ReloadTypes.Normal);
    Flavor.tryCheckEmpty(player);
});


import * as HoldDetection from "./Detectors/HoldDetection.js";
import * as Deprecation from "./Deprecation.js";
import * as DirectionDetection from "./Detectors/DirectionDetection.js";
import * as TurnDetection from "./Detectors/TurnDetection.js";
import * as OffhandStackCheck from "./Detectors/OffhandStackDetection.js";
import * as AimDetection from "./Detectors/AimDetection.js";
import "./Detectors/LoadMagazineDetection.js"; // subscribes on import: using an empty magazine loads bullets into it
import { crosshairDetection } from "./Crosshair/Crosshair.js";
import { FirearmUtil, FirearmStateUtil, ItemUtil } from "./Utilities.js";
import * as Mining from "./Blocks/Mining.js";

system.runInterval(() => {
    ItemUtil.beginTick();
    try {
        const tick = system.currentTick;
        const players = world.getAllPlayers();
        for(const player of players) {
            Deprecation.convertDeprecatedItems(player, tick);
            DirectionDetection.directionDetection(player, tick);
            TurnDetection.turnDetection(player);
            OffhandStackCheck.offhandStackCheck(player);
            HoldDetection.holdingFirearmDetectionPart1(player);
        }
        for(const func of Global.mainLoops.values()) {
            func(); //runs all main loop functions here
        }
        const runMining = (tick & 1) === 0;
        for(const player of players) {
            HoldDetection.holdingFirearmDetectionPart2(player);
            ShootDetection.tickAutoFire(player); //after part 2 so equip completion and firing mode are up to date

            if(player.getDynamicProperty(Global.PlayerDynamicProperties.animation.is_shooting) === false) {
                FirearmUtil.tryDecreaseRecoil(player);
            }
            AimDetection.aimDetection(player);
            crosshairDetection(player); //after recoil & aiming, it needs both
            Reload.tryManualReload(player, tick);
            FirearmStateUtil.trySave(player);

            //---------- block & pickaxe destroy time ----------
            if(runMining) { Mining.miningRaycast(player); }
            //--------------------------------------------------
        }
    }
    finally {
        ItemUtil.endTick();
    }
});



//import "./Blocks/FirearmsWorkbench.js";

//system.runInterval(() => {
//    world.setDynamicProperty("firearmId:"+getRandomNumber(Math.pow(2,-32),Math.pow(2,32)).toString(), 999);
//},0);

/**
 * |------------------------------------------------------------|
 * |                                                            |
 * | Make sure all firearms have the "yes:is_firearmgun" typeId |
 * |     and the typeId of their own variant like "yes:ak47"    |
 * |                                                            |
 * |------------------------------------------------------------|
 * |                                                            |
 * |  Make sure all magazines have the "yes:is_magazine" typeId |
 * |  and of their own variant like "yes:ar_magazine_30"     |
 * |                                                            |
 * |------------------------------------------------------------|
 */


/**
 * Settings and UI stuff run after all other scripts
 */
import "./UI/SettingsMessage.js";
