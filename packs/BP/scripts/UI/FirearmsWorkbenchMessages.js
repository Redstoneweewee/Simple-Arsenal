import { BlockComponentPlayerInteractEvent, Player } from "@minecraft/server";
import * as ui from "@minecraft/server-ui";
import { AmmunitionCraftingObjects, FirearmCraftingObjects, MagazineCraftingObjects } from "../3Lists/CraftingList.js";
import { Crafting } from "../2Definitions/CraftingDefinition.js";
import { MagazineClasses } from "../1Enums/MagazineEnums.js";
import { Global } from "../Global.js";
import { CraftingUtil, SoundsUtil, StringUtil } from "../Utilities.js";
import { FormMarks, FormTitles, ItemFields, packFields } from "./FormStyle.js";
import { openPage } from "./FormStack.js";
import { MaterialGuides } from "../3Lists/MaterialGuideList.js";
import { countItems, getCount, getIngredients, showGuide, showMaterial } from "./MaterialGuideMessages.js";
import { showPremiumForm } from "./PremiumMessage.js";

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
 * One form holds every item of every tab, and the layout switches between them without a new form. Its buttons are, in this order: the tabs
 * and the rows of all tabs. A row is as many items as ROWS says.
 * An item is its name (and the way to the full version), "Craft" (or the way to the guide) and MATERIAL_SLOTS materials. The text of the first one holds everything else about it, see packItem().
 * What isn't used has no text. tools/build_form_ui.py places them by these numbers.
 */
const FIRST_ROW = Tabs.length;
/**
 * How many items the rows of each tab have. The layout has exactly these places, because every one costs time when the form opens.
 * After adding an item: change it here and run tools/build_form_ui.py. A message in the content log says so if they don't match.
 */
const ROWS = [
    [1, 3, 2, 2, 2, 1, 1],
    [2, 1, 2, 2, 1],
    [2]
];
const COLUMNS = 3;
const MATERIAL_SLOTS = 3;
const NAME_PART = 0;
const CRAFT_PART = NAME_PART + 1;
const FIRST_MATERIAL_PART = CRAFT_PART + 1;
const ITEM_SIZE = FIRST_MATERIAL_PART + MATERIAL_SLOTS;
/** The title of a second row of the same group: it stays empty, but takes its room. */
const NO_TITLE = "^";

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
 * The base pack can't craft, so its workbench only leads to the full version.
 * @param {BlockComponentPlayerInteractEvent} eventData 
 */
function onInteract(eventData) {
    const player = eventData.player;
    if(player === undefined) { return; }
    SoundsUtil.playErrorSound(player);
    showPremiumForm(player);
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
            rows.push({ title: i > 0 && name !== "" ? NO_TITLE : name, items: group.slice(i, i + COLUMNS) });
        }
    }
    return rows;
}

/**
 * The stats of a gun as in the inventory, read from its lore (tools/guns/stats.mjs): how many of the five blocks are full. The layout has their names.
 * @param {string} itemTypeId 
 * @returns {number[]} left and right column in turn, empty if it isn't a gun
 */
function getStats(itemTypeId) {
    const lore = Global.firearms.get(itemTypeId)?.statLore.join("") ?? "";
    return [...lore.matchAll(/([A-Z][A-Za-z ]+)[\ue220-\ue22f]*([\ue210-\ue212]+)/g)].map(match => match[2].length);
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
    return isGuest ? `${name.split(" ")[0]} ${size}` : size;
}

/**
 * @param {Player} player 
 * @param {boolean} isGuide - without a workbench: nothing can be crafted
 */
