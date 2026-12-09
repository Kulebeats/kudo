# Makes the app icons from the source artwork, assets/icon-source.webp. The PNGs are committed.
# Run from anywhere: python3 scripts/make-icons.py (needs Pillow).
import colorsys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

root = Path(__file__).resolve().parent.parent
out = root / 'web' / 'public' / 'icons'
im = Image.open(root / 'assets' / 'icon-source.webp').convert('RGB')

NAVY = (30, 37, 53)
# The artwork is a rounded navy square on white. These are its edges, and its flat face inside the bevel.
SQUARE = (56, 58, 968, 966)
FACE = (118, 118, 906, 906)


def rounded_mask(size, radius, inset):
    k = 4  # drawn large, then scaled down, for smooth corners
    m = Image.new('L', (size * k, size * k), 0)
    ImageDraw.Draw(m).rounded_rectangle((inset * k, inset * k, size * k - 1 - inset * k, size * k - 1 - inset * k), radius=radius * k, fill=255)
    return m.resize((size, size), Image.LANCZOS)


# "any" icons and favicons: the rounded square, with the white around it made transparent.
square = im.crop(SQUARE).resize((1024, 1024), Image.LANCZOS).convert('RGBA')
square.putalpha(rounded_mask(1024, 225, inset=6))
for n in (512, 192):
    square.resize((n, n), Image.LANCZOS).save(out / f'icon-{n}.png', optimize=True)
for n in (64, 32):
    square.resize((n, n), Image.LANCZOS).save(out / f'favicon-{n}.png', optimize=True)

face = im.crop(FACE)


def full_bleed(size, scale):
    """Flat navy to every edge with the star in the middle, for icons the OS crops (maskable, iOS)."""
    base = Image.new('RGB', (size, size), NAVY)
    n = int(size * scale)
    part = face.resize((n, n), Image.LANCZOS)
    # Feather the face's edges into the flat navy so no seam shows.
    m = Image.new('L', (n, n), 0)
    pad = int(n * 0.06)
    ImageDraw.Draw(m).rounded_rectangle((pad, pad, n - pad, n - pad), radius=int(n * 0.2), fill=255)
    m = m.filter(ImageFilter.GaussianBlur(n * 0.04))
    o = (size - n) // 2
    base.paste(part, (o, o), m)
    return base


# Maskable: the star stays inside the middle 80% that every mask shape keeps.
full_bleed(512, 0.78).save(out / 'icon-maskable-512.png', optimize=True)
# iOS rounds the corners itself and shows black behind any transparency.
full_bleed(180, 0.9).save(out / 'apple-touch-icon.png', optimize=True)

# Android status-bar badge: a white silhouette of the star, picked out by colour (teal, gold, highlights).
big = face.resize((384, 384), Image.LANCZOS)
alpha = Image.new('L', big.size)
pa, pb = alpha.load(), big.load()
for y in range(384):
    for x in range(384):
        h, s, v = colorsys.rgb_to_hsv(*(c / 255 for c in pb[x, y]))
        pa[x, y] = 255 if (v > 0.3 and s > 0.3 and not 0.55 < h < 0.75) or v > 0.6 else 0
keep = Image.new('L', big.size, 0)
ImageDraw.Draw(keep).ellipse((8, 8, 376, 376), fill=255)  # drops the bevel's highlight in the corners
alpha = Image.composite(alpha, Image.new('L', big.size, 0), keep)
alpha = alpha.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))  # closes small holes
alpha = alpha.filter(ImageFilter.GaussianBlur(1.2)).point(lambda p: 255 if p > 128 else 0).resize((96, 96), Image.LANCZOS)
badge = Image.new('RGBA', (96, 96), (255, 255, 255, 255))
badge.putalpha(alpha)
badge.save(out / 'badge-96.png', optimize=True)
