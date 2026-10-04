from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.models.schemas import (
    AppSettings,
    AppSettingsPayload,
    ClassPayload,
    ClassRecord,
    CloudSyncStatus,
    CsvImportResult,
    DuplicateCandidate,
    IdLayout,
    ImageAssetRecord,
    ImageAssignmentPayload,
    PhotoSyncPayload,
    PhotoSyncResult,
    ReportLayout,
    SportsSheetDraft,
    SportsCollaborationState,
    SportsFieldLock,
    SportsFieldUpdatePayload,
    SportsLockPayload,
    SportsMetaUpdatePayload,
    SportsRowDeletePayload,
    SportsRowsPayload,
    StudentDbRecord,
    StudentWriteResponse,
)
from app.services.local_db import local_db_service
from app.services.sports_collaboration import CollaborationConflict, sports_collaboration_service
from app.services.supabase_sync import supabase_sync_service


router = APIRouter(prefix="/records", tags=["records"])


@router.get("/app-settings", response_model=AppSettings)
def get_app_settings() -> AppSettings:
    return local_db_service.get_app_settings()


@router.put("/app-settings", response_model=AppSettings)
def save_app_settings(payload: AppSettingsPayload) -> AppSettings:
    return local_db_service.save_app_settings(
        base_image=payload.base_image,
        report_base_image=payload.report_base_image,
        not_assigned_validity=payload.not_assigned_validity,
    )


@router.get("/sports-sheet-draft", response_model=SportsSheetDraft)
def get_sports_sheet_draft() -> SportsSheetDraft:
    return SportsSheetDraft.model_validate(local_db_service.get_sports_sheet_draft())


@router.put("/sports-sheet-draft", response_model=SportsSheetDraft)
def save_sports_sheet_draft(payload: SportsSheetDraft) -> SportsSheetDraft:
    saved = local_db_service.save_sports_sheet_draft(payload.model_dump())
    supabase_sync_service.schedule_sports_draft_push()
    return SportsSheetDraft.model_validate(saved)


@router.get("/sports-collaboration", response_model=SportsCollaborationState)
def get_sports_collaboration(workspace_id: str = "sports-default") -> SportsCollaborationState:
    return SportsCollaborationState.model_validate(sports_collaboration_service.state(workspace_id))


@router.post("/sports-collaboration/locks", response_model=SportsFieldLock)
def acquire_sports_lock(payload: SportsLockPayload) -> SportsFieldLock:
    try:
        return SportsFieldLock.model_validate(sports_collaboration_service.acquire(payload.model_dump()))
    except (CollaborationConflict, ValueError) as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post("/sports-collaboration/locks/release")
def release_sports_lock(payload: SportsLockPayload) -> dict[str, str]:
    sports_collaboration_service.release(payload.model_dump())
    return {"status": "ok"}


@router.put("/sports-collaboration/field", response_model=SportsSheetDraft)
def save_sports_field(payload: SportsFieldUpdatePayload) -> SportsSheetDraft:
    try:
        return SportsSheetDraft.model_validate(sports_collaboration_service.save_field(payload.model_dump()))
    except CollaborationConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Sports-sheet row not found") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/sports-collaboration/rows", response_model=SportsSheetDraft)
def add_sports_rows(payload: SportsRowsPayload) -> SportsSheetDraft:
    return SportsSheetDraft.model_validate(sports_collaboration_service.add_rows(payload.model_dump()))


@router.delete("/sports-collaboration/rows", response_model=SportsSheetDraft)
def delete_sports_row(payload: SportsRowDeletePayload) -> SportsSheetDraft:
    try:
        return SportsSheetDraft.model_validate(sports_collaboration_service.delete_row(payload.model_dump()))
    except CollaborationConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.put("/sports-collaboration/meta", response_model=SportsSheetDraft)
def save_sports_meta(payload: SportsMetaUpdatePayload) -> SportsSheetDraft:
    return SportsSheetDraft.model_validate(sports_collaboration_service.save_meta(payload.model_dump()))


@router.get("/cloud-sync-status", response_model=CloudSyncStatus)
def get_cloud_sync_status() -> CloudSyncStatus:
    return local_db_service.get_cloud_sync_status()


@router.post("/cloud-sync/run", response_model=CloudSyncStatus)
def run_cloud_sync_now() -> CloudSyncStatus:
    return supabase_sync_service.run_sync_now()


@router.get("/classes", response_model=list[ClassRecord])
def list_classes() -> list[ClassRecord]:
    return local_db_service.list_classes()