function showWorkbench(player, isGuide) {
    const tabs = isGuide ? GuideTabs : Tabs;
    //What is open when the page shows. Without an item, it is the first one that can be crafted
    let tabIndex = 0, justCrafted = false;
    /** @type {number | undefined} */
    let itemIndex;
    /** What each button belongs to. @type {{ tab: number, item: number, part: number }[]} */
    let places = [];

    const build = () => {
        const counts = countItems(player);
        const form = new ui.ActionFormData().title(FormTitles.Workbench);
        tabs.forEach((tab, t) => form.button((t === tabIndex ? FormMarks.Selected : "") + tab.name));
        places = [];
        tabs.forEach(({ items, grouped }, t) => {
            const rows = makeRows(items, grouped);
            const selected = t === tabIndex && itemIndex !== undefined ? itemIndex : Math.max(0, items.findIndex(item => canCraft(item, counts)));
            //At the workbench the row "First" stays empty
            if(!isGuide && t === 0) { rows.unshift({ title: "", items: [] }); }
            if(rows.length > ROWS[t].length || rows.some((row, r) => row.items.length > ROWS[t][r])) { console.warn(`${tabs[t].name}: change ROWS to [${rows.map(row => row.items.length).join(", ")}] and run tools/build_form_ui.py`); }
            ROWS[t].forEach((columns, r) => {
                for(let column=0; column<columns; column++) {
                    const i = rows[r]?.items[column] ?? -1, item = items[i];
                    for(let part=0; part<ITEM_SIZE; part++) {
                        places.push({ tab: t, item: i, part });
                        if(item === undefined) { form.button(""); }
                    }
                    if(item === undefined) { continue; }
                    const isSelected = i === selected;
                    form.button(packItem(item, { group: rows[r].title, short: shortName(item, grouped), isSelected, isReady: canCraft(item, counts), isGuide }), item.imagePath);
                    addDetails(form, item, counts, { isGuide, justCrafted: justCrafted && t === tabIndex && isSelected });
                }
            });
        });
        justCrafted = false;
        return form;
    };

    /** @param {ui.ActionFormResponse} response */
    const answer = ({ selection = 0 }) => {
        //In our layout the tabs and the items switch without an answer, so these only come from the game's own look
        if(selection < FIRST_ROW) { tabIndex = selection; itemIndex = undefined; return; }
        const { tab, item: index, part } = places[selection - FIRST_ROW];
        const item = tabs[tab].items[index];
        tabIndex = tab;
        itemIndex = item === undefined ? undefined : index;
        if(item === undefined) { return; }
        if(part === NAME_PART && isLocked(item)) { showPremiumForm(player); return; }
        if(part === NAME_PART) { return; }
        if(part === CRAFT_PART && !isGuide && canCraft(item, countItems(player))) { justCrafted = craft(player, item); return; }

        const guide = {
            player,
            name: plainName(item.name).replace("\n", " "),
            imagePath: item.imagePath,
            isLocked: isLocked(item),
            onPremium: showPremiumForm,
            materials: item.craftingItems
        };
        const material = item.craftingItems[part - FIRST_MATERIAL_PART];
        if(material !== undefined) { showMaterial(guide, material.itemTypeId); }
        else if(item === WorkbenchCraftingObject) { showMaterial(guide, item.itemTypeId); } //its recipe, that is all there is to it
        else { showGuide(guide); }
    };
    openPage(player, { build, answer });
}

/**
 * Everything but the workbench itself is crafted in the workbench, which takes the full version.
 * @param {Crafting} item 
 */
function isLocked(item) { return item !== WorkbenchCraftingObject; }

/**
 * Everything about an item that isn't a button of its own: how it looks in the list, the title of its row, its full name and its stats.
 * @param {Crafting} item 
 * @param {{ group: string, short: string, isSelected: boolean, isReady: boolean, isGuide: boolean }} options - group: the title of its row
 */
function packItem(item, { group, short, isSelected, isReady, isGuide }) {
    //S: selected when the form opens, R: all materials are there, B: not craftable, but not dimmed either, L: needs the full version
    const flags = (isSelected ? "S" : "x") + (isReady ? "R" : "x") + (isGuide ? "B" : "x") + (isLocked(item) ? "L" : "x");
    return packFields(ItemFields, { flags, group, short: "_" + short, name: "_" + plainName(item.name) }) + getStats(item.itemTypeId).map(blocks => "_" + blocks).join("");
}

/**
 * The buttons of an item after its name: what the right side shows when it is selected.
 * @param {ui.ActionFormData} form 
 * @param {Crafting} item 
 * @param {Map<string, number>} counts 
 * @param {{ isGuide: boolean, justCrafted: boolean }} options 
 */
function addDetails(form, item, counts, { isGuide, justCrafted }) {
    const ready = !isGuide && canCraft(item, counts);
    const caption = isGuide ? "How to make?" : justCrafted ? (ready ? "Crafted! Again?" : "Crafted! Get more") : (ready ? "Craft" : "How to get these");
    form.button((ready ? FormMarks.Ready : "") + caption);
    for(let i=0; i<MATERIAL_SLOTS; i++) {
        const material = item.craftingItems[i];
        if(material === undefined) { form.button(""); continue; }
        const have = getCount(material.itemTypeId, counts);
        const name = material.amount === 1 ? material.nameNormal : material.namePlural;
        form.button(`${have >= material.amount ? "§a" : "§c"}${have}/${material.amount}§r ${name}`, material.imagePath);
    }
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
function showCraftingGuide(player) { showWorkbench(player, true); }

export { onInteract, showCraftingGuide };
