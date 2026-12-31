"""Builds the look of our own screens (premium, settings, workbench): the pictures in packs/RP/textures/ui/sa_form and the layout in packs/RP/ui/server_form.json.
Run it after changing something here: python tools/build_form_ui.py          With --check it writes nothing and fails if something is out of date.
The colors and the beveled buttons are the ones of the website (Simple Arsenal, dark mode).
The game draws every form of every add-on with server_form.json. A form gets our look only if its title is one of TITLES, all others stay as they are in the game.
The titles, and the order and the marks of the buttons, have to match packs/BP/scripts/UI/FormStyle.js.
A mark is a color code inside a text. It is invisible, also where another add-on replaces server_form.json and the game's own look comes back."""
import io, json, re, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).parent.parent
OUT, UI = ROOT / "packs/RP/textures/ui/sa_form", ROOT / "packs/RP/ui/server_form.json"
CHECK, stale = "--check" in sys.argv, []
TITLES = {"premium": "Simple Arsenal Premium", "settings": "Simple Arsenal Settings", "workbench": "Firearms Workbench", "materials": "Simple Arsenal Materials", "guide": "Simple Arsenal Guide"}
SELECTED, READY, FIXED, LOCKED, MISSING = "§l", "§a", "§o", "§m", "§c"         # marks, see FormStyle.js
SETTING_SLOTS = 10                                    # the most settings there is room for
# How many items each row of each tab has. A place costs time when the form opens, so there are only as many as needed
WORKBENCH_JS = (ROOT / "packs/BP/scripts/UI/FirearmsWorkbenchMessages.js").read_text(encoding="utf-8")
ROWS = json.loads(re.search(r"const ROWS = (\[.*?\]);", WORKBENCH_JS, re.S).group(1))
TABS, STAT_SLOTS, MATERIAL_SLOTS = len(ROWS), 10, 3   # the buttons: the tabs, then all rows of all tabs
STAT_NAMES = ["DPS", "Ammo", "Body DMG", "Reload", "Head DMG", "Draw", "Accuracy", "Aim move", "Control", "Quiet"]   # in the order of the lore (tools/guns/stats.mjs)
NAME, CRAFT, MATERIAL, ITEM_SIZE = 0, 1, 2, 2 + MATERIAL_SLOTS   # the buttons of an item. NAME is the way to the full version, and its text holds everything else about the item
STYLE_JS = (ROOT / "packs/BP/scripts/UI/FormStyle.js").read_text(encoding="utf-8")
def fields(name):
    """The lengths of the texts that share a button: {"flags": (0, 4), "group": (4, 24)...}, from FormStyle.js"""
    places, end = {}, 0
    for key, length in re.findall(r"(\w+): (\d+)", re.search(rf"const {name} = {{(.*?)}}", STYLE_JS).group(1)): places[key] = (end, end + int(length)); end += int(length)
    return places, end
(ITEM_FIELDS, STATS_START), (PLACE_FIELDS, PLACE_START) = fields("ItemFields"), fields("PlaceFields")
LIST_SLOTS, GRAPH_ROWS, GRAPH_COLUMNS, GRID_SLOTS, INGREDIENT_SLOTS = 16, 16, 5, 9, 5   # see MaterialGuideMessages.js
STAT_ICONS = [0, 5, 1, 6, 2, 7, 3, 8, 4, 9]           # cells of glyph_E2.png in the order of the stats: DPS, Ammo, Body DMG, Reload...
ADDRESS = "wardenmods.com/guns"

rgb = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,)
f = lambda h: [round(c / 255, 3) for c in rgb(h)[:3]]
BG, SURFACE, RAISED, HOVER, LINE, TEXT, MUTED, ACCENT, INK, BLACK = "#0d0d10", "#17171c", "#1f1f26", "#33333d", "#2a2a32", "#f0f0f3", "#a5a5b0", "#fb923c", "#111114", "#000000"

def put(path, data):
    old = path.read_bytes() if path.exists() else None
    if path.suffix == ".json" and old is not None: old = old.replace(b"\r\n", b"\n")   # git may have changed the line endings
    if old == data: return
    if CHECK: stale.append(path.relative_to(ROOT).as_posix()); return
    path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(data)

def picture(name, im, slice_=None, kind="PNG"):
    b = io.BytesIO(); im.save(b, kind, **({"quality": 92, "subsampling": 0} if kind == "JPEG" else {}))
    put(OUT / f"{name}.{'jpg' if kind == 'JPEG' else 'png'}", b.getvalue())
    if slice_: put(OUT / f"{name}.json", json.dumps({"nineslice_size": slice_, "base_size": list(im.size)}).encode())

def mix(h, other, a): return tuple(round(x * (1 - a) + y * a) for x, y in zip(rgb(h)[:3], rgb(other)[:3])) + (255,)

def box(fill, edge=BLACK, top=0.0, bottom=0.0, size=10):
    """A square with a 1 px edge, a light line at the top and a dark one at the bottom: the website's beveled button."""
    im = Image.new("RGBA", (size, size), rgb(edge)); d = ImageDraw.Draw(im); d.rectangle((1, 1, size - 2, size - 2), rgb(fill) if isinstance(fill, str) else fill)
    base = fill if isinstance(fill, str) else "#%02x%02x%02x" % fill[:3]
    if top: d.line((1, 1, size - 2, 1), mix(base, "#ffffff", top))
    if bottom: d.rectangle((1, size - 3, size - 2, size - 2), mix(base, BLACK, bottom))
    return im

