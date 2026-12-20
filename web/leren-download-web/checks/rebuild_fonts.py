"""Rebuild the site's Noto Sans KR subsets using Python and fonttools.

Run without arguments to preview changes in memory. Use --write to publish
the three validated WOFF files, or --check to fail on stale assets.
"""

import argparse
from html import unescape
from io import BytesIO
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont


SITE = Path(__file__).resolve().parents[1]
PUBLIC = SITE / "public"
FONTS = SITE.parents[1] / "frontend/node_modules/@expo-google-fonts/noto-sans-kr"
WEIGHTS = ("500Medium", "700Bold", "900Black")


def site_characters():
    # Keep printable ASCII, nonbreaking space and CSS truncation ellipsis.
    chars = set(range(32, 127)) | {0xA0, 0x2026}
    for path in PUBLIC.rglob("*"):
        if path.suffix.lower() in {".html", ".css", ".js", ".json"}:
            text = unescape(path.read_text(encoding="utf-8-sig"))
            chars.update(ord(c) for c in text if c.isprintable())
    return chars


def build(fonts, weight, characters):
    source = fonts / weight / f"NotoSansKR_{weight}.ttf"
    options = subset.Options(flavor="woff")
    output = BytesIO()
    with subset.load_font(str(source), options) as font:
        job = subset.Subsetter(options)
        job.populate(unicodes=characters)
        job.subset(font)
        subset.save_font(font, output, options)

    with TTFont(output) as result:
        missing = characters.difference(result.getBestCmap())
        if missing:
            codes = ", ".join(f"U+{code:04X}" for code in sorted(missing))
            raise SystemExit(f"{weight} is missing {codes}")
        if result.flavor != "woff" or result["OS/2"].usWeightClass != int(weight[:3]):
            raise SystemExit(f"Unexpected font format or weight for {source}")
    return output.getvalue()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fonts", type=Path, default=FONTS, help="Local @expo-google-fonts/noto-sans-kr directory")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()

    characters = site_characters()
    pending = {}
    print(f"Checking {len(characters)} code points per weight")
    for weight in WEIGHTS:
        target = PUBLIC / "assets" / (weight[3:].lower() + ".woff")
        data = build(args.fonts, weight, characters)
        if not target.exists() or target.read_bytes() != data:
            pending[target] = data
        print(f"{target.name} {len(data):,} bytes", "changed" if target in pending else "unchanged")

    if args.write:
        for path, data in pending.items():
            path.write_bytes(data)
        print(f"Updated {len(pending)} files")
    elif pending:
        print("Run with --write to update the files")
        if args.check:
            raise SystemExit(1)


if __name__ == "__main__":
    main()
