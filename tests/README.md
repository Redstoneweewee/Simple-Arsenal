# Headless tests and profiling (Bedrock Dedicated Server)

Runs Simple Arsenal on a local BDS with no game client: GameTests with simulated players, and a
load generator for the script profiler. Nothing here ships; `packs/` is untouched.

Requirements: Python 3.10+ (stdlib only) and BDS extracted next to the repo as `../bds-<version>`
(or set `SA_BDS_DIR`). The BDS version should match the game version you target.

```powershell
python -I tests/harness/bds.py test                 # all tests; exit code 1 on any failure
python -I tests/harness/bds.py test shoot_          # only tests whose name contains "shoot_"
python -I tests/harness/bds.py profile --players 8 --scenario mixed --seconds 20
python -I tests/harness/bds.py exec "say hi" --wait 3   # ad-hoc console commands
```

- Every run copies `packs/BP`, `packs/RP` and `tests/gametest_bp` into the BDS world `satest`
  (flat, Beta APIs on). `packs/BP` has no Regolith filters, so it is the build. If BP filters get
  added, copy Regolith's output instead.
- Logs and profiles go to `tests/out/` (gitignored).
- Tests: `tests/gametest_bp/scripts/tests/*.test.js`, registered with `satest(name, async fn)`.
  They're black-box: SA's dynamic properties are private to its pack, so assert on items, health
  and the `yes:*` player properties (`flag(sp, "is_aiming")` for the true/false ones, which share `yes:flags`).
- Profiling: scenarios `idle | hold | fire | mixed`. `/script profiler` writes one file per script
  pack into `%APPDATA%\Minecraft Bedrock Server\logs\profiles`. The harness copies them as
  `profile-<scenario>-<n>p-sa|tests.cpuprofile` and prints a summary of SA's file.
  The profiler logs every call, so absolute times are inflated. Compare runs against each other,
  and read rankings rather than exact milliseconds.
- `node tests/crosshair/compare.mjs` runs the crosshair's Molang (`crosshair_entity.json`) with its server code
  (`CrosshairMotion.js`) and fails if the drawn crosshair and the bullets drift apart, or if the crosshair doesn't move like the guns do on
  the screen in their generated animations. Run it after changing any of them.
- `node tools/shared_settings/apply.mjs --check` fails if a value that scripts and JSON files share isn't the same
  everywhere. The values are in `packs/data/shared_settings/settings.yaml`.
