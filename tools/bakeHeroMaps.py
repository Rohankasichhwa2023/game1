"""models/player-rough.webp: how rough (green) and metallic (red) each part of the
hero is. His model has colours and bumps only, so it's worked out here from where
things are in his picture (skin, eyes, hoodie, tee, headphones) and their colours.
   python tools/bakeHeroMaps.py        (needs numpy, Pillow)
The left half is for his body's picture, the right half for his trousers and shoes."""
import io, json, struct
import numpy as np
from PIL import Image, ImageFilter

b = open("models/player.glb", "rb").read()
n = struct.unpack_from("<I", b, 12)[0]
j = json.loads(b[20:20 + n])


def picture(i):
    v = j["bufferViews"][j["images"][i]["bufferView"]]
    at = 28 + n + v.get("byteOffset", 0)
    return np.asarray(Image.open(io.BytesIO(b[at:at + v["byteLength"]])).convert("RGB").resize((512, 512), Image.LANCZOS), dtype=float) / 255


V, U = np.mgrid[0:512, 0:512] / 512
both = []
for part, i in (("body", 0), ("legs", 4)):
    c = picture(i)
    lum, sat = c @ [0.3, 0.59, 0.11], c.max(2) - c.min(2)
    metal, rough = np.zeros((512, 512)), np.full((512, 512), 0.88)  # (cloth)
    if part == "body":
        skin = (V > 0.58) & (U > 0.33) & (c[..., 0] - c[..., 2] > 0.1)
        rough[skin] = np.clip(0.56 - 0.18 * (lum[skin] - 0.35), 0.4, 0.62)  # (a little sheen where it catches light)
        lips = skin & (np.abs(U - 0.67) < 0.03) & (np.abs(V - 0.857) < 0.012)
        rough[lips] = 0.36
        phones = ((U > 0.84) & (V < 0.46)) | ((U > 0.69) & (V > 0.43) & (V < 0.535)) | ((U > 0.33) & (U < 0.645) & (V > 0.56) & (V < 0.695))
        rough[phones] = 0.34  # (their plastic)
        silver = phones & (sat < 0.09) & (lum > 0.28) & (lum < 0.93)
        metal[silver], rough[silver] = 0.9, 0.3
        for u in (0.46, 0.541):
            rough[np.hypot(U - u, V - 0.716) < 0.03] = 0.12  # (eyes are wet)
    else:
        shoe = lum > 0.2
        rough[shoe] = 0.5  # (leather)
        rough[shoe & ((U < 0.2) | (U > 0.86)) & (V > 0.43) & (V < 0.82)] = 0.8  # (rubber soles)
        badge = np.hypot(U - 0.865, V - 0.857) < 0.026
        metal[badge], rough[badge] = 0.95, 0.35
    both.append(np.stack([metal, rough, np.zeros_like(rough)], 2))
im = Image.fromarray((np.concatenate(both, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))
im.save("models/player-rough.webp", quality=90)
print(im.size)
