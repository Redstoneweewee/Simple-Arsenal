"""Read-only scan of a Bedrock world's LevelDB, to look for what makes a world slow.

  python -I tests/harness/worldscan.py <world folder or a copy of it>

Reports entities by type and location, block entities, scheduled block ticks, chunk counts,
dynamic properties per pack, scoreboard size and the local player's position.
Copy the world first if the game has it open; this never writes, but the game may be mid-write.
"""
import collections
import struct
import sys
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import nbt  # noqa: E402


# ---------------------------------------------------------------- minimal LevelDB reader
def _varint(b, p):
    r = s = 0
    while True:
        c = b[p]
        p += 1
        r |= (c & 0x7F) << s
        if c < 0x80:
            return r, p
        s += 7


def _block(f, off, size):
    f.seek(off)
    raw = f.read(size + 5)
    data, kind = raw[:size], raw[size]
    if kind == 0:
        return data
    if kind == 2:
        return zlib.decompress(data)
    if kind == 4:
        return zlib.decompress(data, -15)
    raise ValueError(f"unknown block compression {kind}")


def _entries(block):
    nres = struct.unpack_from("<I", block, len(block) - 4)[0]
    end = len(block) - 4 - 4 * nres
    p, key = 0, b""
    while p < end:
        shared, p = _varint(block, p)
        own, p = _varint(block, p)
        vlen, p = _varint(block, p)
        key = key[:shared] + block[p:p + own]
        p += own
        yield key, block[p:p + vlen]
        p += vlen


def _table(path):
    with open(path, "rb") as f:
        f.seek(-48, 2)
        footer = f.read(48)
        _, p = _varint(footer, 0)
        _, p = _varint(footer, p)
        ioff, p = _varint(footer, p)
        isize, p = _varint(footer, p)
        for _, handle in _entries(_block(f, ioff, isize)):
            off, q = _varint(handle, 0)
            size, _ = _varint(handle, q)
            for ikey, val in _entries(_block(f, off, size)):
                trailer = struct.unpack("<Q", ikey[-8:])[0]
                yield ikey[:-8], trailer >> 8, trailer & 0xFF, val


def _log(path):
    data, recs, buf = path.read_bytes(), [], b""
    for b0 in range(0, len(data), 32768):
        blk, p = data[b0:b0 + 32768], 0
        while p + 7 <= len(blk):
            n, t = struct.unpack_from("<HB", blk, p + 4)
            if t == 0 and n == 0:
                break
            frag = blk[p + 7:p + 7 + n]
            p += 7 + n
            buf = frag if t in (1, 2) else buf + frag
            if t in (1, 4):
                recs.append(buf)
                buf = b""
    for batch in recs:
        seq, count = struct.unpack_from("<QI", batch, 0)
        p = 12
        for i in range(count):
            kind = batch[p]
            p += 1
            klen, p = _varint(batch, p)
            key = batch[p:p + klen]
            p += klen
            val = b""
            if kind == 1:
                vlen, p = _varint(batch, p)
                val = batch[p:p + vlen]
                p += vlen
            yield key, seq + i, kind, val


def read_db(db):
    """Latest value of every live key."""
    best = {}
    files = sorted(db.glob("*.ldb")) + sorted(db.glob("*.log"))
    for f in files:
        for key, seq, kind, val in (_table(f) if f.suffix == ".ldb" else _log(f)):
            if key not in best or seq > best[key][0]:
                best[key] = (seq, kind, val)
    return {k: v for k, (s, t, v) in best.items() if t == 1}


# ---------------------------------------------------------------- Bedrock keys
DIMS = {0: "overworld", 1: "nether", 2: "end"}
TAG_BLOCK_ENTITY, TAG_PENDING_TICKS, TAG_RANDOM_TICKS, TAG_SUBCHUNK = 49, 51, 58, 47


def chunk_key(k):
    if len(k) in (9, 10):
        x, z = struct.unpack_from("<ii", k)
        return x, z, 0, k[8]
    if len(k) in (13, 14):
        x, z, d = struct.unpack_from("<iii", k)
        if d in (1, 2):
            return x, z, d, k[12]
    return None


def nbt_all(data):
    """A value may hold several root compounds back to back (block entities, ticks)."""
    out, p = [], 0
    while p < len(data):
        r = nbt._Reader(data, p)
        if r.take("<b") != nbt.COMPOUND:
            break
        r.string()
        out.append(r.payload(nbt.COMPOUND))
        p = r.p
    return out


