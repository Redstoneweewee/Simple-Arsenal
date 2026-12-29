import { EntityComponentTypes, Player } from "@minecraft/server";
import * as ui from "@minecraft/server-ui";
import { AmmunitionCraftingObjects } from "../3Lists/CraftingList.js";
import { MaterialGuides, Stations } from "../3Lists/MaterialGuideList.js";
import { FormMarks, FormTitles, showWhenFree } from "./FormStyle.js";

/**
 * How to get the materials of the workbench: a list of what to collect, a graph of what to make of it, and a page for each material.
 * tools/build_form_ui.py places the buttons by their numbers, so both have the same slots in the same order.
 */
const FIRST_ITEM = 3; //after "Back" and the tabs
const LIST_SLOTS = 16;
const GRAPH_ROWS = 16;
const GRAPH_COLUMNS = 5;
const GRID_SLOTS = 9;
const INGREDIENT_SLOTS = 5;

/**
 * How many of each item the player carries.
 * @param {Player} player 
 * @returns {Map<string, number>}
 */
function countItems(player) {
    const counts = new Map();
    const container = player.getComponent(EntityComponentTypes.Inventory)?.container;
    if(container === undefined) { return counts; }
    for(let i=0; i<container.size; i++) {
        const item = container.getItem(i);
        if(item !== undefined) { counts.set(item.typeId, (counts.get(item.typeId) ?? 0) + item.amount); }
    }
    return counts;
}

/**
 * Like counts.get(), but any kind of wood counts as wood.
 * @param {string} itemTypeId 
 * @param {Map<string, number>} counts 
 */
function getCount(itemTypeId, counts) {
    const anyOf = MaterialGuides[itemTypeId]?.anyOf;
    if(anyOf === undefined) { return counts.get(itemTypeId) ?? 0; }
    let sum = 0;
    for(const [typeId, amount] of counts) { if(anyOf.test(typeId)) { sum += amount; } }
    return sum;
}

/**
 * What goes into one round of crafting.
 * @param {string} itemTypeId 
 * @returns {Map<string, number>} empty if the item can only be found
 */
function getIngredients(itemTypeId) {
    /** @type {Map<string, number>} */
    const ingredients = new Map();
    const recipe = MaterialGuides[itemTypeId]?.recipe;
    if(recipe === undefined) { return ingredients; }
    if(recipe.station === Stations.Workbench) {
        const crafting = AmmunitionCraftingObjects.find(item => item.itemTypeId === itemTypeId);
        crafting?.craftingItems.forEach(material => ingredients.set(material.itemTypeId, material.amount));
        return ingredients;
    }
    for(const letter of recipe.pattern.join("")) {
        const ingredient = recipe.key[letter];
        if(ingredient !== undefined) { ingredients.set(ingredient, (ingredients.get(ingredient) ?? 0) + 1); }
    }
    return ingredients;
}

/**
 * How often to craft it to get the missing ones.
 * @param {string} itemTypeId 
 * @param {number} need 
 * @param {Map<string, number>} counts 
 */
function getRounds(itemTypeId, need, counts) {
    return Math.ceil(Math.max(0, need - getCount(itemTypeId, counts)) / (MaterialGuides[itemTypeId]?.recipe?.amount ?? 1));
}

/**
 * Everything that is needed for the materials, minus what the player already has, down to what has to be found.
 * @param {{ itemTypeId: string, amount: number }[]} materials 
 * @param {Map<string, number>} counts 
 * @returns {Map<string, number>} needed amounts, a product always stands before its ingredients
 */
function makePlan(materials, counts) {
    /** @type {string[]} */
    const order = [];
    /** @param {string} itemTypeId */
    const visit = itemTypeId => {
        if(order.includes(itemTypeId)) { return; }
        for(const ingredient of getIngredients(itemTypeId).keys()) { visit(ingredient); }
        order.push(itemTypeId);
    };
    materials.forEach(material => visit(material.itemTypeId));
    order.reverse();

    const plan = new Map(order.map(itemTypeId => [itemTypeId, 0]));
    materials.forEach(material => plan.set(material.itemTypeId, plan.get(material.itemTypeId) + material.amount));
    for(const itemTypeId of order) {
        const rounds = getRounds(itemTypeId, plan.get(itemTypeId), counts);
        for(const [ingredient, amount] of getIngredients(itemTypeId)) { plan.set(ingredient, plan.get(ingredient) + rounds * amount); }
    }
    for(const [itemTypeId, need] of plan) { if(need === 0) { plan.delete(itemTypeId); } }
    return plan;
}

/**
 * @param {string} itemTypeId 
 * @param {number} need 
 * @param {Map<string, number>} counts 
 */
