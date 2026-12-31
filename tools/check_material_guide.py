"""Checks the guide of the workbench (packs/BP/scripts/3Lists/MaterialGuideList.js): python tools/check_material_guide.py
Every material down to the last ore needs an entry, the recipes have to be the ones in packs/BP/recipes and in the installed Minecraft, the pictures have to exist, and the heights have to match the ore rules.
Without an installed Minecraft it only checks our own part."""
import json, re, struct, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).parent.parent
GAME = Path(r"C:\XboxGames\Minecraft for Windows\Content\data")
bad = []

def clean(text):
    text = re.sub(r'("(?:\\.|[^"\\])*")|//[^\n]*|/\*.*?\*/', lambda m: m[1] or "", text, flags=re.S)
    return json.loads(re.sub(r",(\s*[}\]])", r"\1", text))

def vanilla(kind, folder):
    """All files of a folder in the game's packs, the newest version of each. They are packed in .brarchive files."""
    def version(p): return tuple(int(x) for x in re.findall(r"\d+", p.name))
    out = {}
    for pack in sorted((p for p in (GAME / kind).glob("vanilla*") if re.fullmatch(r"vanilla(_[\d.]+)?", p.name)), key=version):
        for file in (pack / "__brarchive").glob(folder + ".brarchive"):
            b = file.read_bytes(); n, = struct.unpack_from("<I", b, 8)
            for i in range(n):
                o = 16 + i * 256; offset, size = struct.unpack_from("<II", b, o + 248); start = 16 + n * 256 + offset
                out[b[o + 1:o + 1 + b[o]].decode()] = clean(b[start:start + size].decode("utf-8-sig"))
    return out

# The lists, read with node
script = (ROOT / "packs/BP/scripts/3Lists/MaterialGuideList.js").read_text(encoding="utf8")
guides = json.loads(subprocess.run(["node", "--input-type=module"], input=script + "\nconsole.log(JSON.stringify(MaterialGuides, (k, v) => v instanceof RegExp ? v.source : v));", capture_output=True, text=True, encoding="utf8", check=True).stdout)
crafting = (ROOT / "packs/BP/scripts/3Lists/CraftingList.js").read_text(encoding="utf8")
materials = re.findall(r'new Def\.CustomMaterial\(\{\s*itemTypeId: "([^"]+)"', crafting)
if not materials: bad.append("found no materials in CraftingList.js")

def grid(pattern, key):
    """The recipe without empty rows and columns, so the place in the grid doesn't matter."""
    rows = [[key.get(c) if c != " " else None for c in row.ljust(3)] for row in pattern]
    rows = [r for r in rows if any(r)]; used = [i for i in range(3) if any(r[i] for r in rows)]
    return [[r[i] for i in range(used[0], used[-1] + 1)] for r in rows]

def recipes(files):
    for data in files:
        for kind, r in data.items():
            result = r.get("result", r.get("output")) if isinstance(r, dict) else None
            if isinstance(result, list): result = result[0]
            if result is None: continue
            result = result if isinstance(result, dict) else {"item": result}; full = lambda s: s if ":" in s else "minecraft:" + s
            name = lambda i: full(i if isinstance(i, str) else i.get("item") or "minecraft:oak_planks" * (i.get("tag") == "minecraft:planks") or "#" + i.get("tag", "?"))
            item = full(result.get("item", "?")); amount = result.get("count", 1)
            if kind == "minecraft:recipe_shaped": yield item, "Crafting table", grid(r["pattern"], {k: name(v) for k, v in r["key"].items()}), amount
            elif kind == "minecraft:recipe_shapeless" and len(r["ingredients"]) == 1 and "crafting_table" in r.get("tags", []): yield item, "Crafting table", [[name(r["ingredients"][0])]], amount
            elif kind == "minecraft:recipe_furnace" and "furnace" in r.get("tags", []): yield item, "Furnace", [[name(r["input"])]], amount

own = list(recipes(clean(f.read_text(encoding="utf8")) for f in (ROOT / "packs/BP/recipes").rglob("*.json")))
installed = GAME.exists()
game = list(recipes(vanilla("behavior_packs", "recipes").values())) if installed else []
pictures = set()
if installed:
    for f in (GAME / "resource_packs").glob("vanilla*/contents.json"): pictures |= set(re.findall(r'"path"\s*:\s*"([^"]+)\.(?:png|tga)"', f.read_text(encoding="utf8")))
if installed and not (game and pictures): bad.append("could not read Minecraft's own files")

seen, todo = set(), [*materials, "yes:firearms_workbench"]
while todo:
    item = todo.pop()
    if item in seen: continue
    seen.add(item); g = guides.get(item)
    if g is None: bad.append(f"{item} has no entry in the guide"); continue
    if not (ROOT / "packs/RP" / (g["imagePath"] + ".png")).exists() and installed and g["imagePath"] not in pictures: bad.append(f"{item}: no picture {g['imagePath']}")
    if g.get("anyOf") and not (re.search(g["anyOf"], item)): bad.append(f"{item} doesn't match its own anyOf")
    r = g.get("recipe")
    if r is None:
        if not g.get("where"): bad.append(f"{item}: neither a recipe nor where to find it")
        continue
    if r["station"] == "Firearms Workbench":
        m = re.search(r'new Def\.Crafting\(\{\s*itemTypeId: "' + re.escape(item) + r'".*?amount: (\d+)', crafting, re.S)
        if not m or int(m[1]) != r["amount"]: bad.append(f"{item}: the workbench makes {m and m[1]}, the guide says {r['amount']}")
        continue
    todo += r["key"].values(); mine = (item.replace(":wood", ":oak_wood"), r["station"], grid(r["pattern"], r["key"]), r["amount"])
    if not item.startswith("minecraft:"):
        if mine not in own: bad.append(f"{item}: not the recipe in packs/BP/recipes")
        if len({x[1] + str(x[3]) for x in own if x[0] == item}) != 1: bad.append(f"{item}: recipes with different amounts")
    elif installed and mine not in game and not (item == "minecraft:charcoal" and r["station"] == "Furnace"):   # charcoal is not in the game's files
        bad.append(f"{item}: Minecraft has no such recipe")
bad += [f"{item} is in the guide, but nothing needs it" for item in guides.keys() - seen]

# Heights of our ores
for item in ("aluminum", "titanium"):
    y = [clean(f.read_text(encoding="utf8"))["minecraft:feature_rules"]["distribution"]["y"]["extent"] for f in (ROOT / "packs/BP/feature_rules").glob(f"*{item}*.json")]
    text = f"from Y {min(a for a, _ in y)} to Y {max(b for _, b in y)}"
    if text not in guides[f"yes:raw_{item}"]["where"]: bad.append(f"raw {item}: the ore is {text}")

if bad: print("Wrong in the material guide:", *bad, sep="\n  "); sys.exit(1)
print(f"Guide is right: {len(seen)} materials, compared with our recipes" + (" and with Minecraft." if installed else ". Minecraft is not installed here, its recipes were not compared."))
