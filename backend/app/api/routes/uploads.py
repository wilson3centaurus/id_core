from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.core.paths import PROJECT_DIR, TEMPLATE_ASSETS_DIR, UPLOADS_PHOTOS_DIR, UPLOADS_STUDENTS_DIR
from app.models.schemas import DataSourceItem, ProcessedPhotoResponse, StudentRecord, UploadResponse
from app.services.file_store import save_background_asset, save_photo_collection, save_report_photo_cutout, save_sports_photo, save_student_dataset
from app.services.supabase_sync import supabase_sync_service
from app.utils.dataframe import load_student_dataframe


router = APIRouter(prefix="/uploads", tags=["uploads"])


@router.get("/datasets", response_model=list[DataSourceItem])
def list_datasets() -> list[DataSourceItem]:
    return [
        DataSourceItem(id=file_path.name, label=file_path.name, path=str(file_path))
        for file_path in sorted(UPLOADS_STUDENTS_DIR.glob("*"))
        if file_path.is_file()
    ]


@router.get("/photo-collections", response_model=list[DataSourceItem])
def list_photo_collections() -> list[DataSourceItem]:
    return [
        DataSourceItem(id=folder.name, label=folder.name, path=str(folder))
        for folder in sorted(UPLOADS_PHOTOS_DIR.glob("*"))
        if folder.is_dir()
    ]


@router.get("/backgrounds", response_model=list[DataSourceItem])
def list_backgrounds() -> list[DataSourceItem]:
    return [
        DataSourceItem(id=file_path.name, label=file_path.name, path=str(file_path))
        for file_path in sorted(TEMPLATE_ASSETS_DIR.glob("*"))
        if file_path.is_file()
    ]


def resolve_dataset_path(dataset_id: str) -> Path:
    dataset_path = UPLOADS_STUDENTS_DIR / dataset_id
    if dataset_path.exists():
        return dataset_path
    matches = list(UPLOADS_STUDENTS_DIR.glob(f"*{dataset_id}*"))
    if not matches:
        raise FileNotFoundError(f"Dataset '{dataset_id}' not found")
    return matches[0]


def resolve_student_photo(student: dict, collection_id: str) -> Path | None:
    photo_dir = UPLOADS_PHOTOS_DIR / collection_id
    candidates = [
        str(student.get("image_filename", "")).strip(),
        Path(str(student.get("image_filename", "")).strip()).name,
        f"{student.get('id_number', '')}.png",
        f"{student.get('id_number', '')}.jpg",
        f"{student.get('id_number', '')}.jpeg",
    ]

    for candidate in candidates:
        if not candidate:
            continue
        candidate_path = photo_dir / candidate
        if candidate_path.exists():
            return candidate_path
        fuzzy_matches = list(photo_dir.glob(f"{Path(candidate).stem}.*"))
        if fuzzy_matches:
            return fuzzy_matches[0]
    return None


def build_student_records(dataset_id: str, photo_collection_id: str = "demo") -> list[StudentRecord]:
    dataset_path = resolve_dataset_path(dataset_id)
    dataframe = load_student_dataframe(dataset_path)
    records: list[StudentRecord] = []

    for index, row in dataframe.iterrows():
        student = row.to_dict()
        photo_path = resolve_student_photo(student, photo_collection_id)
        records.append(
            StudentRecord(
                row_id=str(index),
                student_name=str(student.get("student_name", "")),
                dob=str(student.get("dob", "")),
                id_number=str(student.get("id_number", "")),
                validity=str(student.get("validity", "")),
                student_class=str(student.get("student_class", "")),
                image_filename=str(student.get("image_filename", "")),
                has_photo=photo_path is not None,
                photo_url=f"/{photo_path.relative_to(PROJECT_DIR).as_posix()}" if photo_path else None,
            )
        )
    return records


@router.get("/datasets/{dataset_id}/students", response_model=list[StudentRecord])
def list_students(dataset_id: str, photo_collection_id: str = "demo") -> list[StudentRecord]:
    try:
        return build_student_records(dataset_id, photo_collection_id)
    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/students", response_model=UploadResponse)
async def upload_students(file: UploadFile = File(...)) -> UploadResponse:
    saved_path = await save_student_dataset(file)
    return UploadResponse(message="Student dataset uploaded", file_name=saved_path.name)


@router.post("/photos", response_model=UploadResponse)
async def upload_photos(
    files: list[UploadFile] = File(...),
    collection_id: str = Form(...),
) -> UploadResponse:
    saved_dir = await save_photo_collection(collection_id, files)
    return UploadResponse(message="Photos uploaded", collection_id=saved_dir.name)


@router.post("/background", response_model=UploadResponse)
async def upload_background(file: UploadFile = File(...)) -> UploadResponse:
    saved_path = await save_background_asset(file)
    relative_path = Path("templates") / "assets" / saved_path.name
    return UploadResponse(message="Background uploaded", file_name=relative_path.as_posix())


@router.post("/report-photo-cutout", response_model=ProcessedPhotoResponse)
async def upload_report_photo_cutout(file: UploadFile = File(...)) -> ProcessedPhotoResponse:
    try:
        saved_path, photo_url = await save_report_photo_cutout(file)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return ProcessedPhotoResponse(message="Photo background removed", photo_url=photo_url, file_name=saved_path.name)


@router.post("/sports-photo", response_model=ProcessedPhotoResponse)
async def upload_sports_photo(file: UploadFile = File(...)) -> ProcessedPhotoResponse:
    saved_path, photo_url = await save_sports_photo(file)
    supabase_sync_service.schedule_sports_photo_upload(saved_path)
    return ProcessedPhotoResponse(message="Sports photo saved", photo_url=photo_url, file_name=saved_path.name)
