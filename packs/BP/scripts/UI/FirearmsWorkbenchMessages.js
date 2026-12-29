import { BlockComponentPlayerInteractEvent, Player } from "@minecraft/server";
import * as ui from "@minecraft/server-ui";
import { AmmunitionCraftingObjects, FirearmCraftingObjects, MagazineCraftingObjects } from "../3Lists/CraftingList.js";
import { Crafting } from "../2Definitions/CraftingDefinition.js";
import { MagazineClasses } from "../1Enums/MagazineEnums.js";
import { Global } from "../Global.js";
import { CraftingUtil, SoundsUtil, StringUtil } from "../Utilities.js";
import { FormMarks, FormTitles, showWhenFree } from "./FormStyle.js";
import { MaterialGuides } from "../3Lists/MaterialGuideList.js";
import { countItems, getCount, getIngredients, showGuide, showMaterial } from "./MaterialGuideMessages.js";

//exported to Customcomponents/Components.js

const Tabs = [
    { name: "Guns",      items: FirearmCraftingObjects,    grouped: true },
    { name: "Magazines", items: MagazineCraftingObjects,   grouped: true },
    { name: "Ammo",      items: AmmunitionCraftingObjects, grouped: false }
];

const WORKBENCH = "yes:firearms_workbench";
/** The workbench itself, which is made at a crafting table. */
const WorkbenchCraftingObject = new Crafting({
    itemTypeId: WORKBENCH,
    name: MaterialGuides[WORKBENCH].name,
    imagePath: MaterialGuides[WORKBENCH].imagePath,
    amount: 1,
    craftingItems: [...getIngredients(WORKBENCH)].map(([itemTypeId, amount]) => {
        const { name, plural, imagePath } = MaterialGuides[itemTypeId];
        return { itemTypeId, nameNormal: name, namePlural: plural ?? name + "s", imagePath, hexIcon: "", amount };
    })
});

/** Away from the workbench, the same screen is a guide: nothing can be crafted, and the workbench itself comes first. */
const GuideTabs = Tabs.map((tab, i) => i === 0 ? { ...tab, items: [WorkbenchCraftingObject, ...tab.items] } : tab);

/**
 * One form shows everything. Its buttons are, in this order: the tabs, "Craft" (without the materials: "How to get these"), the materials of the
 * selected item (always MATERIAL_SLOTS, empty ones have no text), its stats (STAT_SLOTS), and the rows of the open tab.
 * A row is its title and COLUMNS items, empty ones have no text.
 * tools/build_form_ui.py places them by these numbers.
 */
const CRAFT_BUTTON = Tabs.length;
const FIRST_MATERIAL = CRAFT_BUTTON + 1;
const MATERIAL_SLOTS = 5;
const STAT_SLOTS = 10;
const FIRST_ROW = FIRST_MATERIAL + MATERIAL_SLOTS + STAT_SLOTS;
const COLUMNS = 3;

const WORKBENCH_GROUP = "workbench";

/** The titles of the rows, in this order. Magazine types with the same title share a row, other ones come after them, under their own name. */
const GroupNames = {
    [WORKBENCH_GROUP]:         "First",
    [MagazineClasses.AR]:      "AR",
    [MagazineClasses.DMR]:     "DMR",
    [MagazineClasses.SMG]:     "SMG",
    [MagazineClasses.P90]:     "SMG",
    [MagazineClasses.Sniper]:  "Sniper",
    [MagazineClasses.Pistol]:  "Pistol",
    [MagazineClasses.Shotgun]: "Shotgun"
};


/**
 * @param {BlockComponentPlayerInteractEvent} eventData 
 */
function onInteract(eventData) {
    const player = eventData.player;
    if(player === undefined) { return; }
    showWorkbench(player, 0);
}

/**
 * @param {Crafting} item 
 * @param {Map<string, number>} counts 
 */
function canCraft(item, counts) {
    return item.craftingItems.every(material => getCount(material.itemTypeId, counts) >= material.amount);
}

