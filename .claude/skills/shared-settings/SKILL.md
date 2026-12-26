---
name: shared-settings
description: Tells you where the shared values of Simple Arsenal are and where they apply. Use this skill before you change the gun swing, the crosshair motion, the hipfire time, the fire rate limit, the recoil limit, the length of a reload animation, or the number of bullets in a magazine. Use it also before you add a number that the scripts and the JSON files both need.
---

# Shared settings

This document is in ASD-STE100 Simplified Technical English. Keep it in that style.

This document applies to branch `v0.8-premium` (with anchor animations and gun definitions in `packs/data/guns/`). If the result of the `--check` step is not `ok`, this document is possibly out of date.

## Purpose

Some values are necessary in more than one location. The scripts, the animations, the entities, and the items use the same value. These values have one source file:

`packs/data/shared_settings/settings.yaml`

The tool `tools/shared_settings/apply.mjs` copies each value to all its locations.

## Rules

1. Change a shared value only in `settings.yaml`.
2. Do not change `packs/BP/scripts/SharedSettings.js`. The tool makes this file.
3. Do not change a `v.set_*` value in an entity file. The tool writes these values.
4. Do not write a shared value as a number in a script. Use `SharedSettings.<group>.<name>`.
5. Use only numbers in `settings.yaml`.

## Change a value

1. Find the value in the tables below.
2. Read the "Effect" column and the "Locations" column.
3. Change the value in `settings.yaml`.
4. Run `node tools/shared_settings/apply.mjs`. If `regolith watch` operates, it does this step when you save the file.
5. Run `node tools/shared_settings/apply.mjs --check`. Make sure that the result is `ok`.
6. If you changed `gun_swing` or `crosshair`, run `node tests/crosshair/compare.mjs`.
7. If you changed other values, run `python -I tests/harness/bds.py test`.

## Locations

These short names are in the tables:

| Short name | File |
|---|---|
| Player entity | `packs/RP/entity/player.entity.json` |
| Crosshair entity | `packs/RP/entity/crosshair_entity.json` |
| Player behavior | `packs/BP/entities/player.json` |
| Motion script | `packs/BP/scripts/Crosshair/CrosshairMotion.js` |

### Gun swing

The gun and the crosshair move together when the player walks or sprints.

| Setting | Effect | Locations |
|---|---|---|
| `gun_swing.walk_speed` | The speed of the swing when the player walks, in degrees each second. | Motion script. Player entity and crosshair entity: `v.set_walk_speed`. |
| `gun_swing.sprint_speed` | The speed of the swing when the player sprints. | Motion script. Player entity and crosshair entity: `v.set_sprint_speed`. |
| `gun_swing.start_stop_speed` | How fast the swing starts and stops. A higher value is faster. | Motion script. Player entity and crosshair entity: `v.set_swing_start`. |
| `gun_swing.catch_up_seconds` | The time that the client uses to correct its swing position. | Player entity: `v.set_swing_catch_up`. Crosshair entity: `v.set_swing_catch_up`. |

The player entity calculates `v.stride_angle`. The gun animations use this angle. The server sends the correction in the property `yes:gun_swing`.

If you change a speed, change `WALK_HZ` or `SPRINT_HZ` in `tools/anchor_animations/lib/rig.mjs` also (speed / 360). Then run `node tools/anchor_animations/check.mjs`.

### Crosshair

The server uses these values to aim the bullets. The client uses them to show the crosshair. If the values are different, the bullets do not go to the crosshair.

| Setting | Effect | Locations |
|---|---|---|
| `crosshair.turn_lag_seconds` | The distance that the crosshair stays behind when the player turns. | Motion script. Crosshair entity: `v.set_turn_lag`. |
| `crosshair.turn_smooth_seconds` | The time to start and to stop this movement. | Motion script. Crosshair entity: `v.set_turn_smooth`. |
| `crosshair.turn_lag_max_degrees` | The maximum distance that the crosshair stays behind. | Motion script. Crosshair entity: `v.set_turn_lag_max`. |
| `crosshair.walk_swing_degrees` | The size of the swing when the player walks, and after a shot. | Motion script. Crosshair entity: `v.set_walk_swing`. |
| `crosshair.sprint_swing_degrees` | The size of the swing when the player sprints. | Motion script. Crosshair entity: `v.set_sprint_swing`. |
| `crosshair.gun_up_swing_degrees` | The size of the swing when the player sprints with the gun up. | Motion script. Crosshair entity: `v.set_gun_up_swing`. |
| `crosshair.swing_smooth_seconds` | The time to change from the path of one animation to the path of a different animation. | Motion script. Crosshair entity: `v.set_swing_smooth`. |

