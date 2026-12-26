# Converting a Blockbench gun into a Simple Arsenal gun

Rules for an AI agent that gets a finished gun model (`.bbmodel`) and has to turn it into the model files of this pack. The scripts do the geometry; your job is to look, decide which cube is what, check the pictures, and ask the user once.

The result is **model files only**: held model, dropped model, texture, icon. The gun appears in the game after it also has a definition, see [ADDING_A_GUN.md](ADDING_A_GUN.md).

## The rules

1. **Nothing goes into `packs/` before the user has said yes** to the pictures of exactly this version. Work in `tools/convert_gun/`. Pause once, with everything ready, not after every step.
2. **Never edit the user's source model.** Copy it to `tools/convert_gun/sources/<id>.bbmodel`. If cubes have to change, change that copy and say so.
3. **The scope of the source is thrown away**, with its mount, and one of the pack's sights takes its place (`acog`, `sniper_scope`, `red_dot_1`, `red_dot_2`). The reticles are separate models at a fixed place, so only the pack's own sights work.
4. **Iron sights are the normal state of every gun.** Scopes will become attachments that are put on and taken off. So every gun keeps working iron sights in its own bone `iron_sight`, never inside the scope or the body, and must look and aim right without the scope. If the source has none, ask the user whether to add a notch and a post to the copy, or to leave the gun without. Only in the second case write their reason into `"noIronSight"`.
5. **Look at the pictures.** Names of groups are hints: a group called "body" may contain the magazine. Never report a part as right that you haven't seen alone and seen missing from the gun.
6. **Don't touch what isn't yours.** Other guns, `settings.json`, `check.mjs` and generated files stay as they are. If the converter itself is wrong, fix the converter and run its tests.
7. **Only cube models.** The scripts refuse meshes. Tell the user which elements are meshes; don't silently leave them out.
8. Ask only what you can't find out: see [What to ask](#what-to-ask).

## The steps

### 1. Look

```
node tools/convert_gun/convert.mjs inspect tools/convert_gun/sources/<id>.bbmodel
```

