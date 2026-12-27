"""Builds the ammo display next to the hotbar: the pictures in packs/RP/textures/ui and the layout in packs/RP/ui/hud_screen.json.
Run it after changing something here: python tools/build_ammo_hud.py
packs/BP/scripts/AmmoText.js sends the text that the layout takes apart by position, and picks the pictures by name:
m00 to m10 a magazine (empty to full), n30 to n33 one for 3 rounds with every round in it (the same for each size below ten in packs/data/shared_settings/settings.yaml), s00 to s06 shotgun shells, p00 to p20 the reload bar, g00 and up the outline of a gun (tools/guns/pictures.mjs draws them, in the order of packs/data/guns/_order.json). Any other name shows nothing.
An attachment is one more picture over the outline: sa_gun_<gun>_<slot>_<letter>.png in the same folder, see Attachments.js. It only has to be there.
With --check it writes nothing and fails if something is out of date.
Every picture is its own element that is switched on and off. One element with a changing texture stays blank for fast changes, because the game loads it anew."""
import json, re, sys
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).parent.parent
OUT = ROOT / "packs/RP/textures/ui"
SLOTS = ["optic", "barrel", "under1", "under2", "side1", "side2", "stock"]      # as in Attachments.js
OUTLINE_SIZE = [64, 23]             # as in tools/guns/pictures.mjs
CHECK, stale = "--check" in sys.argv, []
EDGE, DARK, BLACK, WHITE = (150, 160, 172, 255), (58, 64, 74, 255), (20, 20, 26, 255), (245, 245, 245, 255)
YELLOW, ORANGE, RED, DARK_RED = (255, 206, 84, 255), (214, 138, 34, 255), (255, 80, 80, 255), (190, 44, 44, 255)

