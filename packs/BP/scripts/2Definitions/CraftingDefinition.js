
/**
 * @typedef {{
* itemTypeId: string,
* nameNormal: string,
* namePlural: string,
* imagePath:  string,
* hexIcon:    string
* }} CustomMaterialDef
*/

class CustomMaterial {
   /**
    * @param {CustomMaterialDef} def
    */
   constructor(def) {
       this.itemTypeId = def.itemTypeId;
       this.nameNormal = def.nameNormal;
       this.namePlural = def.namePlural;
       this.imagePath  = def.imagePath;
       this.hexIcon    = def.hexIcon;
   }
}

/**
 * @typedef {{
 * customMaterial: CustomMaterialDef,
 * amount:         number
 * }} CraftingItemDef
 */

class CraftingItem {
    /**
     * 
     * @param {CraftingItemDef} def
     */
    constructor(def) {
        this.itemTypeId = def.customMaterial.itemTypeId;
        this.nameNormal = def.customMaterial.nameNormal;
        this.namePlural = def.customMaterial.namePlural;
        this.imagePath  = def.customMaterial.imagePath;
        this.hexIcon    = def.customMaterial.hexIcon;
        this.amount     = def.amount;
    }
}

/**
 * @typedef {{
* itemTypeId:    string,
* name:          string,
* imagePath:     string,
* amount:        number,
* craftingItems: CraftingItem[]
* }} CraftingDef
*/

class Crafting {

    /**
     * @param {CraftingDef} def 
     */
    constructor(def) {
        this.itemTypeId    = def.itemTypeId;
        this.name          = def.name;
        this.imagePath     = def.imagePath;
        this.amount        = def.amount;
        this.craftingItems = def.craftingItems;
    }
}

export { CustomMaterial, CraftingItem, Crafting };