"""Minimal little-endian NBT reader/writer (Bedrock format), stdlib only.

Values are (tag_type, payload) tuples so types survive a round trip:
  compound -> dict[str, (type, payload)]   (insertion order kept)
  list     -> (element_type, [payload, ...])
"""
import struct

END, BYTE, SHORT, INT, LONG, FLOAT, DOUBLE, BYTE_ARRAY, STRING, LIST, COMPOUND, INT_ARRAY, LONG_ARRAY = range(13)

_SCALAR = {BYTE: "<b", SHORT: "<h", INT: "<i", LONG: "<q", FLOAT: "<f", DOUBLE: "<d"}


class _Reader:
    def __init__(self, data, pos=0):
        self.d, self.p = data, pos

    def take(self, fmt):
        v = struct.unpack_from(fmt, self.d, self.p)[0]
        self.p += struct.calcsize(fmt)
        return v

    def string(self):
        n = self.take("<H")
        s = self.d[self.p:self.p + n].decode("utf-8", "surrogateescape")  # some entity strings are raw bytes
        self.p += n
        return s

    def payload(self, t):
        if t in _SCALAR:
            return self.take(_SCALAR[t])
        if t == STRING:
            return self.string()
        if t in (BYTE_ARRAY, INT_ARRAY, LONG_ARRAY):
            fmt = {BYTE_ARRAY: "<b", INT_ARRAY: "<i", LONG_ARRAY: "<q"}[t]
            return [self.take(fmt) for _ in range(self.take("<i"))]
        if t == LIST:
            et = self.take("<b")
            return (et, [self.payload(et) for _ in range(self.take("<i"))])
        if t == COMPOUND:
            out = {}
            while True:
                ct = self.take("<b")
                if ct == END:
                    return out
                name = self.string()
                out[name] = (ct, self.payload(ct))
        raise ValueError(f"unknown tag {t}")


def _w_string(s):
    b = s.encode("utf-8", "surrogateescape")
    return struct.pack("<H", len(b)) + b


def _w_payload(t, v):
    if t in _SCALAR:
        return struct.pack(_SCALAR[t], v)
    if t == STRING:
        return _w_string(v)
    if t in (BYTE_ARRAY, INT_ARRAY, LONG_ARRAY):
        fmt = {BYTE_ARRAY: "<b", INT_ARRAY: "<i", LONG_ARRAY: "<q"}[t]
        return struct.pack("<i", len(v)) + b"".join(struct.pack(fmt, x) for x in v)
    if t == LIST:
        et, items = v
        return struct.pack("<bi", et if items else (et or END), len(items)) + b"".join(_w_payload(et, x) for x in items)
    if t == COMPOUND:
        return b"".join(struct.pack("<b", ct) + _w_string(k) + _w_payload(ct, cv) for k, (ct, cv) in v.items()) + b"\x00"
    raise ValueError(f"unknown tag {t}")


def loads(data):
    """Parse a root compound. Returns (root_name, compound_dict)."""
    r = _Reader(data)
    t = r.take("<b")
    assert t == COMPOUND, "root must be a compound"
    return r.string(), r.payload(COMPOUND)


def dumps(root, name=""):
    return struct.pack("<b", COMPOUND) + _w_string(name) + _w_payload(COMPOUND, root)


def read_level_dat(path):
    """level.dat = int32 storage version + int32 length + NBT."""
    data = open(path, "rb").read()
    version, length = struct.unpack_from("<ii", data, 0)
    name, root = loads(data[8:8 + length])
    return version, name, root


def write_level_dat(path, version, name, root):
    body = dumps(root, name)
    with open(path, "wb") as f:
        f.write(struct.pack("<ii", version, len(body)) + body)
