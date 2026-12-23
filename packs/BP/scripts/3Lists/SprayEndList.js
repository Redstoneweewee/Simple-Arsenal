// Written by tools/build_guns.mjs from tools/build_shoot_audio.py --plan. Don't edit it by hand.
// For each auto gun (item id without namespace): the ages in ms of the latest shot that the end sounds
// firearm.<gun>_end_<k> (and _end_<k>_fp) start at. The spray is cut on a tick, so the age is always one of these
// or close to one. Age 0 starts with a shot's crack.
const SprayEndAgesMs = {
    "ak47": [
        0,
        50,
        100
    ],
    "akm": [
        0,
        50,
        100
    ],
    "m4a1": [
        0,
        12.5,
        25,
        37.5,
        50,
        62.5
    ],
    "hk417": [
        0,
        50,
        100,
        150,
        200
    ],
    "p90": [
        0,
        50
    ],
    "ump45": [
        0,
        5.5556,
        11.1111,
        16.6667,
        22.2222,
        27.7778,
        33.3333,
        38.8889,
        44.4444,
        50,
        55.5556,
        61.1111,
        66.6667,
        72.2222,
        77.7778,
        83.3333,
        88.8889,
        94.4444,
        100,
        105.5556,
        111.1111
    ]
};

// Every spray and end sound file, played once at no volume when a player joins: Minecraft loads a sound file the first
// time it plays and starts it late, which left a silent gap between the spray and its end sound.
const SprayWarmUpSoundIds = [
    "firearm.ak47_spray_v0",
    "firearm.ak47_spray_v1",
    "firearm.ak47_spray_v2",
    "firearm.ak47_spray_v3",
    "firearm.ak47_end_0_fp",
    "firearm.ak47_end_1_fp",
    "firearm.ak47_end_2_fp",
    "firearm.akm_spray_v0",
    "firearm.akm_spray_v1",
    "firearm.akm_spray_v2",
    "firearm.akm_spray_v3",
    "firearm.akm_end_0_fp",
    "firearm.akm_end_1_fp",
    "firearm.akm_end_2_fp",
    "firearm.m4a1_spray_v0",
    "firearm.m4a1_spray_v1",
    "firearm.m4a1_spray_v2",
    "firearm.m4a1_spray_v3",
    "firearm.m4a1_end_0_fp",
    "firearm.m4a1_end_1_fp",
    "firearm.m4a1_end_2_fp",
    "firearm.m4a1_end_3_fp",
    "firearm.m4a1_end_4_fp",
    "firearm.m4a1_end_5_fp",
    "firearm.hk417_spray_v0",
    "firearm.hk417_spray_v1",
    "firearm.hk417_spray_v2",
    "firearm.hk417_spray_v3",
    "firearm.hk417_end_0_fp",
    "firearm.hk417_end_1_fp",
    "firearm.hk417_end_2_fp",
    "firearm.hk417_end_3_fp",
    "firearm.hk417_end_4_fp",
    "firearm.p90_spray_v0",
    "firearm.p90_spray_v1",
    "firearm.p90_spray_v2",
    "firearm.p90_spray_v3",
    "firearm.p90_end_0_fp",
    "firearm.p90_end_1_fp",
    "firearm.ump45_spray_v0",
    "firearm.ump45_spray_v1",
    "firearm.ump45_spray_v2",
    "firearm.ump45_spray_v3",
    "firearm.ump45_end_0_fp",
    "firearm.ump45_end_1_fp",
    "firearm.ump45_end_2_fp",
    "firearm.ump45_end_3_fp",
    "firearm.ump45_end_4_fp",
    "firearm.ump45_end_5_fp",
    "firearm.ump45_end_6_fp",
    "firearm.ump45_end_7_fp",
    "firearm.ump45_end_8_fp",
    "firearm.ump45_end_9_fp",
    "firearm.ump45_end_10_fp",
    "firearm.ump45_end_11_fp",
    "firearm.ump45_end_12_fp",
    "firearm.ump45_end_13_fp",
    "firearm.ump45_end_14_fp",
    "firearm.ump45_end_15_fp",
    "firearm.ump45_end_16_fp",
    "firearm.ump45_end_17_fp",
    "firearm.ump45_end_18_fp",
    "firearm.ump45_end_19_fp",
    "firearm.ump45_end_20_fp"
];

export { SprayEndAgesMs, SprayWarmUpSoundIds };
