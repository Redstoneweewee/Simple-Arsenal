"""Draws packs/RP/font/glyph_E2.png, the icons of the gun stat panel. Run it after changing an icon: python tools/build_stat_icons.py
tools/guns/stats.mjs writes the panel and has to agree on the cells: row 0 icons, row 1 blocks (green, yellow, red, empty), row 2 spacers.
Row 3 is the infinity sign that packs/BP/scripts/AmmoText.js uses.

How the game draws a sheet: 1 image pixel is always 1 interface pixel, also in a sheet with a higher resolution. Rows 4 to 10 of a cell are next to capital letters,
and lines are 10 pixels apart. The empty columns on both sides of a picture are cut off, then 1 pixel of gap follows. A pixel with an alpha of 3 counts as part
of the picture but can't be seen; with an alpha of 1 it is cut off."""
from pathlib import Path
from PIL import Image

CELL = 16
OUT = Path(__file__).parent.parent / "packs/RP/font/glyph_E2.png"
TOP = 3                        # an icon has rows 3 to 11
UNSEEN = (0, 0, 0, 3)
COLORS = dict(W=(245, 245, 245), G=(170, 180, 190), D=(110, 120, 132), R=(255, 80, 80), r=(190, 44, 44), Y=(255, 214, 84), O=(214, 138, 34),
              B=(96, 190, 255), N=(110, 230, 110))
ICONS = dict(
    dps="""
        .........
        .........
        BB.YYYW..
        ...YYYWW.
        BBBYYYWWW
        ...OOOGG.
        BB.OOOG..
        .........
        .........""",
    body="""
        ...WWW...
        ...WWW...
        ...GGG...
        .RRRRRRR.
        RRRRRRRRR
        RR.RRR.RR
        RR.RRR.RR
        rr.rrr.rr
        .........""",
    head="""
        ...RRR...
        ...RRR...
        ...rrr...
        .WWWWWWW.
        WWWWWWWWW
        WW.WWW.WW
        WW.WWW.WW
        GG.GGG.GG
        .........""",
    accuracy="""
        ....W....
        ....W....
        ....W....
        .........
        WWW.R.WWW
        .........
        ....W....
        ....W....
        ....W....""",
    control="""
        ......R..
        .....RRR.
        ....RRRRR
        ......R..
        .........
        WWWWWWWWW
        GGGGGGGGG
        .DD.D....
        .DD......""",
    ammo="""
        ..YYYY...
        ..GGGG...
        ..GDDG...
        ..GGGG...
        ...GDDG..
        ...GGGG..
        ....GDDG.
        ....GGGG.
        .........""",
    reload="""
        ..NNNN..N
        .NN..NN.N
        NN....NNN
        NN...NNNN
        NN.......
        NN.....NN
        .NN...NN.
        ..NNNNN..
        .........""",
    draw="""
        .........
        .........
        BB.WWWWWW
        ...GGGGGG
        BB.GGGGGG
        ...DD.D..
        BB.DD....
        .........
        .........""",
    aimMove="""
        ...YYY...
        ...OOO...
        BB.OOO...
        ...OOO...
        BB.OOOO..
        ...OOOOOO
        BB.OOOOOO
        ...DDDDDD
        .........""",
    quiet="""
        ...W.....
        ..WW.....
        GWWW.R.R.
        GWWW..R..
        GWWW.R.R.
        ..WW.....
        ...W.....
        .........
        .........""",
)

sheet = Image.new("RGBA", (16 * CELL, 16 * CELL))
def put(row, column, x, y, color):
    sheet.putpixel((column * CELL + x, row * CELL + y), color if len(color) == 4 else color + (255,))

for i, (name, art) in enumerate(ICONS.items()):
    rows = art.split()
    assert len(rows) == 9 and all(len(r) == 9 for r in rows), name
    for y, line in enumerate(rows):
        for x, c in enumerate(line):
            if c in COLORS: put(0, i, x, TOP + y, COLORS[c])
    for x in (0, 8):           # every icon takes the same width
        if not any(r[x] in COLORS for r in rows): put(0, i, x, TOP, UNSEEN)

for i, (color, light) in enumerate([("N", (170, 255, 170)), ("Y", (255, 255, 144)), ("R", (255, 140, 140)), (None, None)]):
    for y in range(7):
        for x in range(4): put(1, i, x, 4 + y, (72, 80, 90) if color is None else light if y == 0 else COLORS[color])

INFINITE = """
    .GG..GG.
    G..GG..G
    G..GG..G
    .GG..GG."""
for y, line in enumerate(INFINITE.split()):
    for x, c in enumerate(line):
        if c in COLORS: put(3, 0, x, 6 + y, COLORS[c])

for i in range(16):            # spacers, 1 to 16 wide without the gap
    for x in (0, i): put(2, i, x, 8, UNSEEN)

if not OUT.exists() or Image.open(OUT).size != sheet.size or Image.open(OUT).convert("RGBA").tobytes() != sheet.tobytes():
    sheet.save(OUT, optimize=True)
    print("updated", OUT.name)