Prints size, groups and textures, writes `views.png` (all sides, **with rulers in the model's own coordinates**) and `cubes.txt` (number, name, groups and corners of every cube). Open the picture. Find: muzzle direction, right side (ejection port, bolt handle), magazine, bolt or charging handle, both iron sights, scope and mount, grip, where the left hand goes.

### 2. Pick the parts

A part is chosen with a selector. All keys of a selector have to match; a list of selectors matches what any of them does.

| Key | Matches |
|---|---|
| `"group": "mag*"` | cubes below a group with this name, at any depth |
| `"name": "rs_*"` | cubes with this name |
| `"box": [[x, y, z], [x, y, z]]` | the **middle** of the cube is in the box |
| `"within": [[…], […]]` | the **whole** cube is in the box |
| `"cubes": [12, "30-44"]` | these numbers from `cubes.txt` |
| `"not": { … }` | everything the inner selector doesn't match |

Try each one before you use it:

```
node tools/convert_gun/convert.mjs inspect <model> '{"box": [[-2, 0, -2], [2, 7, 5]]}'
```

`chosen.png` shows the chosen cubes in red, `only_chosen.png` the part alone, `without_chosen.png` the gun without it.

**Messy models** (one group, or names like "cube"): read a box off the rulers, start with `within`, look at `only_chosen.png` and `without_chosen.png`, then fix the edges with a second box, `not` or single numbers. The usual mistakes: the magazine takes the edge of the magazine well with it or leaves its top cube inside the gun; the bolt handle leaves its stem behind; the scope leaves a mount foot on the side; a rail that belongs to the gun goes away with the scope.

### 3. Write the recipe

`tools/convert_gun/guns/<id>.json`; [vintorez.json](tools/convert_gun/guns/vintorez.json) is a complete example. Comments are allowed. **All points are in the coordinates of the source**, as on the rulers.

| Key | Meaning |
|---|---|
| `id`, `name`, `source` | lowercase id; name for people; path of the copy, seen from `tools/convert_gun/` |
| `realLength` | length of the real gun in mm, stock out, with the suppressor if the model has one. It decides the size in the game, so look it up |
| `class` | how it is reloaded: `ar` (handle left or behind), `ak` (handle right, magazine rocks in), `smg`, `bolt`, `p90`, `pistol`, `shotgun` |
| `template` | optional: the gun whose skeleton is used. Default per class: hk417, akm, ump45, mk13, p90, desert_eagle, remington870 |
| `turn` | 90, 180 or 270 if the muzzle doesn't point to −z |
| `scope` | `acog` (about 4×), `sniper_scope`, `red_dot_1`, `red_dot_2` (small, round), `none` |
| `drop` | selector of everything to throw away |
| `parts` | selectors by bone. The first match wins, the rest is the body |
| `points` | see below |
| `pivots` | optional turning points of parts; needed for `hammer` |
| `noIronSight` | the reason, see rule 4 |
| `rearSightOn` | optional: the bone that carries the rear sight, `charging_handle` for a pistol, whose rear sight moves with the slide |
| `ironEye` | optional: distance between the eye and the rear sight while aiming over the iron sights, in units of the pack. 2.6 makes a sight 16 mm wide fill about 15% of the screen height, like on the other guns |
| `questions` | things the user has to decide; printed with the proposal |
| `definition` | what you learned for the later gun definition, for example `reloadAnimation`. Only the trial uses it |

**Parts** the animations move by these names: `magazine`, `charging_handle` (the bolt, bolt handle or pistol slide that is pulled), `slide` (the pump of a shotgun), `hammer`, `loading_port`. Always: `rear_sight` and `front_sight`. Take only what comes off with the part: a ring around the barrel that carries the front sight stays on the body.

**Points:**

| Point | Where |
|---|---|
| `muzzle` | middle of the front end of the barrel or suppressor. Its x is taken as the middle of the gun |
| `eject` | on the surface of the ejection port |
| `rail` | the surface the scope stands on. Its height puts the gun under the scope |
| `grip_right` | inside the pistol grip, where the palm is. Its z puts the gun into the hand |
| `grip_left` | exactly on the underside of the handguard, a little left of the middle (the pump of a shotgun). The script puts the palm 1.7 below it, because the arm is a thick box that would swallow the gun. P90 and pistol: where the palm is |
| `magazine` | in the magazine, where the hand holds it: in the lower half of a long one, at the lower end of a short one, or it disappears in the hand and its corners poke through (see `5_swap.png`) |
| `charge` | on the knob or handle that is pulled |
| `iron_rear`, `iron_front` | top of the rear notch (or middle of the ring) and tip of the front post |
| `smack`, `shell_port` | only P90 and shotgun; the script tells you |

### 4. Propose

```
node tools/convert_gun/convert.mjs propose <id>
```

Converts into `tools/convert_gun/out/<id>/` and draws three pictures. Check in them:

- `1_parts.png`: every colour is what its name says, every point is where the table says.
- `2_moving_parts.png`: each part is complete, and the gun without them has no hole and no leftover.
- `3_result.png`: the scope stands on the gun, neither floating nor sunk in; the gun looks right without it; the dropped gun lies on the ground; the icon looks like those of the other guns.

Every `WARNING` is either fixed or explained to the user.

### 5. Try it out

```
node tools/convert_gun/convert.mjs trial <id>
```

Copies the pack to a temporary folder, adds the gun there **twice, with the scope and with iron sights only**, builds, runs `check.mjs` over the whole pack and draws the gun in the hands. Takes about a minute; run it in the background. Check:

- `4_in_hand.png`: hold, aim, hip fire; upper row with the scope, lower row iron sights. Aiming, the target is in the middle of the lens, or the front post stands in the rear notch. The left hand lies under the handguard: it touches it, but doesn't cover its side.
- `5_…`, `6_…`: reloads. The hand is on the magazine and on the handle, not beside them.
- `7_third_person.png`: both hands on the gun.

If a hand is off, move its point. If a reload animation doesn't fit (`check.mjs` names the clip), put another `reloadAnimation` into `definition`; names are in [ADDING_A_GUN.md](ADDING_A_GUN.md#how-it-reloads). If `check.mjs` also complains about guns that are not yours, run it on the pack itself: if it complains there too, tell the user and leave it.

### 6. Ask, once

Show the pictures and say in plain words: what became the magazine, the handle and the sights; what was thrown away; which scope and why; where you were not sure; the warnings that are left. Then ask for the OK. After changes: propose and try again, and show what changed.

### 7. Install

```
node tools/convert_gun/convert.mjs install <id> --approved <code>
```

The code belongs to one exact result. The script refuses if anything changed since, if the trial didn't pass, or if it would replace different files. `--overwrite` only after the user has agreed to lose what is there, because someone may have worked on the model in Blockbench since.

## What to ask

Ask when the answer changes the result and neither the model nor the pack has it: which gun it is, if you can't tell; which scope, if none is obvious; what to do without iron sights; whether something odd is on purpose. Propose an answer each time.

Don't ask about: coordinates, bone names, scale, texture size, which template, anything a picture shows.

## What the script takes care of

- **Skeleton:** root, arms, `magazine`, `charging_handle` and the other animated bones come from the template. The rest of the source's groups become `gun_<name>` bones.
- **Size:** the gun is drawn as long as makes the game show it at `realLength` with the template's scale. That way the scope, which is part of the same model, has its usual size.
- **Place:** the scope stays where it is in its own gun (x = 6, eye height 21.12) and the gun is moved under it.
- **Texture:** the source's textures, plus only the used patches of the scope's texture, in one square image.
- **Dropped model:** half as big, tilted so that it lies on the ground. `build_guns.mjs` sets its final size once the gun has a definition.
- **Iron sights:** the locators `iron_sight_aim` and `iron_sight_camera` in the bone `iron_sight` say where to aim without the scope. They are what `anchor_sight` and `anchor_ads_camera` become when the scope comes off. Nothing uses them yet.

## After changing the scripts

```
node tools/convert_gun/test.mjs
node tools/convert_gun/roundtrip.mjs
```

`test.mjs` converts the Vintorez in many forms (one group without names, turned, scaled, the newer project format, every scope and template). `roundtrip.mjs` exports the pack's own projects and compares them with the geometry the game uses.
