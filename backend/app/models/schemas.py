from __future__ import annotations

from typing import Literal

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


class StudentDbRecord(BaseModel):
    id: str
    student_name: str = ""
    dob: str = ""
    id_number: str = ""
    class_id: str | None = None
    class_name: str = "Not assigned"
    validity: str = ""
    comment: str = ""
    photo_url: str | None = None
    created_at: str = ""
    updated_at: str = ""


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


class IdLayout(BaseModel):
    photo: LayoutPhotoBox
    name: LayoutBox
    id_number: LayoutBox
    dob: LayoutBox
    validity: LayoutBox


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
