"""Replace or preview glyphs in a plain Terraria DynamicSpriteFont XNB."""

import argparse
import io
import json
from pathlib import Path
import struct
import sys

if __package__:
    from . import cmap, xnb
else:
    # Isolated Python (-I) omits the script directory.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import cmap
    import xnb


class NoMatch(ValueError):
    pass


def check(path):
    try:
        xnb.read(path)
    except xnb.WrongReader:
        return "wrong"
    except xnb.Unsupported:
        return "unknown"
    except (ValueError, struct.error):
        return "invalid"
    return "ok"


def _page(atlas, glyphs):
    from PIL import Image
    # Preserve transparent gutters and use premultiplied white for XNA tinting.
    w = max(box[0] + box[2] + 1 for box, _, _ in glyphs.values())
    h = max(box[1] + box[3] + 1 for box, _, _ in glyphs.values())
    mask = atlas.crop((0, 0, 1 << (w - 1).bit_length(), 1 << (h - 1).bit_length()))
    return xnb.Page(0, *mask.size, Image.merge("RGBA", [mask] * 4).tobytes(), glyphs)


def _replace(font, out, characters, render):
    from PIL import Image
    size = 512
    atlas = Image.new("L", (size, size))
    placed = {}
    pages = []
    x = y = 1
    row = replaced = total = missing = 0
    for page in font.pages:
        total += len(page.glyphs)
        for char in list(page.glyphs):
            if characters is not None and char not in characters:
                continue
            glyph = render(char)
            if glyph is None:
                if characters is not None:
                    missing += 1
                continue
            mask, top, advance, left = glyph
            w, h = mask.size
            if mask.mode != "L" or min(w, h) < 1 or max(w, h) + 2 > size:
                raise ValueError("Invalid glyph mask")
            if x + w >= size:
                x, y, row = 1, y + row + 2, 0
            if y + h >= size:
                pages.append(_page(atlas, placed))
                atlas = Image.new("L", (size, size))
                placed = {}
                x = y = 1
                row = 0
            _, crop, _ = page.glyphs.pop(char)
            atlas.paste(mask, (x, y))
            placed[char] = ((x, y, w, h), (0, top, w, crop[3]), (left, w, advance - left - w))
            x += w + 2
            row = max(row, h)
            replaced += 1
    if not replaced and characters is not None:
        raise NoMatch("FONT_NO_MATCH")
    if placed:
        pages.append(_page(atlas, placed))
    font.pages = [page for page in font.pages if page.glyphs] + pages
    xnb.write(out, font)
    return dict(replaced=replaced, preserved=total - replaced, missing=missing)


def replace_glyphs(target, out, glyphs):
    """Replace existing characters using {char: (Pillow L mask, top, advance)}."""
    return _replace(xnb.read(target), out, glyphs, lambda char: (*glyphs[char], 0))


def replace(target, out, path, characters):
    from PIL import Image, ImageFont
    font = xnb.read(target)
    data = Path(path).read_bytes()
    supported = cmap.coverage(data)
    face = ImageFont.truetype(io.BytesIO(data), round(font.line_height * 0.72),
                              layout_engine=ImageFont.Layout.BASIC)
    # Align replacement caps and digits with the original upper-case baseline.
    baseline = round(font.line_height * 0.6)
    for page in font.pages:
        if "A" in page.glyphs:
            box, crop, _ = page.glyphs["A"]
            baseline = crop[1] + box[3]
            break

    def render(char):
        if char not in supported:
            return None
        bitmap, (left, top) = face.getmask2(char, "L", anchor="ls")
        if bitmap.getbbox():
            mask = Image.frombytes("L", bitmap.size, bytes(bitmap))
        elif char.isspace():
            mask = Image.new("L", (1, 1))
        else:
            return None
        return mask, baseline + top, face.getlength(char), left

    return _replace(font, out, None if characters is None else set(characters), render)


def preview(source, text, out):
    from PIL import Image
    font = xnb.read(source)
    lookup = {c: (p, glyph) for p in font.pages for c, glyph in p.glyphs.items()}
    draws = []
    x = y = missing = 0
    xmin = ymin = xmax = 0
    ymax = font.line_height
    for char in text.replace("\r", ""):
        if char == "\n":
            x = 0
            y += font.line_height
            ymax = max(ymax, y + font.line_height)
            continue
        if char not in lookup:
            missing += 1
            char = font.fallback
            if char not in lookup:
                continue
        page, (box, crop, (left, width, right)) = lookup[char]
        x += left
        px, py = round(x) + crop[0], y + crop[1]
        draws.append((page, box, px, py))
        x += width + right + font.spacing
        xmin, ymin = min(xmin, px), min(ymin, py)
        xmax, ymax = max(xmax, px + box[2], round(x)), max(ymax, py + box[3])
    w, h = xmax - xmin + 16, ymax - ymin + 16
    if w * h > 16_777_216:
        raise ValueError("Preview too large")
    image = Image.new("RGB", (w, h), (29, 35, 53))
    textures = {}
    for page, (x, y, w, h), px, py in draws:
        if id(page) not in textures:
            textures[id(page)] = page.decode()
        glyph = textures[id(page)].crop((x, y, x + w, y + h))
        glyph = Image.frombytes("RGBa", glyph.size, glyph.tobytes()).convert("RGBA")
        image.paste(glyph, (px - xmin + 8, py - ymin + 8), glyph)
    if image.width <= 1024 and image.height <= 1024:
        image = image.resize((image.width * 2, image.height * 2), Image.Resampling.NEAREST)
    image.save(out, "PNG")
    return dict(missing=missing)


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("check").add_argument("source")
    edit = commands.add_parser("replace")
    edit.add_argument("--target", required=True)
    edit.add_argument("--font", required=True)
    edit.add_argument("--characters")
    edit.add_argument("--out", required=True)
    view = commands.add_parser("preview")
    view.add_argument("--source", required=True)
    view.add_argument("--text", required=True)
    view.add_argument("--out", required=True)
    args = parser.parse_args()
    if args.command == "check":
        return dict(status=check(args.source))
    if args.command == "replace":
        return replace(args.target, args.out, args.font, args.characters)
    return preview(args.source, args.text, args.out)


if __name__ == "__main__":
    try:
        print(json.dumps(main()))
    except NoMatch as error:
        sys.exit(str(error))
    except (OSError, ValueError, ImportError, struct.error, OverflowError) as error:
        sys.exit(f"FONT_ERROR: {error}")
