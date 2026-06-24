from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Iterable
from uuid import uuid4

from fastapi import UploadFile

from app.core.paths import TEMPLATE_ASSETS_DIR, UPLOADS_PHOTOS_DIR, UPLOADS_STUDENTS_DIR


def timestamped_name(original_name: str) -> str:
    stamp = datetime.utcnow().strftime("%Y%m%d%H%M%S")
    safe_name = original_name.replace(" ", "_")
    return f"{stamp}_{uuid4().hex[:8]}_{safe_name}"


async def save_upload_file(upload: UploadFile, target_dir: Path) -> Path:
    target_dir.mkdir(parents=True, exist_ok=True)
    file_path = target_dir / timestamped_name(upload.filename or "upload.bin")
    contents = await upload.read()
    file_path.write_bytes(contents)
    return file_path


async def save_student_dataset(upload: UploadFile) -> Path:
    return await save_upload_file(upload, UPLOADS_STUDENTS_DIR)


async def save_photo_collection(collection_id: str, uploads: Iterable[UploadFile]) -> Path:
    collection_dir = UPLOADS_PHOTOS_DIR / collection_id
    collection_dir.mkdir(parents=True, exist_ok=True)
    for upload in uploads:
        if not upload.filename:
            continue
        contents = await upload.read()
        (collection_dir / upload.filename).write_bytes(contents)
    return collection_dir


async def save_background_asset(upload: UploadFile) -> Path:
    return await save_upload_file(upload, TEMPLATE_ASSETS_DIR)