def pictures():
    picture("card", box(BG), 3)
    picture("pane", box(SURFACE, LINE), 2)
    for name, fill, hover in (("dark", RAISED, HOVER), ("orange", ACCENT, "#ffa65c")):
        picture(f"{name}", box(fill, top=.12 if name == "dark" else .28, bottom=.2 if name == "dark" else .28), 3)
        picture(f"{name}_hover", box(hover, "#ffffff", top=.12, bottom=.2), 3)
        im = box(fill); ImageDraw.Draw(im).line((1, 1, 8, 1), mix(fill, BLACK, .25)); picture(f"{name}_pressed", im, 3)
    picture("cell", box("#3a3a45", BLACK, top=.1, bottom=.18), 3); picture("cell_hover", box("#4b4b59", "#ffffff", top=.1, bottom=.18), 3); picture("cell_pressed", box("#2b2b34", BLACK), 3)
    ring = Image.new("RGBA", (10, 10)); d = ImageDraw.Draw(ring); d.rectangle((0, 0, 9, 9), None, rgb(ACCENT)); d.rectangle((1, 1, 8, 8), None, rgb(ACCENT)); picture("ring", ring, 3)
    # Can be crafted now: a hammer. The others are dimmed
    rows = (".kkkkkkkk..", "kwwwwwwggk.", "kwggggggddk", "kggggggdddk", ".kkkbbokkk.", "...kbbok...", "...kbbok...", "...kbbok...", "...kbbok...", "...kbook...", "....kkk....")
    hammer = Image.new("RGBA", (11, 11)); hammer.putdata([{"k": rgb(BLACK), "w": rgb("#ffffff"), "g": rgb("#cdd2da"), "d": rgb("#8a909c"), "b": rgb(ACCENT), "o": rgb("#b85f18")}.get(c, (0, 0, 0, 0)) for r in rows for c in r])
    picture("hammer", hammer.resize((44, 44), Image.NEAREST)); picture("dim", Image.new("RGBA", (4, 4), rgb(BG)[:3] + (110,)))
    # The bars of a gun's stats, one picture per number of full blocks, in the colors of the inventory (tools/build_stat_icons.py)
    for n in range(1, 6):
        im = Image.new("RGBA", (24, 7)); d = ImageDraw.Draw(im); color, light = (("#ff5050", "#ff8c8c"), ("#ffd654", "#ffff90"), ("#6ee66e", "#aaffaa"))[0 if n <= 1 else 1 if n <= 3 else 2]
        for i in range(5):
            d.rectangle((i * 5, 0, i * 5 + 3, 6), rgb(color if i < n else "#48505a"))
            if i < n: d.line((i * 5, 0, i * 5 + 3, 0), rgb(light))
        picture(f"bar_{n}", im)
    # The same icons as in the inventory, from tools/build_stat_icons.py
    sheet = Image.open(ROOT / "packs/RP/font/glyph_E2.png").convert("RGBA")
    for i, c in enumerate(STAT_ICONS):
        im = sheet.crop((c * 16, 3, c * 16 + 9, 12)); im.putdata([p if p[3] > 9 else (0, 0, 0, 0) for p in im.getdata()]); picture(f"stat_{i}", im)
    # From the ingredients to the result
    arrow = Image.new("RGBA", (22, 15)); d = ImageDraw.Draw(arrow); d.rectangle((0, 6, 13, 8), rgb(MUTED))
    for i in range(8): d.line((14 + i, i, 14 + i, 14 - i), rgb(MUTED))
    picture("arrow", arrow)
    # The lines of the graph, to the next thing on the right: from its only ingredient, or from the first, the others and the last of several. "pass" goes by
    for name, parts in (("one", "lr>"), ("first", "lr>d"), ("middle", "lud"), ("last", "lu"), ("pass", "ud")):
        im = Image.new("RGBA", (48, 96)); d = ImageDraw.Draw(im); c = rgb(MUTED)
        if "l" in parts: d.rectangle((0, 44, 27, 51), c)
        if "r" in parts: d.rectangle((20, 44, 40, 51), c)
        if "u" in parts: d.rectangle((20, 0, 27, 51), c)
        if "d" in parts: d.rectangle((20, 44, 27, 95), c)
        if ">" in parts: d.polygon([(34, 34), (47, 47), (47, 48), (34, 61)], c)
        picture(f"line_{name}", im)
    # The inner edge of the border, sunk in like on Minecraft's own windows
    inner = Image.new("RGBA", (6, 6)); d = ImageDraw.Draw(inner); d.rectangle((0, 0, 5, 5), None, rgb("#ffffff")); d.line((0, 5, 0, 0, 5, 0), rgb("#373737")); inner.putpixel((0, 5), rgb("#c6c6c6")); inner.putpixel((5, 0), rgb("#c6c6c6")); picture("frame", inner, 1)
    # The workbench as a block, seen from above and the side: every corner of its model is a point in space, what is nearest to the eye stays
    skin = np.asarray(Image.open(ROOT / "packs/RP/textures/blocks/firearms_workbench.png").convert("RGBA")); size = 256; out = np.zeros((size, size, 4), "uint8"); depth = np.full((size, size), -1e9)
    a, e = np.radians(35), np.radians(28); right = np.array([np.cos(a), 0, np.sin(a)]); eye = np.array([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)]); up = np.cross(eye, right) * np.sign(np.cross(eye, right)[1])
    cubes = [c for b in json.loads((ROOT / "packs/RP/models/blocks/geometry.firearms_workbench.json").read_text(encoding="utf-8-sig"))["minecraft:geometry"][0]["bones"] for c in b.get("cubes", [])]
    def turn(c, points):
        """Turns the points of a cube like the game does: around its pivot, first x, then y, then z."""
        if "rotation" not in c: return points
        points = points - np.array(c["pivot"], float)
        for axis, angle in zip((0, 1, 2), np.radians(np.array(c["rotation"], float) * (-1, -1, 1))):
            i, j = (axis + 1) % 3, (axis + 2) % 3; p = points.copy(); points[..., i] = p[..., i] * np.cos(angle) - p[..., j] * np.sin(angle); points[..., j] = p[..., i] * np.sin(angle) + p[..., j] * np.cos(angle)
        return points + np.array(c["pivot"], float)
    ends = np.array([[np.array(c["origin"]) + np.array(c["size"]) * k for k in np.ndindex(2, 2, 2)] for c in cubes if "rotation" not in c]).reshape(-1, 3); px, py = ends @ right, ends @ up; zoom = (size - 8) / max(np.ptp(px), np.ptp(py))
    for c in cubes:
        o, s = np.array(c["origin"], float), np.array(c["size"], float)
        for face, axis, side, u, v, light in (("north", 2, 0, 0, 1, .8), ("south", 2, 1, 0, 1, .8), ("east", 0, 1, 2, 1, .6), ("west", 0, 0, 2, 1, .6), ("up", 1, 1, 0, 2, 1)):
            uv = c["uv"].get(face)
            if uv is None: continue
            n = np.linspace(0, 1, 400, endpoint=False) + 1 / 800; A, B = np.meshgrid(n, n); P = np.empty((400, 400, 3)); P[..., axis] = o[axis] + s[axis] * side
            P[..., u] = o[u] + s[u] * (A if face in ("south", "west") else 1 - A); P[..., v] = o[v] + s[v] * (1 - B); P = turn(c, P)
            x_ = ((P @ right - (px.min() + px.max()) / 2) * zoom + size / 2).astype(int); y_ = (size / 2 - (P @ up - (py.min() + py.max()) / 2) * zoom).astype(int); z = P @ eye; x_, y_ = np.clip(x_, 0, size - 1), np.clip(y_, 0, size - 1)
            color = skin[np.clip((uv["uv"][1] + B * uv["uv_size"][1]).astype(int), 0, 127), np.clip((uv["uv"][0] + A * uv["uv_size"][0]).astype(int), 0, 127)].astype(float)
            color[..., :3] *= light; order = np.argsort(z, axis=None); order = order[color[..., 3].flat[order] > 9]; xs, ys, zs = x_.flat[order], y_.flat[order], z.flat[order]
            near = zs > depth[ys, xs]; xs, ys, zs, order = xs[near], ys[near], zs[near], order[near]; depth[ys, xs] = zs; out[ys, xs] = color.reshape(-1, 4)[order]
    picture("workbench", Image.fromarray(out).resize((64, 64), Image.LANCZOS))

    # Close cross and the two states of a switch
    # A text box: dark and sunken, with a light edge. No other button looks like that
    for name, edge in (("textbox", "#8a8a96"), ("textbox_hover", "#ffffff")):
        im = box("#050507", edge).convert("RGBA"); d = ImageDraw.Draw(im); d.line((1, 8, 1, 1, 8, 1), rgb("#2a2a32"))
        if name == "textbox_hover": d.rectangle((2, 2, 8, 8), (0, 0, 0, 0))  # only the edge, so that it never covers the text
        picture(name, im, 3)
    x = Image.new("RGBA", (64, 64)); d = ImageDraw.Draw(x)
    for a in ((14, 14, 50, 50), (50, 14, 14, 50)): d.line(a, rgb(TEXT), 9)
    picture("cross", x.resize((32, 32), Image.LANCZOS))
    for name, fill, knob in (("on", ACCENT, 15), ("off", "#3a3a45", 1)):
        for state in ("", "_hover"):
            im = Image.new("RGBA", (28, 14), rgb("#ffffff" if state else BLACK)); d = ImageDraw.Draw(im); d.rectangle((1, 1, 26, 12), rgb(fill)); d.line((1, 1, 26, 1), mix(fill, BLACK, .3))
            im.paste(box(TEXT if name == "on" else "#a5a5b0", BLACK, .5, .2, 12), (knob, 1)); picture(f"switch_{name}{state}", im)

    # The premium screen. 5 px here are 1 unit of the game's interface.
    k = 5; W, H = 160 * k, 196 * k
    art = Image.open(Path(__file__).parent / "form_ui/key_art.webp").convert("RGB")
    logo_h = 335; low = art.crop((0, 300, 690, 1000)); low = low.resize((W, round(700 * W / 690)), Image.LANCZOS)
    logo = art.crop((15, 0, 985, logo_h)); lw = 146 * k; logo = logo.resize((lw, round(logo_h * lw / 970)), Image.LANCZOS)
    pane = Image.new("RGB", (W, H)); sky = art.crop((0, 0, 14, 1000)).resize((W, H), Image.LANCZOS); pane.paste(sky, (0, 0)); y0 = H - low.height
    fade = Image.new("L", low.size, 255); fd = ImageDraw.Draw(fade)
    for y in range(90): fd.line((0, y, W, y), round(255 * y / 90))
    pane.paste(low, (0, y0), fade)
    fade = Image.new("L", logo.size, 255); fd = ImageDraw.Draw(fade)
    for y in range(40): fd.line((0, logo.height - 1 - y, lw, logo.height - 1 - y), round(255 * y / 40))
    for x_ in range(30):
        for xx in (x_, lw - 1 - x_):
            for y in range(logo.height): fade.putpixel((xx, y), min(fade.getpixel((xx, y)), round(255 * x_ / 30)))
    pane.paste(logo, (2 * k, 0), fade)
    ss = Image.new("L", (W * 2, H * 2)); ImageDraw.Draw(ss).polygon((0, 0, 2 * (W - 6 * k), 0, 2 * (W - 28 * k), 2 * H, 0, 2 * H), 255); cut = ss.resize((W, H), Image.LANCZOS)
    im = Image.new("RGB", (W, H), rgb(BG)[:3]); im.paste(pane, (0, 0), cut)
    ln = Image.new("L", (W * 2, H * 2)); ImageDraw.Draw(ln).polygon((2 * (W - 6 * k), 0, 2 * (W - 4 * k), 0, 2 * (W - 26 * k), 2 * H, 2 * (W - 28 * k), 2 * H), 255)
    im.paste(rgb(ACCENT)[:3], (0, 0), ln.resize((W, H), Image.LANCZOS)); picture("art", im, kind="JPEG")

    font = lambda file, size: ImageFont.truetype(f"C:/Windows/Fonts/{file}.ttf", size)
    def spaced(d, xy, text, fnt, fill, gap):
        x_, y = xy
        for c in text: d.text((x_, y), c, font=fnt, fill=fill, anchor="ls"); x_ += d.textlength(c, font=fnt) + gap
        return x_
    im = Image.new("RGBA", (198 * k, 97 * k)); d = ImageDraw.Draw(im)
    for i, t in enumerate(("Download the", "FREE upgrade!")): spaced(d, (-3, (22 + 26 * i) * k), t, font("seguibl", 128), rgb(TEXT), -3)
    bold = "Unlocks the Workbench:"; small = {"fill": rgb(MUTED), "anchor": "ls"}
    d.text((0, 65 * k), bold, font=font("segoeuib", 43), **small)
    d.text((d.textlength(bold + " ", font=font("segoeuib", 43)), 65 * k), "craft every gun,", font=font("segoeui", 43), **small)
    d.text((0, 76 * k), "magazine and ammo in survival!", font=font("segoeui", 43), **small)
    d.text((0, 94 * k), "Download link:", font=font("segoeuib", 62), fill=rgb(ACCENT), anchor="ls")
    picture("offer", im)
    # The names of the stats with their icons, in two columns: one picture instead of 20 parts for every gun
    names = Image.new("RGBA", (142 * k, 50 * k)); d = ImageDraw.Draw(names)
    for i, t in enumerate(STAT_NAMES):
        x_, y = (i % 2) * 71 * k, i // 2 * 10 * k; icon = Image.open(OUT / f"stat_{i}.png").convert("RGBA").resize((9 * k, 9 * k), Image.NEAREST); names.paste(icon, (x_, y + k // 2), icon)
        d.text((x_ + 12 * k, y + 5 * k), t, font=font("segoeui", 28), fill=rgb(MUTED), anchor="lm")
    picture("stat_names", names)
    q = box(ACCENT, BLACK, top=.25, bottom=.25, size=11).resize((11 * k, 11 * k), Image.NEAREST); ImageDraw.Draw(q).text((5.5 * k, 5 * k), "?", font=font("segoeuib", 38), fill=rgb(INK), anchor="mm"); picture("help", q)
    # A picture, because the words to press are bold
    im = Image.new("RGBA", (198 * k, 12 * k)); d = ImageDraw.Draw(im); words = [(t, font("segoeuib" if t.startswith("Ctrl") else "segoeui", 42)) for t in ("Click it, press ", "Ctrl+A", ", then ", "Ctrl+C")]
    x_ = (198 * k - sum(d.textlength(t, font=fnt) for t, fnt in words)) / 2
    for t, fnt in words: d.text((x_, 8.5 * k), t, font=fnt, fill=rgb(ACCENT), anchor="ls"); x_ += d.textlength(t, font=fnt)
    picture("copy_hint", im)

