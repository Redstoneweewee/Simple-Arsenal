import { Global } from '../Global.js';
import { SharedSettings } from '../SharedSettings.js';
import * as Def from '../2Definitions/MagazineDefinition.js';
import * as Enums from "../1Enums/MagazineEnums.js"
import { ItemStack } from '@minecraft/server';
import { MagazineClasses } from '../1Enums/MagazineEnums.js';
import { BulletClasses } from '../1Enums/AmmoEnums.js';
import { TypeUtil } from '../UtilitiesInit.js';

/**
 * @enum {Def.Magazine}
 * @type {Record<keyof typeof Enums.MagazineTypeIds, Def.Magazine>}
 */
const MagazineObjects = {
    None: new Def.Magazine({
        itemTypeId:            Enums.MagazineTypeIds.ARMagazine30,
        name:                  `AR Magazine [§a${SharedSettings.magazines.ar_magazine_30}§7/§a${SharedSettings.magazines.ar_magazine_30} Rounds§f]\n§7[Interact to load ammo in]`,
        magazineClass:         MagazineClasses.AR,
        magazineType:          Enums.MagazineTypes.DurabilityBased,
        maxAmmo:               SharedSettings.magazines.ar_magazine_30,
        itemStack:             new ItemStack("yes:ar_magazine_30", 1),
        fillableByAmmoClasses: [BulletClasses.Normal, BulletClasses.HollowPoint, BulletClasses.ArmorPiercing, BulletClasses.AntiMaterial, BulletClasses.Exploding, BulletClasses.Incendiary]
    }),

    ARMagazine30: new Def.Magazine({
        itemTypeId:            Enums.MagazineTypeIds.ARMagazine30,
        name:                  `AR Magazine [§a${SharedSettings.magazines.ar_magazine_30}§7/§a${SharedSettings.magazines.ar_magazine_30} Rounds§f]\n§7[Interact to load ammo in]`,
        magazineClass:         MagazineClasses.AR,
        magazineType:          Enums.MagazineTypes.DurabilityBased,
        maxAmmo:               SharedSettings.magazines.ar_magazine_30,
        itemStack:             new ItemStack("yes:ar_magazine_30", 1),
        fillableByAmmoClasses: [BulletClasses.Normal, BulletClasses.HollowPoint, BulletClasses.ArmorPiercing, BulletClasses.AntiMaterial, BulletClasses.Exploding, BulletClasses.Incendiary]
    }),

    ARMagazine50: new Def.Magazine({
        itemTypeId:            Enums.MagazineTypeIds.ARMagazine50,
        name:                  `AR Magazine [§a${SharedSettings.magazines.ar_magazine_50}§7/§a${SharedSettings.magazines.ar_magazine_50} Rounds§f]\n§7[Interact to load ammo in]`,
        magazineClass:         MagazineClasses.AR,
        magazineType:          Enums.MagazineTypes.DurabilityBased,
        maxAmmo:               SharedSettings.magazines.ar_magazine_50,
        itemStack:             new ItemStack("yes:ar_magazine_50", 1),
        fillableByAmmoClasses: [BulletClasses.Normal, BulletClasses.HollowPoint, BulletClasses.ArmorPiercing, BulletClasses.AntiMaterial, BulletClasses.Exploding, BulletClasses.Incendiary]
    }),

    DMRMagazine15: new Def.Magazine({
        itemTypeId:            Enums.MagazineTypeIds.DMRMagazine15,
        name:                  `DMR Magazine [§a${SharedSettings.magazines.dmr_magazine_15}§7/§a${SharedSettings.magazines.dmr_magazine_15} Rounds§f]\n§7[Interact to load ammo in]`,
        magazineClass:         MagazineClasses.DMR,
        magazineType:          Enums.MagazineTypes.DurabilityBased,
        maxAmmo:               SharedSettings.magazines.dmr_magazine_15,
        itemStack:             new ItemStack("yes:dmr_magazine_15", 1),
        fillableByAmmoClasses: [BulletClasses.Normal, BulletClasses.HollowPoint, BulletClasses.ArmorPiercing, BulletClasses.AntiMaterial, BulletClasses.Exploding, BulletClasses.Incendiary]
    }),

    SMGMagazine24: new Def.Magazine({
        itemTypeId:            Enums.MagazineTypeIds.SMGMagazine24,
        name:                  `SMG Magazine [§a${SharedSettings.magazines.smg_magazine_24}§7/§a${SharedSettings.magazines.smg_magazine_24} Rounds§f]\n§7[Interact to load ammo in]`,
        magazineClass:         MagazineClasses.SMG,
        magazineType:          Enums.MagazineTypes.DurabilityBased,
        maxAmmo:               SharedSettings.magazines.smg_magazine_24,
        itemStack:             new ItemStack("yes:smg_magazine_24", 1),
        fillableByAmmoClasses: [BulletClasses.Normal, BulletClasses.HollowPoint, BulletClasses.ArmorPiercing, BulletClasses.AntiMaterial, BulletClasses.Exploding, BulletClasses.Incendiary]
    }),

    P90Magazine50: new Def.Magazine({
        itemTypeId:            Enums.MagazineTypeIds.P90Magazine50,
        name:                  `P90 Magazine [§a${SharedSettings.magazines.p90_magazine_50}§7/§a${SharedSettings.magazines.p90_magazine_50} Rounds§f]\n§7[Interact to load ammo in]`,
        magazineClass:         MagazineClasses.P90,
        magazineType:          Enums.MagazineTypes.DurabilityBased,
        maxAmmo:               SharedSettings.magazines.p90_magazine_50,
        itemStack:             new ItemStack("yes:p90_magazine_50", 1),
        fillableByAmmoClasses: [BulletClasses.Normal, BulletClasses.HollowPoint, BulletClasses.ArmorPiercing, BulletClasses.AntiMaterial, BulletClasses.Exploding, BulletClasses.Incendiary]
    }),

    SniperMagazine3: new Def.Magazine({
        itemTypeId:            Enums.MagazineTypeIds.SniperMagazine3,
        name:                  `Sniper Magazine [§a${SharedSettings.magazines.sniper_magazine_3}§7/§a${SharedSettings.magazines.sniper_magazine_3} Rounds§f]\n§7[Interact to load ammo in]`,
        magazineClass:         MagazineClasses.Sniper,
        magazineType:          Enums.MagazineTypes.DurabilityBased,
        maxAmmo:               SharedSettings.magazines.sniper_magazine_3,
        itemStack:             new ItemStack("yes:sniper_magazine_3", 1),
        fillableByAmmoClasses: [BulletClasses.Normal, BulletClasses.HollowPoint, BulletClasses.ArmorPiercing, BulletClasses.AntiMaterial, BulletClasses.Exploding, BulletClasses.Incendiary]
    }),

    SniperMagazine6: new Def.Magazine({
        itemTypeId:            Enums.MagazineTypeIds.SniperMagazine6,
        name:                  `Sniper Magazine [§a${SharedSettings.magazines.sniper_magazine_6}§7/§a${SharedSettings.magazines.sniper_magazine_6} Rounds§f]\n§7[Interact to load ammo in]`,
        magazineClass:         MagazineClasses.Sniper,
        magazineType:          Enums.MagazineTypes.DurabilityBased,
        maxAmmo:               SharedSettings.magazines.sniper_magazine_6,
        itemStack:             new ItemStack("yes:sniper_magazine_6", 1),
        fillableByAmmoClasses: [BulletClasses.Normal, BulletClasses.HollowPoint, BulletClasses.ArmorPiercing, BulletClasses.AntiMaterial, BulletClasses.Exploding, BulletClasses.Incendiary]
    }),

    PistolMagazine8: new Def.Magazine({
        itemTypeId:            Enums.MagazineTypeIds.PistolMagazine8,
        name:                  `Pistol Magazine [§a${SharedSettings.magazines.pistol_magazine_8}§7/§a${SharedSettings.magazines.pistol_magazine_8} Rounds§f]\n§7[Interact to load ammo in]`,
        magazineClass:         MagazineClasses.Pistol,
        magazineType:          Enums.MagazineTypes.DurabilityBased,
        maxAmmo:               SharedSettings.magazines.pistol_magazine_8,
        itemStack:             new ItemStack("yes:pistol_magazine_8", 1),
        fillableByAmmoClasses: [BulletClasses.Normal, BulletClasses.HollowPoint, BulletClasses.ArmorPiercing, BulletClasses.AntiMaterial, BulletClasses.Exploding, BulletClasses.Incendiary]
    }),
    
    ShotgunShell: new Def.Magazine({
        itemTypeId:            Enums.MagazineTypeIds.ShotgunShell,
        name:                  "Shotgun Shell",
        magazineClass:         MagazineClasses.Shotgun,
        magazineType:          Enums.MagazineTypes.StackBased,
        maxAmmo:               64,
        itemStack:             new ItemStack("yes:shotgun_shell", 1),
        fillableByAmmoClasses: []
    }),
}


for(const [type, typeId] of TypeUtil.getIterable(Enums.MagazineTypeIds)) {
    if(typeId === Enums.MagazineTypeIds.None) { continue; }
    Global.magazines.set(typeId, MagazineObjects[type]);
}

export { MagazineObjects };
console.log("Magazines initialized with no errors.");