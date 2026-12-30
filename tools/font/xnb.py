"""Read and write uncompressed Terraria DynamicSpriteFont assets."""

from dataclasses import dataclass
import math
from pathlib import Path
import struct


class Unsupported(ValueError):
    pass


class WrongReader(ValueError):
    pass


@dataclass
class Font:
    header: bytes
    spacing: float
    line_height: int
    fallback: str
    pages: list


@dataclass
class Page:
    format: int
    width: int
    height: int
    pixels: bytes
    glyphs: dict

    def decode(self):
        from PIL import Image
        codec = ("bcn", 2) if self.format == 5 else ("raw", "RGBA")
        return Image.frombytes("RGBA", (self.width, self.height), self.pixels, *codec)


class Reader:
    def __init__(self, data):
        self.data = memoryview(data)
        self.pos = 0

    def take(self, count):
        start = self.pos
        self.pos += count
        if count < 0 or self.pos > len(self.data):
            raise ValueError("Invalid XNB length")
        return self.data[start:self.pos]

    def number(self):
        return struct.unpack("<i", self.take(4))[0]

    def varint(self):
        value = 0
        for shift in range(0, 35, 7):
            byte = self.take(1)[0]
            value |= (byte & 127) << shift
            if byte < 128:
                return value
        raise ValueError("Invalid 7-bit integer")

    def char(self):
        first = self.take(1)[0]
        if first < 128:
            return chr(first)
        return (bytes([first]) + self.take(1 if first < 224 else 2)).decode("utf-8")

    def count(self, reader, expected=None):
        if self.varint() != reader:
            raise ValueError("Unexpected font reader index")
        count = self.number()
        if count < 0 or (expected is not None and count != expected):
            raise ValueError("Inconsistent glyph counts")
        return count

    def page(self):
        if self.varint() != 2:
            raise ValueError("Missing font texture")
        fmt, w, h, levels, size = struct.unpack("<5i", self.take(20))
        if min(w, h, levels, size) <= 0:
            raise ValueError("Invalid texture dimensions")
        if fmt not in (0, 5) or levels != 1:
            raise Unsupported("Unsupported texture format or mipmaps")
        expected = w * h * 4 if fmt == 0 else ((w + 3) // 4) * ((h + 3) // 4) * 16
        if size != expected:
            raise ValueError("Invalid font texture size")
        page = Page(fmt, w, h, self.take(size), {})
        count = self.count(3)
        boxes = struct.iter_unpack("<4i", self.take(count * 16))
        crops = struct.iter_unpack("<4i", self.take(self.count(3, count) * 16))
        chars = [self.char() for _ in range(self.count(5, count))]
        kerning = struct.iter_unpack("<3f", self.take(self.count(7, count) * 12))
        for char, box, crop, kern in zip(chars, boxes, crops, kerning):
            x, y, width, height = box
            if min(x, y, width, height) < 0 or x + width > w or y + height > h:
                raise ValueError("Glyph outside texture")
            if char in page.glyphs or not all(map(math.isfinite, kern)):
                raise ValueError("Invalid font glyph")
            page.glyphs[char] = (box, crop, kern)
        return page


_CONTENT = "Microsoft.Xna.Framework.Content."
_LIST = _CONTENT + "ListReader`1[["
_READERS = [
    "ReLogic.Graphics.DynamicSpriteFontReader",
    _CONTENT + "Texture2DReader",
    _LIST + "Microsoft.Xna.Framework.Rectangle",
    _CONTENT + "RectangleReader",
    _LIST + "System.Char",
    _CONTENT + "CharReader",
    _LIST + "Microsoft.Xna.Framework.Vector3",
    _CONTENT + "Vector3Reader",
]


def read(path):
    r = Reader(Path(path).read_bytes())
    if r.take(3) != b"XNB" or len(r.data) < 10:
        raise ValueError("Invalid XNB header")
    if r.take(2) != b"w\x05" or r.take(1)[0] & ~1:
        raise Unsupported("Expected an uncompressed XNBw version 5 font")
    if r.number() != len(r.data):
        raise ValueError("Invalid XNB size")
    readers = []
    versions = []
    for _ in range(r.varint()):
        readers.append(bytes(r.take(r.varint())).decode().split(",", 1)[0])
        versions.append(r.number())
    shared, root = r.varint(), r.varint()
    if not 1 <= root <= len(readers):
        raise ValueError("Invalid XNB root reader")
    if readers[root - 1] in [_CONTENT + t + "Reader" for t in ("Texture2D", "SpriteFont", "SoundEffect", "Song")]:
        raise WrongReader("Not a DynamicSpriteFont")
    if shared or root != 1 or readers != _READERS or any(versions):
        raise Unsupported("Unsupported font readers")
    spacing, height = struct.unpack("<fi", r.take(8))
    if not math.isfinite(spacing) or height <= 0:
        raise ValueError("Invalid font metrics")
    fallback = r.char()
    font = Font(bytes(r.data[:r.pos]), spacing, height, fallback, [])
    count = r.number()
    if count < 0:
        raise ValueError("Invalid page count")
    seen = set()
    for _ in range(count):
        page = r.page()
        if not seen.isdisjoint(page.glyphs):
            raise ValueError("Duplicate glyph")
        seen.update(page.glyphs)
        font.pages.append(page)
    if r.pos != len(r.data):
        raise ValueError("Unexpected bytes after font")
    return font


def write(path, font):
    with Path(path).open("wb") as out:
        out.write(font.header)
        out.write(struct.pack("<i", len(font.pages)))
        for page in font.pages:
            out.write(struct.pack("<B5i", 2, page.format, page.width, page.height, 1, len(page.pixels)))
            out.write(page.pixels)
            for index, (reader, fmt) in enumerate(((3, "<4i"), (3, "<4i"), (5, None), (7, "<3f"))):
                out.write(struct.pack("<Bi", reader, len(page.glyphs)))
                if reader == 5:
                    out.write("".join(page.glyphs).encode("utf-8"))
                else:
                    field = index if index < 2 else 2
                    out.write(b"".join(struct.pack(fmt, *g[field]) for g in page.glyphs.values()))
        length = out.tell()
        out.seek(6)
        out.write(struct.pack("<i", length))
