from __future__ import annotations

import re
import shutil
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile
from PIL import Image

from app.core.paths import TEMPLATE_ASSETS_DIR, UPLOADS_TEMPLATES_DIR
from app.models.schemas import TemplateConfig, TemplatePhotoSlot, TemplateQrSlot, TemplateTextField
from app.services.file_store import save_upload_file


SUPPORTED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
SUPPORTED_TEMPLATE_EXTENSIONS = SUPPORTED_IMAGE_EXTENSIONS | {".pdf"}

try:
    import fitz
except ModuleNotFoundError:
    fitz = None


class TemplateImportService:
    async def import_template_file(
        self,
        upload: UploadFile,
        template_name: str,
        template_id: str | None,
        school_id: str,
    ) -> TemplateConfig:
        source_path = await save_upload_file(upload, UPLOADS_TEMPLATES_DIR)
        extension = source_path.suffix.lower()
        if extension not in SUPPORTED_TEMPLATE_EXTENSIONS:
            raise HTTPException(status_code=400, detail="Unsupported template file type. Use PDF, PNG, JPG, JPEG, or WEBP.")

        asset_stem = self._slugify(template_id or template_name or source_path.stem)
        if extension == ".pdf":
            asset_path, width, height = self._render_pdf_background(source_path, asset_stem)
        else:
            asset_path, width, height = self._convert_image_background(source_path, asset_stem)

        return self._build_template(asset_path, width, height, template_name, template_id, school_id)

    def _render_pdf_background(self, pdf_path: Path, asset_stem: str) -> tuple[Path, int, int]:
        if fitz is None:
            raise HTTPException(status_code=500, detail="PDF template import requires PyMuPDF. Install backend requirements to enable it.")

        document = fitz.open(pdf_path)
        if document.page_count == 0:
            raise HTTPException(status_code=400, detail="Uploaded PDF has no pages.")

        page = document.load_page(0)
        pixmap = page.get_pixmap(dpi=220, alpha=False)
        asset_path = self._unique_asset_path(asset_stem)
        pixmap.save(asset_path)
        return asset_path, pixmap.width, pixmap.height

    def _convert_image_background(self, image_path: Path, asset_stem: str) -> tuple[Path, int, int]:
        asset_path = self._unique_asset_path(asset_stem)
        image = Image.open(image_path).convert("RGBA")
        width, height = image.size
        image.save(asset_path, format="PNG")
        return asset_path, width, height

    def _build_template(
        self,
        asset_path: Path,
        width: int,
        height: int,
        template_name: str,
        template_id: str | None,
        school_id: str,
    ) -> TemplateConfig:
        normalized_id = self._slugify(template_id or template_name)
        relative_background = Path("templates") / "assets" / asset_path.name

        photo_width = max(int(width * 0.22), 160)
        photo_height = max(int(height * 0.34), 210)
        field_x = int(width * 0.42)
        field_width = int(width * 0.42)

        return TemplateConfig(
            id=normalized_id,
            name=template_name,
            school_id=school_id,
            description="Imported from PDF/image template source.",
            canvas_width=width,
            canvas_height=height,
            background_image=relative_background.as_posix(),
            photo=TemplatePhotoSlot(
                x=int(width * 0.1),
                y=int(height * 0.27),
                width=photo_width,
                height=photo_height,
                shape="rounded",
                radius=max(int(photo_width * 0.12), 20),
                fit="cover",
            ),
            qr=TemplateQrSlot(enabled=False, x=0, y=0, size=0),
            fields=[
                TemplateTextField(key="student_name", label="Student Name", x=field_x, y=int(height * 0.3), width=field_width, height=44, font_size=max(int(height * 0.04), 18), color="#111111", font_family="DejaVuSans-Bold.ttf"),
                TemplateTextField(key="id_number", label="ID Number", x=field_x, y=int(height * 0.42), width=field_width, height=40, font_size=max(int(height * 0.035), 16), color="#111111", font_family="DejaVuSans.ttf"),
                TemplateTextField(key="dob", label="Date of Birth", x=field_x, y=int(height * 0.53), width=field_width, height=40, font_size=max(int(height * 0.035), 16), color="#111111", font_family="DejaVuSans.ttf"),
                TemplateTextField(key="validity", label="Validity", x=field_x, y=int(height * 0.66), width=field_width, height=40, font_size=max(int(height * 0.032), 15), color="#04733A", font_family="DejaVuSans.ttf"),
            ],
            output_scale=1 if width > 2200 else 2,
        )

    def _unique_asset_path(self, asset_stem: str) -> Path:
        TEMPLATE_ASSETS_DIR.mkdir(parents=True, exist_ok=True)
        return TEMPLATE_ASSETS_DIR / f"{asset_stem}_{uuid4().hex[:8]}.png"

    def _slugify(self, value: str) -> str:
        normalized = re.sub(r"[^a-zA-Z0-9]+", "_", value.strip().lower()).strip("_")
        return normalized or f"template_{uuid4().hex[:8]}"


template_import_service = TemplateImportService()
