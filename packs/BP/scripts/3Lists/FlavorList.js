// Written by tools/build_guns.mjs (anchor animations) from lib/extras.mjs. Don't edit it by hand.
// The position in FlavorNames, starting with 1, is the value of the player property yes:flavor.
const FlavorNames = ["inspect","flinch","check","fidget_grip","fidget_tap","fidget_lift","fidget_look","fidget_shake"];
/** Small movements while standing still. */
const FidgetNames = ["fidget_grip","fidget_tap","fidget_lift","fidget_look","fidget_shake"];

/**
 * Length in ticks, and the sounds with the tick that they are played at.
 * @type {Record<string, Record<string, { ticks: number, sounds: [number, string][] }>>}
 */
const FlavorList = {
    "yes:ak47": {
        inspect: {"ticks":104,"sounds":[[38,"firearm.ar_reload_magazine_out_medium"],[61,"firearm.ar_reload_magazine_in_medium"]]},
        flinch: {"ticks":12,"sounds":[]},
        check: {"ticks":66,"sounds":[[22,"firearm.ar_reload_magazine_cock_toward_light"],[39,"firearm.ar_reload_magazine_cock_away_light"]]},
        fidget_grip: {"ticks":34,"sounds":[]},
        fidget_tap: {"ticks":38,"sounds":[[13,"firearm.magazine_tap"],[19,"firearm.magazine_tap"]]},
        fidget_lift: {"ticks":36,"sounds":[]},
        fidget_look: {"ticks":42,"sounds":[]},
        fidget_shake: {"ticks":44,"sounds":[]}
    },
    "yes:akm": {
        inspect: {"ticks":104,"sounds":[[38,"firearm.ar_reload_magazine_out_pubg"],[61,"firearm.ar_reload_magazine_in_pubg"]]},
        flinch: {"ticks":12,"sounds":[]},
        check: {"ticks":66,"sounds":[[22,"firearm.ar_reload_magazine_cock_toward_pubg"],[39,"firearm.ar_reload_magazine_cock_away_pubg"]]},
        fidget_grip: {"ticks":34,"sounds":[]},
        fidget_tap: {"ticks":38,"sounds":[[13,"firearm.magazine_tap"],[19,"firearm.magazine_tap"]]},
        fidget_lift: {"ticks":36,"sounds":[]},
        fidget_look: {"ticks":42,"sounds":[]},
        fidget_shake: {"ticks":44,"sounds":[]}
    },
    "yes:m4a1": {
        inspect: {"ticks":104,"sounds":[[38,"firearm.ar_reload_magazine_out_pubg"],[61,"firearm.ar_reload_magazine_in_pubg"]]},
        flinch: {"ticks":12,"sounds":[]},
        check: {"ticks":66,"sounds":[[22,"firearm.ar_reload_magazine_cock_toward_pubg"],[39,"firearm.ar_reload_magazine_cock_away_pubg"]]},
        fidget_grip: {"ticks":34,"sounds":[]},
        fidget_tap: {"ticks":38,"sounds":[[13,"firearm.magazine_tap"],[19,"firearm.magazine_tap"]]},
        fidget_lift: {"ticks":36,"sounds":[]},
        fidget_look: {"ticks":42,"sounds":[]},
        fidget_shake: {"ticks":44,"sounds":[]}
    },
    "yes:ar15": {
        inspect: {"ticks":104,"sounds":[[38,"firearm.ar_reload_magazine_out_medium"],[61,"firearm.ar_reload_magazine_in_medium"]]},
        flinch: {"ticks":12,"sounds":[]},
        check: {"ticks":66,"sounds":[[22,"firearm.ar_reload_magazine_cock_toward_light"],[39,"firearm.ar_reload_magazine_cock_away_light"]]},
        fidget_grip: {"ticks":34,"sounds":[]},
        fidget_tap: {"ticks":38,"sounds":[[13,"firearm.magazine_tap"],[19,"firearm.magazine_tap"]]},
        fidget_lift: {"ticks":36,"sounds":[]},
        fidget_look: {"ticks":42,"sounds":[]},
        fidget_shake: {"ticks":44,"sounds":[]}
    },
    "yes:hk417": {
        inspect: {"ticks":104,"sounds":[[38,"firearm.ar_reload_magazine_out_heavy"],[61,"firearm.ar_reload_magazine_in_heavy"]]},
        flinch: {"ticks":12,"sounds":[]},
        check: {"ticks":66,"sounds":[[22,"firearm.ar_reload_magazine_cock_toward_heavy"],[39,"firearm.ar_reload_magazine_cock_away_heavy"]]},
        fidget_grip: {"ticks":34,"sounds":[]},
        fidget_tap: {"ticks":38,"sounds":[[13,"firearm.magazine_tap"],[19,"firearm.magazine_tap"]]},
        fidget_lift: {"ticks":36,"sounds":[]},
        fidget_look: {"ticks":42,"sounds":[]},
        fidget_shake: {"ticks":44,"sounds":[]}
    },
    "yes:mk13": {
        inspect: {"ticks":96,"sounds":[[47,"firearm.sniper_reload_bolt_pull_toward"],[64,"firearm.sniper_reload_bolt_pull_away"]]},
        flinch: {"ticks":12,"sounds":[]},
        check: {"ticks":72,"sounds":[[24,"firearm.sniper_reload_bolt_pull_toward"],[45,"firearm.sniper_reload_bolt_pull_away"]]},
        fidget_grip: {"ticks":34,"sounds":[]},
        fidget_tap: {"ticks":38,"sounds":[[13,"firearm.magazine_tap"],[19,"firearm.magazine_tap"]]},
        fidget_lift: {"ticks":36,"sounds":[]},
        fidget_look: {"ticks":42,"sounds":[]},
        fidget_shake: {"ticks":44,"sounds":[]}
    },
    "yes:awm": {
        inspect: {"ticks":96,"sounds":[[47,"firearm.awm_reload_bolt_pull_toward"],[64,"firearm.awm_reload_bolt_pull_away"]]},
        flinch: {"ticks":12,"sounds":[]},
        check: {"ticks":72,"sounds":[[24,"firearm.awm_reload_bolt_pull_toward"],[45,"firearm.awm_reload_bolt_pull_away"]]},
        fidget_grip: {"ticks":34,"sounds":[]},
        fidget_tap: {"ticks":38,"sounds":[[13,"firearm.magazine_tap"],[19,"firearm.magazine_tap"]]},
        fidget_lift: {"ticks":36,"sounds":[]},
        fidget_look: {"ticks":42,"sounds":[]},
        fidget_shake: {"ticks":44,"sounds":[]}
    },
    "yes:p90": {
        inspect: {"ticks":92,"sounds":[[39,"firearm.magazine_tap"],[45,"firearm.magazine_tap"]]},
        flinch: {"ticks":12,"sounds":[]},
        check: {"ticks":66,"sounds":[[22,"firearm.p90_reload_cock_toward"],[39,"firearm.p90_reload_cock_away"]]},
        fidget_grip: {"ticks":34,"sounds":[]},
        fidget_tap: {"ticks":38,"sounds":[[13,"firearm.magazine_tap"],[19,"firearm.magazine_tap"]]},
        fidget_lift: {"ticks":36,"sounds":[]},
        fidget_look: {"ticks":42,"sounds":[]},
        fidget_shake: {"ticks":44,"sounds":[]}
    },
    "yes:ump45": {
        inspect: {"ticks":104,"sounds":[[38,"firearm.ar_reload_magazine_out_light"],[61,"firearm.ar_reload_magazine_in_light"]]},
        flinch: {"ticks":12,"sounds":[]},
        check: {"ticks":66,"sounds":[[22,"firearm.ar_reload_magazine_cock_toward_light"],[39,"firearm.ar_reload_magazine_cock_away_light"]]},
        fidget_grip: {"ticks":34,"sounds":[]},
        fidget_tap: {"ticks":38,"sounds":[[13,"firearm.magazine_tap"],[19,"firearm.magazine_tap"]]},
        fidget_lift: {"ticks":36,"sounds":[]},
        fidget_look: {"ticks":42,"sounds":[]},
        fidget_shake: {"ticks":44,"sounds":[]}
    },
    "yes:desert_eagle": {
        inspect: {"ticks":104,"sounds":[[54,"firearm.draw"],[70,"firearm.draw"],[90,"firearm.magazine_tap"]]},
        flinch: {"ticks":12,"sounds":[]},
        check: {"ticks":66,"sounds":[[22,"firearm.pistol_reload_cock_toward"],[39,"firearm.pistol_reload_cock_away"]]},
        fidget_grip: {"ticks":34,"sounds":[]},
        fidget_tap: {"ticks":38,"sounds":[[13,"firearm.magazine_tap"],[19,"firearm.magazine_tap"]]},
        fidget_lift: {"ticks":36,"sounds":[]},
        fidget_look: {"ticks":42,"sounds":[]},
        fidget_shake: {"ticks":44,"sounds":[]}
    },
    "yes:remington870": {
        inspect: {"ticks":96,"sounds":[[40,"firearm.shotgun_reload_cock_toward"],[55,"firearm.shotgun_reload_cock_away"]]},
        flinch: {"ticks":12,"sounds":[]},
        check: {"ticks":55,"sounds":[[16,"firearm.shotgun_reload_cock_toward"],[34,"firearm.shotgun_reload_cock_away"]]},
        fidget_grip: {"ticks":34,"sounds":[]},
        fidget_tap: {"ticks":38,"sounds":[[13,"firearm.magazine_tap"],[19,"firearm.magazine_tap"]]},
        fidget_lift: {"ticks":36,"sounds":[]},
        fidget_look: {"ticks":42,"sounds":[]},
        fidget_shake: {"ticks":44,"sounds":[]}
    }
};

export { FlavorNames, FidgetNames, FlavorList };