T = "textures/ui/sa_form/"
def image(name, size=("100%", "100%"), layer=1, **more): return {"type": "image", "texture": T + name, "size": list(size), "layer": layer, **more}
def label(text, color=TEXT, scale=1.0, layer=4, **more): return {"type": "label", "text": text, "color": f(color), "font_type": "smooth", "font_scale_factor": scale, "layer": layer, **more}
def at(anchor, x=0, y=0): return {"anchor_from": anchor, "anchor_to": anchor, "offset": [x, y]}
def has(mark, text="#t"): return f"(not (({text} - '{mark}') = {text}))"
def view(expr, target="#visible"): return {"binding_type": "view", "source_property_name": expr, "target_property_name": target}
# "always", because the game stops updating what is hidden: an empty cell would never notice that it got a text
def cell(name, override): return {"binding_name": name, "binding_name_override": override, "binding_type": "collection", "binding_collection_name": "form_buttons", "binding_condition": "always"}
TXT = cell("#form_button_text", "#t"); DETAILS = {"binding_type": "collection_details", "binding_collection_name": "form_buttons"}
# A part of a text that holds several, without what it is filled up with. '%.4s' * x are the first 4 letters of x
def part(start, end): return f"('%.{end}s' * #t)" if start == 0 else f"(('%.{end}s' * #t) - ('%.{start}s' * #t))"
def field(name, places=ITEM_FIELDS): return f"({part(*places[name])} - '~')"
def flag(letter): return has(letter, part(*ITEM_FIELDS["flags"]))
def filled(expr): return [TXT, view(expr, "#part"), view("(not (#part = ''))")]   # shows only if there is something in it. In one step the game gets it wrong
def written(name): return f"(('§r' + {part(*ITEM_FIELDS[name])}) - '~' - '_')"   # a text to show. It starts with "_", and is cleaned up last, because the game takes a text that starts with a digit for a number
def without(marks, t="#t"):
    for m in marks: t = f"({t} - '{m}')"
    return t
