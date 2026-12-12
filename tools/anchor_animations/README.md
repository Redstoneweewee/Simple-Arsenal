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

Leave the name away to do all guns. Node.js is all it needs. Then look at the result without starting the game, and check it.
`ak47:swap:0.95-1.65` draws a picture every 0.01 s of that part:

```powershell
node tools/anchor_animations/preview.mjs preview.png ak47:hold:0 ak47:swap ak47:cock
```

`'akm:hipfire>swap'` and `'akm:cock>aim'` draw the blend into and out of a reload, as the game does it:

```powershell
node tools/anchor_animations/preview.mjs preview.png 'm4a1:hipfire>swap' 'm4a1:swap>hipfire' 'akm:cock>aim'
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
| `anchor_smack` | P90: where the palm clicks the rear end of the new magazine down |
| `anchor_shell_port` | Remington: where shells go in |

The arm normally comes from the shoulder by itself. Turning a locator turns the arm around the palm by that much.
Moving an anchor never moves the gun, except for `anchor_sight` while aiming.

## Changing how it moves

- `settings.json`: gun positions on screen, weight and overshoot, magazine path, shoulders, eye distance. Per gun, per class,
  or for all.
  `magazine_speed` is the speed curve of a magazine on its way in or out.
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
- No reload clip contains the hold pose. It starts and ends with the gun raised, and the controller blends straight between that and
  whatever the player does: hold, run, hipfire or aim. A cock starts exactly where swap and no_swap end, so it isn't blended at all.
  Only the pistol has `_empty` clips, because its slide stays back (`v.should_cock_on_reload`).
- A blend time belongs to the state that is **left**, so every pose has a twin state (`hold_to_reload_state`, ...) that shows the
  same animation for one frame and leaves with the blend into the reload. The way out is the `blend_transition` of `reload_state` and
  `reload_cock_state`. It can be a curve: time to share of the old pose.
- The game drops a blend that is interrupted and jumps. So `v.reload_blend_out` in `player.entity.json` keeps the controller from
  changing pose again until the blend out of a reload is over. Change it together with that blend; `check.mjs` compares them.
- A bolt on the right side (AK, sniper rifles) is worked by the right hand, a T-handle, slide or the P90's handle by the left one:
  `charge.hand` in `settings.json`.
- The gun follows its poses through a spring, with a push when a magazine comes out or hits home. The push goes the way the magazine
  moves (`push` in `lib/timelines.mjs`), so a tilted gun isn't pushed straight up.
- The shotgun's swap clip plays once per shell. The script flips `yes:reload_restart` at every shell, and the client starts the clip
  over (`v.reload_shell_start`). It must not loop by itself: it would begin another shell while the controller blends out.
- Every reload clip holds its last pose for one more second (`BUFFER` in `lib/clip.mjs`), so that it is still playing while
  the controller blends into the next animation. The time of a reload comes from `scaleDurationToValue` in `FirearmsList.js`: a clip is
  stretched or squeezed into it. So a clip's `length` in `lib/timelines.mjs` and its `duration` in `AnimationList.js` (ticks) have to be equal.
- Movements are written as smooth keys (`catmullrom`, "Smooth" in Blockbench), as few as follow the planned movement closely. The
  game has no Bezier keys. Four things it gets wrong, which `smoothKeys` in `lib/motion.mjs` avoids: a first smooth key, or one after a
  linear key, needs `pre` as well as `post`; smooth keys don't work next to formulas (so the arm tracks in `animation.shoot.json` are
  dense and linear); unevenly spaced keys make the speed jump; and after the last smooth key the curve runs on instead of stopping
  (the P90's magazine came out of the gun again), so every track has equal keys up to the end of the clip.
- The camera of the preview was measured in game, see `tools/blockbench/minecraft_first_person_view.js`.

Order of moves and poses follow public gameplay videos of Modern Warfare (2019): the gun rolls its magazine well towards the left
hand with the muzzle up, the magazine is ripped out, the empty gun rises while the hand is away, the new magazine comes from the
lower left and is seated with a bump, then the charging handle.
