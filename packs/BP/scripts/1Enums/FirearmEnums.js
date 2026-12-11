
/** 
 * @enum {string}
 * @type {{
 * AK47:         "yes:ak47",
 * AKM:          "yes:akm",
 * M4A1:         "yes:m4a1",
 * AR15:         "yes:ar15",
 * HK417:        "yes:hk417",
 * AWM:          "yes:awm",
 * MK13:         "yes:mk13",
 * P90:          "yes:p90",
 * UMP45:        "yes:ump45",
 * DesertEagle:  "yes:desert_eagle",
 * Remington870: "yes:remington870"
 * }} 
 * */
const FirearmTypeIds = {
   AK47:         "yes:ak47",
   AKM:          "yes:akm",
   M4A1:         "yes:m4a1",
   AR15:         "yes:ar15",
   HK417:        "yes:hk417",
   AWM:          "yes:awm",
   MK13:         "yes:mk13",
   P90:          "yes:p90",
   UMP45:        "yes:ump45",
   DesertEagle:  "yes:desert_eagle",
   Remington870: "yes:remington870"
}


/**
 * @enum {import("@minecraft/server").Vector2}
 * @type {{
 * VeryLow:  { x: 0.1, y: 0.1 },
 * Low:      { x: 0.25, y: 0.13 },
 * Medium:   { x: 0.4, y: 0.2 },
 * High:     { x: 0.5, y: 0.25 },
 * VeryHigh: { x: 0.7, y: 0.3 }
 * }}
 */
const KnockbackAmounts = {
    VeryLow:  { x: 0.1, y: 0.1 },
    Low:      { x: 0.25, y: 0.13 },
    Medium:   { x: 0.4, y: 0.2 },
    High:     { x: 0.5, y: 0.25 },
    VeryHigh: { x: 0.7, y: 0.3 }
}

/** 
 * @enum {string}
 * @type {{
 * Semi:  "semi",
 * Auto:  "auto",
 * Burst: "burst"
 * }} 
 */
const FiringModes = {
    Semi: "semi",
    Auto: "auto",
    Burst: "burst"
}


export { FirearmTypeIds, KnockbackAmounts, FiringModes }