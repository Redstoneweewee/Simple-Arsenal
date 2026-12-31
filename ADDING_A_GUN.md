# Adding a Gun to Simple Arsenal

All a developer needs to add a new gun is **a Blockbench model with anchors** and **one gun definition file**. Everything else (items, blocks, catalog entries, scripts/enums, render controllers, `player.entity.json` wiring, animation controllers, and first/third-person anchor animations) is generated automatically.

## 1. Provide the model & assets

Starting from a finished gun model that wasn't made for this pack? [CONVERTING_A_GUN.md](CONVERTING_A_GUN.md) turns it into the files below.

1. **First/third-person model (with anchors)**:
   - `packs/RP/models/entity/firearm/<gun>/geometry.weeweejuice.<gun>.bbmodel` (containing the `anchor_*` locators: `anchor_grip_right`, `anchor_grip_left`, `anchor_magazine`, `anchor_charge`, `anchor_sight`, `anchor_ads_camera` for first-person ADS eye position, plus `anchor_smack` for P90-style or `anchor_shell_port` for shotgun-style; for ACOG/sniper scopes, group the outer housing under `scope_ads_hide` and add a thin ADS rim bone `scope_ads_ring` so the scope becomes see-through while ADSing)
   - Exported Bedrock geometry: `packs/RP/models/entity/firearm/<gun>/geometry.weeweejuice.<gun>.json`
   - Include `<gun>_muzzle` and `<gun>_shell_eject` locators for muzzle flash & shell casing particles.
2. **Ground/item model**:
   - `packs/RP/models/blocks/ground/firearm/geometry.weeweejuice.<gun>_ground.json` (with a `ground` display transform; its size is set for you)
3. **Textures & sound**:
   - `packs/RP/textures/entity/<gun>_texture.png`
   - `packs/RP/textures/scripting_ui/firearms/<gun>.png` (the icon in inventories and at the workbench, square)
   - Add `"firearm.<gun>_shoot"` to `packs/RP/sounds/sound_definitions.json`.

## 2. Create one gun definition

Create `packs/data/guns/<gun>.json` (copy an existing gun like `packs/data/guns/ak47.json` as a template):

```json
{
  "id": "scar_h",
  "name": "SCAR-H",
  "category": "ars",
  "class": "ar",
  "realLength": 965,
  "scope": "red_dot_1",
  "combat": {
    "firingMode": "Auto",
    "firingRate": 600,
    "normalBulletDamage": 2.5,
    "headshotBulletDamage": 14,
    "pierce": 1,
    "knockback": "High",
    "range": 500,
    "minSpreadDegrees": 0.15,
    "maxSpreadDegrees": 0.75
  },
  "magazine": {
    "magazineClass": "AR",
    "usableAmmoClasses": ["Bullet:Normal", "Bullet:ArmorPiercing"],
    "maxAmmo": 30,
    "defaultMagazine": "ARMagazine30"
  },
  "scopeStats": {
    "slowness": 4,
    "speed": 35,
    "recoilMultiplier": 0.75
  },
  "recoil": {
    "amountPerShot": 7,
    "mainCameraShake": { "min": 0.02, "max": 0.05, "minTime": 0.05, "maxTime": 0.05 }
  },
  "crafting": [
    { "material": "plasticSheet", "amount": 3 },
    { "material": "steelIngot", "amount": 5 }
  ]
}
```

Class defaults (`ar`, `ak`, `smg`, `bolt`, `p90`, `pistol`, `shotgun`) automatically fill in `usesGunUpRun`, `locksSlideOpen`, `equip` (`holster` / `draw` durations in seconds, scaled by gun class size), reload presets/timings, default textures, default shoot sound, residual camera shake, and anchor animation class settings. Shared gun-independent animations (`animation.firearm_equip.json`, `animation.firearm_flavors.json`, `animation.firearm_jump.json`, `animation.firearm_parts.json`) apply to every gun automatically without per-gun generation. Only override what differs.

### How it reloads

