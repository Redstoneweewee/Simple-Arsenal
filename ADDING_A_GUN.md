# Adding a Gun to Simple Arsenal

All a developer needs to add a new gun is **a Blockbench model with anchors** and **one gun definition file**. Everything else (items, blocks, catalog entries, scripts/enums, render controllers, `player.entity.json` wiring, animation controllers, and first/third-person anchor animations) is generated automatically.

## 1. Provide the model & assets

1. **First/third-person model (with anchors)**:
   - `packs/RP/models/entity/firearm/<gun>/geometry.weeweejuice.<gun>.bbmodel` (containing the `anchor_*` locators: `anchor_grip_right`, `anchor_grip_left`, `anchor_magazine`, `anchor_charge`, `anchor_sight`, plus `anchor_smack` for P90-style or `anchor_shell_port` for shotgun-style)
   - Exported Bedrock geometry: `packs/RP/models/entity/firearm/<gun>/geometry.weeweejuice.<gun>.json`
   - Include `<gun>_muzzle` and `<gun>_shell_eject` locators for muzzle flash & shell casing particles.
2. **Ground/item model**:
   - `packs/RP/models/blocks/ground/firearms/geometry.weeweejuice.<gun>_ground.json`
3. **Textures & sound**:
   - `packs/RP/textures/entity/<gun>_texture.png`
   - `packs/RP/textures/scripting_ui/firearms/<gun>.png` (workbench icon)
   - Add `"firearm.<gun>_shoot"` to `packs/RP/sounds/sound_definitions.json`.

## 2. Create one gun definition

Create `packs/data/guns/<gun>.json` (copy an existing gun like `packs/data/guns/ak47.json` as a template):

```json
{
  "id": "scar_h",
  "name": "SCAR-H",
  "category": "ars",
  "class": "ar",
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

Class defaults (`ar`, `ak`, `smg`, `bolt`, `p90`, `pistol`, `shotgun`) automatically fill in `usesGunUpRun`, `locksSlideOpen`, reload presets/timings, default textures, default shoot sound, residual camera shake, and anchor animation class settings. Only override what differs.

## 3. Generate everything

```powershell
node tools/build_guns.mjs              # sync all BP/RP files + generate anchor animations
node tools/build_guns.mjs --no-anim    # fast sync of definitions/scripts/items only
node tools/build_guns.mjs scar_h       # sync definitions + regenerate animations for one gun
```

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
- `packs/RP/entity/player.entity.json` (gun textures, geometries, scope tags, `v.firearm_index`, `v.locks_slide_open`, gun animations & render controllers)
- `packs/RP/animation_controllers/controller.animation.firearms.json` & `controller.animation.firearm_layers.json`
- `packs/RP/animations/firearm/generated.<gun>.json` (and new gun entries / bolt-pump arms in `animation.shoot.json`)
- `tests/gametest_bp/scripts/generated_guns.js`
