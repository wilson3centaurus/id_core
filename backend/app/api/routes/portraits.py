from __future__ import annotations

import re
from io import BytesIO
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import Response
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, Field, model_validator

from app.core.paths import DATA_DIR, UPLOADS_DIR
from app.services.image_ops import remove_background_bytes

router = APIRouter(prefix="/portraits", tags=["portraits"])
ASSETS = UPLOADS_DIR / "portraits"
TEMPLATES = DATA_DIR / "portrait_templates"


class Window(BaseModel):
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    width: float = Field(gt=0, le=1)
    height: float = Field(gt=0, le=1)

    @model_validator(mode="after")
    def inside(self):
        if self.x + self.width > 1.000001 or self.y + self.height > 1.000001:
            raise ValueError("Portrait window must stay inside the frame")
        return self


class PortraitTemplate(BaseModel):
    id: str = Field(pattern=r"^[a-f0-9]{32}$")
    name: str = Field(min_length=1, max_length=100)
    frame: str
    background: str | None = None
    mode: Literal["embedded", "transparent"] = "embedded"
    window: Window


def asset_path(name: str):
    if not re.fullmatch(r"[a-f0-9]{32}\.png", name):
        raise HTTPException(400, "Invalid portrait asset")
    path = ASSETS / name
    if not path.is_file():
        raise HTTPException(404, "Portrait image is missing. Upload it again.")
    return path


def read_template(template_id: str):
    if not re.fullmatch(r"[a-f0-9]{32}", template_id):
        raise HTTPException(400, "Invalid template ID")
    path = TEMPLATES / f"{template_id}.json"
    if not path.exists():
        raise HTTPException(404, "Portrait template not found")
    return PortraitTemplate.model_validate_json(path.read_text(encoding="utf-8"))


@router.get("/templates")
def list_templates():
    return [PortraitTemplate.model_validate_json(p.read_text(encoding="utf-8")) for p in sorted(TEMPLATES.glob("*.json"))]


@router.post("/templates")
def save_template(template: PortraitTemplate):
    asset_path(template.frame)
    if template.background:
        asset_path(template.background)
    TEMPLATES.mkdir(parents=True, exist_ok=True)
    target = TEMPLATES / f"{template.id}.json"
    temporary = target.with_suffix(f".{uuid4().hex}.tmp")
    temporary.write_text(template.model_dump_json(), encoding="utf-8")
    temporary.replace(target)
    return template


@router.post("/assets")
def upload_asset(file: UploadFile = File(...), cutout: bool = False):
    contents = file.file.read(25 * 1024 * 1024 + 1)
    if len(contents) > 25 * 1024 * 1024:
        raise HTTPException(413, "Choose an image smaller than 25 MB")
    try:
        with Image.open(BytesIO(contents)) as source:
            if source.width * source.height > 40_000_000:
                raise HTTPException(400, "Image must be under 40 megapixels")
            prepared = ImageOps.exif_transpose(source).convert("RGBA")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise HTTPException(400, "Choose a valid PNG, JPG or WebP image") from exc
    ASSETS.mkdir(parents=True, exist_ok=True)
    name = f"{uuid4().hex}.png"
    path = ASSETS / name
    if cutout:
        try:
            remove_background_bytes(contents, path)
            with Image.open(path) as result:
                if not result.getchannel("A").getbbox():
                    raise RuntimeError("No person was detected")
        except Exception as exc:
            path.unlink(missing_ok=True)
            raise HTTPException(503, "Background removal failed. Check the connection for the first model download, then retry or choose a clearer photo.") from exc
    else:
        prepared.save(path, "PNG")
    with Image.open(path) as result:
        return {"name": name, "width": result.width, "height": result.height}


class ExportRequest(BaseModel):
    template_id: str
    photo: str
    student_name: str = Field(default="student", max_length=100)
    x: float = Field(default=0.5, ge=-2, le=3)
    y: float = Field(default=0.5, ge=-2, le=3)
    zoom: float = Field(default=1, ge=0.1, le=5)
    size: Literal["8x10", "20x25"] = "8x10"
    format: Literal["png", "jpg", "pdf"] = "png"


def compose(template: PortraitTemplate, request: ExportRequest):
    page_size = (2400, 3000) if request.size == "8x10" else (2362, 2953)
    # Upscale small frames too; never crop the full design to match the paper.
    original = Image.open(asset_path(template.frame)).convert("RGBA")
    ratio = min(page_size[0] / original.width, page_size[1] / original.height)
    frame = original.resize((round(original.width * ratio), round(original.height * ratio)), Image.Resampling.LANCZOS)
    design = frame.copy() if template.mode == "embedded" else Image.new("RGBA", frame.size)
    w = template.window
    left, top = round(w.x * frame.width), round(w.y * frame.height)
    width, height = max(1, round(w.width * frame.width)), max(1, round(w.height * frame.height))
    window = design.crop((left, top, left + width, top + height))
    if template.background:
        background = Image.open(asset_path(template.background)).convert("RGBA")
        window = ImageOps.fit(background, (width, height), method=Image.Resampling.LANCZOS)
    photo = Image.open(asset_path(request.photo)).convert("RGBA")
    scale = min(width / photo.width, height / photo.height) * request.zoom
    # Transform directly into the clipped window, bounding memory even at 500% zoom.
    px = request.x * width - photo.width * scale / 2
    py = request.y * height - photo.height * scale / 2
    clipped = photo.transform((width, height), Image.Transform.AFFINE,
                              (1 / scale, 0, -px / scale, 0, 1 / scale, -py / scale),
                              resample=Image.Resampling.BICUBIC)
    window.alpha_composite(clipped)
    design.paste(window, (left, top))
    if template.mode == "transparent":
        design.alpha_composite(frame)
    page = Image.new("RGB", page_size, "white")
    page.paste(design, ((page.width - design.width) // 2, (page.height - design.height) // 2), design)
    return page


@router.post("/export")
def export_portrait(request: ExportRequest):
    template = read_template(request.template_id)
    page = compose(template, request)
    output = BytesIO()
    if request.format == "pdf":
        from reportlab.pdfgen.canvas import Canvas
        from reportlab.lib.utils import ImageReader
        inches = (8, 10) if request.size == "8x10" else (20 / 2.54, 25 / 2.54)
        width, height = (v * 72 for v in inches)
        document = Canvas(output, pagesize=(width, height))
        document.drawImage(ImageReader(page), 0, 0, width, height)
        document.showPage()
        document.save()
    else:
        page.save(output, "JPEG" if request.format == "jpg" else "PNG", dpi=(300, 300), quality=95)
    name = re.sub(r"[^a-zA-Z0-9_-]+", "-", request.student_name).strip("-") or "student"
    mime = {"png": "image/png", "jpg": "image/jpeg", "pdf": "application/pdf"}[request.format]
    return Response(output.getvalue(), media_type=mime, headers={"Content-Disposition": f'attachment; filename="{name}-portrait-{request.size}-300dpi.{request.format}"'})