/**
 * The magazine type of a gun or a magazine, "" for ammo. The workbench has its own group.
 * @param {string} itemTypeId 
 * @returns {string}
 */
function getMagazineClass(itemTypeId) {
    if(itemTypeId === WORKBENCH) { return WORKBENCH_GROUP; }
    return Global.firearms.get(itemTypeId)?.magazineAttribute.magazineClass ?? Global.magazines.get(itemTypeId)?.magazineClass ?? "";
}

/** @param {string} magazineClass */
function getGroupName(magazineClass) {
    return GroupNames[magazineClass] ?? magazineClass.toUpperCase();
}

/**
 * Every group gets its own row with a title, so a gun and its magazines are in the same row of their tabs.
 * @param {Crafting[]} items 
 * @param {boolean} grouped 
 * @returns {{ title: string, items: number[] }[]} the numbers of up to COLUMNS items per row
 */
function makeRows(items, grouped) {
    /** @type {Map<string, number[]>} */
    const groups = new Map(grouped ? Object.values(GroupNames).map(name => [name, []]) : []);
    items.forEach((item, i) => {
        const name = grouped ? getGroupName(getMagazineClass(item.itemTypeId)) : "";
        groups.set(name, [...(groups.get(name) ?? []), i]);
    });

    const rows = [];
    for(const [name, group] of groups) {
        for(let i=0; i<group.length; i+=COLUMNS) {
            rows.push({ title: i > 0 && name !== "" ? FormMarks.NoTitle : name, items: group.slice(i, i + COLUMNS) });
        }
    }
    return rows;
}

/**
 * The stats of a gun as in the inventory, read from its lore (tools/guns/stats.mjs): the names, and how many of the five blocks are full.
 * @param {string} itemTypeId 
 * @returns {{ name: string, blocks: number }[]} left and right column in turn, empty if it isn't a gun
 */
function getStats(itemTypeId) {
    const lore = Global.firearms.get(itemTypeId)?.statLore.join("") ?? "";
    return [...lore.matchAll(/([A-Z][A-Za-z ]+)[\ue220-\ue22f]*([\ue210-\ue212]+)/g)].map(match => ({ name: match[1], blocks: match[2].length }));
}

/**
 * "AR Magazine\n[§q30 Rounds§r]" -> "AR Magazine\n30 Rounds"
 * @param {string} name 
 */
function plainName(name) {
    return name.replace(/§./g, "").replace(/\s*\[(.*?)\]/, "\n$1");
}

/**
 * The row already says "AR", so "30 Rounds" is enough for a magazine. A P90 magazine is in the row "SMG" but fits no other SMG: "P90 50 Rounds".
 * @param {Crafting} item 
 * @param {boolean} grouped 
 */
function shortName(item, grouped) {
    const name = plainName(item.name);
    if(!grouped || !name.includes("\n")) { return name; }
    const magazineClass = getMagazineClass(item.itemTypeId), title = GroupNames[magazineClass], size = name.split("\n")[1];
    const isGuest = title !== undefined && Object.keys(GroupNames).find(key => GroupNames[key] === title) !== magazineClass;
    //§r: the layout takes a text that starts with a digit for a number
    return isGuest ? `${name.split(" ")[0]} ${size}` : "§r" + size;
}

/**
 * @param {Player} player 
 * @param {number} tabIndex 
 * @param {{ itemIndex?: number, justCrafted?: boolean, isGuide?: boolean }} [options] - itemIndex: the selected item; without it, the first one that can be crafted
 */
