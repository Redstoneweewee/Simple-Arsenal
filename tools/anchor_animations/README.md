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

`third:ak47:run_high` and `third-front:ak47:draw` show the whole player from the side or from the front:

```powershell
node tools/anchor_animations/preview.mjs preview.png ak47:run_high third:ak47:run_high
node tools/anchor_animations/preview.mjs lift.png 'ak47:run>run_high' 'third:ak47:run>run_high' 'third-front:ak47:run_high>hold'
node tools/anchor_animations/preview.mjs stride.png third:all:run_high:0,0.25,0.5,0.75
```

Use `ak47:walk@0.86` or `third:ak47:walk@0.86` to preview the hold pose in motion at 86% movement weight.
Walking times are seconds. Without a weight, `walk` uses full speed.

For `run` and `run_high`, times from 0 to 1 cover one stride. Blends use seconds. The preview shows
the upper body on a simplified player with static legs. It does not simulate the game's camera or terrain.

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

## Extras

Animations that are only for show. All but the first two are in `lib/extras.mjs`.

| What | When | Where to change it |
|---|---|---|
| Run with the gun up (`run_high`) | after 1 s of sprinting, with guns that have `usesGunUpRun: true` in `FirearmsList.js` | `swing` in `settings.json`, `run_time` in the controller |
| Jump and landing | in the air and when landing | `v.jump_*` in `player.entity.json`, `animation.firearm_jump.json` |
| Settling | after every change of pose | `v.settle...` in `player.entity.json`, `animation.firearm_jump.json` |
| Draw | when a gun is taken in hand | `draw` in `settings.json` |
| Inspect | left click with a full magazine (double left click with the HK417 and MK13), and by itself now and then | `inspect...` in `lib/extras.mjs` |
| Check | pulling the trigger without ammunition | `check` in `lib/extras.mjs` |
| `fidget_...` | standing still for 6 to 15 s | `lib/extras.mjs`; how often: `Flavor.js` |

- The script (`packs/BP/scripts/Flavor.js`) says which one plays through the property `yes:flavor`. Shooting, aiming, reloading,
  sprinting or another item ends it at once. `generate.mjs` writes their lengths and sounds to `3Lists/FlavorList.js`.
- The small movements never look the same twice: the script picks them at random, each plays at a random speed (`v.flavor_rate`), and
  the gun drifts a little towards random points the whole time (`v.nudge_*`).
- Draw, jump, settling and drift are added on top of every other pose, in `controller.animation.firearm_layers.json`.
- **Run with the gun up and draw: the gun, the right hand and its arm are one solid piece.** They turn around the elbow in first person
  and around the real shoulder in third person, because players have no elbows. The arm bone is turned from a joint 8 units away from
  the palm, so the more the arm turns against the gun between two poses, the further the hand leaves the grip halfway through a blend.
  `check.mjs` allows 1 unit. The shoulder `run_right` keeps that small in first person, the raised `hand` in third person.

The sprint uses the same stride clock for the arms, torso and head. `v.stride_angle` in `player.entity.json`
advances at 1.8 cycles per second at full sprint and 1.35 while walking at full weight. Only elapsed
player time counts, so repeated evaluations at the same timestamp cannot advance the wave. The small player that the game draws in the
corner while sprinting runs the same expressions with a slightly different `q.life_time`; it must not touch the clock, or the sprint
runs too fast (1.7 times was measured in game). After a stall the arms advance by at most 50 ms instead of catching up in a single frame. A smoothed
speed controls both cadence and amplitude.
The generator samples a full turn and fits sine and cosine terms for the stride and each footfall. In `swing`,
`back` controls the outward sweep, `pass` shapes the return path, `step` adds lift twice per stride and
`delay` shifts the free arm in degrees. Third person has its own offsets around the shoulder.

## Adding a gun

Give the model the usual bones and the anchors above, create one definition file at `packs/data/guns/<gun>.json`, and run:

```powershell
node tools/build_guns.mjs
```

See [ADDING_A_GUN.md](../../ADDING_A_GUN.md) for the full guide. `tools/anchor_animations/settings.json` holds only `defaults` and `classes`; per-gun overrides live in `packs/data/guns/<gun>.json` under `"animations"`.

## How it works

- In first person both visible arms (`magazine_leftArm`, `charge_rightArm`) are children of the gun, and all gun movement is in
  `first_person_pivot`. So the hands can't slip off while the game blends between animations. `body_leftArm` and
  `body_rightArm` are hidden. In third person `rightArm_and_firearm` moves the gun and its right arm.
  `body_leftArm` swings from the shoulder independently. The generator solves its rotation and length from
  the left palm in body space. Additive draw and shot layers keep the underlying arm length.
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
- The gun carries speed through intermediate poses on axes that continue in the same direction. It follows those poses through a spring, with a push when a magazine comes out or hits home. The push goes the way the magazine
  moves (`push` in `lib/timelines.mjs`), so a tilted gun isn't pushed straight up.
- What keeps the movement fluid: the gun never stands still (`drift` in `settings.json`); turning and moving don't arrive at the same
  time (`pace` in `spring`); the gun leans in before each contact (`near` in `lib/timelines.mjs`) and gives way after it; the old
  magazine is flung to the left (`fling`). A blend can't overshoot, so `v.settle` adds a small sway after it. The swaying
  while holding the gun must not turn it further to the side or up: the crosshair follows those turns.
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
lower left and is seated with a bump, then the charging handle. The run with the gun up follows
[Modern Warfare 4](https://youtu.be/lQrK6A1Ta-w?t=31): the gun upright and seen from the side, close at the right edge and leaning left, moving by
about a sixth of the screen, while the left hand shows up at the lower left for a moment. The fluid movement follows
[this add-on](https://www.youtube.com/watch?v=e8O5wp3nDBU).
