// Copies the values of packs/data/shared_settings/settings.yaml to all places that need them.
//   node tools/shared_settings/apply.mjs           apply (Regolith does this on every run, see config.json)
//   node tools/shared_settings/apply.mjs --check   change nothing, exit code 1 if something isn't in sync
//   node tools/shared_settings/apply.mjs --force   also overwrite values that were changed directly in a file
//
// Scripts import the generated packs/BP/scripts/SharedSettings.js. JSON files can't import, so the
// numbers in them are replaced: see targets(). A new place = a new line there + in the skill.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadGuns } from "../guns/load.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const settingsPath = "packs/data/shared_settings/settings.yaml";
const skillPath = ".claude/skills/shared-settings/SKILL.md";
const generatedPath = "BP/scripts/SharedSettings.js";
const check = process.argv.includes("--check"), force = process.argv.includes("--force");
const problems = [];

/** Only what settings.yaml uses: groups with "name: number" lines, and comments */
export function parseSettings(text) {
    const settings = {};
    let group;
    text.replace(/^﻿/, "").split(/\r?\n/).forEach((raw, i) => {
        const fail = (why) => { throw new Error(`${settingsPath} line ${i + 1}: ${why}  ->  ${raw.trim()}`); };
        const line = raw.replace(/(^|\s)#.*$/, "").trimEnd();
        if (line.trim() === "") { return; }
        const [, indent, key, value] = line.match(/^(\s*)(\w+):\s*(.*)$/) ?? fail("expected \"name: number\"");
        if (indent === "") {
            if (value !== "") { fail("a value has to be inside of a group"); }
            if (settings[key]) { fail(`the group ${key} exists twice`); }
            group = settings[key] = {};
            return;
        }
        if (group === undefined) { fail("a value has to be inside of a group"); }
        if (key in group) { fail(`${key} exists twice`); }
        if (!/^\d+(\.\d+)?$/.test(value)) { fail("the value has to be a positive number, like 0.5"); }
        group[key] = Number(value);
    });
    return settings;
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const number = "(-?[\\d.]+)";

/** Every place in a JSON file: {file, setting, find: regex with the number as group 1, value: from the setting} */
function targets() {
    const list = [];
    const add = (file, setting, find, value = (x) => x) => list.push({ file, setting, find: new RegExp(find, "g"), value });
    const molang = (file, variable, setting) => add(file, setting, `"v\\.${variable} = ${number};"`);

    const player = "RP/entity/player.entity.json", crosshair = "RP/entity/crosshair_entity.json";
    for (const file of [player, crosshair]) {
        molang(file, "set_walk_speed", "gun_swing.walk_speed");
        molang(file, "set_sprint_speed", "gun_swing.sprint_speed");
        molang(file, "set_swing_start", "gun_swing.start_stop_speed");
    }
    molang(player, "set_swing_catch_up", "gun_swing.catch_up_seconds");
    molang(player, "set_hipfire_stay", "hipfire.stay_seconds");
    molang(crosshair, "set_swing_catch_up", "gun_swing.catch_up_seconds");
    molang(crosshair, "set_turn_lag", "crosshair.turn_lag_seconds");
    molang(crosshair, "set_turn_smooth", "crosshair.turn_smooth_seconds");
    molang(crosshair, "set_turn_lag_max", "crosshair.turn_lag_max_degrees");
    molang(crosshair, "set_walk_swing", "crosshair.walk_swing_degrees");
    molang(crosshair, "set_sprint_swing", "crosshair.sprint_swing_degrees");
    molang(crosshair, "set_gun_up_swing", "crosshair.gun_up_swing_degrees");
    molang(crosshair, "set_swing_smooth", "crosshair.swing_smooth_seconds");

    const maximum = (property) => `"yes:${property}":\\s*\\{[^}]*?"range":\\s*\\[\\s*[\\d.]+,\\s*${number}`;
    const decimal = (x) => Number.isInteger(x) ? x.toFixed(1) : x;
    add("BP/entities/player.json", "limits.max_firing_rate", maximum("firearm_fire_rate"), decimal);
    add("BP/entities/player.json", "limits.max_recoil", maximum("recoil"), decimal);

    const magazineItems = {
        ar_magazine_30: "rifle_magazine_30",
        ar_magazine_50: "rifle_magazine_50",
        dmr_magazine_15: "marksman_rifle_magazine_15",
        smg_magazine_24: "smg_magazine_24",
        p90_magazine_50: "p90_magazine_50",
        sniper_magazine_3: "sniper_magazine_3",
        sniper_magazine_6: "sniper_magazine_6",
        pistol_magazine_8: "pistol_magazine_8",
    };
    const gunsByMag = new Map();
    for (const gun of loadGuns()) {
        const magId = gun.magazine.defaultMagazineTypeId.replace(/^yes:/, "");
        if (!gunsByMag.has(magId)) { gunsByMag.set(magId, []); }
        gunsByMag.get(magId).push(gun.id);
    }
    for (const [id, item] of Object.entries(magazineItems)) {
        const setting = `magazines.${id}`;
        add(`BP/items/magazines/${item}.json`, setting, `"max_durability":\\s*${number}`);
        add(`BP/items/magazines/${item}.json`, setting, `\\[§a${number}§7/§a`);
        add(`BP/items/magazines/${item}.json`, setting, `§7/§a${number} Rounds`);
        add(`BP/items/empty_magazines/${item}_empty.json`, setting, `§7/§a${number} Rounds`);
        for (const gun of gunsByMag.get(id) ?? []) {
            add(`BP/items/${gun}.json`, setting, `§7<§a${number} Round Magazine`);
            add(`data/guns/${gun}.json`, setting, `"maxAmmo":\\s*${number}`);
        }
    }
    return list;
}

const flatten = (settings) => new Map(Object.entries(settings).flatMap(([group, values]) => Object.entries(values).map(([key, value]) => [`${group}.${key}`, value])));

function readGenerated(text) {
    const json = text.match(/SharedSettings = (\{[\s\S]*?\n\});/)?.[1];
    return json === undefined ? new Map() : flatten(JSON.parse(json));
}

/** @param {string} packs the folder with BP and RP */
function apply(packs, settings, quiet) {
    const values = flatten(settings);
    const texts = new Map(), changed = new Set();
    const read = (file) => { if (!texts.has(file)) { texts.set(file, readFileSync(join(packs, file), "utf8")); } return texts.get(file); };
    const generated = "// Made by tools/shared_settings/apply.mjs, don't change it here: change " + settingsPath + "\n"
        + "const SharedSettings = " + JSON.stringify(settings, null, 4) + ";\n\nexport { SharedSettings };\n";
    const old = existsSync(join(packs, generatedPath)) ? read(generatedPath) : "";
    const applied = readGenerated(old); //the settings of last time, to know on which side something changed

    const used = new Map(); //setting -> in how many places
    for (const { file, setting, find, value } of targets()) {
        if (!values.has(setting)) { throw new Error(`${settingsPath}: ${setting} is missing`); }
        used.set(setting, (used.get(setting) ?? 0) + 1);
        const text = read(file), matches = [...text.matchAll(find)];
        if (matches.length !== 1) { throw new Error(`${file}: the place for ${setting} was found ${matches.length} times instead of 1 time (${find.source})`); }
        const [match] = matches, wanted = String(value(values.get(setting)));
        if (Number(match[1]) === Number(wanted)) { continue; }
        if (check || (!force && applied.get(setting) === values.get(setting))) {
            problems.push(`${file} has ${match[1]}, but ${setting} in settings.yaml gives ${wanted}. Change settings.yaml, or use --force to overwrite the file.`);
            continue;
        }
        const at = match.index + match[0].lastIndexOf(match[1]);
        texts.set(file, text.slice(0, at) + wanted + text.slice(at + match[1].length));
        changed.add(file);
        if (!quiet) { console.log(`${setting} = ${values.get(setting)}  ->  ${file}`); }
    }
    if (old.replaceAll("\r\n", "\n") !== generated) {
        if (check) { problems.push(`${generatedPath} is older than settings.yaml`); }
        texts.set(generatedPath, generated);
        changed.add(generatedPath);
    }
    if (!check) { for (const file of changed) { writeFileSync(join(packs, file), texts.get(file)); } }
    return { values, used, changed };
}

/** Finds names in the scripts, the settings and the skill that don't belong together */
function checkNames(values, used) {
    const scripts = readdirSync(join(root, "packs/BP/scripts"), { recursive: true }).filter((file) => file.endsWith(".js") && file !== "SharedSettings.js");
    const inScripts = new Set();
    for (const file of scripts) {
        for (const [, setting] of readFileSync(join(root, "packs/BP/scripts", file), "utf8").matchAll(/SharedSettings\.(\w+\.\w+)/g)) {
            if (!values.has(setting)) { problems.push(`${file} uses SharedSettings.${setting}, which isn't in settings.yaml`); }
            inScripts.add(setting);
        }
    }
    const skill = existsSync(join(root, skillPath)) ? readFileSync(join(root, skillPath), "utf8") : "";
    for (const setting of values.keys()) {
        if ((used.get(setting) ?? 0) + (inScripts.has(setting) ? 1 : 0) < 2) { problems.push(`${setting} is used in less than 2 places, so it doesn't have to be in ${settingsPath}`); }
        if (!skill.includes(`\`${setting}\``)) { problems.push(`${skillPath} doesn't explain ${setting}`); }
    }
}

try {
    const settings = parseSettings(readFileSync(join(root, settingsPath), "utf8"));
    const { values, used, changed } = apply(join(root, "packs"), settings);
    if (check) { checkNames(values, used); }
    //Regolith runs filters in its own copy of the packs, that one is exported
    if (!check && process.env.ROOT_DIR && existsSync("BP/manifest.json")) { problems.length = 0; apply(process.cwd(), settings, true); }
    problems.forEach((problem) => console.warn(`${check ? "FAIL" : "WARNING"} ${problem}`));
    if (problems.length === 0) { console.log(check ? `ok   ${values.size} shared settings are the same everywhere` : `Shared settings: ${changed.size} files updated`); }
    process.exitCode = check && problems.length > 0 ? 1 : 0;
} catch (error) {
    console.error(`Shared settings: ${error.message}`);
    process.exitCode = 1;
}
