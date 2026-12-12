# Anchor animations

Hold, run, hipfire, aim and reload animations are computed from **anchors** on the gun models: points that say
where a hand goes. Move an anchor, run one command, and every animation of that gun follows, in first and third person.

## Moving an anchor

1. Open `packs/RP/models/entity/firearm/<gun>/geometry.weeweejuice.<gun>.bbmodel` in Blockbench. Anchors are the
   locators named `anchor_...`.
2. Move the locator and save the project. No export is needed, the script reads the `.bbmodel`.
3. From the repository folder:

```powershell
node tools/anchor_animations/generate.mjs ak47
```

Leave the name away to do all guns. Node.js is all it needs. Then look at the result without starting the game, and check it:

```powershell
node tools/anchor_animations/preview.mjs preview.png ak47:hold:0 ak47:swap ak47:cock
```

```powershell
node tools/anchor_animations/check.mjs
```

| Anchor | Meaning |
|---|---|
| `anchor_grip_right` | right hand, always |
| `anchor_grip_left` | left hand whenever it isn't busy (on the pump for the Remington) |
| `anchor_magazine` | where the left hand holds the magazine or shell; travels along with it |
| `anchor_charge` | charging handle, slide or bolt; has to be inside the part that moves |
| `anchor_sight` | lies exactly in the middle of the screen while aiming |
| `anchor_smack` | P90: where the palm hits the new magazine |
| `anchor_shell_port` | Remington: where shells go in |

The arm normally comes from the shoulder by itself. Turning a locator turns the arm around the palm by that much.
Moving an anchor never moves the gun, except for `anchor_sight` while aiming.

## Changing how it moves

- `settings.json`: gun positions on screen, weight and overshoot, magazine path, shoulders, eye distance. Per gun, per class,
  or for all.
  `third.stance` is how far the body stands turned to the right of the gun in third person, so that both arms reach.
- `lib/timelines.mjs`: what happens when. Times marked with a sound belong to
  `packs/BP/scripts/3Lists/AnimationList.js`, change them together.
- `add_anchors.mjs`: the first guess for the anchors. `--reset` puts them back there.

Don't edit `generated.*.json`, the lists in `controller.animation.firearms.json`, or the gun entries and `v.firearm_index`
in `player.entity.json`: the script writes them. In `animation.shoot.json` it writes only the arm tracks of
`mk13`, `awm` and `remington870` `_shoot_with_ammo`.

## Adding a gun

Give the model the usual bones and the anchors above, add the gun to `GUNS` (and `SCOPES` if it isn't a red dot) in `lib/guns.mjs`
and to `settings.json` with a class, give the item the tag `yes:<gun>`, and run `generate.mjs`.

## How it works

- In first person both visible arms (`magazine_leftArm`, `charge_rightArm`) are children of the gun, and all gun movement is in
  `first_person_pivot`. So the hands can't slip off while the game blends between animations. `body_leftArm` and
  `body_rightArm` are hidden. Third person uses the same two arms, with the gun moved by `rightArm_and_firearm`.
- Swaps exist twice: `_empty` ends at the charging handle because a cock follows (`v.should_cock_on_reload`).
- The gun follows its poses through a spring, with a push when a magazine comes out or hits home.
- Keys are dense and linear on purpose: in this game a `catmullrom` key next to a linear one, or next to a formula, misbehaves.
- The camera of the preview was measured in game, see `tools/blockbench/minecraft_first_person_view.js`.

Order of moves and poses follow public gameplay videos of Modern Warfare (2019): the gun rolls its magazine well towards the left
hand with the muzzle up, the magazine is ripped out, the empty gun rises while the hand is away, the new magazine comes from the
lower left and is seated with a bump, then the charging handle.
