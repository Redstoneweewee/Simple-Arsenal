"""Draws the floating crosshair: the vanilla crosshair with a dot in the middle, but its 4 bars move apart with the spread.
    python tools/crosshair/make.py        (needs Pillow)
Writes its texture and geometry. Change the look here, not in those files.

Why it's smooth: the game takes one texel per screen pixel (no filtering), so with a tiny texture thin lines flicker
between 0, 1 and 2 pixels when they move. Here every screen pixel has about 8 texels, and the edges fade out over about
1 screen pixel, so each one gets the right in-between value. That needs blending (material "crosshair"), not alpha test.

The material inverts what is behind it, like the vanilla crosshair: white inverts fully, black changes nothing, and gray is
in between. There is no alpha.
"""
import json
import math
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2] / "packs/RP"

# All sizes are in screen pixels at 1080p and a field of view of 70
PIXELS_PER_DEGREE = 15.4
UNITS_PER_DEGREE = 7.4526           # model units, the same number as in animation.weeweejuice.crosshair.json
# The vanilla crosshair is 11 pixels of the user interface wide: 3 for a bar, 5 for the gap, 3 for a bar
UI_PIXEL = 4.2
BAR_LENGTH, BAR_WIDTH = 3*UI_PIXEL, UI_PIXEL
BAR_START = 2.5*UI_PIXEL            # from the center when the spread is 0
DOT_SIZE = UI_PIXEL
EDGE = 1                            # how wide the edge fades out

MARGIN = 1                          # empty space around a shape, has to fit the faded edge
TEXELS = 8                          # per pixel
SIZE = (256, 128)

LONG, WIDE, DOT = (math.ceil(size + 2*MARGIN) for size in (BAR_LENGTH, BAR_WIDTH, DOT_SIZE))


def box(x, y, half_x, half_y):
    """Distance to the edge of a rectangle around 0, negative inside"""
    a, b = abs(x) - half_x, abs(y) - half_y
    return math.hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0)


def color(distance):
    return (round(255*min(max(0.5 - distance/EDGE, 0), 1)),)*3


# name: position in the texture, size in pixels, distance function
SHAPES = {
    "horizontal": ((0, 0), (LONG, WIDE), lambda x, y: box(x, y, BAR_LENGTH/2, BAR_WIDTH/2)),
    "vertical": ((LONG*TEXELS, 0), (WIDE, LONG), lambda x, y: box(x, y, BAR_WIDTH/2, BAR_LENGTH/2)),
    "dot": ((0, WIDE*TEXELS), (DOT, DOT), lambda x, y: box(x, y, DOT_SIZE/2, DOT_SIZE/2)),
}


def make_texture():
    image = Image.new("RGB", SIZE)
    for (left, top), (width, height), distance in SHAPES.values():
        for y in range(height*TEXELS):
            for x in range(width*TEXELS):
                image.putpixel((left + x, top + y), color(distance((x + 0.5)/TEXELS - width/2, (y + 0.5)/TEXELS - height/2)))
    image.save(ROOT / "textures/screen_display/crosshair.png", optimize=True)


def make_geometry():
    units = UNITS_PER_DEGREE/PIXELS_PER_DEGREE

    def bone(name, shape, x, y):
        uv, (width, height), _ = SHAPES[shape]
        return {
            "name": name, "parent": "crosshair", "pivot": [0, 0, 0],
            "cubes": [{
                "origin": [round((x - width/2)*units, 4), round((y - height/2)*units, 4), 0],
                "size": [round(width*units, 4), round(height*units, 4), 0],
                # one side only: both would be drawn over each other, and inverting twice shows nothing
                "uv": {"north": {"uv": list(uv), "uv_size": [width*TEXELS, height*TEXELS]}},
            }],
        }

    far = BAR_START + BAR_LENGTH/2
    geometry = {
        "format_version": "1.12.0",
        "minecraft:geometry": [{
            "description": {
                "identifier": "geometry.weeweejuice.crosshair",
                "texture_width": SIZE[0], "texture_height": SIZE[1],
                "visible_bounds_width": 64, "visible_bounds_height": 64, "visible_bounds_offset": [0, 0, 0],
            },
            "bones": [
                {"name": "camera", "pivot": [0, 0, 0]},
                {"name": "crosshair", "parent": "camera", "pivot": [0, 0, 0]},
                bone("crosshair_dot", "dot", 0, 0),
                bone("crosshair_top", "vertical", 0, far),
                bone("crosshair_bottom", "vertical", 0, -far),
                bone("crosshair_right", "horizontal", far, 0),
                bone("crosshair_left", "horizontal", -far, 0),
            ],
        }],
    }
    path = ROOT / "models/entity/geometry.weeweejuice.crosshair.json"
    path.write_text(json.dumps(geometry, indent="\t") + "\n", encoding="utf-8", newline="\n")


make_texture()
make_geometry()
