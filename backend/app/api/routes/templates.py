from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.models.schemas import TemplateConfig, UploadResponse
from app.services.template_import_service import template_import_service
from app.services.template_service import template_service


router = APIRouter(prefix="/templates", tags=["templates"])


@router.get("", response_model=list[TemplateConfig])
def list_templates() -> list[TemplateConfig]:
    return template_service.list_templates()


@router.get("/{template_id}", response_model=TemplateConfig)
def get_template(template_id: str) -> TemplateConfig:
    try:
        return template_service.load_template(template_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Template not found") from exc


@router.post("", response_model=TemplateConfig)
def save_template(template: TemplateConfig) -> TemplateConfig:
    return template_service.save_template(template)


@router.post("/import", response_model=UploadResponse)
async def import_template(
    file: UploadFile = File(...),
    template_name: str = Form(...),
    template_id: str | None = Form(default=None),
    school_id: str = Form(default="default-school"),
) -> UploadResponse:
    template = await template_import_service.import_template_file(
        upload=file,
        template_name=template_name,
        template_id=template_id,
        school_id=school_id,
    )
    template_service.save_template(template)
    return UploadResponse(
        message="Template imported successfully",
        file_name=template.background_image,
        template_id=template.id,
    )