function showWorkbench(player, tabIndex, options = {}) {
    const { itemIndex, justCrafted = false, isGuide = false } = options;
    const tabs = isGuide ? GuideTabs : Tabs;
    const { items, grouped } = tabs[tabIndex];
    const counts = countItems(player);
    const selectedIndex = itemIndex ?? Math.max(0, items.findIndex(item => canCraft(item, counts)));
    const selected = items[selectedIndex];
    const ready = !isGuide && canCraft(selected, counts);

    const form = new ui.ActionFormData().title(FormTitles.Workbench).body(plainName(selected.name));
    tabs.forEach((tab, i) => form.button((i === tabIndex ? FormMarks.Selected : "") + tab.name));
    const caption = isGuide ? "How to make this" : justCrafted ? (ready ? "Crafted! Again?" : "Crafted! Get more") : (ready ? "Craft" : "How to get these");
    form.button((ready ? FormMarks.Ready : "") + caption, selected.imagePath);
    for(let i=0; i<MATERIAL_SLOTS; i++) {
        const material = selected.craftingItems[i];
        if(material === undefined) { form.button(""); continue; }
        const have = getCount(material.itemTypeId, counts);
        const name = material.amount === 1 ? material.nameNormal : material.namePlural;
        form.button(`${have >= material.amount ? "§a" : "§c"}${have}/${material.amount}§r ${name}`, material.imagePath);
    }
    const stats = getStats(selected.itemTypeId);
    for(let i=0; i<STAT_SLOTS; i++) {
        const stat = stats[i];
        if(stat === undefined) { form.button(""); }
        else { form.button(stat.name, `textures/ui/sa_form/bar_${stat.blocks}`); }
    }
    const rows = makeRows(items, grouped);
    for(const row of rows) {
        form.button(row.title);
        for(let column=0; column<COLUMNS; column++) {
            const i = row.items[column];
            if(i === undefined) { form.button(""); continue; }
            form.button((canCraft(items[i], counts) ? FormMarks.Ready : isGuide ? FormMarks.Bright : "") + (i === selectedIndex ? FormMarks.Selected : "") + shortName(items[i], grouped), items[i].imagePath);
        }
    }

    showWhenFree(player, form).then(response => {
        const selection = response.selection;
        if(response.canceled || selection === undefined) { return; }
        if(selection < tabs.length) { showWorkbench(player, selection, { isGuide }); }
        else if(selection === CRAFT_BUTTON && ready) { showWorkbench(player, tabIndex, { itemIndex: selectedIndex, justCrafted: craft(player, selected) }); }
        else if(selection < FIRST_MATERIAL + MATERIAL_SLOTS) {
            const guide = {
                player,
                name: plainName(selected.name).replace("\n", " "),
                imagePath: selected.imagePath,
                materials: selected.craftingItems,
                onBack: () => showWorkbench(player, tabIndex, { itemIndex: selectedIndex, isGuide })
            };
            const material = selected.craftingItems[selection - FIRST_MATERIAL];
            if(material !== undefined) { showMaterial(guide, material.itemTypeId); }
            else if(selected === WorkbenchCraftingObject) { showMaterial(guide, selected.itemTypeId); } //its recipe, that is all there is to it
            else { showGuide(guide); }
        }
        else {
            const place = selection - FIRST_ROW, perRow = 1 + COLUMNS;
            showWorkbench(player, tabIndex, { itemIndex: rows[Math.floor(place / perRow)]?.items[place % perRow - 1] ?? selectedIndex, isGuide });
        }
    });
}

/**
 * @param {Player} player 
 * @param {Crafting} item 
 * @returns {boolean} whether it was crafted
 */
function craft(player, item) {
    //Counted again: the inventory can change while the form is open
    if(canCraft(item, countItems(player)) && CraftingUtil.craftItem(player, item)) {
        player.sendMessage(`§aYou successfully crafted ${StringUtil.reformat(item.name, '§a', true)}!`);
        player.playSound("random.anvil_use");
        return true;
    }
    player.sendMessage(`§cYou don't have enough materials to craft ${StringUtil.reformat(item.name, '§c', true)}!`);
    SoundsUtil.playErrorSound(player);
    return false;
}

/**
 * How to get every gun, without a workbench.
 * @param {Player} player 
 */
function showCraftingGuide(player) {
    showWorkbench(player, 0, { isGuide: true });
}

export { onInteract, showCraftingGuide };
