"""Generate crisp, anti-aliased PWA app icons matching public/favicon.svg (TWT emblem).

Outputs into public/icons/:
- icon-192.png (192x192, standard Android/Chrome icon)
- icon-512.png (512x512, splash/high-res icon)
- icon-512-maskable.png (512x512, full-bleed background with safe-zone padding for Android masks)
- apple-touch-icon.png (180x180, iOS Home Screen icon)
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

PROJECT_ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = PROJECT_ROOT / "public" / "icons"

FONT_CANDIDATES = [
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    r"C:\Windows\Fonts\calibrib.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]


def load_bold_font(size_px: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in FONT_CANDIDATES:
        if Path(path).exists():
            return ImageFont.truetype(path, size_px)
    return ImageFont.load_default()


def make_diagonal_gradient(size: int) -> Image.Image:
    """Create smooth teal (#0F766E) -> slate-blue (#1E5F7A) -> rainy-indigo (#35507D) gradient."""
    c0 = (15, 118, 110)
    c1 = (30, 95, 122)
    c2 = (53, 80, 125)

    base_sz = 256
    grad = Image.new("RGBA", (base_sz, base_sz))
    px = grad.load()
    denom = float((base_sz - 1) * 2)

    for y in range(base_sz):
        for x in range(base_sz):
            t = (x + y) / denom
            if t <= 0.52:
                k = t / 0.52
                r = int(c0[0] + (c1[0] - c0[0]) * k)
                g = int(c0[1] + (c1[1] - c0[1]) * k)
                b = int(c0[2] + (c1[2] - c0[2]) * k)
            else:
                k = (t - 0.52) / 0.48
                r = int(c1[0] + (c2[0] - c1[0]) * k)
                g = int(c1[1] + (c2[1] - c1[1]) * k)
                b = int(c1[2] + (c2[2] - c1[2]) * k)
            px[x, y] = (r, g, b, 255)

    return grad.resize((size, size), Image.Resampling.BICUBIC)


def make_vertical_alpha_fade(
    size: int, y_start: float, y_end: float, top_alpha: int, bottom_alpha: int
) -> Image.Image:
    """Create a vertical alpha gradient mask for smooth mountain fade-outs."""
    col = Image.new("L", (1, size))
    px = col.load()
    span = max(1.0, y_end - y_start)
    for y in range(size):
        if y <= y_start:
            a = top_alpha
        elif y >= y_end:
            a = bottom_alpha
        else:
            k = (y - y_start) / span
            a = int(round(top_alpha + (bottom_alpha - top_alpha) * k))
        px[0, y] = a
    return col.resize((size, size), Image.Resampling.NEAREST)


def draw_sun_gradient(size: int, cx: float, cy: float, radius: float) -> Image.Image:
    """Render a smooth diagonal golden-amber gradient sun disc."""
    sun_box = max(8, int(round(radius * 2.4)))
    patch = Image.new("RGBA", (sun_box, sun_box), (0, 0, 0, 0))
    px = patch.load()
    c_top = (253, 230, 138)
    c_bot = (245, 158, 11)
    denom = float(max(1, (sun_box - 1) * 2))
    for y in range(sun_box):
        for x in range(sun_box):
            t = (x + y) / denom
            r = int(c_top[0] + (c_bot[0] - c_top[0]) * t)
            g = int(c_top[1] + (c_bot[1] - c_top[1]) * t)
            b = int(c_top[2] + (c_bot[2] - c_top[2]) * t)
            px[x, y] = (r, g, b, 255)

    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    left = int(round(cx - sun_box / 2.0))
    top = int(round(cy - sun_box / 2.0))
    layer.paste(patch, (left, top))

    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=255)
    layer.putalpha(mask)
    return layer