function amountText(itemTypeId, need, counts) {
    const guide = MaterialGuides[itemTypeId];
    const have = getCount(itemTypeId, counts);
    return `${have >= need ? "§a" : "§c"}${have}/${need}§r ${need === 1 ? guide.name : (guide.plural ?? guide.name + "s")}`;
}

/**
 * @typedef {{
 * player:    Player,
 * name:      string, //what is being crafted
 * imagePath: string,
 * materials: { itemTypeId: string, amount: number }[],
 * onBack:    () => void
 * }} GuideContext
 */

/**
 * The steps as a graph: every row starts on the left with something to collect, and the lines lead to what is made of it, up to the finished item.
 * What the player has is given out from top to bottom, so nothing counts twice. What is complete needs no further steps, so the graph gets smaller.
 * @param {{ itemTypeId: string, amount: number }[]} materials 
 * @param {Map<string, number>} counts 
 * @returns {{ nodes: { itemTypeId: string, need: number, have: number, ready: boolean }[], lines: string[] }[]} rows of GRAPH_COLUMNS places, empty ones are undefined
 */
function makeGraph(materials, counts) {
    /** @type {Map<string, number>} */
    const stock = new Map();
    /** @type {{ nodes: any[], lines: string[] }[]} */
    const rows = [];

    /**
     * @param {[string, number][]} items - what goes into the same thing, which is in the first of their rows
     * @param {number} column 
     * @param {number} firstRow 
     * @returns {{ row: number, haves: number[] }} the next free row, and how many there are of each item
     */
    const place = (items, column, firstRow) => {
        let row = firstRow;
        const haves = items.map(([itemTypeId, need], i) => {
            const left = stock.get(itemTypeId) ?? getCount(itemTypeId, counts);
            const have = Math.min(left, need);
            stock.set(itemTypeId, left - have);

            const start = row;
            rows[start] ??= { nodes: [], lines: [] };
            const node = { itemTypeId, need, have, ready: false };
            rows[start].nodes[column] = node;
            const isLast = i === items.length - 1;
            rows[start].lines[column] = i === 0 ? (isLast ? "one" : "first") : (isLast ? "last" : "middle");

            const rounds = Math.ceil((need - have) / (MaterialGuides[itemTypeId]?.recipe?.amount ?? 1));
            const ingredients = [...getIngredients(itemTypeId)];
            row++;
            if(rounds > 0 && ingredients.length > 0) {
                const below = place(ingredients.map(([ingredient, amount]) => [ingredient, amount * rounds]), column - 1, start);
                node.ready = ingredients.every(([, amount], n) => below.haves[n] >= amount); //enough to make it at least once
                row = below.row;
            }
            if(!isLast) { for(let r=start+1; r<row; r++) { rows[r].lines[column] = "pass"; } }
            return have;
        });
        return { row, haves };
    };
    place(materials.map(material => [material.itemTypeId, material.amount]), GRAPH_COLUMNS - 1, 0);
    return rows;
}

/**
 * The start of the guide: what is still missing first?
 * @param {GuideContext} context 
 */
function showGuide(context) {
    const counts = countItems(context.player);
    const collected = [...makePlan(context.materials, counts)].every(([id, need]) => MaterialGuides[id].recipe !== undefined || getCount(id, counts) >= need);
    if(collected) { showMakeGraph(context); }
    else { showCollectList(context); }
}

/**
 * The top of both screens: "Back" and the two tabs. §r: the layout takes a text that starts with a digit for a number.
 * @param {GuideContext} context 
 * @param {boolean} isGraph 
 */
function makeGuideForm(context, isGraph) {
    return new ui.ActionFormData().title(isGraph ? FormTitles.Graph : FormTitles.Materials).body(`What you need for ${context.name}`)
        .button("Back")
        .button((isGraph ? "" : FormMarks.Selected) + "§r1. Collect")
        .button((isGraph ? FormMarks.Selected : "") + "§r2. Make");
}

/**
 * @param {GuideContext} context 
 * @param {ui.ActionFormData} form 
 * @param {boolean} isGraph 
 * @param {(string | undefined)[]} itemTypeIds - of the buttons after the tabs
 */
function answerGuideForm(context, form, isGraph, itemTypeIds) {
    showWhenFree(context.player, form).then(response => {
        const selection = response.selection;
        if(response.canceled || selection === undefined) { return; }
        const itemTypeId = itemTypeIds[selection - FIRST_ITEM];
        if(selection === 0) { context.onBack(); }
        else if(itemTypeId !== undefined) { showMaterial({ ...context, onBack: () => isGraph ? showMakeGraph(context) : showCollectList(context) }, itemTypeId); }
        else if(selection === 1) { showCollectList(context); }
        else { showMakeGraph(context); }
    });
}

/**
 * Everything that has to be found for one item, what is missing first.
 * @param {GuideContext} context 
 */
