"""Builds the ammo display next to the hotbar: the pictures in packs/RP/textures/ui and the layout in packs/RP/ui/hud_screen.json.
Run it after changing something here: python tools/build_ammo_hud.py
packs/BP/scripts/AmmoText.js sends the text that the layout takes apart by position, and picks the pictures by name:
m00 to m10 a magazine (empty to full), s00 to s06 shotgun shells, p00 to p20 the reload bar. Any other name shows nothing.
Every picture is its own element that is switched on and off. One element with a changing texture stays blank for fast changes, because the game loads it anew."""
import json
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).parent.parent / "packs/RP/textures/ui"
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

magazines = {f"m{n:02}": magazine(n) for n in range(11)} | {f"s{n:02}": shells(n) for n in range(7)}
bars = {f"p{n:02}": bar(n) for n in range(21)}
OUT.mkdir(exist_ok=True)
for name, im in (magazines | bars).items():
    file = OUT / f"sa_ammo_{name}.png"
    if not file.exists() or Image.open(file).convert("RGBA").tobytes() != im.tobytes(): im.save(file, optimize=True); print("updated", file.name)

TITLE, KEPT = "#hud_title_text_string", "#preserved_text"
OURS = f"(('%.3s' * {TITLE}) = 'sa:')"
def cut(a, b): return f"(('%.{b}s' * {KEPT}) - ('%.{a}s' * {KEPT}))"      # characters a to b of the text. "- x" after a "+" drops the first part
def element(kind, offset, target, expression, **more):
    return {"type": kind, "layer": 33, "anchor_from": "top_left", "anchor_to": "top_left", "offset": offset, **more, "bindings": [
        {"binding_type": "view", "source_control_name": "sa_ammo_data", "resolve_sibling_scope": True, "source_property_name": expression, "target_property_name": target}]}
def label(offset, size, expression): return element("label", offset, "#text", expression, text="#text", localize=False, shadow=True, font_size=size)
def picture(name, size, offset, expression): return {name: element("image", offset, "#visible", f"({expression} = '{name}')", texture=f"textures/ui/sa_ammo_{name}", keep_ratio=False, size=size)}

data = {"type": "panel", "size": [0, 0], "property_bag": {KEPT: "sa:"}, "bindings": [     # keeps our last text while the title fades or another pack shows one
    {"binding_name": TITLE, "binding_type": "global"},
    {"binding_name": TITLE, "binding_name_override": KEPT, "binding_type": "global", "binding_condition": "visibility_changed"},
    {"binding_type": "view", "source_property_name": f"({OURS} and not ({TITLE} = {KEPT}))", "target_property_name": "#visible"}]}
display = {"type": "panel", "size": [74, 26], "anchor_from": "bottom_right", "anchor_to": "bottom_left", "offset": [7, -1], "controls": [
    {"sa_ammo_data": data},
    {"count": label([19, -2], "large", f"('§' + {cut(3, 7)})")},
    {"spare": label([19, 16], "normal", f"({KEPT} - ('%.13s' * {KEPT}))")},
    *[picture(name, [14, 24], [0, 1], cut(7, 10)) for name in magazines],
    *[picture(name, [22, 5], [45, 5], cut(10, 13)) for name in bars]]}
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
if not file.exists() or file.read_text("utf-8") != text: file.write_text(text, "utf-8", newline="\n"); print("updated", file.name)