`"reloadAnimation"` is the name of the animation that swaps the magazine: `normal`, `tactical`, `knock_away` or `fling` for a magazine from below, `normal`, `tactical` or `throw` for the P90, only `normal` for pistols and single shells. Left out, the class decides (`ar` fling, `ak` knock_away, `smg` knock_away, `bolt` tactical, `p90` normal). See [Reloads](tools/anchor_animations/README.md#reloads).

### How it kicks

`recoil.amountPerShot` decides how strongly the gun moves when it fires, the class decides how: a pistol turns up in the hand, a `bolt` rifle is pushed far back into the shoulder, the others do a bit of both. The class values are `recoilMotion` in `tools/guns/load.mjs`, what each one means is at the top of `tools/guns/recoil.mjs`. To change single values for one gun, add for example `"motion": { "back": 2 }` inside `"recoil"`. While the player looks through a scope the gun gets all of the push, but the reticle and the invisible panel in the ring stop at `SCOPE_ROOM` in the same file, in front of the eye; `check.mjs` measures it. The recoil in `animation.shoot.json` (bones `recoil_pivot` and `firearm`) is written by `build_guns.mjs`; the bolts, hammers and hands in there are still made by hand.

### How big the gun is

`"realLength"` is the length of the real gun in millimetres, with the stock out. It doesn't matter how big the model was drawn: the held gun and the dropped item are both scaled to `realLength` × `BODY_SCALE`. `BODY_SCALE` in `tools/guns/size.mjs` is one number for all guns (1.95, because the Minecraft player is 1.95 times as wide as a person). Change it there and run `node tools/build_guns.mjs` to make every gun bigger or smaller; hands, sights and reloads follow.

### Icon, dropped gun, outline

- The **icon** is a picture. An attachable (`packs/RP/attachables/firearms/<gun>.json`) keeps that picture out of the hand, and shows the dropped model for armor stands and mobs.
- A **dropped gun** is an entity of our own, `yes:dropped_firearm`, that carries the item, because the game would show the flat picture on the ground. `packs/BP/scripts/DroppedFirearms.js` swaps it in and does the picking up.
- The **outline** beside the ammo count is drawn from the dropped model by `tools/guns/pictures.mjs`.

An **attachment** (there are none yet) shows on the last two when these are there:

1. The gun item's dynamic property `attachments`, one character per slot (`packs/BP/scripts/Attachments.js`): `.a.....` is the first attachment of the barrel slot and nothing else.
2. For the dropped gun: a render controller in `syncDroppedFirearms()` in `tools/build_guns.mjs`, shown while `q.property('yes:barrel') == 1`. Its model needs the gun's `weapon_root` bone, with the same pivot and rotation, to float and turn along.
3. For the outline: a picture `packs/RP/textures/ui/sa_gun_<gun>_barrel_a.png`, made with `outline(gun, { model, texture })`. `build_ammo_hud.py` finds it by its name.

## 3. Generate everything

```powershell
node tools/build_guns.mjs              # sync all BP/RP files + generate anchor animations
node tools/build_guns.mjs --no-anim    # fast sync of definitions/scripts/items only
node tools/build_guns.mjs scar_h       # sync definitions + regenerate animations for one gun
```

The workbench and the gun guide have exactly as many places as there are guns, magazines and ammo. After adding one, change `ROWS` in `packs/BP/scripts/UI/FirearmsWorkbenchMessages.js` (the content log says to what) and run `python tools/build_form_ui.py`. More about forms: [FORMS.md](FORMS.md).

## 4. Verify & preview

```powershell
node tools/build_guns.mjs --check      # verify all generated files match packs/data/guns/*.json
node tools/anchor_animations/check.mjs # verify anchor animations, blends, stride, jump & lean
node tools/anchor_animations/preview.mjs preview.png scar_h:hold:0 scar_h:swap scar_h:cock
python -I tests/harness/bds.py test    # run headless BDS GameTests
```

### Generated files (do not edit by hand)
- `packs/BP/items/<gun>.json` & `packs/BP/blocks/firearms/<gun>.json`
- `packs/BP/item_catalog/crafting_item_catalog.json` (equipment firearm groups)
- `packs/BP/scripts/1Enums/FirearmEnums.js` (`FirearmTypeIds`)
- `packs/BP/scripts/3Lists/FirearmsList.js`, `AnimationList.js` (`StaticShootAnimations`), `CraftingList.js` (`FirearmCraftingObjects`), `FlavorList.js`
- `packs/RP/render_controllers/firearms/controller.render.firearms.json`
- `packs/RP/textures/terrain_texture.json` (gun entries)
- `packs/RP/entity/player.entity.json` (gun textures, geometries, scope tags, `v.firearm_index`, `v.firearm_size`, `v.locks_slide_open`, gun animations & render controllers)
- `packs/RP/animation_controllers/controller.animation.firearms.json` & `controller.animation.firearm_layers.json`
- `packs/RP/animations/firearm/generated.<gun>.json` (and new gun entries / bolt-pump arms in `animation.shoot.json`)
- `attachables/firearms/*`, `entity/dropped_firearm.json`, `controller.render.dropped_firearm.json`, `textures/ui/sa_gun_*.png`, the `firearm_*` lines in `item_texture.json` and `ui/hud_screen.json`
- the `ground` display transform in `packs/RP/models/blocks/ground/firearm/*_ground.json` and `.bbmodel` (size and height of the dropped gun)
- `tests/gametest_bp/scripts/generated_guns.js`

## Retiring an item

Items that people may still own can't just be deleted. Take it out of the crafting list and the item catalog, keep its item file (with `menu_category` `none`), and add it to `packs/BP/scripts/Deprecation.js`, which swaps it in players' inventories.
