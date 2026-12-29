"""StockPilot app icon: a white plane climbing out of a dusk sky, over the horizon.

    python3 scripts/make_icon.py   # writes the icon, Android adaptive icon layers, splash,
    # notification icon and favicon (needs Pillow)
"""
import math
import pathlib

from PIL import Image, ImageDraw

OUT = pathlib.Path(__file__).resolve().parent.parent / "assets" / "images"
# The same sky as src/components/sky.tsx.
SKY = [(0.0, (12, 27, 51)), (0.5, (29, 63, 115)), (0.74, (112, 88, 131)), (0.84, (240, 143, 99))]
INK, SUN, BEACON, WHITE = (12, 27, 51), (255, 213, 158), (255, 154, 92), (255, 255, 255)
HORIZON = 0.84
SS = 4  # supersampling for smooth edges


def sky(size):
    column = Image.new("RGB", (1, size))
    for y in range(size):
        t = y / (size - 1)
        if t >= HORIZON:
            c = INK
        else:
            i = max(k for k, (o, _) in enumerate(SKY) if o <= t)
            (o0, a), (o1, b) = SKY[i], SKY[min(i + 1, len(SKY) - 1)]
            f = (t - o0) / (o1 - o0) if o1 > o0 else 0
            c = tuple(round(a[k] + (b[k] - a[k]) * f) for k in range(3))
        column.putpixel((0, y), c)
    im = column.resize((size, size)).convert("RGBA")
    # The sun's glow, sitting on the horizon.
    glow = Image.radial_gradient("L").resize((int(size * 0.9), int(size * 0.9)))
    alpha = Image.new("L", (size, size), 0)
    alpha.paste(glow.point(lambda v: int(max(0, 1 - v / 180) ** 1.5 * 190)), (int(size * 0.72 - glow.width / 2), int(size * HORIZON - glow.height / 2)))
    ImageDraw.Draw(alpha).rectangle([0, int(size * HORIZON), size, size], fill=0)
    im.paste(Image.new("RGBA", (size, size), SUN + (255,)), (0, 0), alpha)
    return im


def plane(size, center, span, near=WHITE, far=BEACON):
    """A folded paper plane pointing up and to the right."""
    S = size * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    a = math.radians(-42)

    def at(x, y):
        return ((center[0] * size + (x * math.cos(a) - y * math.sin(a)) * span * size) * SS, (center[1] * size + (x * math.sin(a) + y * math.cos(a)) * span * size) * SS)

    nose, notch = (0.56, 0), (-0.2, 0)
    d.polygon([at(*nose), at(*notch), at(-0.44, 0.37)], fill=far + (255,))
    d.polygon([at(*nose), at(-0.44, -0.37), at(*notch)], fill=near + (255,))
    return im.resize((size, size), Image.LANCZOS)


def rounded(im, radius):
    mask = Image.new("L", (im.width * SS, im.height * SS), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, mask.width - 1, mask.height - 1], radius=radius * SS, fill=255)
    out = im.copy()
    out.putalpha(mask.resize(im.size, Image.LANCZOS))
    return out


# 1024 store/legacy icon: full-bleed square (stores and launchers apply their own mask).
icon = sky(1024)
icon.alpha_composite(plane(1024, (0.5, 0.42), 0.6))
icon.convert("RGB").save(OUT / "icon.png")
# Android adaptive icon: only the middle two thirds are sure to show, so the horizon sits higher there.
inner = Image.new("RGBA", (512, 512), INK + (255,))
inner.paste(sky(512).resize((512, 450)), (0, 0))
inner.convert("RGB").save(OUT / "android-icon-background.png")
plane(512, (0.5, 0.45), 0.42).save(OUT / "android-icon-foreground.png")
# One color: the two wings need a gap to read as a plane.
plane(432, (0.49, 0.48), 0.42, far=WHITE).save(OUT / "android-icon-monochrome.png")
# Notifications: Android uses only the shape.
plane(96, (0.5, 0.51), 0.84, far=WHITE).save(OUT / "notification-icon.png")
plane(288, (0.49, 0.51), 0.8).save(OUT / "splash-icon.png")
fav = rounded(sky(192), 42)
fav.alpha_composite(plane(192, (0.48, 0.48), 0.74))
fav.resize((48, 48), Image.LANCZOS).save(OUT / "favicon.png")
print("ok")
