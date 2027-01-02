"""The photo-scanned surfaces of HIGH graphics (surfacePhotos.js), made from
ambientCG's materials (ambientcg.com, CC0: free to use, no credit needed).

  1. Download each material below as <name>_1K-JPG.zip into one folder
     (https://ambientcg.com/get?file=Asphalt015_1K-JPG.zip ...)
  2. python tools/bakeSurfaces.py <that folder>        (needs numpy, Pillow)

For each it writes two pictures into surfaces/:
  <kind>.webp         colour, as what the game's own colour is multiplied by
                      (128: as it is), so a wall keeps the colour it was given
  <kind>-relief.webp  three grey pictures, one under the other: which way the
                      surface leans (x, y: OpenGL's way up) and its roughness
"""
import io, os, sys, zipfile
import numpy as np
from PIL import Image

# kind: (material, how much uneven shading to take out, how much of its own hue
# to keep, how rough on average: the scans say where, but are all too shiny)
KINDS = {
    "asphalt": ("Asphalt015", 0.9, 0.5, 0.82, 1.35),
    "paving": ("PavingStones029", 0.55, 0.3, 0.72),
    "brick": ("Bricks101", 0.5, 0.4, 0.85),
    "cobble": ("PavingStones046", 0.5, 0.5, 0.7),
    "stone": ("Bricks103", 0.5, 0.3, 0.66),
    "concrete": ("Concrete012", 0.75, 0.4, 0.8),
    "plaster": ("Plaster001", 0.92, 0.3, 0.9),
}
S = 1024


def blur(a, r):
    """a gaussian that wraps round at the edges (r: pixels)"""
    f = np.exp(-2 * (np.pi * r * np.fft.fftfreq(S)) ** 2)
    return np.real(np.fft.ifft2(np.fft.fft2(a) * f[:, None] * f[None, :]))


def main(src):
    out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "surfaces")
    os.makedirs(out, exist_ok=True)
    for kind, (name, even, hue, rough, *more) in KINDS.items():
        z = zipfile.ZipFile(os.path.join(src, name + ".zip") if os.path.exists(os.path.join(src, name + ".zip")) else os.path.join(src, name + "_1K-JPG.zip"))

        def read(what, mode):
            f = [n for n in z.namelist() if n.endswith(f"_{what}.jpg")]
            if not f:
                return None
            im = Image.open(io.BytesIO(z.read(f[0]))).convert(mode)
            return np.asarray(im.resize((S, S), Image.LANCZOS) if im.size != (S, S) else im, dtype=np.float64) / 255

        c, n, k, ao = read("Color", "RGB"), read("NormalGL", "RGB"), read("Roughness", "L"), read("AmbientOcclusion", "L")
        k = np.clip(k - k.mean() + rough, 0.3, 1)
        if ao is not None:
            c = c * (0.5 + 0.5 * ao)[..., None]
        lum = c @ np.array([0.3, 0.59, 0.11])
        low = blur(lum, S / 9)
        c = c * ((lum.mean() / low) ** even)[..., None]
        c = c / c.mean(axis=(0, 1))  # (each colour by its own average: no tint over all)
        lum = (c @ np.array([0.3, 0.59, 0.11]))[..., None]
        c = lum + (c - lum) * hue
        if more:  # (more contrast: the road is seen from further off than it was photographed)
            c = 1 + (c - 1) * more[0]
        for _ in range(4):  # (what's over 2 x is cut off: make up for it)
            c = np.clip(c / np.clip(c, 0, 2).mean(), 0, 2)
        a, b = f"{out}/{kind}.webp", f"{out}/{kind}-relief.webp"
        Image.fromarray((c * 127.5 + 0.5).astype(np.uint8)).save(a, quality=88, method=4)
        r = np.concatenate([n[..., 0] - n[..., 0].mean() + 0.5, n[..., 1] - n[..., 1].mean() + 0.5, k])
        Image.fromarray((np.clip(r, 0, 1) * 255 + 0.5).astype(np.uint8)).save(b, quality=86, method=4)
        print(f"{kind:9} {name:16} {os.path.getsize(a) >> 10:5} + {os.path.getsize(b) >> 10:5} KB   contrast {c.std():.2f}   roughness {k.mean():.2f} ({np.percentile(k, 2):.2f} to {np.percentile(k, 98):.2f})   lean {np.abs(r[:S * 2] - .5).mean() * 2:.3f}")


main(sys.argv[1])
