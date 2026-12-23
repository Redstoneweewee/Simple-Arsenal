// Written by tools/build_guns.mjs (anchor animations) from lib/timelines.mjs. Don't edit it by hand.

/**
 * The guns that don't swap their magazine with the normal animation. Chosen by `reloadAnimation` in packs/data/guns/.
 * ticks is the length of the animation, sounds are the ticks of the sounds in AnimationList.js, in the same order.
 * @type {Record<string, { name: string, ticks: number, sounds: number[] }>}
 */
const ReloadAnimationList = {
    "yes:ak47": {"name":"knock_away","ticks":35,"sounds":[14,31]},
    "yes:akm": {"name":"knock_away","ticks":35,"sounds":[14,31]},
    "yes:m4a1": {"name":"fling","ticks":32,"sounds":[6,27]},
    "yes:ar15": {"name":"knock_away","ticks":35,"sounds":[14,31]},
    "yes:hk417": {"name":"fling","ticks":32,"sounds":[6,27]},
    "yes:mk13": {"name":"tactical","ticks":43,"sounds":[10,37]},
    "yes:awm": {"name":"tactical","ticks":43,"sounds":[10,37]},
    "yes:ump45": {"name":"fling","ticks":32,"sounds":[6,27]}
};

export { ReloadAnimationList };