@router.post("/classes", response_model=ClassRecord)
def create_class(payload: ClassPayload) -> ClassRecord:
    return local_db_service.save_class(payload)


@router.put("/classes/{class_id}", response_model=ClassRecord)
def update_class(class_id: str, payload: ClassPayload) -> ClassRecord:
    if class_id == "not_assigned":
        raise HTTPException(status_code=400, detail="The Not assigned class is automatic.")
    return local_db_service.save_class(payload, class_id=class_id)


@router.delete("/classes/{class_id}")
def delete_class(class_id: str) -> dict[str, str]:
    if class_id == "not_assigned":
        raise HTTPException(status_code=400, detail="The Not assigned class cannot be deleted.")
    local_db_service.delete_class(class_id)
    return {"status": "ok"}


@router.get("/students", response_model=list[StudentDbRecord])
def list_students(class_id: str | None = None) -> list[StudentDbRecord]:
    return local_db_service.list_students(class_id)


@router.get("/images", response_model=list[ImageAssetRecord])
def list_image_assets() -> list[ImageAssetRecord]:
    return local_db_service.list_image_assets()


@router.post("/images/{image_id}/assign", response_model=StudentDbRecord)
def assign_image_to_student(image_id: str, payload: ImageAssignmentPayload) -> StudentDbRecord:
    try:
        return local_db_service.assign_image_to_student(image_id, payload)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Image or student not found") from exc


@router.post("/students", response_model=StudentWriteResponse)
async def create_student(
    student_name: str = Form(default=""),
    dob: str = Form(default=""),
    id_number: str = Form(default=""),
    class_id: str | None = Form(default=None),
    validity: str = Form(default=""),
    comment: str = Form(default=""),
    photo_ref: str = Form(default=""),
    photo: UploadFile | None = File(default=None),
) -> StudentWriteResponse:
    student, duplicate_candidates = await local_db_service.save_student(
        student_name=student_name,
        dob=dob,
        id_number=id_number,
        class_id=class_id,
        validity=validity,
        comment=comment,
        photo_ref=photo_ref,
        photo=photo,
    )
    return StudentWriteResponse(student=student, duplicate_candidates=duplicate_candidates)


@router.put("/students/{student_id}", response_model=StudentWriteResponse)
async def update_student(
    student_id: str,
    student_name: str = Form(default=""),
    dob: str = Form(default=""),
    id_number: str = Form(default=""),
    class_id: str | None = Form(default=None),
    validity: str = Form(default=""),
    comment: str = Form(default=""),
    photo_ref: str = Form(default=""),
    photo: UploadFile | None = File(default=None),
) -> StudentWriteResponse:
    try:
        student, duplicate_candidates = await local_db_service.save_student(
            student_id=student_id,
            student_name=student_name,
            dob=dob,
            id_number=id_number,
            class_id=class_id,
            validity=validity,
            comment=comment,
            photo_ref=photo_ref,
            photo=photo,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Student not found") from exc
    return StudentWriteResponse(student=student, duplicate_candidates=duplicate_candidates)


@router.delete("/students/{student_id}")
def delete_student(student_id: str) -> dict[str, str]:
    local_db_service.delete_student(student_id)
    return {"status": "ok"}


@router.get("/duplicates", response_model=list[DuplicateCandidate])
def find_duplicates(student_name: str, id_number: str = "", exclude_id: str | None = None) -> list[DuplicateCandidate]:
    return local_db_service.find_duplicates(student_name, id_number, exclude_id)


@router.post("/students/import-csv", response_model=CsvImportResult)
async def import_students_csv(file: UploadFile = File(...)) -> CsvImportResult:
    return await local_db_service.import_csv(file)


@router.post("/students/sync-photos", response_model=PhotoSyncResult)
def sync_student_photos(payload: PhotoSyncPayload) -> PhotoSyncResult:
    return local_db_service.sync_photos_from_folder(payload.folder_path)


@router.get("/layout", response_model=IdLayout)
def get_layout() -> IdLayout:
    return local_db_service.get_layout()


@router.put("/layout", response_model=IdLayout)
def save_layout(layout: IdLayout) -> IdLayout:
    return local_db_service.save_layout(layout)


@router.get("/report-layout", response_model=ReportLayout)
def get_report_layout() -> ReportLayout:
    return local_db_service.get_report_layout()


@router.put("/report-layout", response_model=ReportLayout)
def save_report_layout(layout: ReportLayout) -> ReportLayout:
    return local_db_service.save_report_layout(layout)
