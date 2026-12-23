/**
 * The true/false player properties that the resource pack needs. An entity can only have 32 properties, so they share one number: "yes:flags".
 * The position in this list is the bit: the first one is worth 1, then 2, 4, 8, ...
 * Molang numbers are only exact up to 24 bits, so there can't be more than 24 flags.
 *
 * Add new ones at the end, then run tools/build_guns.mjs: it writes the bits into the resource pack, the range in entities/player.json and the tests.
 * The names are the ones in Global.PlayerDynamicProperties.animation.
 */
const PlayerFlags = [
    "outlines_active",
    "has_offhand_magazine",
    "firearm_has_ammo",
    "should_open_cock_on_reload",
    "should_cock_on_reload",
    "is_aiming",
    "is_shooting",
    "is_reloading",
    "should_start_cock",
    "reload_restart",
    "uses_gun_up_run"
];

export { PlayerFlags };