# Every page is always there and only one shows. Making just that one with a factory is not faster, and texts stay empty from the second page on, also the address
def when(title): return [{"binding_name": "#title_text"}, view(f"(#title_text = '{TITLES[title]}')")]
# Minecraft's own window (the game's texture, so it follows texture packs), 6 units wider than the screen on every side
WINDOW = {"window": {"type": "panel", "size": ["100%", "100%"], "controls": [
    {"back": {"type": "image", "texture": "textures/ui/dialog_background_opaque", "size": ["100% + 12px", "100% + 12px"], "layer": 0}}, {"edge": image("frame", ("100% + 2px", "100% + 2px"), 30)}]}}
# A screen as wide as given, but never wider than the display (some tablets are only 320 to 340 units wide)
def wide(w, h): return {"size": ["100% - 16px", h], "max_size": [w, h]}
ICON = [cell("#form_button_texture", "#texture"), cell("#form_button_texture_file_system", "#texture_file_system"), view("(not ((#texture = '') or (#texture = 'loading')))")]

def layout():
    ui = {"namespace": "server_form"}
    # The game's own two forms, plus ours on the same data. Only the one with the right title shows.
    other = " or ".join(f"(#title_text = '{t}')" for t in TITLES.values())
    plain = [{"binding_name": "#title_text"}, view(f"(not ({other}))")]
    pick = lambda *ours, own: {"type": "panel", "size": ["100%", "100%"], "controls": [{"plain": {"type": "panel", "size": ["100%", "100%"], "bindings": plain, "controls": [{f"form@server_form.{own}": {}}]}}] + [{o: {"type": "panel", "size": ["100%", "100%"], "bindings": when(o), "controls": [{f"form@server_form.sa_{o}": {}}]}} for o in ours]}
    ui["sa_long_form"] = pick("premium", "workbench", "materials", "guide", own="long_form")
    ui["sa_custom_form"] = pick("settings", own="custom_form")
    ui["main_screen_content"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"server_form_factory": {"type": "factory", "control_ids": {"long_form": "@server_form.sa_long_form", "custom_form": "@server_form.sa_custom_form"}}}]}

    # Buttons
    state = lambda suffix, y=0: {"type": "panel", "size": ["100%", "100%"], "controls": [{"back": {"type": "image", "texture": f"($look + '{suffix}')", "size": ["100%", "100%"], "layer": 1}}, {"content@$content": {"layer": 3, "offset": [0, y]}}]}
    ui["sa_button@common.button"] = {"$look|default": T + "dark", "$content|default": "server_form.sa_button_text", "$caption|default": "", "$caption_color|default": f(TEXT), "$caption_bindings|default": [],
        "$pressed_button_name|default": "button.form_button_click", "controls": [{"default": state("")}, {"hover": state("_hover")}, {"pressed": state("_pressed", 1)}]}
    ui["sa_button_text"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"text": {"type": "label", "text": "$caption", "color": "$caption_color", "font_type": "smooth", "text_alignment": "center", "offset": [0, -1], "bindings": "$caption_bindings", "layer": 1}}]}
    ui["sa_cross"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"cross": image("cross", (8, 8), offset=[0, -1], bilinear=True)}]}
    ui["sa_close@server_form.sa_button"] = {"size": [16, 16], "$pressed_button_name": "button.menu_exit", "$content": "server_form.sa_cross", "$button_tts_header": "accessibility.button.close"}

    # Premium: the buttons of the form are "Gun guide", "Settings", the address, which is shown in a text box so that it can be copied, and "Got it"
    hint = lambda text, ignored: label(text, ACCENT, text_alignment="center", size=["100%", "default"], ignored=ignored)
    ui["sa_premium"] = {"type": "panel", **wide(372, 200), "layer": 2, "controls": [
        {"card": image("card")}, WINDOW, {"art": {"type": "panel", "size": ["100% - 212px", "100% - 4px"], **at("left_middle", 2), "clips_children": True, "layer": 2, "controls": [{"picture": image("art", (160, 196), 1, bilinear=True, **at("right_middle"))}]}},
        {"offer": image("offer", (198, 97), 3, bilinear=True, **at("top_right", -9, 9))},
        {"address": {"type": "panel", "size": [198, 26], **at("top_right", -9, 107), "controls": [
            {"back": image("textbox")},
            {"text": label(ADDRESS, TEXT, font_size="large", size=["100% - 14px", "default"], offset=[0, -1], ignored="$win10_edition")},
            {"box": {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%"], "layer": 3, "ignored": "(not $win10_edition)", "collection_name": "form_buttons", "controls": [{"edit@server_form.sa_address_box": {"collection_index": 2}}]}}]}},
        {"hints": {"type": "panel", "size": [198, 12], **at("top_right", -9, 136), "controls": [
            {"pc": image("copy_hint", bilinear=True, ignored="(not $win10_edition)")},
            {"console": hint("Open this on your phone or PC", "(not $is_console)")},
            {"phone": hint("Type this in your browser", "($win10_edition or $is_console)")}]}},
        {"buttons": {"type": "stack_panel", "orientation": "horizontal", "size": [198, 24], **at("bottom_right", -9, -10), "collection_name": "form_buttons", "controls": [
            {"guide@server_form.sa_button": {"size": [70, "100%"], "collection_index": 0, "$caption": "Gun guide!", "$button_bindings": [DETAILS]}}, {"gap1": {"type": "panel", "size": [4, 1]}},
            {"settings@server_form.sa_button": {"size": [60, "100%"], "collection_index": 1, "$caption": "Settings!", "$button_bindings": [DETAILS]}}, {"gap2": {"type": "panel", "size": [4, 1]}},
            {"close@server_form.sa_button": {"size": [60, "100%"], "collection_index": 3, "$caption": "Got it!", "$button_bindings": [DETAILS]}}]}}]}
    ui["sa_address_box@common.text_edit_box"] = {"size": ["100%", "100%"], "max_length": 100, "$text_box_name": "sa_address", "$text_edit_box_grid_collection_name": "form_buttons", "$text_edit_box_content_binding_type": "collection", "$text_edit_box_content_binding_name": "#form_button_text",
        "enabled": True, "$text_edit_box_enabled_binding_type": "none", "$text_edit_box_placeholder_content_binding_type": "none", "$place_holder_text": "",
        "$text_background_default": "common.empty_panel", "$text_background_hover": "server_form.sa_textbox_hover", "$text_offset": [8, 0], "$font_size": "large", "$text_edit_box_font_type": "smooth", "$color": f(TEXT), "$text_box_text_color": f(TEXT)}
    ui["sa_textbox_hover"] = image("textbox_hover", layer=0)  # below the text, which is on layer 1

    # Settings: a row with a switch for each setting, or a word where there is nothing to switch. The switches flip on the screen, and every way out sends them all to the script
    head = lambda title, sub: [{"title": label(title, scale=1.5, **at("top_left", 13, 9))}, {"sub": label(sub, MUTED, .8, **at("top_left", 13, 25))}, {"bar": image("orange", (3, 24), 3, **at("top_left", 5, 9))}, {"close@server_form.sa_close": {**at("top_right", -7, 7), "layer": 5, "$pressed_button_name": "button.submit_custom_form"}}]
    ui["sa_settings"] = {"type": "panel", "size": [250, 204], "layer": 2, "controls": [{"card": image("card")}, WINDOW] + head("Settings", "Simple Arsenal") + [
        {"list@common.scrolling_panel": {"size": ["100% - 16px", "100% - 74px"], **at("top_middle", 0, 39), "layer": 3, "$show_background": False, "$scrolling_content": "server_form.sa_settings_rows", "$scroll_size": [4, "100%"], "$scrolling_pane_size": ["100%", "100%"], "$scroll_bar_right_padding_size": [0, 0], "$allow_scrolling_even_when_content_fits": False}},
        {"done@server_form.sa_button": {"size": ["100% - 18px", 24], **at("bottom_middle", 0, -9), "layer": 3, "$look": T + "orange", "$caption": "#submit_text", "$caption_bindings": [{"binding_name": "#submit_text"}], "$button_focus_precedence": 1, "$caption_color": f(INK), "$pressed_button_name": "button.submit_custom_form"}},
        # Escape, "back" on a phone and B on a controller
        {"back": {"type": "input_panel", "size": ["100%", "100%"], "layer": 1, "consume_event": True, "button_mappings": [{"from_button_id": "button.menu_cancel", "to_button_id": "button.submit_custom_form", "mapping_type": "global"}]}}]}
    # Fixed places instead of a list as long as the form: the game can keep the length of an older form, which leaves empty rows
    row = {"binding_name": "#custom_text", "binding_name_override": "#t", "binding_type": "collection", "binding_collection_name": "custom_form", "binding_condition": "always"}
    ui["sa_settings_rows"] = {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%c"], **at("top_left"), "collection_name": "custom_form", "controls": [{f"setting{i}@server_form.sa_setting": {"collection_index": i}} for i in range(SETTING_SLOTS)]}
    word = lambda text, mark, color: label(text, color, .9, **at("right_middle", -7), bindings=[row, view(has(mark))])
    ui["sa_setting"] = {"type": "panel", "size": ["100%", 24], "bindings": [row, view("(not (#t = ''))")], "controls": [
        {"back": image("pane", ("100% - 2px", 22))}, {"name": label("#name", layer=5, **at("left_middle", 8), bindings=[row, view(without((FIXED, LOCKED)), "#name")])},
        {"fixed": word("Always on", FIXED, MUTED)}, {"locked": word("In the Premium version!", LOCKED, ACCENT)},
        {"switch": {"type": "panel", "size": ["100% - 2px", 22], "bindings": [row, view(f"({without((FIXED, LOCKED))} = #t)")], "controls": [{"toggle@server_form.sa_toggle": {}}]}}]}
    # The whole row is the switch
    ui["sa_toggle@settings_common.option_toggle_control"] = {"size": ["100%", "100%"], "layer": 3, "$enabled": True, "$toggle_name": "custom_toggle", "$option_binding_name": "#custom_toggle_state", "$toggle_state_binding_name": "#custom_toggle_state", "$toggle_binding_type": "collection",
        "$option_enabled_binding_name": "#custom_toggle_enabled", "$toggle_enabled_binding_name": "#custom_toggle_enabled", "$toggle_enabled_binding_type": "collection", "$toggle_grid_collection_name": "custom_form",
        **{f"${a}{b}_control": f"server_form.sa_switch_{c}{d}" for a, c in (("checked", "on"), ("unchecked", "off")) for b, d in (("", ""), ("_hover", "_hover"), ("_locked", ""), ("_locked_hover", ""))}}
    for s in ("on", "off", "on_hover", "off_hover"): ui[f"sa_switch_{s}"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"knob": image(f"switch_{s}", (28, 14), 2, **at("right_middle", -5))}]}

    # Workbench: tabs and items on the left, the recipe of the selected item on the right. Every item of every tab is in the form, and radio buttons of the game choose what shows, so nothing has to load.
    # The script marks what is selected at the start. That counts as long as the radio button "none", which nobody sees, is still the chosen one
    slot = lambda i, name, **more: {f"{name}{i}@server_form.sa_{name}": {"collection_index": i, **more}}
    # The game gives out the button numbers (collection_index) only inside a stack_panel
    numbered = lambda child, size, **more: {"type": "stack_panel", "orientation": "vertical", "size": size, "collection_name": "form_buttons", **more, "controls": [child]}
    shown = [TXT, view("(not (#t = ''))")]
    source = lambda control, prop, target: {"binding_type": "view", "source_control_name": control, "source_property_name": prop, "target_property_name": target}
    def radio(group, i, last, look=None):
        states = [f"{a}{b}" for a in ("checked", "unchecked") for b in ("", "_hover", "_locked", "_locked_hover")]
        return {"$toggle_name": group, "$radio_toggle_group": True, "$toggle_group_forced_index": i, "$toggle_group_default_selected": last, "$toggle_binding_type": "none",
            **{f"{s}_control": "" if look is None else "hover" if "hover" in s else "face" for s in states}, "controls": [] if look is None else [{"face": image(look)}, {"hover": image(look + "_hover")}]}
    none = lambda name, group, last: {f"{name}@common.toggle": {**radio(group, last, last), "size": [1, 1], "$toggle_focus_enabled": False}}
    # One step at a time: the game gets "and", "or" and "not" wrong when they are in the same line
    chosen = lambda pick, nobody, marked=has(SELECTED): [source(pick, "#toggle_state", "#on"), source(nobody, "#toggle_state", "#none"), view(marked, "#marked"), view("(#none and #marked)", "#start"), view("(#on or #start)", "#chosen")]
    # The tabs of a page are its first buttons. f"{name}cell{i}" is where to read whether tab i is open
    tab_cell = lambda name, i, count: {f"{name}cell{i}": {"type": "panel", "size": [f"{100 / count:.1f}%", 20], "collection_index": i, "bindings": [TXT] + chosen(f"{name}{i}", f"{name}none"), "controls": [
        {f"{name}{i}@common.toggle": {**radio(f"sa_{name}", i, count, "dark"), "size": ["100% - 2px", "100%"]}}, {"text": label("#name", offset=[0, -1], bindings=[TXT, view(without((SELECTED,)), "#name")])},
        {"open": {"type": "panel", "size": ["100% - 2px", "100%"], "layer": 6, "bindings": [source(f"{name}cell{i}", "#chosen", "#visible")], "controls": [{"back": image("orange")}, {"text": label("#name", INK, offset=[0, -1], bindings=[TXT, view(without((SELECTED,)), "#name")])}]}}]}}
    ui["sa_workbench"] = {"type": "panel", **wide(436, 204), "layer": 2, "controls": [
        {"card": image("card")}, WINDOW, {"close@server_form.sa_close": {**at("top_right", -11, 11), "layer": 9}}, none("tabnone", "sa_tab", TABS),
        {"tabs": {"type": "stack_panel", "orientation": "horizontal", "size": ["61% - 5px", 20], **at("top_left", 6, 6), "layer": 3, "collection_name": "form_buttons", "controls": [tab_cell("tab", i, TABS) for i in range(TABS)]}}]}
    first = TABS
    for tab, rows in enumerate(ROWS):
        items, details, number = [], [], 0
        for r, columns in enumerate(rows):
            start = first; first += columns * ITEM_SIZE; cells = []
            for c in range(columns):
                n = start + c * ITEM_SIZE; pick, cell_name = f"pick{n}", f"itemcell{n}"
                cells.append({cell_name: {"type": "panel", "size": ["29.3%", 24], "collection_index": n + NAME, "bindings": shown + chosen(pick, f"none{tab}", flag("S")), "controls": [
                    {f"{pick}@common.toggle": {**radio(f"sa_item{tab}", number, sum(rows), "cell"), "size": ["100% - 2px", "100% - 2px"]}}, {"look@server_form.sa_item": {}},
                    {"ring": {**image("ring", ("100% - 2px", "100% - 2px"), 9), "bindings": [source(cell_name, "#chosen", "#visible")]}}]}}); number += 1
                stats = [{"stats": {"type": "panel", "size": ["100%", 54], "collection_index": n + NAME, "bindings": filled(f"(#t - {part(0, STATS_START)})"), "controls": [{"names": image("stat_names", ("100%", 50), 3, bilinear=True, keep_ratio=False, **at("top_left"))}, {"bars": {"type": "stack_panel", "orientation": "vertical", "size": ["100%", 50], **at("top_left"), "controls": [
                    {f"bars{i}": {"type": "stack_panel", "orientation": "horizontal", "size": ["100%", 10], "controls": [{f"bar{i + c2}@server_form.sa_bar{i + c2}": {}} for c2 in range(2)]}} for i in range(0, STAT_SLOTS, 2)]}}]}}] if tab == 0 else []
                details.append({f"detail{n}": {"type": "panel", "size": ["100%", "100%"], "bindings": [source(cell_name, "#chosen", "#visible")], "controls": [
                    {"top": numbered(slot(n + NAME, "name"), ["100%", 47], **at("top_left"))},
                    {"parts": {"type": "stack_panel", "orientation": "vertical", "size": ["100% - 14px", 108], **at("top_middle", 0, 54), "collection_name": "form_buttons", "controls": stats + [slot(n + MATERIAL + i, "material") for i in range(MATERIAL_SLOTS)]}},
                    {"bottom": numbered(slot(n + CRAFT, "craft"), ["100% - 12px", 22], **at("bottom_middle", 0, -6), layer=3)}]}})
            # The row takes no room if its first item is empty
            items.append({f"row{r}": {"type": "stack_panel", "orientation": "horizontal", "size": ["100%", 24], "collection_index": start + NAME, "bindings": shown, "collection_name": "form_buttons", "controls": [slot(start + NAME, "title")] + cells}})
        ui[f"sa_items{tab}"] = {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%c"], **at("top_left"), "collection_name": "form_buttons", "controls": items}
        ui["sa_workbench"]["controls"].append({f"page{tab}": {"type": "panel", "size": ["100%", "100%"], "layer": 2, "bindings": [source(f"tabcell{tab}", "#chosen", "#visible")], "controls": [none(f"none{tab}", f"sa_item{tab}", sum(rows)),
            {"items@common.scrolling_panel": {"size": ["61%", 168], **at("top_left", 6, 30), "layer": 3, "$show_background": False, "$scrolling_content": f"server_form.sa_items{tab}", "$scroll_size": [4, "100%"], "$scrolling_pane_size": ["100%", "100%"], "$scroll_bar_right_padding_size": [0, 0], "$allow_scrolling_even_when_content_fits": False}},
            {"recipe": {"type": "panel", "size": ["39% - 14px", 192], **at("bottom_right", -6, -6), "layer": 2, "controls": [{"back": image("pane")}] + details}}]}})
    ui["sa_title"] = {"type": "panel", "size": ["12%", 24], "bindings": filled(field("group")), "controls": [{"text": label("#name", ACCENT, .9, size=["default", "default"], **at("left_middle", 1), bindings=[TXT, view(f"({field('group')} - '^')", "#name")])}]}
    ui["sa_item"] = {"type": "panel", "size": ["100%", "100%"], "controls": [
        {"icon": {"type": "image", "size": [18, 18], "layer": 6, **at("left_middle", 3), "bilinear": True, "bindings": ICON}},
        {"name": label("#name", TEXT, .68, 6, size=["100% - 33px", "default"], **at("left_middle", 22), bindings=[TXT, view(written("short"), "#name")])},
        {"dim": {**image("dim", ("100% - 4px", "100% - 4px"), 7, keep_ratio=False), "bindings": [TXT, view(f"({without(('R', 'B'), part(*ITEM_FIELDS['flags']))} = {part(*ITEM_FIELDS['flags'])})")]}},
        {"hammer": {**image("hammer", (8, 8), 8, **at("right_middle", -4)), "bindings": [TXT, view(flag("R"))]}}]}
    # Picture and name of an item, and for what the base pack can't make, a button that leads to the full version
    premium_text = lambda scale: {"text": label("Only craftable in the Premium version", ACCENT, scale, 5, offset=[0, -1])}
    premium = lambda scale: {"button@server_form.sa_row_button": {"size": ["100%", "100%"], "$look": T + "dark"}}
    locked = [TXT, view(has(LOCKED))]; plain_name = [TXT, view(without((LOCKED,)), "#name")]
    ui["sa_name"] = {"type": "panel", "size": ["100%", "100%"], "controls": [
        {"icon": {"type": "image", "size": [30, 30], "layer": 3, **at("top_left", 7, 6), "bilinear": True, "bindings": ICON}},
        {"box": {"type": "panel", "size": ["100% - 64px", 30], **at("top_left", 42, 6), "controls": [{"text": label("#name", size=["100%", "default"], **at("left_middle"), bindings=[TXT, view(written("name"), "#name")])}]}},
        {"premium": {"type": "panel", "size": ["100% - 14px", 13], **at("top_middle", 0, 38), "layer": 3, "bindings": [TXT, view(flag("L"))], "controls": [premium(.75), premium_text(.75)]}}]}
    for i in range(STAT_SLOTS): ui[f"sa_bar{i}"] = {"type": "panel", "size": ["50%", 10], "controls": [{"bar": {"type": "image", "size": [22, 7], "layer": 3, **at("right_middle", -3), "bindings": [{**TXT, "binding_condition": "always_when_visible"}, view(f"('{T}bar' + {part(STATS_START + 2 * i, STATS_START + 2 * i + 2)})", "#texture")]}}]}
    # A button that is only a picture, for lists with many of them
    ui["sa_row_button@common.button"] = {"$look|default": T + "cell", "$button_bindings": [DETAILS], "$pressed_button_name": "button.form_button_click",
        "controls": [{s or "default": {"type": "image", "texture": f"($look + '_{s}')" if s else "$look", "size": ["100%", "100%"], "layer": 1}} for s in ("", "hover", "pressed")]}
    # A material: opens its page in the guide. A question mark if there is not enough of it
    ui["sa_material"] = {"type": "panel", "size": ["100%", 18], "bindings": shown, "controls": [
        {"button@server_form.sa_row_button": {"size": ["100%", "100% - 2px"]}},
        {"icon": {"type": "image", "size": [12, 12], "layer": 6, **at("left_middle", 4), "bindings": ICON}}, {"text": label("#t", scale=.8, layer=6, size=["default", "default"], **at("left_middle", 20, -1), bindings=[TXT])},
        {"help": {**image("help", (11, 11), 6, **at("right_middle", -4, -1)), "bindings": [TXT, view(has(MISSING))]}}]}
    # "Craft", or the way to the guide
    ui["sa_craft"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"button@server_form.sa_row_button": {"size": ["100%", "100%"], "$look": T + "orange"}}, {"text": label("#name", INK, 1.0, 5, offset=[0, -1], bindings=[TXT, view(without((READY,)), "#name")])}]}

    # Guide, "Collect" and "Make" in one form: the tabs, and in each what it is about and where it is made
    top = [{"card": image("card")}, WINDOW, {"close@server_form.sa_close": {**at("top_right", -7, 7), "layer": 6}}]
    ui["sa_about"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"back": image("pane")}, {"icon": {"type": "image", "size": [30, 30], "layer": 3, **at("left_middle", 4), "bilinear": True, "bindings": ICON}},
        {"name": label("#name", scale=.8, size=["100% - 42px", "default"], **at("top_left", 38, 6), bindings=plain_name)},
        {"premium": {"type": "panel", "size": ["100% - 42px", 14], **at("bottom_left", 38, -4), "layer": 3, "bindings": locked, "controls": [premium(.68), premium_text(.68)]}}]}
    COLLECT_ABOUT, FIRST_COLLECT, MAKE_ABOUT, FIRST_MAKE = 2, 3, 3 + LIST_SLOTS, 4 + LIST_SLOTS   # after the tabs. "About" is also the way to the full version
    step = lambda i, about, controls: {f"step{i}page": {"type": "panel", "size": ["100%", "100%"], "layer": 2, "bindings": [source(f"stepcell{i}", "#chosen", "#visible")], "controls": [{"about": numbered(slot(about, "about"), [154, 40], **at("top_left", 6, 6), layer=3)}] + controls}}
    ui["sa_materials"] = {"type": "panel", **wide(436, 204), "layer": 2, "controls": top + [none("stepnone", "sa_step", 2),
        {"tabs": {"type": "stack_panel", "orientation": "horizontal", "size": [180, 20], **at("top_left", 164, 6), "layer": 4, "collection_name": "form_buttons", "controls": [tab_cell("step", i, 2) for i in range(2)]}},
        {"station": {"type": "stack_panel", "orientation": "horizontal", "size": ["100%c", 14], **at("top_left", 165, 31), "layer": 3, "controls": [{"icon": image("workbench", (14, 14), 3, bilinear=True)}, {"gap": {"type": "panel", "size": [4, 1]}}, {"text": label("Craft it at a Firearms Workbench", MUTED, .8, size=["default", "default"], **at("left_middle"))}]}},
        # What to collect: two columns
        step(0, COLLECT_ABOUT, [{side: {"type": "stack_panel", "orientation": "vertical", "size": ["50% - 8px", 148], **at(f"top_{side}", x, 50), "layer": 3, "collection_name": "form_buttons", "controls": [slot(FIRST_COLLECT + first + i, "material") for i in range(LIST_SLOTS // 2)]}}
            for side, x, first in (("left", 6, 0), ("right", -6, LIST_SLOTS // 2))]),
        # What to make: a graph from left to right. A row is its places, each with the line after it. The finished item is at the end of the first row
        step(1, MAKE_ABOUT, [{"list@common.scrolling_panel": {"size": ["100% - 12px", 146], **at("bottom_middle", 0, -6), "layer": 3, "$show_background": False, "$scrolling_content": "server_form.sa_rows", "$scroll_size": [4, "100%"], "$scrolling_pane_size": ["100%", "100%"], "$scroll_bar_right_padding_size": [0, 0], "$allow_scrolling_even_when_content_fits": False}}])]}
    ui["sa_rows"] = {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%c"], **at("top_left"), "collection_name": "form_buttons", "controls": [
        {f"row{r}": {"type": "stack_panel", "orientation": "horizontal", "size": ["100%", 24], "collection_index": n + GRAPH_COLUMNS - 1, "bindings": shown, "collection_name": "form_buttons", "controls": [slot(n + c, "node") for c in range(GRAPH_COLUMNS)] + ([slot(MAKE_ABOUT, "goal")] if r == 0 else [])}}
        for r in range(GRAPH_ROWS) for n in [FIRST_MAKE + r * GRAPH_COLUMNS]]}
    # A place without a text takes no room, so that the graph starts on the left
    place = f"(#t - {part(0, PLACE_START)})"
    ui["sa_node"] = {"type": "panel", "size": ["18.2%", 24], "bindings": shown, "controls": [{"line": {"type": "image", "size": ["15.4%", "100%"], **at("right_middle"), "keep_ratio": False, "layer": 2, "bindings": [TXT, view(f"('{T}line_' + {field('line', PLACE_FIELDS)})", "#texture")] + filled(field("line", PLACE_FIELDS))[1:]}},
        {"filled": {"type": "panel", "size": ["84.6%", "100%"], **at("left_middle"), "bindings": filled(place), "controls": [
        {"button@server_form.sa_row_button": {"size": ["100%", "100% - 2px"]}},
        {"icon": {"type": "image", "size": [11, 11], "layer": 6, **at("top_left", 3, 3), "bindings": ICON}},
        {"text": label("#name", scale=.65, layer=6, size=["100% - 18px", "default"], **at("top_left", 16, 3), bindings=[TXT, view(without((READY,), place), "#name")])},
        {"ring": {**image("ring", ("100%", "100% - 2px"), 9), "bindings": [TXT, view(has(READY))]}},
        {"hammer": {**image("hammer", (7, 7), 8, **at("bottom_left", 5, -4)), "bindings": [TXT, view(has(READY))]}}]}}]}
    ui["sa_goal"] = {"type": "panel", "size": ["9%", 24], "controls": [{"filled": {"type": "panel", "size": ["100%", "100%"], "bindings": ICON, "controls": [{"back": image("cell", ("100%", "100% - 2px"))}, {"icon": {"type": "image", "size": [20, 20], "layer": 3, "bilinear": True, "bindings": ICON}}]}}]}

    # Guide, the page of one material: the recipe on the left, its ingredients on the right. Without a recipe only the text
    HEAD, STATION, GRID, RESULT, INGREDIENTS = 0, 1, 2, 2 + GRID_SLOTS, 3 + GRID_SLOTS
    ui["sa_guide"] = {"type": "panel", **wide(436, 204), "layer": 2, "controls": top + [
        {"head": numbered(slot(HEAD, "head"), ["100% - 40px", 30], **at("top_left", 10, 5), layer=3)},
        {"page": {"type": "stack_panel", "orientation": "vertical", "size": ["100% - 12px", 158], **at("bottom_middle", 0, -6), "layer": 2, "collection_name": "form_buttons", "controls": [slot(STATION, "recipe"), slot(STATION, "find")]}}]}
    ui["sa_head"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"icon": {"type": "image", "size": [28, 28], "layer": 1, **at("left_middle"), "bilinear": True, "bindings": ICON}}, {"text": label("#t", scale=.9, layer=1, size=["100% - 36px", "default"], **at("left_middle", 36), bindings=[TXT])}]}
    where = lambda title: [{"title": label(title, ACCENT, .9, size=["100%", 14])}, {"text": label("#form_text", scale=.9, size=["100%", "default"])}]
    ui["sa_find"] = {"type": "panel", "size": ["100%", "100%"], "bindings": [TXT, view("(#t = '')")], "controls": [{"back": image("pane")}, {"text": {"type": "stack_panel", "orientation": "vertical", "size": ["100% - 24px", "100% - 18px"], "layer": 2, "controls": where("Where to find it")}}]}
    ui["sa_recipe"] = {"type": "panel", "size": ["100%", "100%"], "bindings": shown, "controls": [
        {"make": {"type": "panel", "size": ["47%", "100%"], **at("left_middle"), "controls": [{"back": image("pane")}, {"station": label("#t", ACCENT, .9, **at("top_left", 10, 9), bindings=[TXT])},
            {"grid": {"type": "stack_panel", "orientation": "vertical", "size": [84, 84], **at("left_middle", 10), "layer": 2, "controls": [
                {f"line{r}": {"type": "stack_panel", "orientation": "horizontal", "size": [84, 28], "collection_name": "form_buttons", "controls": [slot(GRID + r * 3 + c, "place") for c in range(3)]}} for r in range(3)]}},
            {"arrow": image("arrow", (22, 15), 2, **at("left_middle", 103))}, {"result": numbered(slot(RESULT, "place", **{"$size": [40, 40], "$icon_size": [28, 28]}), [40, 40], **at("left_middle", 134), layer=2)}]}},
        {"parts": {"type": "stack_panel", "orientation": "vertical", "size": ["53% - 8px", "100%"], **at("right_middle"), "layer": 2, "collection_name": "form_buttons", "controls": [{"title": label("Ingredients", ACCENT, .9, size=["100%", 14])}] + [slot(INGREDIENTS + i, "material") for i in range(INGREDIENT_SLOTS)] + [{"gap": {"type": "panel", "size": ["100%", 8]}}, {"tip": label("#form_text", MUTED, .85, size=["100%", "default"])}]}}]}
    ui["sa_place"] = {"type": "panel", "$size|default": [28, 28], "$icon_size|default": [18, 18], "size": "$size", "controls": [{"filled": {"type": "panel", "size": ["100%", "100%"], "bindings": shown, "controls": [
        {"back": image("cell", ("100% - 2px", "100% - 2px"))}, {"icon": {"type": "image", "size": "$icon_size", "layer": 3, "bilinear": True, "bindings": ICON}},
        {"amount": label("#t", scale=.9, **at("bottom_right", -4, -2), bindings=[TXT])}]}}]}
    unique_sources(ui)
    return ("// Made by tools/build_form_ui.py, change it there\n" + "{\n" + ",\n".join(json.dumps(k) + ": " + json.dumps(v, ensure_ascii=False) for k, v in ui.items()) + "\n}\n").encode()

def unique_sources(ui):
    """All pages are in the same screen, also the hidden ones. If two parts have the name that a binding reads from, the game takes the wrong one, and tabs stay empty"""
    names, sources = [], set()
    def walk(x):
        if isinstance(x, list):
            for v in x: walk(v)
        if not isinstance(x, dict): return
        if "source_control_name" in x: sources.add(x["source_control_name"])
        for c in x.get("controls", []): names.extend(k.split("@")[0] for k in c)
        for v in x.values(): walk(v)
    walk(ui)
    wrong = sorted(s for s in sources if names.count(s) != 1)
    if wrong: print("Names that bindings read from, but that aren't there exactly once:", *wrong); sys.exit(1)

def rules():
    """The rules of FORMS.md that a program can check"""
    scripts = {p.name: p.read_text(encoding="utf-8") for p in (ROOT / "packs/BP/scripts").rglob("*.js")}
    wrong = [f"{name}: opens a form without openPage() of FormStack.js" for name, t in scripts.items() if name != "FormStack.js" and re.search(r"\.show\(|MessageFormData|uiManager", t)]
    titles = re.findall(r':\s*"([^"]+)"', re.search(r"FormTitles = \{(.*?)\};", scripts["FormStyle.js"], re.S).group(1))
    if sorted(titles) != sorted(TITLES.values()): wrong.append("FormStyle.js: the titles are not the ones in tools/build_form_ui.py")
    if wrong: print(*wrong, sep="\n"); sys.exit(1)

if __name__ == "__main__":
    rules(); pictures(); put(UI, layout())
    if stale: print("Out of date, run python tools/build_form_ui.py:", *stale, sep="\n  "); sys.exit(1)
    print("Screens are up to date." if CHECK else "Wrote the pictures and the layout of the screens.")
