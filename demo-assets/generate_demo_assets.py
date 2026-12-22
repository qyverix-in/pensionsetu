"""
Generate clearly watermarked fictional demonstration specimen documents for PensionSetu.

IMPORTANT:
- Original fictional layouts only ("PensionSetu Demo Specimen").
- Does NOT imitate authentic government identity cards, emblems, seals, or ID numbers.
- Uses obvious fictional identifiers like DEMO-ID-0001.
- Clean typography optimizes real browser-based Tesseract.js OCR testing while
  problematic variants (blur, glare, low brightness, cropped/incomplete) test
  real image quality detection heuristics in the Web Worker.
"""

import os
import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

OUT_DIR = Path(__file__).parent
W, H = 1100, 680


def load_font(size: int, bold: bool = False):
    candidates = [
        ("C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf"),
        ("C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf"),
        ("C:/Windows/Fonts/calibrib.ttf" if bold else "C:/Windows/Fonts/calibri.ttf"),
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def add_watermark(img: Image.Image, text: str = "DEMO SPECIMEN - NOT A GOVERNMENT ID") -> Image.Image:
    overlay = Image.new("RGBA", img.size, (255, 255, 255, 0))
    draw = ImageDraw.Draw(overlay)
    font = load_font(26, bold=True)
    for y in range(-100, H + 200, 170):
        for x in range(-200, W + 300, 580):
            draw.text((x, y), text, fill=(8, 127, 120, 18), font=font)
    rotated = overlay.rotate(18, expand=False, fillcolor=(255, 255, 255, 0))
    base = img.convert("RGBA")
    return Image.alpha_composite(base, rotated).convert("RGB")


def draw_portrait_placeholder(draw: ImageDraw.ImageDraw, x: int, y: int, w: int, h: int, tint=(166, 228, 211)):
    draw.rounded_rectangle([x, y, x + w, y + h], radius=14, fill=(238, 246, 244), outline=(8, 59, 60), width=3)
    cx = x + w // 2
    draw.ellipse([cx - 46, y + 36, cx + 46, y + 128], fill=(8, 59, 60))
    draw.pieslice([cx - 78, y + 138, cx + 78, y + 290], start=180, end=360, fill=tint, outline=(8, 59, 60), width=2)
    draw.rounded_rectangle([x + 12, y + h - 40, x + w - 12, y + h - 8], radius=6, fill=(255, 255, 255), outline=(8, 59, 60), width=1)
    draw.text((x + 34, y + h - 33), "SAMPLE PHOTO", fill=(18, 53, 54), font=load_font(15, bold=True))


def make_id_specimen(
    name: str,
    dob_str: str,
    gender: str,
    demo_id: str,
    address_lines: list[str],
    subtitle: str = "Fictional Identity Specimen for Sandbox Verification",
    accent_color=(8, 59, 60),
) -> Image.Image:
    img = Image.new("RGB", (W, H), (255, 252, 244))
    draw = ImageDraw.Draw(img)

    # Outer card border
    draw.rounded_rectangle([24, 24, W - 24, H - 24], radius=24, fill=(255, 255, 255), outline=accent_color, width=5)

    # Header bar
    draw.rounded_rectangle([24, 24, W - 24, 134], radius=22, fill=accent_color)
    draw.rectangle([24, 100, W - 24, 134], fill=accent_color)

    # Original bridge mark (simple abstract arch, NOT an official emblem)
    draw.arc([58, 48, 128, 118], start=180, end=360, fill=(166, 228, 211), width=8)
    draw.line([58, 86, 128, 86], fill=(255, 170, 106), width=5)
    draw.ellipse([87, 50, 99, 62], fill=(255, 170, 106))

    draw.text((150, 44), "PENSIONSETU DEMO SPECIMEN", fill=(255, 255, 255), font=load_font(34, bold=True))
    draw.text((150, 88), subtitle, fill=(166, 228, 211), font=load_font(20))

    # Right corner fictional stamp
    draw.rounded_rectangle([W - 260, 46, W - 48, 108], radius=10, fill=(255, 170, 106))
    draw.text((W - 242, 64), "SAMPLE / DEMO", fill=(8, 59, 60), font=load_font(23, bold=True))

    # Portrait placeholder
    draw_portrait_placeholder(draw, 64, 175, 200, 240)

    # Clear, high-contrast OCR-friendly fields (pure ASCII/clean labels)
    fx = 300
    f_label = load_font(18, bold=True)
    f_val = load_font(30, bold=True)
    f_med = load_font(24, bold=False)

    draw.text((fx, 174), "NAME", fill=(8, 127, 120), font=f_label)
    draw.text((fx, 198), name, fill=(18, 53, 54), font=f_val)

    draw.text((fx, 254), "DATE OF BIRTH", fill=(8, 127, 120), font=f_label)
    draw.text((fx, 278), dob_str, fill=(18, 53, 54), font=f_val)

    draw.text((fx + 350, 254), "GENDER", fill=(8, 127, 120), font=f_label)
    draw.text((fx + 350, 278), gender, fill=(18, 53, 54), font=f_val)

    draw.text((fx, 334), "DEMO ID NUMBER", fill=(8, 127, 120), font=f_label)
    draw.text((fx, 358), demo_id, fill=(8, 59, 60), font=load_font(34, bold=True))

    draw.line([64, 444, W - 64, 444], fill=(210, 228, 224), width=3)

    draw.text((64, 464), "ADDRESS", fill=(8, 127, 120), font=f_label)
    ay = 492
    for line in address_lines:
        draw.text((64, ay), line, fill=(18, 53, 54), font=f_med)
        ay += 34

    # Footer disclaimer bar
    draw.rounded_rectangle([24, H - 78, W - 24, H - 24], radius=16, fill=(242, 248, 246))
    draw.rectangle([24, H - 78, W - 24, H - 55], fill=(242, 248, 246))
    draw.text(
        (56, H - 62),
        "FICTIONAL DEMONSTRATION RECORD  |  NOT ISSUED BY ANY GOVERNMENT AUTHORITY  |  QYVERIX SANDBOX",
        fill=(8, 59, 60),
        font=load_font(17, bold=True),
    )

    return add_watermark(img)


def make_address_proof(name: str, address_lines: list[str], demo_id: str) -> Image.Image:
    img = Image.new("RGB", (W, H), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.rectangle([20, 20, W - 20, H - 20], outline=(8, 127, 120), width=4)
    draw.rectangle([20, 20, W - 20, 118], fill=(240, 249, 246))
    draw.text((54, 44), "DEMO UTILITY STATEMENT - ADDRESS SPECIMEN", fill=(8, 59, 60), font=load_font(30, bold=True))
    draw.text((54, 84), "Fictional Civic Water & Power Demo Board  |  Sandbox Reference Only", fill=(8, 127, 120), font=load_font(18))

    draw.text((54, 158), "SUBSCRIBER NAME", fill=(8, 127, 120), font=load_font(18, bold=True))
    draw.text((54, 184), name, fill=(18, 53, 54), font=load_font(30, bold=True))

    draw.text((640, 158), "ACCOUNT REF", fill=(8, 127, 120), font=load_font(18, bold=True))
    draw.text((640, 184), demo_id, fill=(18, 53, 54), font=load_font(28, bold=True))

    draw.line([54, 246, W - 54, 246], fill=(200, 224, 218), width=2)
    draw.text((54, 270), "SERVICE ADDRESS", fill=(8, 127, 120), font=load_font(18, bold=True))
    ay = 304
    for line in address_lines:
        draw.text((54, ay), line, fill=(18, 53, 54), font=load_font(26))
        ay += 38

    draw.rounded_rectangle([54, 468, W - 54, 560], radius=12, fill=(255, 250, 240), outline=(255, 170, 106), width=2)
    draw.text((80, 488), "STATEMENT DATE: 01/12/2026    STATUS: ACTIVE DEMO RECORD", fill=(18, 53, 54), font=load_font(22, bold=True))
    draw.text((80, 522), "NOTICE: Synthetic fixture created for PensionSetu hackathon verification.", fill=(8, 59, 60), font=load_font(18))

    return add_watermark(img, "DEMO ADDRESS PROOF - SYNTHETIC")


def make_bank_cheque(holder_name: str, bank_name: str, ifsc: str, masked_acct: str) -> Image.Image:
    img = Image.new("RGB", (W, 520), (249, 252, 251))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle([18, 18, W - 18, 502], radius=16, fill=(255, 255, 255), outline=(8, 59, 60), width=4)
    draw.rectangle([18, 18, W - 18, 106], fill=(8, 59, 60))
    draw.text((52, 38), bank_name.upper(), fill=(255, 255, 255), font=load_font(30, bold=True))
    draw.text((52, 76), "DEMO CANCELLED CHEQUE SPECIMEN", fill=(166, 228, 211), font=load_font(18))

    draw.rounded_rectangle([W - 260, 38, W - 44, 86], radius=8, fill=(255, 170, 106))
    draw.text((W - 238, 50), "VOID / SAMPLE", fill=(8, 59, 60), font=load_font(20, bold=True))

    draw.text((52, 138), "ACCOUNT HOLDER", fill=(8, 127, 120), font=load_font(18, bold=True))
    draw.text((52, 166), holder_name, fill=(18, 53, 54), font=load_font(32, bold=True))

    draw.text((52, 238), "IFSC CODE", fill=(8, 127, 120), font=load_font(18, bold=True))
    draw.text((52, 266), ifsc, fill=(8, 59, 60), font=load_font(30, bold=True))

    draw.text((480, 238), "ACCOUNT NUMBER (MASKED)", fill=(8, 127, 120), font=load_font(18, bold=True))
    draw.text((480, 266), masked_acct, fill=(8, 59, 60), font=load_font(30, bold=True))

    # Diagonal CANCELLED watermark
    overlay = Image.new("RGBA", img.size, (255, 255, 255, 0))
    od = ImageDraw.Draw(overlay)
    od.text((220, 200), "DEMO SPECIMEN", fill=(190, 60, 60, 48), font=load_font(86, bold=True))
    rotated = overlay.rotate(12, expand=False, fillcolor=(255, 255, 255, 0))
    img = Image.alpha_composite(img.convert("RGBA"), rotated).convert("RGB")

    draw2 = ImageDraw.Draw(img)
    draw2.line([52, 378, W - 52, 378], fill=(200, 224, 218), width=2)
    draw2.text((52, 412), "MICR: 000000000  DEMO-0001  |  NOT A NEGOTIABLE INSTRUMENT", fill=(100, 120, 120), font=load_font(20))
    return img


def make_photo_specimen() -> Image.Image:
    img = Image.new("RGB", (480, 600), (235, 245, 242))
    draw = ImageDraw.Draw(img)
    draw.rectangle([0, 0, 480, 600], fill=(235, 245, 242))
    draw.ellipse([135, 95, 345, 305], fill=(8, 59, 60))
    draw.pieslice([45, 325, 435, 720], start=180, end=360, fill=(8, 127, 120))
    draw.ellipse([178, 148, 302, 272], fill=(246, 224, 204))
    draw.pieslice([155, 118, 325, 255], start=180, end=360, fill=(28, 40, 44))
    draw.rounded_rectangle([40, 520, 440, 576], radius=10, fill=(255, 255, 255), outline=(8, 59, 60), width=2)
    draw.text((86, 536), "DEMO PORTRAIT SPECIMEN", fill=(8, 59, 60), font=load_font(22, bold=True))
    return img


def make_signature_specimen() -> Image.Image:
    img = Image.new("RGB", (760, 260), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.rectangle([8, 8, 752, 252], outline=(200, 224, 218), width=3)
    draw.line([60, 185, 700, 185], fill=(180, 200, 196), width=2)
    # Stylized looping fictional signature curve
    pts = []
    for i in range(0, 120):
        t = i / 119.0
        x = 90 + t * 470
        y = 148 - 45 * math.sin(t * math.pi * 3.8) * math.exp(-t * 0.7) + 12 * math.cos(t * math.pi * 9)
        pts.append((x, y))
    draw.line(pts, fill=(8, 59, 60), width=6, joint="curve")
    draw.line([(160, 174), (620, 152)], fill=(8, 59, 60), width=4)
    draw.text((62, 202), "SAMPLE SIGNATURE SPECIMEN - NOT VALID", fill=(100, 120, 120), font=load_font(18, bold=True))
    return img


def apply_glare(img: Image.Image) -> Image.Image:
    arr = np.array(img, dtype=np.float32)
    hh, ww, _ = arr.shape
    yy, xx = np.mgrid[0:hh, 0:ww]
    dist = ((xx - ww * 0.56) / (ww * 0.34)) ** 2 + ((yy - hh * 0.42) / (hh * 0.38)) ** 2
    glare = np.clip(1.0 - dist, 0, 1) ** 1.4
    arr += glare[:, :, None] * 255.0 * 1.15
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Lakshmi DOB Mismatch Specimen (15/08/1985 vs user entered 15/08/1986!)
    lakshmi_id = make_id_specimen(
        name="Lakshmi Narayanan",
        dob_str="15/08/1985",
        gender="Female",
        demo_id="DEMO-ID-0001",
        address_lines=[
            "Flat 304, Lotus Residency, Jubilee Hills",
            "Hyderabad, Telangana",
            "PIN: 500033",
        ],
        subtitle="Fictional ID Specimen - Scenario: Birth Year Mismatch",
    )
    lakshmi_id.save(OUT_DIR / "sample-id-lakshmi-mismatch.png", optimize=True)

    # 2. Clean Consistent ID Specimen (Ravi Kumar)
    ravi_id = make_id_specimen(
        name="Ravi Shankar Reddy",
        dob_str="22/04/1990",
        gender="Male",
        demo_id="DEMO-ID-0002",
        address_lines=[
            "18-4-92, Green Park Colony",
            "Visakhapatnam, Andhra Pradesh",
            "PIN: 530003",
        ],
        subtitle="Fictional ID Specimen - Clean High-Contrast Sample",
    )
    ravi_id.save(OUT_DIR / "sample-id-clean.png", optimize=True)

    # 3. Blurry ID Specimen (fails blur Laplacian check!)
    blurry = lakshmi_id.filter(ImageFilter.GaussianBlur(radius=6.5))
    blurry.save(OUT_DIR / "sample-id-blurry.png", optimize=True)

    # 4. Glared ID Specimen (fails glare check!)
    glared = apply_glare(ravi_id)
    glared.save(OUT_DIR / "sample-id-glare.png", optimize=True)

    # 5. Low Brightness / Dark ID Specimen
    dark = ImageEnhance.Brightness(ravi_id).enhance(0.28)
    dark.save(OUT_DIR / "sample-id-dark.png", optimize=True)

    # 6. Incomplete / Cropped ID Specimen (top-left crop cutting off fields!)
    cropped = ravi_id.crop((0, 0, int(W * 0.62), int(H * 0.56)))
    cropped.save(OUT_DIR / "sample-id-incomplete.png", optimize=True)

    # 7. Clean Address Proof
    addr = make_address_proof(
        name="Lakshmi Narayanan",
        address_lines=[
            "Flat 304, Lotus Residency, Road No. 36",
            "Jubilee Hills, Hyderabad, Telangana",
            "PIN: 500033",
        ],
        demo_id="DEMO-ADDR-0101",
    )
    addr.save(OUT_DIR / "sample-address-proof.png", optimize=True)

    # 8. Bank Cheque Proof
    cheque = make_bank_cheque(
        holder_name="Lakshmi Narayanan",
        bank_name="Deccan Citizen Demo Bank",
        ifsc="DEMO0001024",
        masked_acct="XXXX XXXX 4821",
    )
    cheque.save(OUT_DIR / "sample-bank-proof.png", optimize=True)

    # 9. Portrait & Signature
    make_photo_specimen().save(OUT_DIR / "sample-photo.png", optimize=True)
    make_signature_specimen().save(OUT_DIR / "sample-signature.png", optimize=True)

    # 10. Copy into frontend/public/demo-assets for offline-first PWA demo access
    pub_dir = OUT_DIR.parent / "frontend" / "public" / "demo-assets"
    pub_dir.mkdir(parents=True, exist_ok=True)
    for png in OUT_DIR.glob("*.png"):
        (pub_dir / png.name).write_bytes(png.read_bytes())

    print(f"Generated {len(list(OUT_DIR.glob('*.png')))} demo specimen PNGs in {OUT_DIR} and copied to {pub_dir}")


if __name__ == "__main__":
    main()
