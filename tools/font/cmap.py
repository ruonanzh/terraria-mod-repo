"""Pillow returns a .notdef bitmap for unmapped characters. Check actual glyph IDs first."""

import struct


def coverage(data):
    """Return mapped .NET Char values from a Unicode OpenType cmap (first face in a collection)."""
    def u16(offset):
        return struct.unpack_from(">H", data, offset)[0]

    start = struct.unpack_from(">I", data, 12)[0] if data[:4] == b"ttcf" else 0
    for i in range(u16(start + 4)):
        tag, _, offset, size = struct.unpack_from(">4sIII", data, start + 12 + i * 16)
        if tag == b"cmap":
            break
    else:
        raise ValueError("No OpenType cmap")
    data = memoryview(data)[offset:offset + size]
    tables = []
    for i in range(u16(2)):
        platform, encoding, pos = struct.unpack_from(">HHI", data, 4 + i * 8)
        if platform == 0 or (platform == 3 and encoding in (1, 10)):
            fmt = u16(pos)
            if fmt in (4, 12, 13):
                tables.append((fmt, platform, pos))
    if not tables:
        raise ValueError("Unsupported Unicode cmap")
    fmt, _, pos = max(tables)
    data = data[pos:]
    chars = set()
    previous = -1
    if fmt == 4:
        # Offsets are measured from each idRangeOffset word, not the start of the table.
        data = data[:u16(2)]
        stride = u16(6)
        for i in range(14, 14 + stride, 2):
            last, first = u16(i), u16(i + stride + 2)
            delta = u16(i + 2 * stride + 2)
            word = i + 3 * stride + 2
            offset = u16(word)
            if first <= previous or first > last:
                raise ValueError("Invalid cmap segment")
            previous = last
            for code in range(first, last + 1):
                glyph = u16(word + offset + 2 * (code - first)) if offset else code
                if (not offset or glyph) and (glyph + delta) & 0xffff:
                    chars.add(chr(code))
    else:
        for i in range(struct.unpack_from(">I", data, 12)[0]):
            first, last, glyph = struct.unpack_from(">III", data, 16 + i * 12)
            if first <= previous or first > last:
                raise ValueError("Invalid cmap group")
            previous = last
            if glyph or fmt == 12:
                chars.update(map(chr, range(first + (glyph == 0), min(last + 1, 0x10000))))
    return chars
