"""Builds our part of the game's own "How to Play" screen: packs/RP/ui/how_to_play_screen.json, from the crafting lists and the material guide.
Run it after changing one of these lists: python tools/build_how_to_play.py          With --check it writes nothing and fails if the file is out of date.
The game adds the file to its own one, so nothing of Minecraft's guide is changed. This screen can only show fixed text and pictures; what a player has and still needs is in the crafting guide (UI/FirearmsWorkbenchMessages.js).
The names in the list on the left are in texts/en_US.lang (howtoplay.simpleArsenal...)."""
import json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).parent.parent
SCRIPTS, OUT = ROOT / "packs/BP/scripts", ROOT / "packs/RP/ui/how_to_play_screen.json"

read = lambda file: re.sub(r"^import .*$", "", (SCRIPTS / file).read_text(encoding="utf8"), flags=re.M)
script = read("2Definitions/CraftingDefinition.js") + "\nconst Def = { CustomMaterial, CraftingItem, Crafting };\n" + "\n".join(re.sub(r"^export .*$", "", read(f), flags=re.M) for f in ("3Lists/CraftingList.js", "3Lists/MaterialGuideList.js"))
script += "\nconsole.log(JSON.stringify([MaterialGuides, [...FirearmCraftingObjects, ...MagazineCraftingObjects, ...AmmunitionCraftingObjects]]));"
guides, items = json.loads(subprocess.run(["node", "--input-type=module"], input=script, capture_output=True, text=True, encoding="utf8", check=True).stdout)

C, WORKBENCH = "how_to_play_common.", "yes:firearms_workbench"
count = 0
def part(kind, **more):
    global count
    count += 1; return {f"part_{count}@{C}{kind}" if kind else f"part_{count}": more}
def text(t): return [part("paragraph", **{"$text": t}), part("padding")]
def heading(t): return [part("header", **{"$text": t})]
def picture(texture, size, x=0): return {"type": "image", "texture": texture, "size": [size, size], "anchor_from": "left_middle", "anchor_to": "left_middle", "offset": [x, 0], "layer": 3}
def amounts(pairs): return ", ".join(f"{n} {guides[i]['name'] if n == 1 else guides[i].get('plural', guides[i]['name'] + 's')}" for i, n in pairs)

