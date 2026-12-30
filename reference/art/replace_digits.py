"""Draw pixel digits on a Combat_Crit XNB from tools/font.mjs.
Run from the workspace root: python -m reference.art.replace_digits input.xnb output.xnb
"""
import sys
from PIL import Image
from tools.font.font import replace_glyphs

# Each group of five bits makes one row of a digit, starting at the top.
digits = [
    "0E 1B 1B 1B 1B 1B 0E", "04 0C 1C 0C 0C 0C 1F",
    "1E 03 03 0E 18 18 1F", "1E 03 03 0E 03 03 1E",
    "03 07 0B 13 1F 03 03", "1F 18 18 1E 03 03 1E",
    "0E 18 18 1E 1B 1B 0E", "1F 03 06 06 0C 0C 0C",
    "0E 1B 1B 0E 1B 1B 0E", "0E 1B 1B 0F 03 03 0E",
]

if __name__ == "__main__":
    glyphs = {}
    for number, rows in enumerate(digits):
        mask = Image.new("L", (5, 7))
        mask.putdata([255 if int(row, 16) & bit else 0
                      for row in rows.split() for bit in (16, 8, 4, 2, 1)])
        glyphs[str(number)] = (mask.resize((15, 21), Image.Resampling.NEAREST), 3, 17)
    print(replace_glyphs(sys.argv[1], sys.argv[2], glyphs))