function showCollectList(context) {
    const counts = countItems(context.player);
    const plan = makePlan(context.materials, counts);
    /** @param {string} id */
    const isMissing = id => getCount(id, counts) < (plan.get(id) ?? 0);
    const ids = [...plan.keys()].filter(id => MaterialGuides[id].recipe === undefined);
    const list = [...ids.filter(isMissing), ...ids.filter(id => !isMissing(id))];

    const form = makeGuideForm(context, false);
    for(let i=0; i<LIST_SLOTS; i++) {
        if(list[i] === undefined) { form.button(""); }
        else { form.button(amountText(list[i], plan.get(list[i]) ?? 0, counts), MaterialGuides[list[i]].imagePath); }
    }
    answerGuideForm(context, form, false, list);
}

/**
 * Everything that has to be made for one item, step by step from left to right.
 * @param {GuideContext} context 
 */
function showMakeGraph(context) {
    const rows = makeGraph(context.materials, countItems(context.player));
    /** @type {(string | undefined)[]} */
    const itemTypeIds = [];
    const form = makeGuideForm(context, true);
    for(let r=0; r<GRAPH_ROWS; r++) {
        for(let column=0; column<GRAPH_COLUMNS; column++) {
            const node = rows[r]?.nodes[column];
            const line = rows[r]?.lines[column];
            itemTypeIds.push(node?.itemTypeId, undefined);
            if(node === undefined) { form.button(""); }
            else {
                const guide = MaterialGuides[node.itemTypeId];
                const name = node.need === 1 ? guide.name : (guide.plural ?? guide.name + "s");
                form.button(`${node.ready ? FormMarks.Ready : ""}${node.have >= node.need ? "§q" : "§c"}${node.have}/${node.need}§r ${name}`, guide.imagePath);
            }
            if(line === undefined) { form.button(""); }
            else { form.button("x", `textures/ui/sa_form/line_${line}`); }
        }
        itemTypeIds.push(undefined);
        if(rows[r] === undefined) { form.button(""); }
        else if(r === 0) { form.button("x", context.imagePath); }
        else { form.button("x"); }
    }
    answerGuideForm(context, form, true, itemTypeIds);
}

/**
 * How to make or find one material.
 * @param {GuideContext} context 
 * @param {string} itemTypeId 
 */
function showMaterial(context, itemTypeId) {
    const guide = MaterialGuides[itemTypeId];
    const counts = countItems(context.player);
    const need = makePlan(context.materials, counts).get(itemTypeId) ?? 0;
    const have = getCount(itemTypeId, counts);
    const recipe = guide.recipe;
    const rounds = Math.max(1, getRounds(itemTypeId, need, counts));
    const ingredients = [...getIngredients(itemTypeId)];

    const form = new ui.ActionFormData().title(FormTitles.Guide).body(guide.where ?? "");
    form.button("Back");
    const missing = need > have ? ` §c(${need - have} missing)` : "";
    form.button(`${guide.name}\n§7${need > 0 ? `${context.name} needs ${need}, you have ${have}${missing}` : `You have ${have}`}`, guide.imagePath);
    //The grid already shows that it is a crafting table. §r: visible, but without a text
    form.button(recipe === undefined ? "" : recipe.station === Stations.CraftingTable ? "§r" : recipe.station);
    for(let i=0; i<GRID_SLOTS; i++) {
        if(recipe === undefined || recipe.station === Stations.Workbench) { form.button(""); continue; }
        const ingredient = recipe.key[recipe.pattern[Math.floor(i / 3)]?.[i % 3] ?? " "];
        if(ingredient !== undefined) { form.button("§r" + (rounds > 1 ? rounds : ""), MaterialGuides[ingredient].imagePath); }
        else { form.button(recipe.station === Stations.Furnace ? "" : "§r"); }
    }
    if(recipe === undefined) { form.button(""); }
    else { form.button(`x${recipe.amount * rounds}`, guide.imagePath); }
    for(let i=0; i<INGREDIENT_SLOTS; i++) {
        if(ingredients[i] === undefined) { form.button(""); continue; }
        const [ingredient, amount] = ingredients[i];
        form.button(amountText(ingredient, amount * rounds, counts), MaterialGuides[ingredient].imagePath);
    }
    showWhenFree(context.player, form).then(response => {
        const selection = response.selection;
        if(response.canceled || selection === undefined) { return; }
        const ingredient = ingredients[selection - (3 + GRID_SLOTS + 1)];
        if(selection === 0) { context.onBack(); }
        else if(ingredient === undefined) { showMaterial(context, itemTypeId); }
        else { showMaterial({ ...context, onBack: () => showMaterial(context, itemTypeId) }, ingredient[0]); }
    });
}

export { countItems, getCount, getIngredients, showGuide, showMaterial };
