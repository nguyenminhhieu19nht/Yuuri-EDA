"""Draw the Yuuri-EDA Studio home-screen icons with Pillow."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter


OUT = Path(__file__).resolve().parent / "icons"
OUT.mkdir(exist_ok=True)

INK = (23, 56, 58)
TEAL = (35, 115, 105)
GOLD = (255, 215, 155)
CREAM = (249, 248, 243)


def make_icon(size: int, maskable: bool = False) -> Image.Image:
    """Make a crisp, safe-area-aware app icon, rendered at 4× resolution."""
    scale = 4
    edge = size * scale
    image = Image.new("RGB", (edge, edge), CREAM)
    draw = ImageDraw.Draw(image)

    # A quiet mineral-green canvas and a single luminous, painterly sky.
    if maskable:
        inset, corner = 0, 0
    else:
        inset, corner = int(edge * .09), int(edge * .215)
    tile_box = (inset, inset, edge - inset, edge - inset)
    tile = Image.new("RGBA", (edge, edge), (0, 0, 0, 0))
    tp = tile.load()
    tile_size = edge - inset * 2
    for y in range(inset, edge - inset):
        t = (y - inset) / max(1, tile_size)
        rgb = tuple(round(a + (b - a) * t) for a, b in zip((39, 105, 102), (18, 46, 55)))
        for x in range(inset, edge - inset):
            tp[x, y] = (*rgb, 255)
    rounded_mask = Image.new("L", (edge, edge))
    ImageDraw.Draw(rounded_mask).rounded_rectangle(tile_box, radius=corner, fill=255)
    image.paste(tile.convert("RGB"), mask=rounded_mask)

    # Diffuse evening light behind the symbol.
    light = Image.new("RGBA", (edge, edge), (0, 0, 0, 0))
    lp = light.load()
    cx, cy = edge * .68, edge * .34
    radius = edge * .30
    x0, x1 = max(inset, int(cx - radius)), min(edge - inset, int(cx + radius))
    y0, y1 = max(inset, int(cy - radius)), min(edge - inset, int(cy + radius))
    for y in range(y0, y1):
        for x in range(x0, x1):
            distance = ((x - cx) ** 2 + (y - cy) ** 2) ** .5 / radius
            if distance < 1:
                alpha = round(81 * (1 - distance) ** 2)
                lp[x, y] = (*GOLD, alpha)
    image = Image.alpha_composite(image.convert("RGBA"), light.filter(ImageFilter.GaussianBlur(scale * 3))).convert("RGB")
    draw = ImageDraw.Draw(image)

    center = edge // 2
    # Thin contour suggests a lens, without relying on detail that vanishes at 192 px.
    ring = int(edge * .292)
    draw.ellipse((center - ring, center - ring, center + ring, center + ring), outline=(255, 255, 255, 52), width=max(2, int(edge * .004)))

    # Hand-drawn, three-stroke Y mark: the branches meet in one continuous stem.
    stroke = int(edge * .083)
    white = (250, 250, 245)
    left = (center - int(edge * .125), center - int(edge * .105))
    joint = (center, center + int(edge * .035))
    right = (center + int(edge * .125), center - int(edge * .105))
    foot = (center, center + int(edge * .19))
    draw.line((left, joint, right), fill=white, width=stroke, joint="curve")
    draw.ellipse((left[0] - stroke // 2, left[1] - stroke // 2, left[0] + stroke // 2, left[1] + stroke // 2), fill=white)
    draw.ellipse((right[0] - stroke // 2, right[1] - stroke // 2, right[0] + stroke // 2, right[1] + stroke // 2), fill=white)
    draw.line((joint, foot), fill=white, width=stroke)
    draw.ellipse((foot[0] - stroke // 2, foot[1] - stroke // 2, foot[0] + stroke // 2, foot[1] + stroke // 2), fill=white)

    # A tiny four-point glint completes the studio / image-making mark.
    sx, sy = center + int(edge * .22), center - int(edge * .22)
    radius = int(edge * .026)
    draw.polygon(((sx, sy - radius), (sx + radius * .29, sy - radius * .29), (sx + radius, sy),
                  (sx + radius * .29, sy + radius * .29), (sx, sy + radius),
                  (sx - radius * .29, sy + radius * .29), (sx - radius, sy),
                  (sx - radius * .29, sy - radius * .29)), fill=GOLD)

    return image.resize((size, size), Image.Resampling.LANCZOS)


make_icon(192).save(OUT / "icon-192.png", optimize=True)
make_icon(512).save(OUT / "icon-512.png", optimize=True)
make_icon(512, maskable=True).save(OUT / "icon-maskable-512.png", optimize=True)
