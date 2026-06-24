from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps


def load_font(font_family: str, font_size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [font_family, "DejaVuSans.ttf", "arial.ttf"]
    for candidate in candidates:
        try:
            return ImageFont.truetype(candidate, font_size)
        except OSError:
            continue
    return ImageFont.load_default()


def prepare_profile_image(image_path: Path, width: int, height: int, fit: str = "cover") -> Image.Image:
    image = Image.open(image_path).convert("RGBA")
    if fit == "contain":
        canvas = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        fitted = ImageOps.contain(image, (width, height), Image.Resampling.LANCZOS)
        paste_x = (width - fitted.width) // 2
        paste_y = (height - fitted.height) // 2
        canvas.paste(fitted, (paste_x, paste_y), fitted)
        return canvas
    return ImageOps.fit(image, (width, height), method=Image.Resampling.LANCZOS, centering=(0.5, 0.45))


def apply_shape_mask(image: Image.Image, shape: str, radius: int) -> Image.Image:
    width, height = image.size
    if shape == "square":
        return image

    mask = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(mask)

    if shape == "circle":
        draw.ellipse((0, 0, width, height), fill=255)
    else:
        draw.rounded_rectangle((0, 0, width, height), radius=radius, fill=255)

    image.putalpha(mask)
    return image


def build_missing_photo(width: int, height: int, label: str) -> Image.Image:
    image = Image.new("RGBA", (width, height), "#16324A")
    draw = ImageDraw.Draw(image)
    initials = "".join(part[0] for part in label.split()[:2]).upper() or "NA"
    draw.ellipse((width * 0.18, height * 0.1, width * 0.82, height * 0.74), fill="#2D5E7D")
    font = load_font("DejaVuSans.ttf", max(18, width // 4))
    text_box = draw.textbbox((0, 0), initials, font=font)
    draw.text(
        ((width - (text_box[2] - text_box[0])) / 2, (height - (text_box[3] - text_box[1])) / 2),
        initials,
        fill="white",
        font=font,
    )
    return image
