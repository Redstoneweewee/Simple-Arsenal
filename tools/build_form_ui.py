"""Builds the look of our own screens (premium, settings, workbench): the pictures in packs/RP/textures/ui/sa_form and the layout in packs/RP/ui/server_form.json.
Run it after changing something here: python tools/build_form_ui.py          With --check it writes nothing and fails if something is out of date.
The colors and the beveled buttons are the ones of the website (Simple Arsenal, dark mode).
The game draws every form of every add-on with server_form.json. A form gets our look only if its title is one of TITLES, all others stay as they are in the game.
The titles, and the order and the marks of the buttons, have to match packs/BP/scripts/UI/FormStyle.js.
A mark is a color code inside a text. It is invisible, also where another add-on replaces server_form.json and the game's own look comes back."""
import io, json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).parent.parent
OUT, UI = ROOT / "packs/RP/textures/ui/sa_form", ROOT / "packs/RP/ui/server_form.json"
CHECK, stale = "--check" in sys.argv, []
TITLES = {"premium": "Simple Arsenal Premium", "settings": "Simple Arsenal Settings", "workbench": "Firearms Workbench", "materials": "Simple Arsenal Materials", "graph": "Simple Arsenal Steps", "guide": "Simple Arsenal Guide"}
SELECTED, READY, BRIGHT, FIXED, LOCKED, NO_TITLE, MISSING = "§l", "§a", "§f", "§o", "§m", "§r", "§c"         # marks, see FormStyle.js
ON, OFF, OPENS = ": On", ": Off", "..."                # how the names of the settings end
TABS, CRAFT, MATERIALS, MATERIAL_SLOTS, STATS, STAT_SLOTS, FIRST_ROW, COLUMNS, ROWS = 3, 3, 4, 5, 9, 10, 19, 3, 20   # a row is its title, then COLUMNS items
LIST_SLOTS, GRAPH_ROWS, GRAPH_COLUMNS, GRID_SLOTS, INGREDIENT_SLOTS = 16, 16, 5, 9, 5   # see MaterialGuideMessages.js
STAT_ICONS = [0, 5, 1, 6, 2, 7, 3, 8, 4, 9]           # cells of glyph_E2.png in the order of the stats: DPS, Ammo, Body DMG, Reload...
ADDRESS = "wardenmods.com/guns"

rgb = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,)
f = lambda h: [round(c / 255, 3) for c in rgb(h)[:3]]
BG, SURFACE, RAISED, HOVER, LINE, TEXT, MUTED, ACCENT, INK, BLACK = "#0d0d10", "#17171c", "#1f1f26", "#33333d", "#2a2a32", "#f0f0f3", "#a5a5b0", "#fb923c", "#111114", "#000000"

def put(path, data):
    if path.exists() and path.read_bytes() == data: return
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
    im = Image.new("RGBA", (198 * k, 82 * k)); d = ImageDraw.Draw(im)
    spaced(d, (0, 9 * k), "SIMPLE ARSENAL · BASE PACK", font("segoeuib", 35), rgb(ACCENT), 3)
    for i, t in enumerate(("Craft every gun", "in survival")): spaced(d, (-3, (30 + 22 * i) * k), t, font("seguibl", 108), rgb(TEXT), -3)
    d.text((0, 65 * k), "Guns, magazines and ammo.", font=font("segoeui", 43), fill=rgb(MUTED), anchor="ls")
    x_ = d.textlength("The full version is ", font=font("segoeui", 43)); d.text((0, 76 * k), "The full version is ", font=font("segoeui", 43), fill=rgb(MUTED), anchor="ls"); d.text((x_, 76 * k), "free", font=font("segoeuib", 43), fill=rgb(TEXT), anchor="ls")
    d.text((x_ + d.textlength("free", font=font("segoeuib", 43)), 76 * k), ".", font=font("segoeui", 43), fill=rgb(MUTED), anchor="ls"); picture("offer", im)

