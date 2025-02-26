import { ItemStack } from "@minecraft/server"
import { AmmoTypes } from "./FirearmDefinition";

class Magazine {
    /**
     * 
     * @param {string} tag 
     * @param {string} name 
     * @param {string} ammoType 
     * @param {number} maxAmmo 
     * @param {ItemStack} itemStack 
     * @param {Boolean} scaleReloadTimeWithAmmo
     */
    constructor(tag, name, ammoType, maxAmmo, itemStack, scaleReloadTimeWithAmmo) {
        this.tag       = tag;
        this.name  = name;
        this.ammoType  = ammoType;
        this.maxAmmo   = maxAmmo;
        this.itemStack = itemStack;
        this.scaleReloadTimeWithAmmo = scaleReloadTimeWithAmmo;
    }
}


export { Magazine };