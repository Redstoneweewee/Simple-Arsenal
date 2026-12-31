/**
 * How to make or find every material of the workbench, down to ores and trees. Shown by UI/MaterialGuideMessages.js.
 * tools/check_material_guide.py compares it with our recipes and with the files of the installed Minecraft.
 */

const Stations = {
    CraftingTable: "Crafting table",
    Furnace:       "Furnace",
    Workbench:     "Firearms Workbench"
};

/**
 * @typedef {{
 * station: string,
 * pattern: string[],            //rows of the crafting grid, a space is an empty place
 * key:     Record<string, string>,
 * amount:  number               //how many you get
 * }} GuideRecipe
 *
 * @typedef {{
 * name:      string,
 * plural?:   string,            //without it: name + "s"
 * imagePath: string,
 * recipe?:   GuideRecipe,
 * where?:    string,            //where to find it, or another way to get it
 * anyOf?:    RegExp             //other items that do as well, such as every kind of wood
 * }} MaterialGuide
 */

/** @type {(pattern: string[], key: Record<string, string>, amount?: number) => GuideRecipe} */
const craft = (pattern, key, amount = 1) => ({ station: Stations.CraftingTable, pattern, key, amount });
/** @type {(itemTypeId: string) => GuideRecipe} */
const smelt = itemTypeId => ({ station: Stations.Furnace, pattern: ["   ", " # "], key: { "#": itemTypeId }, amount: 1 });

