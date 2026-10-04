from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class TemplateTextField(BaseModel):
    key: str
    label: str
    x: int
    y: int
    width: int
    height: int
    font_size: int = 28
    color: str = "#FFFFFF"
    align: Literal["left", "center", "right"] = "left"
    font_family: str = "DejaVuSans.ttf"
    uppercase: bool = False


class TemplatePhotoSlot(BaseModel):
    x: int
    y: int
    width: int
    height: int
    shape: Literal["rounded", "circle", "square"] = "rounded"
    radius: int = 24
    fit: Literal["cover", "contain"] = "cover"


class TemplateQrSlot(BaseModel):
    enabled: bool = True
    x: int = 940
    y: int = 420
    size: int = 120


class TemplateConfig(BaseModel):
    id: str
    name: str
    school_id: str = "default-school"
    description: str = ""
    canvas_width: int = 1050
    canvas_height: int = 650
    background_image: str
    photo: TemplatePhotoSlot
    qr: TemplateQrSlot = Field(default_factory=TemplateQrSlot)
    fields: list[TemplateTextField]
    output_scale: int = 2


class UploadResponse(BaseModel):
    message: str
    file_name: str | None = None
    collection_id: str | None = None
    template_id: str | None = None


class DataSourceItem(BaseModel):
    id: str
    label: str
    path: str


class StudentRecord(BaseModel):
    row_id: str
    student_name: str
    dob: str
    id_number: str
    validity: str
    student_class: str = ""
    image_filename: str = ""
    has_photo: bool = False
    photo_url: str | None = None


class ClassRecord(BaseModel):
    id: str
    name: str
    validity: str = ""
    color: str = "#04733A"
    student_count: int = 0


class ClassPayload(BaseModel):
    name: str
    validity: str = ""
    color: str = "#04733A"


class AppSettings(BaseModel):
    base_image: str = "templates/assets/rusununguko-reference.png"
    report_base_image: str = "templates/assets/report-book-reference.png"
    not_assigned_validity: str = ""


class AppSettingsPayload(BaseModel):
    base_image: str | None = None
    report_base_image: str | None = None
    not_assigned_validity: str | None = None


class SportsSheetDraft(BaseModel):
    version: int = 2
    players: list[dict[str, Any]] = Field(default_factory=list)
    layout: dict[str, Any] = Field(default_factory=dict)
    settings: dict[str, Any] = Field(default_factory=dict)
    default_club: str = ""
    saved_at: str = ""


class SportsFieldLock(BaseModel):
    workspace_id: str = "sports-default"
    row_id: str
    field: str
    owner_id: str
    owner_name: str = "Operator"
    expires_at: str


class SportsCollaborationState(BaseModel):
    draft: SportsSheetDraft
    locks: list[SportsFieldLock] = Field(default_factory=list)


class SportsLockPayload(BaseModel):
    workspace_id: str = "sports-default"
    row_id: str
    field: str
    owner_id: str
    owner_name: str = "Operator"


class SportsFieldUpdatePayload(SportsLockPayload):
    value: Any = None


class SportsRowsPayload(BaseModel):
    workspace_id: str = "sports-default"
    owner_id: str
    owner_name: str = "Operator"
    count: int = Field(default=1, ge=1, le=50)


class SportsRowDeletePayload(BaseModel):
    workspace_id: str = "sports-default"
    owner_id: str
    row_id: str


class SportsMetaUpdatePayload(BaseModel):
    workspace_id: str = "sports-default"
    owner_id: str
    owner_name: str = "Operator"
    layout: dict[str, Any] | None = None
    settings: dict[str, Any] | None = None
    default_club: str | None = None


class CloudSyncStatus(BaseModel):
    provider: str = "supabase"
    configured: bool = False
    mode: str = "local-only"
    status: str = "Not configured"
    db_schema: str = "id_core"
    bucket: str = "idcore-images"
    last_sync_at: str = ""
    last_attempt_at: str = ""
    pending_students: int = 0
    pending_images: int = 0
    pending_deletions: int = 0
    interval_seconds: int = 180
    device_id: str = ""
    detail: str = ""