def magazine(n):
    im = Image.new("RGBA", (14, 24)); p = im.load()
    for y in range(2, 23):
        bend = max(0, (y - 8) // 5)
        for x in range(1 + bend, 11 + bend): p[x, y] = EDGE if x in (1 + bend, 10 + bend) or y in (2, 22) else DARK
        if y % 2 and 3 <= y <= 21 and (21 - y) // 2 < n:
            for x in range(3 + bend, 9 + bend):
                light = x < 7 + bend
                p[x, y] = (RED if light else DARK_RED) if n <= 2 else (YELLOW if light else ORANGE)
    return im

def small_magazine(size, n):          # straight, as high as its rounds need, standing on the same line as the others
    im = Image.new("RGBA", (14, 24)); d = ImageDraw.Draw(im)
    height = 3 if size <= 5 else 2 if size <= 6 else 1
    top = 22 - size * (height + 1) - 1
    d.rectangle((1, top, 12, 22), fill=DARK, outline=EDGE)
    low = n / size <= 0.2             # red together with the number, see showAmmo in AmmoText.js
    for i in range(n):                # the lowest round first
        y = 21 - height - i * (height + 1)
        d.rectangle((3, y, 10, y + height - 1), fill=RED if low else YELLOW); d.rectangle((8, y, 10, y + height - 1), fill=DARK_RED if low else ORANGE)
        if height == 3: d.point([(10, y), (10, y + 2)], fill=DARK)      # the pointed end
    return im

def shells(n):
    im = Image.new("RGBA", (14, 24)); d = ImageDraw.Draw(im)
    for i in range(6):          # bottom left first
        x, y = 2 + i % 2 * 6, 17 - i // 2 * 8
        if i < n: d.rectangle((x, y, x + 3, y + 4), fill=RED); d.line((x + 3, y, x + 3, y + 4), fill=DARK_RED); d.rectangle((x, y + 5, x + 3, y + 6), fill=YELLOW)
        else: d.rectangle((x, y, x + 3, y + 6), fill=DARK)
    return im

def bar(n):
    im = Image.new("RGBA", (22, 5), BLACK); d = ImageDraw.Draw(im); d.rectangle((1, 1, 20, 3), fill=DARK)
    if n: d.rectangle((1, 1, n, 3), fill=WHITE)
    return im

settings = (ROOT / "packs/data/shared_settings/settings.yaml").read_text("utf-8")
sizes = {int(s) for s in re.findall(r"^\s+\w+:\s*(\d+)", settings[settings.index("magazines:"):].split("\n\n")[0], re.M) if int(s) < 10}
if not sizes: sys.exit("no small magazines found in settings.yaml")
magazines = {f"m{n:02}": magazine(n) for n in range(11)} | {f"n{size}{n}": small_magazine(size, n) for size in sorted(sizes) for n in range(size + 1)} | {f"s{n:02}": shells(n) for n in range(7)}
bars = {f"p{n:02}": bar(n) for n in range(21)}
OUT.mkdir(exist_ok=True)
for name, im in (magazines | bars).items():
    file = OUT / f"sa_ammo_{name}.png"
    if not file.exists() or Image.open(file).convert("RGBA").tobytes() != im.tobytes():
        stale.append(file.name)
        if not CHECK: im.save(file, optimize=True)

TITLE, KEPT = "#hud_title_text_string", "#preserved_text"
OURS = f"(('%.3s' * {TITLE}) = 'sa:')"
def cut(a, b): return f"(('%.{b}s' * {KEPT}) - ('%.{a}s' * {KEPT}))"      # characters a to b of the text. "- x" after a "+" drops the first part
def element(kind, offset, target, expression, **more):
    return {"type": kind, "layer": 33, "anchor_from": "top_left", "anchor_to": "top_left", "offset": offset, **more, "bindings": [
        {"binding_type": "view", "source_control_name": "sa_ammo_data", "resolve_sibling_scope": True, "source_property_name": expression, "target_property_name": target}]}
def label(offset, size, expression): return element("label", offset, "#text", expression, text="#text", localize=False, shadow=True, font_size=size)
def picture(name, size, offset, expression): return {name: element("image", offset, "#visible", f"({expression} = '{name}')", texture=f"textures/ui/sa_ammo_{name}", keep_ratio=False, size=size)}

outlines, guns = [], json.loads((ROOT / "packs/data/guns/_order.json").read_text("utf-8"))
def outline(name, texture, expression): return {name: element("image", [45, -4], "#visible", expression, texture=f"textures/ui/{texture}", keep_ratio=False, size=OUTLINE_SIZE)}
for i, gun in enumerate(guns):
    is_gun = f"({cut(13, 16)} = 'g{i:02}')"
    outlines.append(outline(f"g{i:02}", f"sa_gun_{gun}", is_gun))
    for s, slot in enumerate(SLOTS):
        for file in sorted(OUT.glob(f"sa_gun_{gun}_{slot}_?.png")):
            letter = file.stem[-1]
            outlines.append(outline(f"g{i:02}_{slot}_{letter}", file.stem, f"({is_gun} and ({cut(16 + s, 17 + s)} = '{letter}'))"))

data = {"type": "panel", "size": [0, 0], "property_bag": {KEPT: "sa:"}, "bindings": [     # keeps our last text while the title fades or another pack shows one
    {"binding_name": TITLE, "binding_type": "global"},
    {"binding_name": TITLE, "binding_name_override": KEPT, "binding_type": "global", "binding_condition": "visibility_changed"},
    {"binding_type": "view", "source_property_name": f"({OURS} and not ({TITLE} = {KEPT}))", "target_property_name": "#visible"}]}
display = {"type": "panel", "size": [110, 26], "anchor_from": "bottom_right", "anchor_to": "bottom_left", "offset": [7, -1], "controls": [
    {"sa_ammo_data": data},
    {"count": label([19, -2], "large", f"('§' + {cut(3, 7)})")},
    {"spare": label([19, 16], "normal", f"({KEPT} - ('%.23s' * {KEPT}))")},
    *[picture(name, [14, 24], [0, 1], cut(7, 10)) for name in magazines],
    *[picture(name, [22, 5], [75, 18], cut(10, 13)) for name in bars],
    *outlines]}
# The popup above the hotbar. A gun shows its whole stat panel there if it is selected before the scripts gave it its short name
POPUP = [{"binding_name": "#item_text"}, {"binding_type": "view", "source_property_name": "((#item_text - '\ue200') = #item_text)", "target_property_name": "#visible"}]
insert = {"modifications": [{"array_name": "controls", "operation": "insert_back", "value": [{"sa_ammo@hud.sa_ammo": {}}]}]}
hud = {"namespace": "hud",
    "hud_title_text": {"bindings": [{"binding_name": TITLE, "binding_type": "global"}, {"binding_type": "view", "source_property_name": f"(not {OURS})", "target_property_name": "#visible"}]},
    "item_name_text_root": {"bindings": POPUP},     # touch uses this one directly
    "item_name_text": {"modifications": [{"array_name": "bindings", "operation": "insert_back", "value": POPUP}]},
    "jukebox_popup_text": {"bindings": []},
    "sa_ammo": display,
    "centered_gui_elements_at_bottom_middle": insert, "centered_gui_elements_at_bottom_middle_touch": insert}      # mouse and touch hotbar
file = Path(__file__).parent.parent / "packs/RP/ui/hud_screen.json"
file.parent.mkdir(exist_ok=True)
text = json.dumps(hud, ensure_ascii=False, indent=2) + "\n"
if not file.exists() or file.read_text("utf-8") != text:
    stale.append(file.name)
    if not CHECK: file.write_text(text, "utf-8", newline="\n")
for name in stale: print("out of date" if CHECK else "updated", name)
if CHECK and stale: sys.exit(1)
