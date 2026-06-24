from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.core.paths import OUTPUTS_PNG_DIR, OUTPUTS_SAMPLE_DIR, PROJECT_DIR
from app.models.schemas import GeneratedFile, GenerationRequest, JobStatus
from app.services.generation_service import generation_manager


router = APIRouter(prefix="/generation", tags=["generation"])


@router.post("/jobs", response_model=JobStatus)
def create_generation_job(request: GenerationRequest) -> JobStatus:
    return generation_manager.create_job(request)


@router.get("/jobs/{job_id}", response_model=JobStatus)
def get_generation_job(job_id: str) -> JobStatus:
    try:
        return generation_manager.get_job(job_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Job not found") from exc


@router.get("/outputs", response_model=list[GeneratedFile])
def list_generated_outputs() -> list[GeneratedFile]:
    items: list[GeneratedFile] = []
    for folder in sorted(OUTPUTS_PNG_DIR.glob("*")):
        if not folder.is_dir():
            continue
        for file_path in sorted(folder.glob("*.png")):
            items.append(GeneratedFile(name=file_path.name, url=f"/{file_path.relative_to(PROJECT_DIR).as_posix()}"))
    for file_path in sorted(OUTPUTS_SAMPLE_DIR.glob("*.png")):
        items.append(GeneratedFile(name=file_path.name, url=f"/{file_path.relative_to(PROJECT_DIR).as_posix()}"))
    return items[::-1]