def recipe(item):
    """The recipe as a picture: the grid of the crafting table, or the one thing that goes into the furnace."""
    r = guides[item]["recipe"]; places = [r["key"].get(c) for row in (r["pattern"] + ["", ""])[:3] for c in row.ljust(3)]
    width = 54
    if r["station"] == "Furnace": places = [next(iter(r["key"].values()))]; width = 18
    cells = [{f"cell_{i}": {"type": "image", "texture": "textures/ui/cell_image", "size": [18, 18], "anchor_from": "top_left", "anchor_to": "top_left", "offset": [i % 3 * 18, i // 3 * 18], "layer": 2,
        "controls": [{"item": {**picture(guides[p]["imagePath"], 16, 1), "layer": 1}}] if p else []}} for i, p in enumerate(places)]
    return [part("", type="panel", size=["100%", 60 if width == 54 else 24], controls=[
        {"cells": {"type": "panel", "size": [width, width], "anchor_from": "left_middle", "anchor_to": "left_middle", "offset": [2, 0], "controls": cells}},
        {"arrow": {**picture("textures/ui/arrow_large", 22, width + 10), "size": [22, 15]}}, {"result": picture(guides[item]["imagePath"], 24, width + 40)},
        {"text": {"type": "label", "text": f"x{r['amount']}  ({r['station']})", "color": "$body_text_color", "size": ["default", "default"], "anchor_from": "left_middle", "anchor_to": "left_middle", "offset": [width + 68, 0], "layer": 3}}])]

def material(item):
    g = guides[item]; r = g.get("recipe"); out = heading(g["name"])
    if r is None: return out + [part("", type="panel", size=["100%", 24], controls=[{"icon": picture(g["imagePath"], 20, 2)}])] + text(g["where"])
    if r["station"] == "Firearms Workbench": return out + text("Made at the Firearms Workbench, see Guns and Ammo.")
    used = "".join(r["pattern"]); out += recipe(item) + text(amounts((i, used.count(c)) for c, i in r["key"].items()))
    return out + (text(g["where"]) if g.get("where") else [])

def craftable(item):
    name = re.sub(r"§.", "", item["name"]).replace("\n", " ").replace("[", "(").replace("]", ")")
    return [part("", type="panel", size=["100%", "100%cm + 8px"], controls=[{"icon": picture(item["imagePath"], 24, 2)},
        {"text": {"type": "label", "text": name + "\n" + amounts((m["itemTypeId"], m["amount"]) for m in item["craftingItems"]), "color": "$body_text_color", "size": ["100% - 34px", "default"], "anchor_from": "left_middle", "anchor_to": "left_middle", "offset": [32, 0], "layer": 3}}])]

named = lambda own: [i for i in guides if i.startswith("minecraft:") != own and i != WORKBENCH]
topics = {
    "simpleArsenalStart": heading("1. Build a Firearms Workbench") + recipe(WORKBENCH) + text(amounts([("minecraft:wood", 3), ("minecraft:iron_ingot", 4), ("minecraft:iron_block", 1)]) + ". Wood is the block with bark on every side: 4 logs make 3.")
        + heading("2. Collect the materials") + text("Use the workbench and choose a gun. What you still need is red. Select it to see how to make it or where to find it.")
        + heading("3. Craft") + text("You need the gun, a magazine that fits it, and ammo. The shotgun needs only shells.")
        + heading("Look it up anywhere") + text("The crafting guide also opens without a workbench: in the settings of Simple Arsenal, choose How to make guns. With cheats turned on, you can also type /function SAR_guide in the chat."),
    "simpleArsenalItems": [p for i in items for p in craftable(i)],
    "simpleArsenalMaterials": [p for i in named(True) + named(False) for p in material(i)],
}

add = lambda values: {"modifications": [{"array_name": "controls", "operation": "insert_front", "value": values}]}
snake = lambda t: re.sub(r"([A-Z])", r"_\1", t).lower()
ui = {"namespace": "how_to_play"}
for topic, controls in topics.items():
    ui[f"{snake(topic)}_button@{C}section_toggle_button"] = {"$section_topic": topic}
    ui[f"{snake(topic)}_section@{C}main_sections"] = {"bindings": [{"binding_type": "view", "source_control_name": f"{topic}_button_toggle", "source_property_name": "#toggle_state", "target_property_name": "#visible"}], "controls": controls}
ui["how_to_play_selector_stack_panel/how_to_play_selector_pane"] = add([{f"simple_arsenal_category@{C}topic_category": {"$category": "simpleArsenal"}}] + [{f"{snake(t)}_button@how_to_play.{snake(t)}_button": {"$toggle_group_forced_index": 700 + i}} for i, t in enumerate(topics)])
ui["how_to_play_section_content_panels/general_tips_sections"] = add([{f"{snake(t)}_section@how_to_play.{snake(t)}_section": {}} for t in topics])

data = (json.dumps(ui, indent=1, ensure_ascii=False) + "\n").encode()
current = OUT.exists() and OUT.read_bytes().replace(b"\r\n", b"\n") == data
lang = (ROOT / "packs/RP/texts/en_US.lang").read_text(encoding="utf-8-sig")
missing = [k for k in ["howtoplay.category.simpleArsenal"] + [f"howtoplay.{t}{end}" for t in topics for end in ("", ".title")] if f"\n{k}=" not in lang]
if missing: sys.exit("Missing in texts/en_US.lang: " + ", ".join(missing))
if "--check" in sys.argv:
    if not current: sys.exit("Out of date: packs/RP/ui/how_to_play_screen.json. Run python tools/build_how_to_play.py")
    print("How to Play is up to date.")
else:
    OUT.write_bytes(data); print(f"Wrote {OUT.relative_to(ROOT)}: {len(items)} items, {len(guides)} materials.")