def val(c, k, default=None):
    return c[k][1] if k in c else default


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
    world = Path(sys.argv[1])
    kv = read_db(world / "db")
    name = (world / "levelname.txt").read_text(encoding="utf-8", errors="replace") if (world / "levelname.txt").exists() else world.name
    print(f"=== {name}: {len(kv)} keys, {sum(len(v) for v in kv.values()) / 1e6:.1f} MB uncompressed")

    chunks, sizes = collections.Counter(), collections.Counter()
    bes, ticks = collections.Counter(), collections.Counter()
    be_where = collections.defaultdict(collections.Counter)
    tick_where = collections.Counter()
    entities = []
    other = {}
    for k, v in kv.items():
        ck = chunk_key(k)
        if ck:
            x, z, d, tag = ck
            if tag == TAG_SUBCHUNK or tag == 43:  # 43 = Data3D (heightmap/biomes): one per chunk
                if tag == 43:
                    chunks[DIMS[d]] += 1
                sizes["chunk data"] += len(v)
            elif tag == TAG_BLOCK_ENTITY:
                sizes["block entities"] += len(v)
                for be in nbt_all(v):
                    bes[val(be, "id", "?")] += 1
                    be_where[val(be, "id", "?")][(DIMS[d], x, z)] += 1
            elif tag == TAG_PENDING_TICKS:
                sizes["scheduled ticks"] += len(v)
                for t in nbt_all(v):
                    n = len(val(t, "tickList", (0, []))[1])
                    ticks[DIMS[d]] += n
                    tick_where[(DIMS[d], x, z)] += n
            else:
                sizes[f"chunk tag {tag}"] += len(v)
        elif k.startswith(b"actorprefix"):
            sizes["entities"] += len(v)
            e = nbt.loads(v)[1]
            pos = [round(c) for c in val(e, "Pos", (0, [0, 0, 0]))[1]]
            entities.append((val(e, "identifier", "?"), pos, len(v), e))
        elif k.startswith(b"digp"):
            sizes["entity index"] += len(v)
        else:
            sizes[repr(k[:40])[2:-1]] += len(v)
            other[k] = v

    print("\n--- chunks saved:", dict(chunks))
    print("\n--- storage by kind (uncompressed)")
    for kind, n in sizes.most_common(12):
        print(f"  {n / 1e3:10.1f} KB  {kind}")

    print(f"\n--- entities: {len(entities)}")
    by_type = collections.Counter(e[0] for e in entities)
    for t, n in by_type.most_common(25):
        print(f"  {n:6d}  {t}")
    for t, _ in by_type.most_common(5):
        spots = collections.Counter((p[0] // 16, p[2] // 16) for i, p, _, _ in entities if i == t)
        print(f"  {t}: most in chunk(s) {', '.join(f'({cx * 16},{cz * 16})x{n}' for (cx, cz), n in spots.most_common(3))}")
    big = sorted(entities, key=lambda e: -e[2])[:3]
    for ident, pos, size, _ in big:
        print(f"  largest: {ident} at {pos}, {size / 1e3:.1f} KB")

    print(f"\n--- block entities: {sum(bes.values())}")
    for t, n in bes.most_common(12):
        where = be_where[t].most_common(1)[0]
        print(f"  {n:6d}  {t}  (most in {where[0][0]} chunk {where[0][1] * 16},{where[0][2] * 16}: {where[1]})")

    print(f"\n--- scheduled block ticks: {dict(ticks)}")
    for (d, x, z), n in tick_where.most_common(3):
        print(f"  {n:6d} in {d} chunk {x * 16},{z * 16}")

    if b"~local_player" in other:
        p = nbt.loads(other[b"~local_player"])[1]
        print(f"\n--- local player at {[round(c, 1) for c in val(p, 'Pos', (0, []))[1]]} in {DIMS.get(val(p, 'DimensionId', 0))}")

    if b"DynamicProperties" in other:
        dp = nbt.loads(other[b"DynamicProperties"])[1]
        print("\n--- world dynamic properties per pack")
        for pack, (_, props) in dp.items():
            keys = list(props)
            print(f"  {pack}: {len(keys)} properties, {len(nbt.dumps(props)) / 1e3:.1f} KB; e.g. {keys[:4]}")

    if b"scoreboard" in other:
        sb = nbt.loads(other[b"scoreboard"])[1]
        objs = val(sb, "Objectives", (0, []))[1]
        print(f"\n--- scoreboard: {len(objs)} objectives, {len(val(sb, 'Entries', (0, []))[1])} entries; "
              + ", ".join(f"{val(o, 'Name')}({len(val(o, 'Scores', (0, []))[1])})" for o in objs[:10]))


if __name__ == "__main__":
    main()