/** @type {Record<string, MaterialGuide>} */
const MaterialGuides = {
    "yes:firearms_workbench": {
        name: "Firearms Workbench",
        imagePath: "textures/ui/sa_form/workbench",
        recipe: craft(["---", "|#|", "| |"], { "-": "minecraft:wood", "|": "minecraft:iron_ingot", "#": "minecraft:iron_block" }),
        where: "Crafting guns in it takes the Premium version. It's FREE! §6wardenmods.com/guns"
    },

    //---------------- Our own ----------------
    "yes:polished_wood_plate": {
        name: "Polished Wood Plate",
        imagePath: "textures/items/polished_wood_plate",
        recipe: craft([" X ", "X#X", " | "], { "X": "minecraft:honeycomb", "#": "minecraft:wood", "|": "minecraft:brush" }),
        where: "Brushes do not stack, so put them in one after the other."
    },
    "yes:plastic_sheet": {
        name: "Plastic Sheet",
        imagePath: "textures/items/plastic_sheet",
        recipe: craft(["XXX", "SOS", "XCX"], { "X": "minecraft:resin_brick", "S": "minecraft:string", "O": "minecraft:slime_ball", "C": "minecraft:charcoal" })
    },
    "yes:kevlar_sheet": {
        name: "Kevlar Sheet",
        imagePath: "textures/items/kevlar_sheet",
        recipe: craft(["SLS", "PLP", "HLH"], { "S": "minecraft:string", "L": "minecraft:leather", "P": "minecraft:phantom_membrane", "H": "minecraft:honeycomb" })
    },
    "yes:aluminum_ingot": {
        name: "Aluminum Ingot",
        imagePath: "textures/items/aluminum_ingot",
        recipe: craft(["I", "A", "B"], { "I": "minecraft:iron_ingot", "A": "yes:raw_aluminum", "B": "minecraft:blaze_powder" })
    },
    "yes:steel_ingot": {
        name: "Steel Ingot",
        imagePath: "textures/items/steel_ingot",
        recipe: craft(["IAI", "QCQ", "IAI"], { "I": "minecraft:iron_ingot", "A": "minecraft:amethyst_shard", "Q": "minecraft:quartz", "C": "minecraft:coal" })
    },
    "yes:titanium_ingot": {
        name: "Titanium Ingot",
        imagePath: "textures/items/titanium_ingot",
        recipe: craft(["III", "PTP", "NTN"], { "I": "minecraft:iron_ingot", "P": "minecraft:prismarine_shard", "T": "yes:raw_titanium", "N": "minecraft:netherite_scrap" }, 2)
    },
    "yes:raw_aluminum": {
        name: "Raw Aluminum",
        plural: "Raw Aluminum",
        imagePath: "textures/items/raw_aluminum",
        where: "Mine aluminum ore with an iron pickaxe or better.\n\nIt is underground from Y -64 to Y 62, with about twice as much below Y 0.\n\nJungles, savannas, badlands, mangrove swamps and lush caves have the most."
    },
    "yes:raw_titanium": {
        name: "Raw Titanium",
        plural: "Raw Titanium",
        imagePath: "textures/items/raw_titanium",
        where: "Mine deepslate titanium ore with a diamond or netherite pickaxe.\n\nIt is deep underground, from Y -64 to Y -1.\n\nWindswept hills, deserts, beaches and badlands have the most."
    },
    "yes:bullet": {
        name: "Bullet",
        imagePath: "textures/scripting_ui/ammunition/bullet",
        recipe: { station: Stations.Workbench, pattern: [], key: {}, amount: 64 } //its materials come from the crafting list
    },
    "yes:shotgun_shell": {
        name: "Shotgun Shell",
        imagePath: "textures/scripting_ui/ammunition/shotgun_shell",
        recipe: { station: Stations.Workbench, pattern: [], key: {}, amount: 32 }
    },

    //---------------- Minecraft's, made ----------------
    "minecraft:iron_ingot": {
        name: "Iron Ingot",
        imagePath: "textures/items/iron_ingot",
        recipe: smelt("minecraft:raw_iron"),
        where: "Many chests have some too, for example in villages, mineshafts and shipwrecks."
    },
    "minecraft:iron_block": {
        name: "Iron Block",
        imagePath: "textures/blocks/iron_block",
        recipe: craft(["###", "###", "###"], { "#": "minecraft:iron_ingot" })
    },
    "minecraft:copper_ingot": {
        name: "Copper Ingot",
        imagePath: "textures/items/copper_ingot",
        recipe: smelt("minecraft:raw_copper"),
        where: "Drowned, the zombies under water, sometimes drop one too."
    },
    "minecraft:netherite_scrap": {
        name: "Netherite Scrap",
        plural: "Netherite Scrap",
        imagePath: "textures/items/netherite_scrap",
        recipe: smelt("minecraft:ancient_debris"),
        where: "Chests in bastions can have some too."
    },
    "minecraft:resin_brick": {
        name: "Resin Brick",
        imagePath: "textures/items/resin_brick",
        recipe: smelt("minecraft:resin_clump")
    },
    "minecraft:charcoal": {
        name: "Charcoal",
        plural: "Charcoal",
        imagePath: "textures/items/charcoal",
        recipe: smelt("minecraft:oak_log")
    },
    "minecraft:blaze_powder": {
        name: "Blaze Powder",
        plural: "Blaze Powder",
        imagePath: "textures/items/blaze_powder",
        recipe: craft(["#"], { "#": "minecraft:blaze_rod" }, 2)
    },
    "minecraft:brush": {
        name: "Brush",
        plural: "Brushes",
        imagePath: "textures/items/brush",
        recipe: craft(["X", "#", "|"], { "X": "minecraft:feather", "#": "minecraft:copper_ingot", "|": "minecraft:stick" })
    },
    "minecraft:stick": {
        name: "Stick",
        imagePath: "textures/items/stick",
        recipe: craft(["A", "A"], { "A": "minecraft:oak_planks" }, 4)
    },
    "minecraft:oak_planks": {
        name: "Planks",
        plural: "Planks",
        imagePath: "textures/blocks/planks_oak",
        recipe: craft(["#"], { "#": "minecraft:oak_log" }, 4),
        anyOf: /^minecraft:\w+_planks$/
    },
    "minecraft:wood": {
        name: "Wood",
        plural: "Wood",
        imagePath: "textures/blocks/log_oak",
        recipe: craft(["##", "##"], { "#": "minecraft:oak_log" }, 3),
        where: "This is the block with bark on every side. Any kind of tree works.",
        anyOf: /^minecraft:(\w+_)?wood$/
    },

    //---------------- Minecraft's, found ----------------
    "minecraft:oak_log": {
        name: "Log",
        imagePath: "textures/blocks/log_oak",
        where: "Chop down trees. Any kind works.",
        anyOf: /^minecraft:(?!stripped_)\w+_log$/
    },
    "minecraft:raw_iron": {
        name: "Raw Iron",
        plural: "Raw Iron",
        imagePath: "textures/items/raw_iron",
        where: "Mine iron ore with a stone pickaxe or better.\n\nMost of it is around Y 16, and high up in mountains, best around Y 232."
    },
    "minecraft:raw_copper": {
        name: "Raw Copper",
        plural: "Raw Copper",
        imagePath: "textures/items/raw_copper",
        where: "Mine copper ore with a stone pickaxe or better.\n\nIt is from Y -16 to Y 112, most of it around Y 48. Dripstone caves have the biggest veins."
    },
    "minecraft:coal": {
        name: "Coal",
        plural: "Coal",
        imagePath: "textures/items/coal",
        where: "Mine coal ore with any pickaxe.\n\nMost of it is around Y 96, and in mountains above Y 136."
    },
    "minecraft:quartz": {
        name: "Nether Quartz",
        plural: "Nether Quartz",
        imagePath: "textures/items/quartz",
        where: "Mine nether quartz ore with any pickaxe. It is almost everywhere in the Nether.\n\nPiglins sometimes trade it for gold ingots."
    },
    "minecraft:ancient_debris": {
        name: "Ancient Debris",
        plural: "Ancient Debris",
        imagePath: "textures/blocks/ancient_debris_side",
        where: "Mine it in the Nether with a diamond or netherite pickaxe.\n\nIt is rare and hidden inside the rock, most of it around Y 15.\n\nChests in bastions can have some too."
    },
    "minecraft:amethyst_shard": {
        name: "Amethyst Shard",
        imagePath: "textures/items/amethyst_shard",
        where: "Break large amethyst clusters with a pickaxe. Each one drops 4.\n\nThey grow in amethyst geodes, from Y -58 to Y 30. Look for a round shell of smooth basalt.\n\nLeave the budding amethyst blocks standing: new clusters grow on them."
    },
    "minecraft:gunpowder": {
        name: "Gunpowder",
        plural: "Gunpowder",
        imagePath: "textures/items/gunpowder",
        where: "Kill creepers. Each one drops 0 to 2.\n\nGhasts and witches drop it too, and chests in shipwrecks and desert pyramids can have some."
    },
    "minecraft:honeycomb": {
        name: "Honeycomb",
        imagePath: "textures/items/honeycomb",
        where: "Use shears on a bee nest or beehive that drips with honey. You get 3 each time.\n\nBee nests hang on trees, for example in meadows, plains and flower forests.\n\nPut a lit campfire below it first, so the bees stay calm."
    },
    "minecraft:feather": {
        name: "Feather",
        imagePath: "textures/items/feather",
        where: "Kill chickens. Each one drops 0 to 2.\n\nChests in shipwrecks and villages can have some too."
    },
    "minecraft:string": {
        name: "String",
        plural: "String",
        imagePath: "textures/items/string",
        where: "Kill spiders. Each one drops 0 to 2.\n\nOr cut cobwebs with a sword, for example in mineshafts."
    },
    "minecraft:slime_ball": {
        name: "Slimeball",
        imagePath: "textures/items/slimeball",
        where: "Kill the smallest slimes. Each one drops 0 to 2.\n\nSlimes come out at night in swamps, and below Y 40 in some places of the world."
    },
    "minecraft:resin_clump": {
        name: "Resin Clump",
        imagePath: "textures/items/resin_clump",
        where: "Find a pale garden and wait for the night. Hit a creaking: resin clumps then grow on the tree with its creaking heart.\n\nBreaking the creaking heart drops some too, and so do chests in woodland mansions."
    },
    "minecraft:leather": {
        name: "Leather",
        plural: "Leather",
        imagePath: "textures/items/leather",
        where: "Kill cows. Each one drops 0 to 2.\n\nHorses, llamas, mooshrooms and hoglins drop it too. You can also craft it from 4 rabbit hides."
    },
    "minecraft:phantom_membrane": {
        name: "Phantom Membrane",
        imagePath: "textures/items/phantom_membrane",
        where: "Kill phantoms. Each one drops 0 or 1.\n\nThey attack at night under the open sky if you have not slept for 3 days."
    },
    "minecraft:blaze_rod": {
        name: "Blaze Rod",
        imagePath: "textures/items/blaze_rod",
        where: "Kill blazes. Each one drops 0 or 1.\n\nThey live in fortresses in the Nether."
    },
    "minecraft:prismarine_shard": {
        name: "Prismarine Shard",
        imagePath: "textures/items/prismarine_shard",
        where: "Kill guardians. Each one drops 0 to 2.\n\nThey swim around ocean monuments, in deep oceans."
    }
};

export { MaterialGuides, Stations };
