"""Builds the summer hole photos (see "Hole photos" in the README).

pip install rasterio pillow numpy
python scripts/hole-photos.py OUTPUT_FOLDER [course_slug ...]

Source: USDA NAIP leaf-on aerial survey, read from Microsoft Planetary Computer. With no slugs it builds every course that has a
summer date in public/stats/photos.json. Finished courses (those with a t.json) are skipped, so it can be rerun after a stop.
Copy the result to the hole-photos branch as photos/<slug>/.
"""
import concurrent.futures as cf, json, math, os, sys, threading, time, urllib.request
from pathlib import Path
import numpy as np, rasterio
from PIL import Image, ImageEnhance
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.warp import reproject, transform_bounds
from rasterio.windows import Window, from_bounds

os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES", GDAL_HTTP_MAX_RETRY="5", GDAL_HTTP_RETRY_DELAY="2",
                  CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", CPL_VSIL_CURL_CHUNK_SIZE="1048576", GDAL_CACHEMAX="256")
STATS = Path(__file__).resolve().parent.parent / "public" / "stats"
API = "https://planetarycomputer.microsoft.com/api"
R = 20037508.342789244
SINCE = "2024-01-01T00:00:00Z/.."
tile_m = lambda z: 2 * R / 2 ** z
merc = lambda la, lo: (math.radians(lo) * 6378137, math.log(math.tan(math.pi / 4 + math.radians(la) / 2)) * 6378137)

def get(url, body=None):
    for k in range(4):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(url, data=json.dumps(body).encode() if body else None, headers={"User-Agent": "golfwithjim", "Content-Type": "application/json"}), timeout=90))
        except Exception:
            if k == 3: raise
            time.sleep(3)

def region(lines, la, z, margin):
    """Tiles at level z that cover every hole plus a margin in meters: [x0, y0, x1, y1), end not included."""
    m, t, pts = margin / math.cos(math.radians(la)), tile_m(z), [p for l in lines for p in l]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return int((min(xs) - m + R) // t), int((R - max(ys) - m) // t), int((max(xs) + m + R) // t) + 1, int((R - min(ys) + m) // t) + 1

def grab(url, l, b, r, t, res):
    """Read one survey sheet inside a Web Mercator box at about `res` meters a pixel, many pieces at a time."""
    with rasterio.open(url) as s:
        L, B, RR, T = transform_bounds("EPSG:3857", s.crs, l, b, r, t, densify_pts=21); w = from_bounds(L - 10, B - 10, RR + 10, T + 10, s.transform)
        c0, r0 = max(0, int(w.col_off)), max(0, int(w.row_off)); c1, r1 = min(s.width, int(w.col_off + w.width) + 1), min(s.height, int(w.row_off + w.height) + 1)
        if c1 <= c0 or r1 <= r0: return None
        f = 1
        while f * 2 * s.res[0] <= res * 1.05 and f < 64: f *= 2
        c0 -= c0 % (512 * f); r0 -= r0 % (512 * f); base, crs = s.transform, s.crs
    step, out, local = 1024 * f, np.zeros((3, math.ceil((r1 - r0) / f), math.ceil((c1 - c0) / f)), "uint8"), threading.local()
    def one(job):
        x, y = job; w, h = min(step, c1 - x), min(step, r1 - y)
        if not hasattr(local, "s"): local.s = rasterio.open(url)
        a = local.s.read([1, 2, 3], window=Window(x, y, w, h), out_shape=(3, math.ceil(h / f), math.ceil(w / f)))
        out[:, (y - r0) // f:(y - r0) // f + a.shape[1], (x - c0) // f:(x - c0) // f + a.shape[2]] = a
    with cf.ThreadPoolExecutor(16) as ex: list(ex.map(one, [(x, y) for y in range(r0, r1, step) for x in range(c0, c1, step)]))
    return out, base * rasterio.Affine.translation(c0, r0) * rasterio.Affine.scale(f), crs

def read(sheets, token, z, box, px):
    a, b, c, d = box; t = tile_m(z); out = np.zeros((3, (d - b) * px, (c - a) * px), "uint8"); dates = {}
    tr = from_origin(-R + a * t, R - b * t, t / px, t / px)
    for x in sheets:
        need = out.max(0) == 0
        if need.mean() < .0005: break
        bb = x["bbox"]; X0, Y0 = merc(bb[1], bb[0]); X1, Y1 = merc(bb[3], bb[2])
        l, bt, r, tp = max(-R + a * t, X0), max(R - d * t, Y0), min(-R + c * t, X1), min(R - b * t, Y1)
        got = grab(f"/vsicurl/{x['assets']['image']['href']}?{token}", l, bt, r, tp, t / px * math.cos(math.radians(bb[1]))) if l < r and bt < tp else None
        if not got: continue
        p = np.zeros_like(out); reproject(got[0], p, src_transform=got[1], src_crs=got[2], dst_transform=tr, dst_crs="EPSG:3857", resampling=Resampling.bilinear, src_nodata=0, num_threads=2)
        m = need & (p.max(0) > 0)
        if m.any(): np.copyto(out, p, where=m); day = x["properties"]["datetime"][:10]; dates[day] = dates.get(day, 0) + float(m.mean())
    return out.transpose(1, 2, 0), dates

def color(a):
    """One color curve per course, so its tiles match: takes off the haze, and the blue cast when there is one."""
    s = a[::12, ::12].reshape(-1, 3).astype(float); s = s[s.max(1) > 0]
    dark = np.percentile(s, 1, axis=0); blue = float(np.clip((dark[2] / max(dark[0], 1) - 1.05) / .45, 0, 1))
    lo = dark * .92; w = .6 + .1 * blue; lo = w * lo + (1 - w) * lo.mean(); hi = np.percentile(s.max(1), 99.3); gain = (1 - .02 * blue, 1 + .04 * blue, 1 - .12 * blue)
    mid = np.median((s.mean(1) - lo.mean()) / (hi - lo.mean())); g = float(np.clip(math.log(.36) / math.log(max(mid, .02)), .65, 1.1))
    table = [(np.clip(np.clip((np.arange(256) - lo[c]) / (hi - lo[c]), 0, 1) ** g * gain[c], 0, 1) * 255).round().astype("uint8") for c in range(3)]
    return table, 1.2 + .15 * blue

def away(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]; q = dx * dx + dy * dy; u = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / q)) if q else 0
    return math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy)