def draw_artwork(canvas: Image.Image, scale: float, offset_x: float, offset_y: float) -> None:
    """Composite sun, smooth fading mountain peaks, translucent TWT monogram, cloud, raindrops & wave."""
    w, h = canvas.size

    def pt(vx: float, vy: float) -> tuple[float, float]:
        return (offset_x + vx * scale, offset_y + vy * scale)

    # 1. Warm Sun Glow
    glow_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow_layer)
    sx, sy = pt(90, 34)
    gr = 23 * scale
    gdraw.ellipse((sx - gr, sy - gr, sx + gr, sy + gr), fill=(253, 230, 138, 132))
    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=11 * scale))
    canvas.alpha_composite(glow_layer)

    # 2. Silky Golden Sun Disc
    sun_layer = draw_sun_gradient(w, sx, sy, 14.0 * scale)
    canvas.alpha_composite(sun_layer)

    # 3. Layered Taiwan Mountain Silhouette with Smooth Vertical Fade
    for poly_pts, y0_v, y1_v, top_a, bot_a in (
        (
            [pt(2, 118), pt(50, 57), pt(74, 84), pt(92, 64), pt(126, 118)],
            56,
            114,
            48,
            0,
        ),
        (
            [pt(2, 122), pt(44, 67), pt(68, 92), pt(89, 70), pt(126, 122)],
            66,
            116,
            72,
            4,
        ),
    ):
        shape_mask = Image.new("L", (w, h), 0)
        ImageDraw.Draw(shape_mask).polygon(poly_pts, fill=255)
        fade_mask = make_vertical_alpha_fade(
            w, offset_y + y0_v * scale, offset_y + y1_v * scale, top_a, bot_a
        )
        combined_alpha = ImageChops.multiply(shape_mask, fade_mask)
        mtn = Image.new("RGBA", (w, h), (255, 255, 255, 255))
        mtn.putalpha(combined_alpha)
        canvas.alpha_composite(mtn)

    # 4. Understated Translucent "TWT" Monogram Centered Above Cloud
    text_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    tdraw = ImageDraw.Draw(text_layer)
    font = load_bold_font(int(round(21 * scale)))
    letters = "TWT"
    tracking = 3.6 * scale
    widths = [tdraw.textbbox((0, 0), ch, font=font)[2] for ch in letters]
    total_w = sum(widths) + tracking * (len(letters) - 1)
    cx, cy = pt(64, 57.5)
    sample_bbox = tdraw.textbbox((0, 0), "TWT", font=font)
    text_h = sample_bbox[3] - sample_bbox[1]
    cur_x = cx - total_w / 2.0
    cur_y = cy - text_h / 2.0 - sample_bbox[1]
    for ch, ch_w in zip(letters, widths):
        tdraw.text((cur_x, cur_y), ch, font=font, fill=(255, 255, 255, 102))
        cur_x += ch_w + tracking
    canvas.alpha_composite(text_layer)

    # 5. Soft Cloud + 3 Delicate Raindrops (Lower Left)
    cloud_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    cdraw = ImageDraw.Draw(cloud_layer)
    cloud_fill = (242, 250, 255, 242)
    for cx_v, cy_v, r_v in (
        (34.2, 88.2, 9.2),
        (45.2, 80.6, 11.8),
        (56.2, 88.2, 9.0),
    ):
        px_c, py_c = pt(cx_v, cy_v)
        pr = r_v * scale
        cdraw.ellipse((px_c - pr, py_c - pr, px_c + pr, py_c + pr), fill=cloud_fill)
    x1, y1 = pt(34.2, 86.5)
    x2, y2 = pt(56.2, 97.3)
    cdraw.rectangle((x1, y1, x2, y2), fill=cloud_fill)

    drop_w = max(2, int(round(3.0 * scale)))
    for dx0, dy0, dx1, dy1, col in (
        (34.5, 103.0, 31.2, 110.0, (186, 230, 253, 255)),
        (45.0, 103.0, 41.7, 110.0, (147, 197, 253, 255)),
        (55.5, 103.0, 52.2, 110.0, (186, 230, 253, 255)),
    ):
        p0 = pt(dx0, dy0)
        p1 = pt(dx1, dy1)
        cdraw.line([p0, p1], fill=col, width=drop_w)
        cap_r = drop_w / 2.0
        cdraw.ellipse((p0[0] - cap_r, p0[1] - cap_r, p0[0] + cap_r, p0[1] + cap_r), fill=col)
        cdraw.ellipse((p1[0] - cap_r, p1[1] - cap_r, p1[0] + cap_r, p1[1] + cap_r), fill=col)

    # Subtle ocean horizon wave (lower right)
    wave_pts = []
    for step in range(25):
        t = step / 24.0
        vx = 74.0 + 38.0 * t
        vy = 103.0 - 2.6 * math.sin(t * 2.0 * math.pi)
        wave_pts.append(pt(vx, vy))
    wave_w = max(2, int(round(2.6 * scale)))
    cdraw.line(wave_pts, fill=(255, 255, 255, 92), width=wave_w, joint="curve")
    canvas.alpha_composite(cloud_layer)


def render_icon(
    out_size: int, *, maskable: bool = False, square_full_bleed: bool = False
) -> Image.Image:
    """Render high-resolution supersampled icon and downsample cleanly with Lanczos."""
    hi = out_size * 4
    grad = make_diagonal_gradient(hi)

    if maskable or square_full_bleed:
        canvas = grad
        if maskable:
            scale = (hi * 0.72) / 128.0
            offset = hi * 0.14
        else:
            scale = hi / 128.0
            offset = 0.0
        draw_artwork(canvas, scale=scale, offset_x=offset, offset_y=offset)
        return canvas.resize((out_size, out_size), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    margin = int(round(hi * (4.0 / 128.0)))
    radius = int(round(hi * (28.0 / 128.0)))

    mask = Image.new("L", (hi, hi), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (margin, margin, hi - margin, hi - margin), radius=radius, fill=255
    )

    inner = grad.copy()
    draw_artwork(inner, scale=hi / 128.0, offset_x=0.0, offset_y=0.0)

    border_layer = Image.new("RGBA", (hi, hi), (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(border_layer)
    bdraw.rounded_rectangle(
        (margin + 2, margin + 2, hi - margin - 2, hi - margin - 2),
        radius=max(1, radius - 2),
        outline=(255, 255, 255, 48),
        width=max(2, int(round(hi * (2.0 / 128.0)))),
    )
    inner.alpha_composite(border_layer)
    canvas.paste(inner, (0, 0), mask)
    return canvas.resize((out_size, out_size), Image.Resampling.LANCZOS)


def main() -> int:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)

    outputs = [
        ("icon-512.png", render_icon(512, maskable=False)),
        ("icon-192.png", render_icon(192, maskable=False)),
        ("icon-512-maskable.png", render_icon(512, maskable=True)),
        ("apple-touch-icon.png", render_icon(180, square_full_bleed=True)),
    ]

    for filename, img in outputs:
        target = ICONS_DIR / filename
        img.save(target, format="PNG", optimize=True)
        print(f"Generated {target} ({img.width}x{img.height})")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