T = "textures/ui/sa_form/"
def image(name, size=("100%", "100%"), layer=1, **more): return {"type": "image", "texture": T + name, "size": list(size), "layer": layer, **more}
def label(text, color=TEXT, scale=1.0, layer=4, **more): return {"type": "label", "text": text, "color": f(color), "font_type": "smooth", "font_scale_factor": scale, "layer": layer, **more}
def at(anchor, x=0, y=0): return {"anchor_from": anchor, "anchor_to": anchor, "offset": [x, y]}
def has(mark, text="#t"): return f"(not (({text} - '{mark}') = {text}))"
def view(expr, target="#visible"): return {"binding_type": "view", "source_property_name": expr, "target_property_name": target}
# "always", because the game stops updating what is hidden: an empty cell would never notice that it got a text
def cell(name, override): return {"binding_name": name, "binding_name_override": override, "binding_type": "collection", "binding_collection_name": "form_buttons", "binding_condition": "always"}
TXT = cell("#form_button_text", "#t"); DETAILS = {"binding_type": "collection_details", "binding_collection_name": "form_buttons"}
def without(marks, t="#t"):
    for m in marks: t = f"({t} - '{m}')"
    return t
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
    ui["sa_long_form"] = pick("settings", "workbench", "materials", "graph", "guide", own="long_form")
    ui["sa_custom_form"] = pick("premium", own="custom_form")
    ui["main_screen_content"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"server_form_factory": {"type": "factory", "control_ids": {"long_form": "@server_form.sa_long_form", "custom_form": "@server_form.sa_custom_form"}}}]}

    # Buttons
    state = lambda suffix, y=0: {"type": "panel", "size": ["100%", "100%"], "controls": [{"back": {"type": "image", "texture": f"($look + '{suffix}')", "size": ["100%", "100%"], "layer": 1}}, {"content@$content": {"layer": 3, "offset": [0, y]}}]}
    ui["sa_button@common.button"] = {"$look|default": T + "dark", "$content|default": "server_form.sa_button_text", "$caption|default": "", "$caption_color|default": f(TEXT), "$caption_bindings|default": [],
        "$pressed_button_name|default": "button.form_button_click", "controls": [{"default": state("")}, {"hover": state("_hover")}, {"pressed": state("_pressed", 1)}]}
    ui["sa_button_text"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"text": {"type": "label", "text": "$caption", "color": "$caption_color", "font_type": "smooth", "text_alignment": "center", "offset": [0, -1], "bindings": "$caption_bindings", "layer": 1}}]}
    ui["sa_cross"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"cross": image("cross", (8, 8), offset=[0, -1], bilinear=True)}]}
    ui["sa_close@server_form.sa_button"] = {"size": [16, 16], "$pressed_button_name": "button.menu_exit", "$content": "server_form.sa_cross", "$button_tts_header": "accessibility.button.close"}

    # Premium: one text field (the address), "Settings" sends the form, "Got it" closes it
    hint = lambda text, ignored: label(text, MUTED, text_alignment="center", size=["100%", "default"], ignored=ignored)
    ui["sa_premium"] = {"type": "panel", **wide(372, 200), "layer": 2, "controls": [
        {"card": image("card")}, WINDOW, {"art": {"type": "panel", "size": ["100% - 212px", "100% - 4px"], **at("left_middle", 2), "clips_children": True, "layer": 2, "controls": [{"picture": image("art", (160, 196), 1, bilinear=True, **at("right_middle"))}]}},
        {"offer": image("offer", (198, 82), 3, bilinear=True, **at("top_right", -9, 9))},
        {"address": {"type": "panel", "size": [198, 30], **at("top_right", -9, 95), "controls": [
            {"back": image("orange")},
            {"text": label(ADDRESS, INK, font_size="large", size=["100%", "default"], text_alignment="center", offset=[0, -1], ignored="$win10_edition")},
            {"box": {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%"], "layer": 3, "ignored": "(not $win10_edition)", "collection_name": "custom_form", "controls": [{"edit@server_form.sa_address_box": {"collection_index": 0}}]}}]}},
        {"hints": {"type": "panel", "size": [198, 12], **at("top_right", -9, 128), "controls": [
            {"pc": hint("Click it, press Ctrl+A, then Ctrl+C", "(not $win10_edition)")},
            {"console": hint("Open this on your phone or PC", "(not $is_console)")},
            {"phone": hint("Type this in your browser", "($win10_edition or $is_console)")}]}},
        {"buttons": {"type": "stack_panel", "orientation": "horizontal", "size": [198, 24], **at("bottom_right", -9, -10), "controls": [
            {"settings@server_form.sa_button": {"size": [97, "100%"], "$pressed_button_name": "button.submit_custom_form", "$caption": "Settings"}},
            {"gap": {"type": "panel", "size": [4, 1]}},
            {"close@server_form.sa_button": {"size": [97, "100%"], "$pressed_button_name": "button.menu_exit", "$caption": "Got it"}}]}}]}
    ui["sa_address_box@common.text_edit_box"] = {"size": ["100%", "100%"], "max_length": 100, "$text_box_name": "custom_input", "$text_edit_box_grid_collection_name": "custom_form", "$text_edit_box_content_binding_type": "collection", "$text_edit_box_content_binding_name": "#custom_input_text",
        "$text_box_enabled_binding_name": "#custom_input_enabled", "$text_edit_box_enabled_binding_type": "collection", "$text_edit_box_placeholder_content_binding_type": "none", "$place_holder_text": "",
        "$text_background_default": "common.empty_panel", "$text_background_hover": "common.empty_panel", "$text_offset": [8, 0], "$font_size": "large", "$text_edit_box_font_type": "smooth", "$color": f(INK), "$text_box_text_color": f(INK)}

    # Settings: a row with a switch for each setting, or a word where there is nothing to switch
    head = lambda title, sub: [{"title": label(title, scale=1.5, **at("top_left", 13, 9))}, {"sub": label(sub, MUTED, .8, **at("top_left", 13, 25))}, {"bar": image("orange", (3, 24), 3, **at("top_left", 5, 9))}, {"close@server_form.sa_close": {**at("top_right", -7, 7), "layer": 5}}]
    ui["sa_settings"] = {"type": "panel", "size": [250, 204], "layer": 2, "controls": [{"card": image("card")}, WINDOW] + head("Settings", "Simple Arsenal") + [
        {"list@common.scrolling_panel": {"size": ["100% - 16px", "100% - 74px"], **at("top_middle", 0, 39), "layer": 3, "$show_background": False, "$scrolling_content": "server_form.sa_settings_rows", "$scroll_size": [4, "100%"], "$scrolling_pane_size": ["100%", "100%"], "$scroll_bar_right_padding_size": [0, 0], "$allow_scrolling_even_when_content_fits": False}},
        {"done@server_form.sa_button": {"size": ["100% - 18px", 24], **at("bottom_middle", 0, -9), "layer": 3, "$look": T + "orange", "$caption": "Done", "$button_focus_precedence": 1, "$caption_color": f(INK), "$pressed_button_name": "button.menu_exit"}}]}
    ui["sa_settings_rows"] = {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%c"], **at("top_left"), "collection_name": "form_buttons", "factory": {"name": "buttons", "control_name": "server_form.sa_setting"},
        "bindings": [{"binding_name": "#form_button_length", "binding_name_override": "#collection_length"}]}
    word = lambda text, mark, color: label(text, color, .9, **at("right_middle", -7), bindings=[TXT, view(has(mark))])
    row_button = lambda content, on: {"type": "panel", "size": ["100% - 2px", 22], "bindings": [TXT, view(on)], "controls": [{"button@server_form.sa_row_button": {"$knob": content, "$knob_hover": content + "_hover"}}]}
    ui["sa_setting"] = {"type": "panel", "size": ["100%", 24], "controls": [
        {"back": image("pane", ("100% - 2px", 22))}, {"name": label("#name", layer=5, **at("left_middle", 8), bindings=[TXT, view(without((FIXED, LOCKED, ON, OFF, OPENS)), "#name")])},
        {"fixed": word("Always on", FIXED, MUTED)}, {"locked": word("In the full version", LOCKED, ACCENT)},
        {"on": row_button("server_form.sa_switch_on", has(ON))}, {"off": row_button("server_form.sa_switch_off", has(OFF))}, {"opens": row_button("server_form.sa_open", has(OPENS))}]}
    # The whole row is the button, its switch or "Open" lights up with it
    ui["sa_row_button@common.button"] = {"size": ["100%", "100%"], "layer": 3, "$pressed_button_name": "button.form_button_click", "$button_bindings": [DETAILS],
        "controls": [{"default@$knob": {}}, {"hover@$knob_hover": {}}, {"pressed@$knob_hover": {}}]}
    for s in ("on", "off", "on_hover", "off_hover"): ui[f"sa_switch_{s}"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"knob": image(f"switch_{s}", (28, 14), 2, **at("right_middle", -5))}]}
    for s in ("", "_hover"): ui[f"sa_open{s}"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"button": {**image(f"dark{s}", (40, 16), 2, **at("right_middle", -5)), "controls": [{"text": label("Open", scale=.9, layer=1, offset=[0, -1])}]}}]}

    # Workbench: tabs and items on the left, the recipe of the selected item on the right
    slot = lambda i, name, **more: {f"{name}{i}@server_form.sa_{name}": {"collection_index": i, **more}}
    # The game gives out the button numbers (collection_index) only inside a stack_panel
    numbered = lambda child, size, **more: {"type": "stack_panel", "orientation": "vertical", "size": size, "collection_name": "form_buttons", **more, "controls": [child]}
    ui["sa_workbench"] = {"type": "panel", **wide(436, 204), "layer": 2, "controls": [
        {"card": image("card")}, WINDOW, {"close@server_form.sa_close": {**at("top_right", -11, 11), "layer": 6}},
        {"tabs": {"type": "stack_panel", "orientation": "horizontal", "size": ["61% - 5px", 20], **at("top_left", 6, 6), "layer": 3, "collection_name": "form_buttons", "controls": [slot(i, "tab") for i in range(TABS)]}},
        {"items@common.scrolling_panel": {"size": ["61%", 168], **at("top_left", 6, 30), "layer": 3, "$show_background": False, "$scrolling_content": "server_form.sa_items", "$scroll_size": [4, "100%"], "$scrolling_pane_size": ["100%", "100%"], "$scroll_bar_right_padding_size": [0, 0], "$allow_scrolling_even_when_content_fits": False}},
        {"recipe": {"type": "panel", "size": ["39% - 14px", 192], **at("bottom_right", -6, -6), "layer": 2, "controls": [
            {"back": image("pane")}, {"top": numbered(slot(CRAFT, "preview"), [36, 36], **at("top_left", 7, 6))},
            {"name": {"type": "panel", "size": ["100% - 68px", 36], **at("top_left", 48, 6), "controls": [{"text": label("#form_text", scale=1.1, size=["100%", "default"], **at("left_middle"))}]}},
            # The stats of a gun in two columns, then the materials. Magazines and ammo have no stats, so their materials move up
            {"details": {"type": "stack_panel", "orientation": "vertical", "size": ["100% - 14px", 114], **at("top_middle", 0, 46), "collection_name": "form_buttons", "controls": [
                {f"stats{n}": {"type": "stack_panel", "orientation": "horizontal", "size": ["100%", 10], "collection_index": n, "bindings": [TXT, view("(not (#t = ''))")], "collection_name": "form_buttons", "controls": [slot(n + c, "stat", **{"$icon": f"{T}stat_{n + c - STATS}"}) for c in range(2)]}}
                for n in range(STATS, STATS + STAT_SLOTS, 2)] + [{"gap": {"type": "panel", "size": ["100%", 5]}}] + [slot(MATERIALS + i, "material") for i in range(MATERIAL_SLOTS)]}},
            {"bottom": numbered(slot(CRAFT, "craft"), ["100% - 12px", 24], **at("bottom_middle", 0, -6), layer=3)}]}}]}
    ui["sa_tab"] = {"type": "panel", "size": ["33.3%", 20], "controls": [
        {"open": {"type": "panel", "size": ["100% - 2px", "100%"], "bindings": [TXT, view(has(SELECTED))], "controls": [{"back": image("orange")}, {"text": label("#name", INK, offset=[0, -1], bindings=[TXT, view(without((SELECTED,)), "#name")])}]}},
        {"other": {"type": "panel", "size": ["100% - 2px", "100%"], "bindings": [TXT, view(f"(not {has(SELECTED)})")], "controls": [{"button@server_form.sa_button": {"size": ["100%", "100%"], "$caption": "#name", "$caption_bindings": [TXT, view(without((SELECTED,)), "#name")], "$button_bindings": [DETAILS]}}]}}]}
    # A row: its title on the left, then the items. Everything without text takes no room
    shown = [TXT, view("(not (#t = ''))")]
    ui["sa_items"] = {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%c"], **at("top_left"), "collection_name": "form_buttons", "controls": [
        {f"row{r}": {"type": "stack_panel", "orientation": "horizontal", "size": ["100%", 24], "collection_index": n + 1, "bindings": shown, "collection_name": "form_buttons", "controls": [slot(n, "title")] + [slot(n + 1 + c, "item") for c in range(COLUMNS)]}}
        for r in range(ROWS) for n in [FIRST_ROW + r * (1 + COLUMNS)]]}
    ui["sa_title"] = {"type": "panel", "size": ["12%", 24], "bindings": shown, "controls": [{"text": label("#name", ACCENT, .9, size=["default", "default"], **at("left_middle", 1), bindings=[TXT, view(without((NO_TITLE,)), "#name")])}]}
    ui["sa_item"] = {"type": "panel", "size": ["29.3%", 24], "bindings": shown, "controls": [
        {"button@server_form.sa_button": {"size": ["100% - 2px", "100% - 2px"], "$look": T + "cell", "$content": "common.empty_panel", "$button_bindings": [DETAILS]}},
        {"icon": {"type": "image", "size": [18, 18], "layer": 6, **at("left_middle", 3), "bilinear": True, "bindings": ICON}},
        {"name": label("#name", TEXT, .68, 6, size=["100% - 33px", "default"], **at("left_middle", 22), bindings=[TXT, view(without((SELECTED, READY, BRIGHT)), "#name")])},
        {"dim": {**image("dim", ("100% - 4px", "100% - 4px"), 7, keep_ratio=False), "bindings": [TXT, view(f"({without((READY, BRIGHT))} = #t)")]}},
        {"hammer": {**image("hammer", (8, 8), 8, **at("right_middle", -4)), "bindings": [TXT, view(has(READY))]}},
        {"ring": {**image("ring", ("100% - 2px", "100% - 2px"), 9), "bindings": [TXT, view(has(SELECTED))]}}]}
    ui["sa_preview"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"icon": {"type": "image", "size": ["100%", "100%"], "layer": 3, "bilinear": True, "bindings": ICON}}]}
    ui["sa_stat"] = {"type": "panel", "size": ["50%", 10], "controls": [
        {"icon": {"type": "image", "texture": "$icon", "size": [9, 9], "layer": 3, **at("left_middle")}},
        {"text": label("#t", MUTED, .65, 3, size=["default", "default"], **at("left_middle", 12), bindings=[TXT])}, {"bar": {"type": "image", "size": [24, 7], "layer": 3, **at("right_middle", -4), "bindings": ICON}}]}
    # A material: opens its page in the guide. A question mark if there is not enough of it
    ui["sa_material"] = {"type": "panel", "size": ["100%", 18], "bindings": shown, "controls": [
        {"button@server_form.sa_button": {"size": ["100%", "100% - 2px"], "$look": T + "cell", "$content": "common.empty_panel", "$button_bindings": [DETAILS]}},
        {"icon": {"type": "image", "size": [12, 12], "layer": 6, **at("left_middle", 4), "bindings": ICON}}, {"text": label("#t", scale=.8, layer=6, size=["default", "default"], **at("left_middle", 20, -1), bindings=[TXT])},
        {"help": {"type": "panel", "size": [11, 11], "layer": 6, **at("right_middle", -4, -1), "bindings": [TXT, view(has(MISSING))], "controls": [{"back": image("orange")}, {"text": label("?", INK, .8, 2, offset=[0, -1])}]}}]}
    # Everything is there: "Craft". Otherwise the same place leads to the guide
    name = [TXT, view(without((READY,)), "#name")]
    big = lambda look, color, on: {"type": "panel", "size": ["100%", "100%"], "bindings": [TXT, view(on)], "controls": [{"button@server_form.sa_button": {"size": ["100%", "100%"], "$look": T + look, "$caption": "#name", "$caption_color": f(color), "$caption_bindings": name, "$button_bindings": [DETAILS], "$button_focus_precedence": 1}}]}
    ui["sa_craft"] = {"type": "panel", "size": ["100%", "100%"], "controls": [{"ready": big("orange", INK, has(READY))}, {"missing": big("dark", ACCENT, f"(not {has(READY)})")}]}

    # Guide, both tabs: "Back", the tabs and the name on top
    ui["sa_back@server_form.sa_button"] = {"size": ["100%", "100%"], "$caption": "#t", "$caption_bindings": [TXT], "$button_bindings": [DETAILS]}
    top = [{"card": image("card")}, WINDOW, {"back": numbered(slot(0, "back"), [56, 20], **at("top_left", 6, 6), layer=4)}, {"close@server_form.sa_close": {**at("top_right", -7, 7), "layer": 6}}]
    tabs = top + [{"tabs": {"type": "stack_panel", "orientation": "horizontal", "size": [264, 20], **at("top_left", 66, 6), "layer": 4, "collection_name": "form_buttons", "controls": [slot(1, "tab"), slot(2, "tab")]}},
        {"title": label("#form_text", scale=.8, size=["100% - 276px", "default"], **at("top_left", 248, 7))}]
    FIRST_ITEM = 3
    # What to collect: two columns
    ui["sa_materials"] = {"type": "panel", **wide(436, 204), "layer": 2, "controls": tabs + [
        {side: {"type": "stack_panel", "orientation": "vertical", "size": ["50% - 8px", 160], **at(f"top_{side}", x, 36), "layer": 3, "collection_name": "form_buttons", "controls": [slot(FIRST_ITEM + first + i, "material") for i in range(LIST_SLOTS // 2)]}}
        for side, x, first in (("left", 6, 0), ("right", -6, LIST_SLOTS // 2))]}
    # What to make: a graph from left to right. A row: places and lines in turn, then the finished item (its picture is only in the first row)
    ui["sa_graph"] = {"type": "panel", **wide(436, 204), "layer": 2, "controls": tabs + [
        {"hint": {"type": "stack_panel", "orientation": "horizontal", "size": ["100%c", 10], **at("top_left", 7, 31), "layer": 3, "controls": [{"text": label("Go from left to right. You can make this now:", MUTED, .75, size=["default", "default"])}, {"gap": {"type": "panel", "size": [4, 1]}}, {"hammer": image("hammer", (9, 9))}]}},
        {"list@common.scrolling_panel": {"size": ["100% - 12px", 154], **at("bottom_middle", 0, -6), "layer": 3, "$show_background": False, "$scrolling_content": "server_form.sa_rows", "$scroll_size": [4, "100%"], "$scrolling_pane_size": ["100%", "100%"], "$scroll_bar_right_padding_size": [0, 0], "$allow_scrolling_even_when_content_fits": False}}]}
    PER_ROW = 2 * GRAPH_COLUMNS + 1
    ui["sa_rows"] = {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%c"], **at("top_left"), "collection_name": "form_buttons", "controls": [
        {f"row{r}": {"type": "stack_panel", "orientation": "horizontal", "size": ["100%", 24], "collection_index": n + PER_ROW - 1, "bindings": shown, "collection_name": "form_buttons", "controls": [slot(n + c, "line" if c % 2 else "node") for c in range(PER_ROW - 1)] + [slot(n + PER_ROW - 1, "goal")]}}
        for r in range(GRAPH_ROWS) for n in [FIRST_ITEM + r * PER_ROW]]}
    ui["sa_node"] = {"type": "panel", "size": ["15.4%", 24], "controls": [{"filled": {"type": "panel", "size": ["100%", "100%"], "bindings": shown, "controls": [
        {"button@server_form.sa_button": {"size": ["100%", "100% - 2px"], "$look": T + "cell", "$content": "common.empty_panel", "$button_bindings": [DETAILS]}},
        {"icon": {"type": "image", "size": [11, 11], "layer": 6, **at("top_left", 3, 3), "bindings": ICON}},
        {"text": label("#name", scale=.65, layer=6, size=["100% - 18px", "default"], **at("top_left", 16, 3), bindings=[TXT, view(without((READY,)), "#name")])},
        {"ring": {**image("ring", ("100%", "100% - 2px"), 9), "bindings": [TXT, view(has(READY))]}},
        {"hammer": {**image("hammer", (7, 7), 8, **at("bottom_left", 5, -4)), "bindings": [TXT, view(has(READY))]}}]}}]}
    ui["sa_line"] = {"type": "panel", "size": ["2.8%", 24], "controls": [{"picture": {"type": "image", "size": ["100%", "100%"], "keep_ratio": False, "layer": 2, "bindings": ICON}}]}
    ui["sa_goal"] = {"type": "panel", "size": ["9%", 24], "controls": [{"filled": {"type": "panel", "size": ["100%", "100%"], "bindings": ICON, "controls": [{"back": image("cell", ("100%", "100% - 2px"))}, {"icon": {"type": "image", "size": [20, 20], "layer": 3, "bilinear": True, "bindings": ICON}}]}}]}

    # Guide, the page of one material: the recipe on the left, its ingredients on the right. Without a recipe only the text
    HEAD, STATION, GRID, RESULT, INGREDIENTS = 1, 2, 3, 3 + GRID_SLOTS, 4 + GRID_SLOTS
    ui["sa_guide"] = {"type": "panel", **wide(436, 204), "layer": 2, "controls": top + [
        {"head": numbered(slot(HEAD, "head"), ["100% - 100px", 30], **at("top_left", 70, 5), layer=3)},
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
    return ("// Made by tools/build_form_ui.py, change it there\n" + json.dumps(ui, indent=1, ensure_ascii=False) + "\n").encode()

if __name__ == "__main__":
    pictures(); put(UI, layout())
    if stale: print("Out of date, run python tools/build_form_ui.py:", *stale, sep="\n  "); sys.exit(1)
    print("Screens are up to date." if CHECK else "Wrote the pictures and the layout of the screens.")
