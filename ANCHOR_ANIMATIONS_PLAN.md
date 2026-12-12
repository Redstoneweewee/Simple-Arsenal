# Anchor animations: plan and progress

Written 2026-12-11 against branch `anchor-animations` at `247b9a6` (= `c1efd23` from `v0.7-premium` plus
the then-uncommitted animation fixes, without the crosshair/shared-settings work).
Delete this file once the work is finished and the user has accepted it. Lasting documentation goes in
`tools/anchor_animations/README.md`.

## Goal

The user places named anchors on a gun in Blockbench, runs one script, and gets animations in which the
hands go to those anchors: hold, run, hipfire, ADS, reloads, in first and third person, for all 11 guns
(ak47 akm m4a1 ar15 hk417 mk13 awm p90 ump45 desert_eagle remington870).

## Decisions made by the user (don't reopen)

- Work only in this worktree (`.claude/worktrees/anchor-animations`), branch `anchor-animations`. Commit
  locally, often. Never push, never touch the main checkout or `v0.7-premium`: another session works there.
- Anchors are **Blockbench locators** in the gun models (position and rotation, invisible in game).
  Claude places first guesses on every gun; the user moves them later.
- Scope: first-person hold/run/hipfire, first-person ADS, first-person reloads, then third person last.
- The generated animations **replace the hand-made ones completely**: old files and old entries are
  removed in this branch once the replacement works. Git history keeps them.
- Style: **Call of Duty: Modern Warfare (2019 on)**. Weighty but quick, the gun tilts towards the camera,
  the magazine is ripped out and seated with a bump, with overshoot and settle.
- References: watch public videos in the built-in browser (YouTube opened there without a prompt on
  2026-12-11), step through with screenshots, write down pose, order of moves and timing. No downloads, no
  game files, no ripped animation data.
- Quota: may use all of the weekly limit.
- In-game testing in Minecraft is allowed (see Testing for the approval it needs).

## Decisions made by Claude (tell the user in the final report)

- Reload durations stay exactly as they are now, so game balance doesn't change. Mag-out/mag-in/bolt moments
  line up with the existing sounds in `packs/BP/scripts/3Lists/AnimationList.js`; the animation adapts to
  the sounds, not the reverse.
- The generator is a standalone Node script (no dependencies), run by hand, writing normal animation JSON.
  Generated files say so, and are never edited by hand. Output must be deterministic.
- Per-gun settings (style, timing, pose offsets) live in one small data file per gun or one shared file, with
  defaults per gun class, so a gun needs anchors plus only the values that differ.

## What is known about the rig

- Bone chain: `root > waist > body > first_person_pivot > bob_pivot > hipfire_lean_pivot > aim_lean_pivot >
  aim_offset > recoil_pivot`, then `rightArm_and_firearm > (body_rightArm, rightItem > firearm)` and
  `body_leftArm`. Under `firearm` (rest rotation [90,0,0]): `leftArm_and_magazine > (magazine_leftArm,
  magazine)`, `rightArm_and_charge > (charge_rightArm, charge)`, `other_firearm_parts`.
- The arms are separate geometry (`packs/RP/models/entity/geometry.weeweejuice.arms.json`) with the same bones.
  Each is one straight box with no elbow, so "IK" means: solve rotation and position so the hand end of the box
  sits on the anchor and the far end leaves the screen (first person) or stays at the shoulder (third person).
- There are 2 right arms (`body_rightArm`, `charge_rightArm`) and 2 left arms (`body_leftArm`,
  `magazine_leftArm`); unused ones are hidden with scale 0. Use ONE left-arm bone per gun through all of its
  animations, and set the same bones in each, otherwise blends between states glitch. Today `ar_*` uses
  `magazine_leftArm`; P90, Desert Eagle and Remington use `body_leftArm`.
- `animation.first_person_base` turns the gun: root rotation [90, 360, -180], position [-10, 16.5, 22.5].
  Measured camera: eye at [0, 27.53, 0] looking along +Z, FOV 70 (65 aiming). See
  `tools/blockbench/minecraft_first_person_view.js`.
- Scopes are separate geometry (`packs/RP/models/entity/scopes/`), drawn per gun by `player.entity.json`.
- States and blends: `controller.animation.firearms.json` (0.15 s blends). Reload speed comes from
  `anim_time_update` with `v.reload_*_animation_multiplier`. Keep the walking sway (`v.tcos*`), turn lag
  (`q.target_*_rotation`) and recoil formulas from the current hold/ADS animations.
- Only some guns open with a separate cock/bolt state; the shotgun reload loops per shell; mk13/awm are bolt action.

## Engine traps (each one already cost time)

- A `catmullrom` key after a linear key, or as first key later than 0, needs `pre` AND `post`, or the game
  treats `pre` as 0 and the gun drops out of view.
- Molang strings are ignored in a `catmullrom` key or next to one. Sample curves into plain linear keys
  instead when a formula is needed.
- Check the pose math against the game or existing animations before building on it: rotation order and signs
  differ between Bedrock, Blockbench and intuition. First test: the solver must reproduce the current
  hold pose's hand position from the existing animation.
