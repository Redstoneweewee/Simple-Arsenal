import { PickaxeObjects } from "../3Lists/PickaxesList";

class Pickaxe {

    /**
     * @param {{
     * typeId:   string,
     * speed:    number,
     * speedTag: string
     * }} def
     */
    constructor(def) {
        this.typeId   = def.typeId;
        this.speed    = def.speed;
        this.speedTag = def.speedTag;
    }


    
    /**
     * @param {Pickaxe} def
     */
    static addPickaxeToList(def) {
        const newPickaxe = new Pickaxe(def);
        PickaxeObjects.set(def.typeId, newPickaxe);
        //console.log(`added pickaxe ${typeId} to list: speed: ${speed}, speedTag: ${speedTag}`);
    }
}

export { Pickaxe };