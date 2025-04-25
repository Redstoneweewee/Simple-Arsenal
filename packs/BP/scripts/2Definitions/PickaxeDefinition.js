import { PickaxeObjects } from "../3Lists/PickaxesList";

class Pickaxe {

    /**
     * @param {string} typeId
     * @param {number} speed
     * @param {string} speedTag
     */
    constructor(typeId, speed, speedTag) {
        this.typeId = typeId;
        this.speed = speed;
        this.speedTag = speedTag;
    }


    
    /**
     * @param {string} typeId
     * @param {number} speed
     * @param {string} speedTag
     */
    static addPickaxeToList(typeId, speed, speedTag) {
        const newPickaxe = new Pickaxe(typeId, speed, speedTag);
        PickaxeObjects.set(typeId, newPickaxe);
        //console.log(`added pickaxe ${typeId} to list: speed: ${speed}, speedTag: ${speedTag}`);
    }
}

export { Pickaxe };