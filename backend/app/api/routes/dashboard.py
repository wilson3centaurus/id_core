from __future__ import annotations

from fastapi import APIRouter

from app.core.paths import OUTPUTS_PNG_DIR, OUTPUTS_SAMPLE_DIR, UPLOADS_PHOTOS_DIR, UPLOADS_STUDENTS_DIR
from app.models.schemas import DashboardStats
from app.api.routes.uploads import build_student_records
from app.services.generation_service import generation_manager
from app.services.local_db import local_db_service
from app.services.template_service import template_service


router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/stats", response_model=DashboardStats)
def get_dashboard_stats() -> DashboardStats:
    dataset_files = [item for item in sorted(UPLOADS_STUDENTS_DIR.glob("*")) if item.is_file()]
    datasets = len(dataset_files)
    photo_collections = len([item for item in UPLOADS_PHOTOS_DIR.glob("*") if item.is_dir()])
    templates = len(template_service.list_templates())
    generated_cards = sum(len(list(folder.glob("*.png"))) for folder in OUTPUTS_PNG_DIR.glob("*") if folder.is_dir())
    generated_cards += len(list(OUTPUTS_SAMPLE_DIR.glob("*.png")))
    db_students = local_db_service.list_students()
    if db_students:
        total_students = len(db_students)
        students_with_photos = len([student for student in db_students if student.photo_url])
    else:
        student_records = build_student_records(dataset_files[-1].name) if dataset_files else []
        total_students = len(student_records)
        students_with_photos = len([student for student in student_records if student.has_photo])
    return DashboardStats(
        datasets=datasets,
        photo_collections=photo_collections,
        templates=templates,
        generated_cards=generated_cards,
        total_students=total_students,
        students_with_photos=students_with_photos,
        students_without_photos=max(total_students - students_with_photos, 0),
        recent_jobs=generation_manager.list_recent_jobs(),
    )
