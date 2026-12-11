"""Writes the GameTest arena: a stone floor with air above, as a Bedrock .mcstructure."""
from pathlib import Path

import nbt

SIZE = (16, 8, 16)  # x, y, z
BLOCK_VERSION = 18168865  # block-state version stamp; any recent value loads


def write_arena(path: Path, size=SIZE):
    sx, sy, sz = size
    # index order is x-major, then y, then z (z fastest)
    indices = [1 if y == 0 else 0 for x in range(sx) for y in range(sy) for z in range(sz)]
    palette = [
        {"name": (nbt.STRING, "minecraft:air"), "states": (nbt.COMPOUND, {}), "version": (nbt.INT, BLOCK_VERSION)},
        {"name": (nbt.STRING, "minecraft:stone"), "states": (nbt.COMPOUND, {}), "version": (nbt.INT, BLOCK_VERSION)},
    ]
    root = {
        "format_version": (nbt.INT, 1),
        "size": (nbt.LIST, (nbt.INT, list(size))),
        "structure": (nbt.COMPOUND, {
            "block_indices": (nbt.LIST, (nbt.LIST, [(nbt.INT, indices), (nbt.INT, [-1] * len(indices))])),
            "entities": (nbt.LIST, (nbt.COMPOUND, [])),
            "palette": (nbt.COMPOUND, {"default": (nbt.COMPOUND, {
                "block_palette": (nbt.LIST, (nbt.COMPOUND, palette)),
                "block_position_data": (nbt.COMPOUND, {}),
            })}),
        }),
        "structure_world_origin": (nbt.LIST, (nbt.INT, [0, 0, 0])),
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(nbt.dumps(root))