- Locators: export them in both the `.bbmodel` and the exported `.json`. Check that Blockbench reads and
  rewrites them unharmed, including rotation. The anchors used come from one of the two files only; document which.

## Order of work (each step ends in a commit)

1. Math core: bone chain, forward kinematics, arm solver, with tests against the existing animations.
2. Offline preview: render any gun, animation and time as an image from the measured camera, so every
   animation can be judged by eye as a contact sheet. Compare with existing animations first.
3. References: watch a few videos and write the pose and timing table into the README.
4. Anchor names and first-guess anchors on all 11 guns (derived from geometry and the current hold poses).
5. First person hold, run, hipfire, then ADS (sight anchor on the view axis, per gun and scope).
6. First person reloads by type: AR magazine (swap, no swap, cock), pistol, P90, shotgun, bolt action.
7. Hook up in `player.entity.json` and the controller, remove the old animations.
8. In-game check. 9. Third person. 10. README for the user: how to move an anchor and regenerate.

If quota runs short, a complete first person set on all guns beats a half-finished third person one.
Never leave a commit where a gun has neither its old nor a new animation.

## Testing

- Offline: validator for the engine traps above, for names referenced by the controller/entity but missing,
  for hand-to-anchor distance at each contact moment, and for jumps at loop and state borders.
- BDS harness: `SA_BDS_DIR="C:/Users/leife/Desktop/Regolith/bds-1.26.70.3"` (the default path lookup doesn't
  work from this worktree). The crosshair session may have its own server running: never stop it, use another port.
- Game: a client uses the user's development packs when pack ids match, so give the server's copy new UUIDs.
  Needs approval for "Minecraft for Windows" and for full control. If approval is missing, or Minecraft
  is in use by the user or by another session, don't wait: stay offline and write
  "not checked in game" in the report. Stop only programs that this session started.

## Progress log (newest last; update before every commit)

- 2026-12-11: branch created, brief written. No generator code yet. Next: step 1.
- 2026-12-11 22:30: steps 1-4 done. `lib/` holds math, rig playback, renderer, anchor reader; existing ADS poses land on
  the screen centre in the preview, so the math matches the game camera. `add_anchors.mjs` placed first guesses on all guns.
  Design: in first person both arms are children of the gun (`magazine_leftArm`, `charge_rightArm`) and ALL gun motion goes into
  `first_person_pivot`, so hands stay attached through every blend; only the `magazine` bone is used for the travelling magazine.
- 2026-12-11 22:25 (clock time): steps 5-7 and the third-person set are built and hooked up. `generate.mjs` writes
  `packs/RP/animations/firearm/generated.<gun>.json`, the lists in `player.entity.json` and the controller, and the arm tracks of the
  pump/bolt shoot animations; `check.mjs` plays the result back and passes. Old files 1-6 are removed. Computer control was not
  granted (nobody at the PC), so nothing is checked in game yet. Left: look at every reload once more, BDS test, README, report.
- 2026-12-11 22:35: steps 5-7, 9 and 10 done, README written, `check.mjs` finds no problems, moving and turning an anchor tested on
  the AK-47 and restored. Step 8 (in game) NOT done: the request for computer control was not answered while the user slept.
  BDS tests not run: `packs/BP` has no changes on this branch, and a server does not load animations.
  Open for the user: look at it in game, then delete this file. The item tags `yes:use_*_animations` and `yes:use_*_reload_*`
  are no longer read by anything and were left in `packs/BP/items`.
- 2026-12-11 22:50: second try at the game. Approvals were given, but Windows was locked by then: apps don't redraw and input is refused
  until it is unlocked, so still NOTHING seen in game or in Blockbench. Done without a screen, in a separate copy of the server (port 19262):
  18 of 18 server tests pass; with a bot, `should_cock_on_reload` is set before `is_reloading` for an empty reload (ak47, desert_eagle, p90, mk13,
  remington870), so the `_empty` clips can be chosen in time. Clips play at the game's scaled speed: the AK swap takes 1.5 s in game, not 2.25.
  Ready for the next try, in the session scratchpad: `serve.py <version>` (server, packs with their own UUIDs) and `driver/` (`scriptevent at:gun`,
  `at:loop swap|empty|noswap|shoot`, `at:aim`). Use a higher version number every time. `open_application` starts a second Minecraft: use the open one.
- 2026-12-12 07:20: step 8 done, seen in Minecraft on the separate local server. First person: hold and aim of all 11 guns (every sight centred);
  reloads of ak47, desert_eagle, p90, mk13, remington870, m4a1, ump45, awm; shots of remington870 and awm. Third person: hold and aim of all 11,
  reloads of ak47, m4a1, remington870, desert_eagle, aimed shots of mk13 and awm. Fixed: while aiming in third person the arms stood off the
  shoulders, so the body now stands turned to the right of the gun (`third.stance`). After the fix the aim was looked at again on ak47, mk13,
  remington870, p90, awm. Still off a little: the Remington's left arm, its pump is further away than an arm is long.
  A copy of the AK-47 model opens in Blockbench and shows the anchors.
  Not seen in game: running, hipfire, walking, and the reloads of akm, ar15 and hk417. This file can be deleted.
