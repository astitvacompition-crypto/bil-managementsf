"""Generate PWA icons for Ledgerly Pro (navy background, orange receipt mark)."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "frontend" / "public"
PUBLIC.mkdir(parents=True, exist_ok=True)

NAVY = (16, 24, 39, 255)
ORANGE = (255, 138, 50, 255)
WHITE = (255, 255, 255, 255)


def make_icon(size: int) -> Image.Image:
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), NAVY)
    d = ImageDraw.Draw(img)

    # Orange rounded badge in the centre
    pad = int(s * 0.2)
    d.rounded_rectangle([pad, pad, s - pad, s - pad], radius=int(s * 0.11), fill=ORANGE)
    # White receipt with rounded corners
    rpad = int(s * 0.28)
    d.rounded_rectangle([rpad, rpad, s - rpad, s - rpad], radius=int(s * 0.05), fill=WHITE)
    # Navy lines on the receipt
    line_x0 = int(s * 0.36)
    line_x1 = int(s * 0.64)
    for i in range(3):
        y = int(s * (0.39 + i * 0.075))
        thickness = max(scale, int(s * 0.028))
        d.rounded_rectangle([line_x0, y, line_x1, y + thickness], radius=thickness // 2, fill=NAVY)
    # Orange total line
    y = int(s * 0.62)
    thickness = max(scale, int(s * 0.034))
    d.rounded_rectangle([line_x0, y, int(s * 0.56), y + thickness], radius=thickness // 2, fill=ORANGE)

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    make_icon(192).save(PUBLIC / "pwa-192x192.png")
    make_icon(512).save(PUBLIC / "pwa-512x512.png")
    make_icon(180).save(PUBLIC / "apple-touch-icon.png")
    make_icon(64).save(PUBLIC / "favicon-64.png")

    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#101827"/>
  <rect x="13" y="13" width="38" height="38" rx="7" fill="#FF8A32"/>
  <rect x="18" y="18" width="28" height="28" rx="4" fill="#FFFFFF"/>
  <rect x="23" y="25" width="18" height="2" rx="1" fill="#101827"/>
  <rect x="23" y="30" width="18" height="2" rx="1" fill="#101827"/>
  <rect x="23" y="35" width="18" height="2" rx="1" fill="#101827"/>
  <rect x="23" y="40" width="12" height="2.4" rx="1.2" fill="#FF8A32"/>
</svg>
"""
    (PUBLIC / "favicon.svg").write_text(svg, encoding="utf-8")
    print("Icons written to", PUBLIC)


if __name__ == "__main__":
    main()