class StudentDbRecord(BaseModel):
    id: str
    student_name: str = ""
    dob: str = ""
    id_number: str = ""
    class_id: str | None = None
    class_name: str = "Not assigned"
    validity: str = ""
    comment: str = ""
    photo_ref: str = ""
    photo_asset_id: str | None = None
    photo_url: str | None = None
    created_at: str = ""
    updated_at: str = ""


class ImageAssetRecord(BaseModel):
    id: str
    student_name: str = ""
    class_name: str = ""
    original_filename: str = ""
    stored_filename: str = ""
    version_number: int = 1
    mime_type: str = "image/jpeg"
    file_size: int = 0
    width: int = 0
    height: int = 0
    assigned_student_id: str | None = None
    assigned_student_name: str = ""
    photo_url: str | None = None
    created_at: str = ""
    updated_at: str = ""


class ImageAssignmentPayload(BaseModel):
    student_id: str


class DuplicateCandidate(BaseModel):
    id: str
    student_name: str
    id_number: str = ""
    dob: str = ""
    class_name: str = "Not assigned"
    score: float


class StudentWriteResponse(BaseModel):
    student: StudentDbRecord
    duplicate_candidates: list[DuplicateCandidate] = Field(default_factory=list)


class CsvImportResult(BaseModel):
    created: int = 0
    skipped_duplicates: int = 0
    errors: list[str] = Field(default_factory=list)


class PhotoSyncPayload(BaseModel):
    folder_path: str


class PhotoSyncMiss(BaseModel):
    id: str
    student_name: str
    photo_ref: str
    reason: str


class PhotoSyncResult(BaseModel):
    updated: int = 0
    skipped_existing: int = 0
    skipped_without_ref: int = 0
    not_found: list[PhotoSyncMiss] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)


class LayoutBox(BaseModel):
    x: float
    y: float
    width: float
    height: float
    font_size: float | None = None


class LayoutPhotoBox(LayoutBox):
    zoom: float = 1.1
    offset_x: float = 0
    offset_y: float = 0
    background_color: str = "#F8FAFC"


class ReportPhotoBox(LayoutPhotoBox):
    slant_left_x: float = 14
    slant_left_y: float = 100
    slant_right_x: float = 100
    slant_right_y: float = 86
    curve_points: list[dict[str, float]] = Field(
        default_factory=lambda: [
            {"x": 0, "y": 96},
            {"x": 16, "y": 95},
            {"x": 33, "y": 93},
            {"x": 50, "y": 89},
            {"x": 67, "y": 84},
            {"x": 84, "y": 79},
            {"x": 100, "y": 74},
        ]
    )


class IdLayout(BaseModel):
    photo: LayoutPhotoBox
    name: LayoutBox
    id_number: LayoutBox
    dob: LayoutBox
    validity: LayoutBox


class ReportLayout(BaseModel):
    photo: ReportPhotoBox
    name: LayoutBox


class ProcessedPhotoResponse(BaseModel):
    message: str
    photo_url: str
    file_name: str


class GenerationRequest(BaseModel):
    dataset_id: str
    template_id: str
    school_id: str = "default-school"
    photo_collection_id: str = "default-school"
    output_name: str | None = None
    include_zip: bool = True
    skip_missing_photos: bool = False


class GeneratedFile(BaseModel):
    name: str
    url: str
    student_name: str | None = None
    student_id: str | None = None


class JobStatus(BaseModel):
    id: str
    state: Literal["queued", "running", "completed", "failed"]
    progress: float = 0
    total: int = 0
    completed: int = 0
    message: str = ""
    zip_url: str | None = None
    outputs: list[GeneratedFile] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)


class DashboardStats(BaseModel):
    datasets: int
    photo_collections: int
    templates: int
    generated_cards: int
    total_students: int = 0
    students_with_photos: int = 0
    students_without_photos: int = 0
    recent_jobs: list[JobStatus] = Field(default_factory=list)
