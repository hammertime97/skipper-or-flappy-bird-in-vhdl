"""StockPilot app icon: a parcel (your stock) with a sales line going up on it.

    python3 scripts/make_icon.py   # writes the icon, Android adaptive icon layers, splash,
    # notification icon, favicon and the Google Play icon (needs Pillow)
"""
import pathlib

from PIL import Image, ImageDraw

HERE = pathlib.Path(__file__).resolve().parent.parent
OUT = HERE / "assets" / "images"
PLAY = HERE.parent / "docs" / "launch" / "play"
TOP, BOTTOM = (46, 107, 199), (15, 42, 84)  # the background, light to dark
BOX, LID, TAPE, LINE = (255, 255, 255), (199, 215, 240), (255, 145, 56), (22, 66, 134)
WHITE = (255, 255, 255)
SS = 4  # supersampling for smooth edges


def background(size):
    column = Image.new("RGB", (1, size))
    for y in range(size):
        t = y / (size - 1)
        column.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(TOP, BOTTOM)))
    return column.resize((size, size)).convert("RGBA")


def parcel(size, span, one_color=False, center=(0.5, 0.5)):
    """The parcel, `span` of the picture wide. In one color, the tape and the line are holes."""
    S = size * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w = span * S
    # Drawn on a 100 x 92 grid.
    ox, oy, u = center[0] * S - w / 2, center[1] * S - w * 0.46, w / 100

    def at(x, y):
        return (ox + x * u, oy + y * u)

    def stroke(points, width, fill):
        pts = [at(*p) for p in points]
        r = width * u / 2
        d.line(pts, fill=fill, width=round(width * u))
        for x, y in pts:
            d.ellipse([x - r, y - r, x + r, y + r], fill=fill)

    def soft(points, r, fill):
        """A filled shape with rounded corners."""
        d.polygon([at(*p) for p in points], fill=fill)
        stroke([*points, points[0]], r * 2, fill)

    clear = (0, 0, 0, 0)
    box, lid, tape, line = (WHITE + (255,), WHITE + (255,), clear, clear) if one_color else (c + (255,) for c in (BOX, LID, TAPE, LINE))
    gap = 3.4 if one_color else 0
    soft([(16, 4), (84, 4), (95, 24 - gap), (5, 24 - gap)], 3, lid)
    d.polygon([at(40, 0.8), at(60, 0.8), at(62.5, 28), at(37.5, 28)], fill=tape)
    # The lid closes on a straight edge, so only the bottom is round.
    d.rounded_rectangle([*at(2, 27), *at(98, 92)], radius=7 * u, fill=box, corners=(one_color, one_color, True, True))
    if not one_color:
        d.polygon([at(37.5, 26.9), at(62.5, 26.9), at(62.5, 37), at(50, 32.5), at(37.5, 37)], fill=tape)
    stroke([(19, 77), (39, 60), (53, 70), (79, 47)], 9, line)
    stroke([(62, 45), (81, 45), (81, 64)], 9, line)
    return im.resize((size, size), Image.LANCZOS)


def rounded(im, radius):
    mask = Image.new("L", (im.width * SS, im.height * SS), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, mask.width - 1, mask.height - 1], radius=radius * SS, fill=255)
    out = im.copy()
    out.putalpha(mask.resize(im.size, Image.LANCZOS))
    return out


def full(size, span=0.64):
    im = background(size)
    im.alpha_composite(parcel(size, span))
    return im


if __name__ == "__main__":
    PLAY.mkdir(parents=True, exist_ok=True)
    # Full-bleed squares: stores and launchers apply their own mask.
    full(1024).convert("RGB").save(OUT / "icon.png")
    full(512).convert("RGB").save(PLAY / "icon-512.png")
    # Android adaptive icon: only the middle two thirds are sure to show.
    background(512).convert("RGB").save(OUT / "android-icon-background.png")
    parcel(512, 0.43).save(OUT / "android-icon-foreground.png")
    parcel(432, 0.43, one_color=True).save(OUT / "android-icon-monochrome.png")
    # Notifications: Android uses only the shape.
    parcel(96, 0.92, one_color=True).save(OUT / "notification-icon.png")
    parcel(288, 0.8).save(OUT / "splash-icon.png")
    rounded(full(192, 0.7), 42).resize((96, 96), Image.LANCZOS).save(OUT / "favicon.png")