def build(slug, out):
    folder = Path(out) / slug
    if (folder / "t.json").exists(): return slug, "already done"
    holes = json.loads((STATS / "holes" / f"{slug}.json").read_text(encoding="utf8"))["holes"]
    lines = [[merc(*p) for p in h["line"]] for h in holes]; pts = [p for h in holes for p in h["line"]]
    la, lo = (sum(p[k] for p in pts) / len(pts) for k in (0, 1)); k = 1 / math.cos(math.radians(la))
    found = get(f"{API}/stac/v1/search", dict(collections=["naip"], bbox=[lo - .06, la - .05, lo + .06, la + .05], limit=100, datetime=SINCE))["features"]
    year = max(x["properties"]["datetime"][:4] for x in found)
    sheets = sorted((x for x in found if x["properties"]["datetime"][:4] == year), key=lambda x: abs((x["bbox"][0] + x["bbox"][2]) / 2 - lo) + abs((x["bbox"][1] + x["bbox"][3]) / 2 - la))
    token = get(f"{API}/sas/v1/token/naip")["token"]; made = {"d": None, "r": {}, "t": []}
    def save(im, z, x, y, q):
        p = folder / str(z) / f"{x}_{y}.avif"; p.parent.mkdir(parents=True, exist_ok=True); ImageEnhance.Color(im).enhance(vivid).save(p, quality=q, speed=7)
    # Levels 17 and 18 come from one read at the survey's own 30 cm; 18 only near the holes.
    box = region(lines, la, 17, 260); a, dates = read(sheets, token, 17, box, 816); table, vivid = color(a)
    fix = lambda v: np.stack([table[c][v[..., c]] for c in range(3)], -1)
    a = fix(a); made["d"], made["r"][17], t = max(dates, key=dates.get), box, tile_m(18)
    for y in range(box[1], box[3]):
        for x in range(box[0], box[2]):
            i = a[(y - box[1]) * 816:(y - box[1] + 1) * 816, (x - box[0]) * 816:(x - box[0] + 1) * 816]
            save(Image.fromarray(i).resize((512, 512), Image.LANCZOS), 17, x, y, 35)
            for u in (0, 1):
                for v in (0, 1):
                    X, Y = 2 * x + u, 2 * y + v; mid = (-R + (X + .5) * t, R - (Y + .5) * t)
                    if min(away(mid, p, q) for l in lines for p, q in zip(l, l[1:])) <= 90 * k + t * .5:
                        save(Image.fromarray(i[v * 408:v * 408 + 408, u * 408:u * 408 + 408]), 18, X, Y, 40); made["t"].append(f"{X}_{Y}")
    for z, margin in ((16, 700), (15, 1600)):
        box = region(lines, la, z, margin); a = fix(read(sheets, token, z, box, 512)[0]); made["r"][z] = box
        for y in range(box[1], box[3]):
            for x in range(box[0], box[2]): save(Image.fromarray(a[(y - box[1]) * 512:(y - box[1] + 1) * 512, (x - box[0]) * 512:(x - box[0] + 1) * 512]), z, x, y, 45)
    (folder / "t.json").write_text(json.dumps(made, separators=(",", ":")))
    return slug, made["d"]

if __name__ == "__main__":
    out = sys.argv[1]; want = sys.argv[2:] or [s for s, (summer, _) in json.loads((STATS / "photos.json").read_text()).items() if summer]
    with cf.ProcessPoolExecutor(2, max_tasks_per_child=1) as ex:   # two at a time: each can use a few GB of memory
        for job in cf.as_completed([ex.submit(build, s, out) for s in want]): print(*job.result(), flush=True)
