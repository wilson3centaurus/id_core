from __future__ import annotations

from io import BytesIO
from pathlib import Path
from functools import lru_cache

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


def optimize_photo_bytes(contents: bytes, target_path: Path, max_side: int = 1600, quality: int = 82) -> dict[str, int | str]:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(BytesIO(contents)) as source:
        image = ImageOps.exif_transpose(source).convert("RGB")
        image.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
        image.save(target_path, format="JPEG", quality=quality, optimize=True, progressive=True)

    size = target_path.stat().st_size
    with Image.open(target_path) as saved:
        width, height = saved.size
    return {"width": width, "height": height, "file_size": size, "mime_type": "image/jpeg"}


def optimize_photo_file(source_path: Path, target_path: Path, max_side: int = 1600, quality: int = 82) -> dict[str, int | str]:
    return optimize_photo_bytes(source_path.read_bytes(), target_path, max_side=max_side, quality=quality)


@lru_cache(maxsize=1)
def _get_rembg_session():
    from rembg import new_session

    return new_session("u2netp")


def remove_background_bytes(contents: bytes, target_path: Path) -> dict[str, int | str]:
    try:
        from rembg import remove
    except ImportError as exc:
        raise RuntimeError("Background removal is not available yet. Install the 'rembg' desktop dependency first.") from exc

    target_path.parent.mkdir(parents=True, exist_ok=True)
    # Pre-scale very large uploads before segmentation to keep the desktop flow responsive.
    with Image.open(BytesIO(contents)) as source:
        prepared = ImageOps.exif_transpose(source).convert("RGB")
        if max(prepared.size) > 1400:
            prepared.thumbnail((1400, 1400), Image.Resampling.LANCZOS)
        prepared_buffer = BytesIO()
        prepared.save(prepared_buffer, format="PNG", optimize=True)

    output = remove(prepared_buffer.getvalue(), session=_get_rembg_session())
    with Image.open(BytesIO(output)) as source:
        image = ImageOps.exif_transpose(source).convert("RGBA")
        alpha = image.getchannel("A")
        bbox = alpha.getbbox()
        if bbox:
            left, top, right, bottom = bbox
            pad_x = max(24, int((right - left) * 0.08))
            pad_y = max(24, int((bottom - top) * 0.08))
            image = image.crop(
                (
                    max(0, left - pad_x),
                    max(0, top - pad_y),
                    min(image.width, right + pad_x),
                    min(image.height, bottom + pad_y),
                )
            )
        image.save(target_path, format="PNG", optimize=True)

    size = target_path.stat().st_size
    with Image.open(target_path) as saved:
        width, height = saved.size
    return {"width": width, "height": height, "file_size": size, "mime_type": "image/png"}
