"""Cut the web images for each painting from its scan.

Run from the project folder:  python3 -I scripts/cut.py [id ...]   (no ids: every painting)
Reads content/paintings/<id>.json and source/<id>/scan.jpg.
Writes assets/img/<id>/*.webp and assets/img/<id>/meta.json, which scripts/build.mjs puts in the page.
Needs macOS `sips` and `cwebp` (brew install webp).
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

GROW = 1.35        # a stop's crop is this much larger than its frames, so the sharp area spills past them
LONG_SIDE = 2400   # px, long side of a stop's crop
SMALL_LONG = 1400  # px, the same for focus-s.webp, which phones load on the home page
BASE_SHORT = 1400  # px, short side of the base image the whole painting is drawn from
BASE_LONG = 2800   # px, the base's long side is capped here
THUMB_LONG = 960   # px, home page picture
HERO_WIDTH = 2560  # px, width of the opening's sharp band
RESERVED = {"base", "thumb", "hero", "focus-s"}


def run(*args):
    subprocess.run(args, check=True, capture_output=True)


def size(path):
    out = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", str(path)],
                         check=True, capture_output=True, text=True).stdout.split()
    return int(out[out.index("pixelWidth:") + 1]), int(out[out.index("pixelHeight:") + 1])


def grown(frames):
    x0 = min(f[0] for f in frames); y0 = min(f[1] for f in frames)
    x1 = max(f[0] + f[2] for f in frames); y1 = max(f[1] + f[3] for f in frames)
    cx, cy, w, h = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) * GROW, (y1 - y0) * GROW
    x0, y0 = max(0.0, cx - w / 2), max(0.0, cy - h / 2)
    return [x0, y0, min(1.0, cx + w / 2) - x0, min(1.0, cy + h / 2) - y0]


def hero_band(painting, A):
    """The part of the painting a desktop screen shows on the opening, or None when the base is sharp enough.

    A portrait painting covering a landscape screen shows a full-width band. On screens from 1.25:1 to 2:1
    that band is at most A / 1.25 of the painting's height."""
    if A >= 1.25:
        return None
    x, y, w, h = painting["hero"]["frame"][0]
    bh = min(1.0, A / 1.25 + 0.06)
    by = min(max(y + h / 2 - bh / 2, 0.0), 1.0 - bh)
    return [0.0, by, 1.0, bh]


def to_webp(src, dst, long_side, quality=80):
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp) / "t.jpg"
        run("sips", "-Z", str(long_side), str(src), "--out", str(t))
        run("cwebp", "-quiet", "-q", str(quality), str(t), "-o", str(dst))
    return size(dst)


def cut(scan, rect, W, H, dst, long_side):
    """Crop rect (painting fractions) from the scan and save it as webp. Returns the rect really cut."""
    x, y, w, h = rect
    # sips returns the whole image when a crop touches the bottom edge, and centres the crop when
    # the offset is 0, so every edge stays 1-2 px inside.
    pw, ph = min(round(w * W), W - 2), min(round(h * H), H - 2)
    px, py = max(1, min(round(x * W), W - pw - 1)), max(1, min(round(y * H), H - ph - 1))
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp) / "c.jpg"
        run("sips", "-c", str(ph), str(pw), "--cropOffset", str(py), str(px), str(scan), "--out", str(t))
        got = size(t)
        assert got == (pw, ph), f"{dst.name}: sips gave {got}, wanted {(pw, ph)}"
        to_webp(t, dst, min(long_side, max(pw, ph)))
    return [round(px / W, 5), round(py / H, 5), round(pw / W, 5), round(ph / H, 5)]


def main(ids):
    root = Path(__file__).resolve().parent.parent
    paths = sorted((root / "content/paintings").glob("*.json"))
    for path in paths:
        painting = json.loads(path.read_text())
        pid = painting["id"]
        if ids and pid not in ids:
            continue
        scan = root / "source" / pid / "scan.jpg"
        out = root / "assets/img" / pid
        out.mkdir(parents=True, exist_ok=True)
        W, H = size(scan)
        A = W / H

        short, long_ = min(W, H), max(W, H)
        base_long = min(BASE_LONG, round(BASE_SHORT * long_ / short), long_)
        bw, bh = to_webp(scan, out / "base.webp", base_long, 82)
        to_webp(scan, out / "thumb.webp", THUMB_LONG, 78)

        crops = {}
        for stop in painting["stops"]:
            assert stop["id"] not in RESERVED, f"{pid}: stop id {stop['id']} is reserved"
            crops[stop["id"]] = cut(scan, grown(stop["frame"]), W, H, out / f"{stop['id']}.webp", LONG_SIDE)
        # a lighter copy of the focus detail for the home page's opening on phones
        focus = next((s for s in painting["stops"] if s["id"] == painting.get("focus")), painting["stops"][0])
        cut(scan, grown(focus["frame"]), W, H, out / "focus-s.webp", SMALL_LONG)
        band = hero_band(painting, A)
        if band:
            crops["hero"] = cut(scan, band, W, H, out / "hero.webp", round(HERO_WIDTH * max(band[2] * W, band[3] * H) / (band[2] * W)))

        for extra in painting.get("extras", []):
            to_webp(root / "source" / pid / extra["src"], out / extra["out"], extra["long"])

        meta = {"painting": {"w": W, "h": H}, "base": {"w": bw, "h": bh}, "crops": crops}
        (out / "meta.json").write_text(json.dumps(meta, indent=1) + "\n")
        print(pid, f"{W}x{H}", "base", f"{bw}x{bh}", "crops", len(crops))


if __name__ == "__main__":
    main(set(sys.argv[1:]))