The path of the swing is not a setting. The tool `tools/build_guns.mjs` calculates it from the first-person animations. It writes the path in `packs/BP/scripts/Crosshair/GunPaths.js` and in `v.path_x` and `v.path_y` of the crosshair entity. If you change the movement in `tools/anchor_animations`, run `node tools/build_guns.mjs`. Do not change the path directly.

The game shows the crosshair entity two frames after the gun. Thus, `v.sway_shown` in the crosshair entity calculates the position two frames ahead. Do not remove this calculation.

### Hipfire

| Setting | Effect | Locations |
|---|---|---|
| `hipfire.stay_seconds` | The time that the gun stays up after the last shot. | `packs/BP/scripts/Detectors/DirectionDetection.js`. `isInSprintPose()` in `packs/BP/scripts/Crosshair/Crosshair.js`. Player entity: `v.set_hipfire_stay`. |

### Limits

| Setting | Effect | Locations |
|---|---|---|
| `limits.max_firing_rate` | The maximum fire rate of a gun, in rounds each minute. | `packs/BP/scripts/Utilities.js`. Player behavior: range of `yes:firearm_fire_rate`. |
| `limits.max_recoil` | The maximum recoil value. | `packs/BP/scripts/Utilities.js`. Player behavior: range of `yes:recoil`. |

CAUTION: The range in the player behavior must not be less than the limit in the script. If it is less, the game shows an error.

### Magazines

The tool reads `packs/data/guns/*.json` to find every gun that uses each magazine.

| Setting | Default magazine for |
|---|---|
| `magazines.ar_magazine_30` | AK-47, AKM, M4A1 |
| `magazines.ar_magazine_50` | None by default |
| `magazines.dmr_magazine_15` | AR-15, HK417 |
| `magazines.smg_magazine_24` | UMP45 |
| `magazines.p90_magazine_50` | P90 |
| `magazines.sniper_magazine_3` | MK13 |
| `magazines.sniper_magazine_6` | AWM |
| `magazines.pistol_magazine_8` | Desert Eagle |

Each of these values applies to:

- `packs/BP/scripts/3Lists/MagazinesList.js`: the maximum ammunition and the name.
- `packs/BP/scripts/3Lists/FirearmsList.js`: `maxMagazineAmmoCount` (generated by `tools/build_guns.mjs`).
- `packs/BP/scripts/3Lists/CraftingList.js`: the name in the workbench.
- `packs/BP/items/magazines/`: `max_durability` and the name.
- `packs/BP/items/empty_magazines/`: the name.
- `packs/data/guns/<gun>.json`: `magazine.maxAmmo`. After a change, run `node tools/build_guns.mjs`: the stat panel shows the magazine size and DPS.

The setting name is the item identifier. Do not change the identifier when you change the number. Players would lose the items that they have.

## Add a shared value

Do this only if two or more locations use the same value.

1. Add the value to a group in `settings.yaml`. Add a short comment.
2. In a script, import `SharedSettings` and use `SharedSettings.<group>.<name>`.
3. For a JSON file, add a line to `targets()` in `tools/shared_settings/apply.mjs`. For an entity file, add a `v.set_*` variable to `initialize`.
4. Add the value to a table in this document.
5. Run the tool. Then run the tool with `--check`.

## Problems

| Message | Cause | Solution |
|---|---|---|
| `has 2.5, but ... gives 2.25` | A person changed the number directly in the file. | If the file is correct, write its value in `settings.yaml`. If `settings.yaml` is correct, run the tool with `--force`. |
| `was found 0 times instead of 1 time` | The text near the number changed, or the animation has a different name. | Correct the search pattern in `targets()`. |
| `doesn't explain` | This document does not contain the setting. | Add the setting to a table. |
