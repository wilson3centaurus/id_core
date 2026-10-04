from __future__ import annotations

import json
import os
import re
import shutil
import sqlite3
from datetime import datetime
from difflib import SequenceMatcher
from pathlib import Path
from uuid import uuid4

from fastapi import UploadFile

from app.core.config import settings
from app.core.paths import LOCAL_DB_PATH, PROJECT_DIR, UPLOADS_PHOTOS_DIR, UPLOADS_PHOTOS_LIBRARY_DIR
from app.models.schemas import (
    AppSettings,
    CloudSyncStatus,
    ClassPayload,
    ClassRecord,
    CsvImportResult,
    DuplicateCandidate,
    ImageAssetRecord,
    ImageAssignmentPayload,
    IdLayout,
    PhotoSyncMiss,
    PhotoSyncResult,
    ReportLayout,
    StudentDbRecord,
)
from app.services.image_ops import optimize_photo_bytes, optimize_photo_file
from app.utils.dataframe import load_student_dataframe


DEFAULT_LAYOUT = {
    "photo": {"x": 110, "y": 194, "width": 240, "height": 240, "zoom": 1.1, "offset_x": 0, "offset_y": 0, "background_color": "#F8FAFC"},
    "name": {"x": 544, "y": 196, "width": 390, "height": 40, "font_size": 25},
    "id_number": {"x": 544, "y": 280, "width": 360, "height": 40, "font_size": 25},
    "dob": {"x": 544, "y": 362, "width": 260, "height": 40, "font_size": 25},
    "validity": {"x": 516, "y": 468, "width": 250, "height": 36, "font_size": 22},
}

DEFAULT_REPORT_LAYOUT = {
    "photo": {
        "x": 208,
        "y": 120,
        "width": 1260,
        "height": 1860,
        "zoom": 1.02,
        "offset_x": 0,
        "offset_y": 0,
        "background_color": "#00000000",
        "slant_left_x": 0,
        "slant_left_y": 96,
        "slant_right_x": 100,
        "slant_right_y": 78,
        "curve_points": [
            {"x": 0, "y": 96},
            {"x": 16, "y": 95},
            {"x": 33, "y": 93},
            {"x": 50, "y": 89},
            {"x": 67, "y": 84},
            {"x": 84, "y": 79},
            {"x": 100, "y": 74},
        ],
    },
    "name": {"x": 2140, "y": 1570, "width": 520, "height": 94, "font_size": 64},
}

DEFAULT_BASE_IMAGE = "templates/assets/rusununguko-reference.png"
DEFAULT_REPORT_BASE_IMAGE = "templates/assets/report-book-reference.png"
DEFAULT_SUPABASE_SCHEMA = "id_core"
DEFAULT_SUPABASE_IMAGES_BUCKET = "idcore-images"


def normalize_name(value: str) -> str:
    return re.sub(r"[^a-z]+", "", value.lower())


def slugify_label(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or "student"


def now_iso() -> str:
    return datetime.utcnow().isoformat(timespec="seconds") + "Z"


def copy_photo_to_library(source: Path) -> Path:
    target_dir = UPLOADS_PHOTOS_DIR / "imported"
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / f"{uuid4().hex[:8]}_{source.name}"
    if source.resolve() != target.resolve():
        shutil.copy2(source, target)
    return target


class LocalDbService:
    def __init__(self) -> None:
        LOCAL_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(LOCAL_DB_PATH)
        connection.row_factory = sqlite3.Row
        return connection

    def _init_db(self) -> None:
        with self.connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS classes (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL UNIQUE,
                    validity TEXT DEFAULT '',
                    color TEXT DEFAULT '#04733A',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS students (
                    id TEXT PRIMARY KEY,
                    student_name TEXT DEFAULT '',
                    normalized_name TEXT DEFAULT '',
                    dob TEXT DEFAULT '',
                    id_number TEXT DEFAULT '',
                    class_id TEXT,
                    validity TEXT DEFAULT '',
                    comment TEXT DEFAULT '',
                    photo_ref TEXT DEFAULT '',
                    photo_asset_id TEXT,
                    photo_path TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE SET NULL
                );

                CREATE TABLE IF NOT EXISTS image_assets (
                    id TEXT PRIMARY KEY,
                    student_name TEXT DEFAULT '',
                    class_name TEXT DEFAULT '',
                    original_filename TEXT DEFAULT '',
                    stored_filename TEXT DEFAULT '',
                    version_number INTEGER DEFAULT 1,
                    mime_type TEXT DEFAULT 'image/jpeg',
                    file_size INTEGER DEFAULT 0,
                    width INTEGER DEFAULT 0,
                    height INTEGER DEFAULT 0,
                    assigned_student_id TEXT,
                    photo_path TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sync_tombstones (
                    entity_type TEXT NOT NULL,
                    record_id TEXT NOT NULL,
                    deleted_at TEXT NOT NULL,
                    device_id TEXT NOT NULL DEFAULT '',
                    synced_at TEXT NOT NULL DEFAULT '',
                    PRIMARY KEY (entity_type, record_id)
                );
                """
            )
            self._ensure_column(connection, "students", "photo_ref", "TEXT DEFAULT ''")
            self._ensure_column(connection, "students", "photo_asset_id", "TEXT")
            self._ensure_column(connection, "image_assets", "updated_at", "TEXT")
            self._ensure_column(connection, "classes", "updated_at", "TEXT")
            connection.execute("UPDATE image_assets SET updated_at = created_at WHERE updated_at IS NULL OR updated_at = ''")
            connection.execute("UPDATE classes SET updated_at = created_at WHERE updated_at IS NULL OR updated_at = ''")
            existing = connection.execute("SELECT value FROM settings WHERE key = 'id_layout'").fetchone()
            if not existing:
                connection.execute("INSERT INTO settings (key, value) VALUES (?, ?)", ("id_layout", json.dumps(DEFAULT_LAYOUT)))
            existing_report = connection.execute("SELECT value FROM settings WHERE key = 'report_layout'").fetchone()
            if not existing_report:
                connection.execute("INSERT INTO settings (key, value) VALUES (?, ?)", ("report_layout", json.dumps(DEFAULT_REPORT_LAYOUT)))
            self._ensure_setting(connection, "base_image", DEFAULT_BASE_IMAGE)
            self._ensure_setting(connection, "report_base_image", DEFAULT_REPORT_BASE_IMAGE)
            self._ensure_setting(connection, "not_assigned_validity", "")
            self._ensure_setting(connection, "last_cloud_sync_at", "")
            self._ensure_setting(connection, "last_cloud_sync_attempt_at", "")
            self._ensure_setting(connection, "last_cloud_full_sync_at", "")
            self._ensure_setting(connection, "last_cloud_sync_status", "")
            self._ensure_setting(connection, "last_cloud_sync_detail", "")
            self._ensure_setting(connection, "cloud_sync_device_id", uuid4().hex)
            self._ensure_setting(connection, "app_settings_updated_at", "")
        self._backfill_existing_image_assets()

    def _ensure_column(self, connection: sqlite3.Connection, table: str, column: str, definition: str) -> None:
        columns = {row["name"] for row in connection.execute(f"PRAGMA table_info({table})").fetchall()}
        if column not in columns:
            connection.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")

    def _ensure_setting(self, connection: sqlite3.Connection, key: str, value: str) -> None:
        existing = connection.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
        if existing is None:
            connection.execute("INSERT INTO settings (key, value) VALUES (?, ?)", (key, value))

    def get_setting(self, key: str, default: str = "") -> str:
        with self.connect() as connection:
            row = connection.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
        return str(row["value"]) if row and row["value"] is not None else default

    def set_setting(self, key: str, value: str) -> None:
        with self.connect() as connection:
            connection.execute(
                "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, value),
            )

    def get_sports_sheet_draft(self) -> dict:
        raw = self.get_setting("sports_sheet_draft", "")
        if not raw:
            return {"version": 2, "players": [], "layout": {}, "settings": {}, "default_club": "", "saved_at": ""}
        try:
            value = json.loads(raw)
            return value if isinstance(value, dict) else {}
        except (TypeError, json.JSONDecodeError):
            return {"version": 2, "players": [], "layout": {}, "settings": {}, "default_club": "", "saved_at": ""}

    def save_sports_sheet_draft(self, payload: dict) -> dict:
        payload["saved_at"] = now_iso()
        self.set_setting("sports_sheet_draft", json.dumps(payload))
        return payload

    def get_app_settings(self) -> AppSettings:
        return AppSettings(
            base_image=self.get_setting("base_image", DEFAULT_BASE_IMAGE),
            report_base_image=self.get_setting("report_base_image", DEFAULT_REPORT_BASE_IMAGE),
            not_assigned_validity=self.get_setting("not_assigned_validity", ""),
        )

    def save_app_settings(self, base_image: str | None = None, report_base_image: str | None = None, not_assigned_validity: str | None = None) -> AppSettings:
        changed = False
        if base_image is not None:
            self.set_setting("base_image", base_image.strip() or DEFAULT_BASE_IMAGE)
            changed = True
        if report_base_image is not None:
            self.set_setting("report_base_image", report_base_image.strip() or DEFAULT_REPORT_BASE_IMAGE)
            changed = True
        if not_assigned_validity is not None:
            self.set_setting("not_assigned_validity", not_assigned_validity.strip())
            changed = True
        if changed:
            self.set_setting("app_settings_updated_at", now_iso())
        return self.get_app_settings()

    def get_cloud_sync_status(self) -> CloudSyncStatus:
        configured = bool(settings.supabase_url and settings.supabase_service_role_key)
        last_sync_at = self.get_setting("last_cloud_sync_at", "")
        last_attempt_at = self.get_setting("last_cloud_sync_attempt_at", "")
        sync_status = self.get_setting("last_cloud_sync_status", "")
        sync_detail = self.get_setting("last_cloud_sync_detail", "")
        with self.connect() as connection:
            if last_sync_at:
                pending_students = connection.execute("SELECT COUNT(*) FROM students WHERE updated_at > ?", (last_sync_at,)).fetchone()[0]
                pending_images = connection.execute("SELECT COUNT(*) FROM image_assets WHERE updated_at > ?", (last_sync_at,)).fetchone()[0]
            else:
                pending_students = connection.execute("SELECT COUNT(*) FROM students").fetchone()[0]
                pending_images = connection.execute("SELECT COUNT(*) FROM image_assets").fetchone()[0]
            pending_deletions = connection.execute("SELECT COUNT(*) FROM sync_tombstones WHERE synced_at = '' OR synced_at < deleted_at").fetchone()[0]
        return CloudSyncStatus(
            configured=configured,
            mode="background-sync active" if configured else "local-only",
            status=sync_status or ("Ready to sync with Supabase" if configured else "Supabase credentials not configured"),
            db_schema=settings.supabase_schema or DEFAULT_SUPABASE_SCHEMA,
            bucket=settings.supabase_images_bucket or DEFAULT_SUPABASE_IMAGES_BUCKET,
            last_sync_at=last_sync_at,
            last_attempt_at=last_attempt_at,
            pending_students=int(pending_students),
            pending_images=int(pending_images),
            pending_deletions=int(pending_deletions),
            interval_seconds=max(30, int(os.getenv("IDCORE_SYNC_INTERVAL_SECONDS", "180") or "180")),
            device_id=self.get_setting("cloud_sync_device_id", ""),
            detail=sync_detail or "Local records remain the operational source. When credentials are present, cloud sync runs in the background and can also be triggered manually.",
        )

    def record_tombstone(self, entity_type: str, record_id: str, deleted_at: str | None = None) -> None:
        timestamp = deleted_at or now_iso()
        device_id = self.get_setting("cloud_sync_device_id", "")
        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO sync_tombstones (entity_type, record_id, deleted_at, device_id, synced_at)
                VALUES (?, ?, ?, ?, '')
                ON CONFLICT(entity_type, record_id) DO UPDATE SET
                    deleted_at = excluded.deleted_at,
                    device_id = excluded.device_id,
                    synced_at = ''
                """,
                (entity_type, record_id, timestamp, device_id),
            )

    def clear_tombstone(self, entity_type: str, record_id: str) -> None:
        with self.connect() as connection:
            connection.execute("DELETE FROM sync_tombstones WHERE entity_type = ? AND record_id = ?", (entity_type, record_id))

    def list_image_assets(self) -> list[ImageAssetRecord]:
        with self.connect() as connection:
            rows = connection.execute(
                """
                SELECT image_assets.*, students.student_name AS assigned_student_name
                FROM image_assets
                LEFT JOIN students ON students.id = image_assets.assigned_student_id
                ORDER BY image_assets.created_at DESC, image_assets.student_name COLLATE NOCASE
                """
            ).fetchall()
        return [self._image_asset_from_row(row) for row in rows]

    def assign_image_to_student(self, image_id: str, payload: ImageAssignmentPayload) -> StudentDbRecord:
        with self.connect() as connection:
            asset = connection.execute("SELECT * FROM image_assets WHERE id = ?", (image_id,)).fetchone()
            if asset is None:
                raise KeyError(image_id)
            student = connection.execute(
                """
                SELECT students.*, COALESCE(classes.name, 'Not assigned') AS class_name
                FROM students
                LEFT JOIN classes ON students.class_id = classes.id
                WHERE students.id = ?
                """,
                (payload.student_id,),
            ).fetchone()
            if student is None:
                raise KeyError(payload.student_id)
            connection.execute(
                "UPDATE students SET photo_path = ?, photo_asset_id = ?, updated_at = ? WHERE id = ?",
                (asset["photo_path"], image_id, now_iso(), payload.student_id),
            )
            connection.execute(
                "UPDATE image_assets SET assigned_student_id = ?, updated_at = ? WHERE id = ?",
                (payload.student_id, now_iso(), image_id),
            )
        return self.get_student(payload.student_id)

    def list_classes(self) -> list[ClassRecord]:
        not_assigned_validity = self.get_setting("not_assigned_validity", "")
        with self.connect() as connection:
            rows = connection.execute(
                """
                SELECT classes.*, COUNT(students.id) AS student_count
                FROM classes
                LEFT JOIN students ON students.class_id = classes.id
                GROUP BY classes.id
                ORDER BY classes.name COLLATE NOCASE
                """
            ).fetchall()
            not_assigned = connection.execute("SELECT COUNT(*) AS count FROM students WHERE class_id IS NULL OR class_id = ''").fetchone()
        records = [self._class_from_row(row) for row in rows]
        records.insert(
            0,
            ClassRecord(
                id="not_assigned",
                name="Not assigned",
                validity=not_assigned_validity,
                color="#6B7280",
                student_count=int(not_assigned["count"] if not_assigned else 0),
            ),
        )
        return records

    def save_class(self, payload: ClassPayload, class_id: str | None = None) -> ClassRecord:
        record_id = class_id or uuid4().hex
        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO classes (id, name, validity, color, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET name = excluded.name, validity = excluded.validity, color = excluded.color, updated_at = excluded.updated_at
                """,
                (record_id, payload.name.strip(), payload.validity.strip(), payload.color or "#04733A", now_iso(), now_iso()),
            )
            connection.execute("DELETE FROM sync_tombstones WHERE entity_type = 'classes' AND record_id = ?", (record_id,))
        return next(item for item in self.list_classes() if item.id == record_id)

    def delete_class(self, class_id: str) -> None:
        timestamp = now_iso()
        with self.connect() as connection:
            connection.execute("UPDATE students SET class_id = NULL, updated_at = ? WHERE class_id = ?", (timestamp, class_id))
            connection.execute("DELETE FROM classes WHERE id = ?", (class_id,))
        self.record_tombstone("classes", class_id, timestamp)

    def list_students(self, class_id: str | None = None) -> list[StudentDbRecord]:
        query = """
            SELECT students.*, COALESCE(classes.name, 'Not assigned') AS class_name
            FROM students
            LEFT JOIN classes ON students.class_id = classes.id
        """
        params: list[str] = []
        if class_id == "not_assigned":
            query += " WHERE students.class_id IS NULL OR students.class_id = ''"
        elif class_id:
            query += " WHERE students.class_id = ?"
            params.append(class_id)
        query += " ORDER BY class_name COLLATE NOCASE, student_name COLLATE NOCASE"
        with self.connect() as connection:
            rows = connection.execute(query, params).fetchall()
        return [self._student_from_row(row) for row in rows]

    def get_student(self, student_id: str) -> StudentDbRecord:
        with self.connect() as connection:
            row = connection.execute(
                """
                SELECT students.*, COALESCE(classes.name, 'Not assigned') AS class_name
                FROM students
                LEFT JOIN classes ON students.class_id = classes.id
                WHERE students.id = ?
                """,
                (student_id,),
            ).fetchone()
        if row is None:
            raise KeyError(student_id)
        return self._student_from_row(row)

    def delete_student(self, student_id: str) -> None:
        timestamp = now_iso()
        with self.connect() as connection:
            connection.execute("UPDATE image_assets SET assigned_student_id = NULL, updated_at = ? WHERE assigned_student_id = ?", (timestamp, student_id))
            connection.execute("DELETE FROM students WHERE id = ?", (student_id,))
        self.record_tombstone("students", student_id, timestamp)

    async def save_student(
        self,
        *,
        student_name: str = "",
        dob: str = "",
        id_number: str = "",
        class_id: str | None = None,
        validity: str = "",
        comment: str = "",
        photo_ref: str = "",
        photo: UploadFile | None = None,
        student_id: str | None = None,
    ) -> tuple[StudentDbRecord, list[DuplicateCandidate]]:
        record_id = student_id or uuid4().hex
        current = None
        if student_id:
            try:
                current = self.get_student(student_id)
            except KeyError:
                current = None
        timestamp = now_iso()
        normalized = normalize_name(student_name)
        class_value = None if class_id in {"", "not_assigned", None} else class_id
        class_name = self._class_name_by_id(class_value)
        saved_photo_path = await self._save_student_photo(
            photo,
            student_id=record_id,
            student_name=student_name,
            class_name=class_name,
        ) if photo else None
        effective_photo_path = saved_photo_path or (self._path_from_url(current.photo_url) if current and current.photo_url else None)
        effective_photo_asset_id = self._find_image_asset_id_by_path(effective_photo_path) if effective_photo_path else current.photo_asset_id if current else None

        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO students (id, student_name, normalized_name, dob, id_number, class_id, validity, comment, photo_ref, photo_asset_id, photo_path, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    student_name = excluded.student_name,
                    normalized_name = excluded.normalized_name,
                    dob = excluded.dob,
                    id_number = excluded.id_number,
                    class_id = excluded.class_id,
                    validity = excluded.validity,
                    comment = excluded.comment,
                    photo_ref = excluded.photo_ref,
                    photo_asset_id = COALESCE(excluded.photo_asset_id, students.photo_asset_id),
                    photo_path = COALESCE(excluded.photo_path, students.photo_path),
                    updated_at = excluded.updated_at
                """,
                (
                    record_id,
                    student_name.strip(),
                    normalized,
                    dob.strip(),
                    id_number.strip(),
                    class_value,
                    validity.strip(),
                    comment.strip(),
                    photo_ref.strip(),
                    effective_photo_asset_id,
                    str(effective_photo_path) if effective_photo_path else None,
                    timestamp,
                    timestamp,
                ),
            )
            if effective_photo_asset_id:
                connection.execute("UPDATE image_assets SET assigned_student_id = ? WHERE id = ?", (record_id, effective_photo_asset_id))
            connection.execute("DELETE FROM sync_tombstones WHERE entity_type = 'students' AND record_id = ?", (record_id,))
        student = self.get_student(record_id)
        return student, self.find_duplicates(student.student_name, student.id_number, exclude_id=record_id)

    def find_duplicates(self, student_name: str, id_number: str = "", exclude_id: str | None = None) -> list[DuplicateCandidate]:
        target_name = normalize_name(student_name)
        candidates: list[DuplicateCandidate] = []
        with self.connect() as connection:
            rows = connection.execute(
                """
                SELECT students.*, COALESCE(classes.name, 'Not assigned') AS class_name
                FROM students
                LEFT JOIN classes ON students.class_id = classes.id
                WHERE students.id != ?
                """,
                (exclude_id or "",),
            ).fetchall()
        for row in rows:
            score = 0.0
            if id_number and row["id_number"] and id_number.strip().lower() == str(row["id_number"]).strip().lower():
                score = 1.0
            elif target_name and row["normalized_name"]:
                score = SequenceMatcher(None, target_name, str(row["normalized_name"])).ratio()
            if score >= 0.84:
                candidates.append(
                    DuplicateCandidate(
                        id=row["id"],
                        student_name=row["student_name"] or "",
                        id_number=row["id_number"] or "",
                        dob=row["dob"] or "",
                        class_name=row["class_name"] or "Not assigned",
                        score=round(score, 3),
                    )
                )
        return sorted(candidates, key=lambda item: item.score, reverse=True)[:5]

    async def import_csv(self, upload: UploadFile) -> CsvImportResult:
        from app.services.file_store import save_student_dataset

        saved_path = await save_student_dataset(upload)
        dataframe = load_student_dataframe(saved_path, require_class=False, require_identity=False)
        result = CsvImportResult()
        for index, row in dataframe.iterrows():
            try:
                class_id = self._class_id_by_name(str(row.get("student_class", "")).strip())
                name = str(row.get("student_name", "")).strip()
                id_number = str(row.get("id_number", "")).strip()
                if self.find_duplicates(name, id_number):
                    result.skipped_duplicates += 1
                    continue
                timestamp = now_iso()
                class_name = self._class_name_by_id(class_id)
                photo_path = self._resolve_import_photo(str(row.get("image_filename", "")).strip())
                photo_asset_id = None
                record_id = uuid4().hex
                if photo_path:
                    photo_path, photo_asset_id = self._register_image_asset(
                        source_path=photo_path,
                        student_name=name,
                        class_name=class_name,
                        assigned_student_id=record_id,
                        original_filename=Path(str(row.get("image_filename", "")).strip() or photo_path.name).name,
                    )
                with self.connect() as connection:
                    connection.execute(
                        """
                        INSERT INTO students (id, student_name, normalized_name, dob, id_number, class_id, validity, comment, photo_ref, photo_asset_id, photo_path, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            record_id,
                            name,
                            normalize_name(name),
                            str(row.get("dob", "")).strip(),
                            id_number,
                            class_id,
                            str(row.get("validity", "")).strip(),
                            str(row.get("comment", "")).strip(),
                            str(row.get("photo_ref", "")).strip(),
                            photo_asset_id,
                            str(photo_path) if photo_path else None,
                            timestamp,
                            timestamp,
                        ),
                    )
                result.created += 1
            except Exception as exc:
                result.errors.append(f"Row {index + 2}: {exc}")
        return result

    def sync_photos_from_folder(self, folder_path: str) -> PhotoSyncResult:
        folder = Path(folder_path).expanduser()
        result = PhotoSyncResult()
        if not folder.exists() or not folder.is_dir():
            result.errors.append(f"Folder not found: {folder_path}")
            return result

        image_files = self._scan_image_files(folder)
        timestamp = now_iso()
        with self.connect() as connection:
            rows = connection.execute(
                """
                SELECT students.*, COALESCE(classes.name, 'Not assigned') AS class_name
                FROM students
                LEFT JOIN classes ON students.class_id = classes.id
                ORDER BY student_name COLLATE NOCASE
                """
            ).fetchall()

            for row in rows:
                student = self._student_from_row(row)
                if student.photo_url:
                    result.skipped_existing += 1
                    continue
                if not student.photo_ref.strip():
                    result.skipped_without_ref += 1
                    continue
                match = self._find_photo_match(student.photo_ref, image_files)
                if not match:
                    result.not_found.append(
                        PhotoSyncMiss(id=student.id, student_name=student.student_name, photo_ref=student.photo_ref, reason="No matching image file found")
                    )
                    continue
                try:
                    class_name = self._class_name_by_id(student.class_id)
                    copied, image_asset_id = self._register_image_asset(
                        source_path=match,
                        student_name=student.student_name,
                        class_name=class_name,
                        assigned_student_id=student.id,
                        original_filename=match.name,
                    )
                    connection.execute(
                        "UPDATE students SET photo_path = ?, photo_asset_id = ?, updated_at = ? WHERE id = ?",
                        (str(copied), image_asset_id, timestamp, student.id),
                    )
                    result.updated += 1
                except Exception as exc:
                    result.errors.append(f"{student.student_name or student.id}: {exc}")
        return result

    def get_layout(self) -> IdLayout:
        with self.connect() as connection:
            row = connection.execute("SELECT value FROM settings WHERE key = 'id_layout'").fetchone()
        return IdLayout.model_validate(json.loads(row["value"] if row else json.dumps(DEFAULT_LAYOUT)))

    def save_layout(self, layout: IdLayout) -> IdLayout:
        with self.connect() as connection:
            connection.execute(
                "INSERT INTO settings (key, value) VALUES ('id_layout', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (layout.model_dump_json(),),
            )
            connection.execute(
                "INSERT INTO settings (key, value) VALUES ('app_settings_updated_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (now_iso(),),
            )
        return layout

    def get_report_layout(self) -> ReportLayout:
        with self.connect() as connection:
            row = connection.execute("SELECT value FROM settings WHERE key = 'report_layout'").fetchone()
        return ReportLayout.model_validate(json.loads(row["value"] if row else json.dumps(DEFAULT_REPORT_LAYOUT)))

    def save_report_layout(self, layout: ReportLayout) -> ReportLayout:
        with self.connect() as connection:
            connection.execute(
                "INSERT INTO settings (key, value) VALUES ('report_layout', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (layout.model_dump_json(),),
            )
            connection.execute(
                "INSERT INTO settings (key, value) VALUES ('app_settings_updated_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (now_iso(),),
            )
        return layout

    def _class_id_by_name(self, class_name: str) -> str | None:
        if not class_name:
            return None
        with self.connect() as connection:
            row = connection.execute("SELECT id FROM classes WHERE lower(name) = lower(?)", (class_name,)).fetchone()
            if row:
                return row["id"]
            record_id = uuid4().hex
            connection.execute(
                "INSERT INTO classes (id, name, validity, color, created_at, updated_at) VALUES (?, ?, '', '#04733A', ?, ?)",
                (record_id, class_name, now_iso(), now_iso()),
            )
        return record_id

    def _class_name_by_id(self, class_id: str | None) -> str:
        if not class_id or class_id == "not_assigned":
            return "Not assigned"
        with self.connect() as connection:
            row = connection.execute("SELECT name FROM classes WHERE id = ?", (class_id,)).fetchone()
        return str(row["name"]) if row and row["name"] else "Not assigned"

    async def _save_student_photo(self, upload: UploadFile | None, student_id: str, student_name: str, class_name: str) -> Path | None:
        if not upload or not upload.filename:
            return None
        contents = await upload.read()
        target_path, _ = self._register_image_asset_from_bytes(
            contents=contents,
            student_name=student_name,
            class_name=class_name,
            assigned_student_id=student_id,
            original_filename=upload.filename,
        )
        return target_path

    def _next_image_version(self, student_name: str, class_name: str) -> int:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT COALESCE(MAX(version_number), 0) AS version_number FROM image_assets WHERE lower(student_name) = lower(?) AND lower(class_name) = lower(?)",
                (student_name.strip(), class_name.strip()),
            ).fetchone()
        return int(row["version_number"] if row else 0) + 1

    def _build_image_asset_path(self, student_name: str, class_name: str, version_number: int) -> Path:
        base_name = f"{slugify_label(student_name)}-{slugify_label(class_name)}"
        suffix = f"-{version_number}" if version_number > 1 else ""
        return UPLOADS_PHOTOS_LIBRARY_DIR / f"{base_name}{suffix}.jpg"

    def _register_image_asset_from_bytes(
        self,
        *,
        contents: bytes,
        student_name: str,
        class_name: str,
        assigned_student_id: str | None,
        original_filename: str,
    ) -> tuple[Path, str]:
        version_number = self._next_image_version(student_name, class_name)
        target_path = self._build_image_asset_path(student_name, class_name, version_number)
        details = optimize_photo_bytes(contents, target_path)
        image_id = uuid4().hex
        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO image_assets (id, student_name, class_name, original_filename, stored_filename, version_number, mime_type, file_size, width, height, assigned_student_id, photo_path, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    image_id,
                    student_name.strip(),
                    class_name.strip(),
                    original_filename.strip(),
                    target_path.name,
                    version_number,
                    str(details["mime_type"]),
                    int(details["file_size"]),
                    int(details["width"]),
                    int(details["height"]),
                    assigned_student_id,
                    str(target_path),
                    now_iso(),
                    now_iso(),
                ),
            )
        return target_path, image_id

    def _register_image_asset(
        self,
        *,
        source_path: Path,
        student_name: str,
        class_name: str,
        assigned_student_id: str | None,
        original_filename: str,
    ) -> tuple[Path, str]:
        version_number = self._next_image_version(student_name, class_name)
        target_path = self._build_image_asset_path(student_name, class_name, version_number)
        details = optimize_photo_file(source_path, target_path)
        image_id = uuid4().hex
        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO image_assets (id, student_name, class_name, original_filename, stored_filename, version_number, mime_type, file_size, width, height, assigned_student_id, photo_path, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    image_id,
                    student_name.strip(),
                    class_name.strip(),
                    original_filename.strip(),
                    target_path.name,
                    version_number,
                    str(details["mime_type"]),
                    int(details["file_size"]),
                    int(details["width"]),
                    int(details["height"]),
                    assigned_student_id,
                    str(target_path),
                    now_iso(),
                    now_iso(),
                ),
            )
        return target_path, image_id

    def _find_image_asset_id_by_path(self, photo_path: Path | None) -> str | None:
        if photo_path is None:
            return None
        with self.connect() as connection:
            row = connection.execute("SELECT id FROM image_assets WHERE photo_path = ?", (str(photo_path),)).fetchone()
        return str(row["id"]) if row and row["id"] else None

    def _backfill_existing_image_assets(self) -> None:
        with self.connect() as connection:
            rows = connection.execute(
                """
                SELECT students.id, students.student_name, students.class_id, students.photo_path, students.photo_asset_id, COALESCE(classes.name, 'Not assigned') AS class_name
                FROM students
                LEFT JOIN classes ON students.class_id = classes.id
                WHERE students.photo_path IS NOT NULL AND students.photo_path != '' AND (students.photo_asset_id IS NULL OR students.photo_asset_id = '')
                """
            ).fetchall()

        for row in rows:
            source_path = Path(row["photo_path"])
            if not source_path.exists():
                continue
            existing_asset_id = self._find_image_asset_id_by_path(source_path)
            if existing_asset_id:
                with self.connect() as connection:
                    connection.execute("UPDATE students SET photo_asset_id = ? WHERE id = ?", (existing_asset_id, row["id"]))
                continue
            try:
                archived_path, image_asset_id = self._register_image_asset(
                    source_path=source_path,
                    student_name=row["student_name"] or "student",
                    class_name=row["class_name"] or "Not assigned",
                    assigned_student_id=row["id"],
                    original_filename=source_path.name,
                )
                with self.connect() as connection:
                    connection.execute(
                        "UPDATE students SET photo_path = ?, photo_asset_id = ?, updated_at = ? WHERE id = ?",
                        (str(archived_path), image_asset_id, now_iso(), row["id"]),
                    )
            except Exception:
                continue

    def _resolve_import_photo(self, value: str) -> Path | None:
        if not value:
            return None
        candidate = Path(value)
        if candidate.exists():
            try:
                candidate.relative_to(UPLOADS_PHOTOS_DIR)
                return candidate
            except ValueError:
                return copy_photo_to_library(candidate)
        for root in (UPLOADS_PHOTOS_DIR, PROJECT_DIR):
            matches = list(root.glob(f"**/{candidate.name}"))
            if matches:
                source = matches[0]
                try:
                    source.relative_to(UPLOADS_PHOTOS_DIR)
                    return source
                except ValueError:
                    return copy_photo_to_library(source)
        return None

    def _scan_image_files(self, folder: Path) -> list[Path]:
        extensions = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
        return sorted(path for path in folder.rglob("*") if path.is_file() and path.suffix.lower() in extensions)

    def _find_photo_match(self, photo_ref: str, image_files: list[Path]) -> Path | None:
        ref = photo_ref.strip().lower()
        if not ref:
            return None
        ref_path = Path(ref)
        ref_stem = ref_path.stem if ref_path.suffix else ref
        ref_digits = re.sub(r"\D+", "", ref_stem)

        for image_file in image_files:
            if image_file.name.lower() == ref:
                return image_file

        for image_file in image_files:
            if image_file.stem.lower() == ref_stem:
                return image_file

        if ref_digits:
            for image_file in image_files:
                stem_digits = re.sub(r"\D+", "", image_file.stem)
                if stem_digits == ref_digits:
                    return image_file
            for image_file in image_files:
                if image_file.stem.lower().endswith(ref_digits):
                    return image_file
        return None

    def _path_from_url(self, value: str) -> Path | None:
        if not value:
            return None
        if value.startswith("/"):
            return PROJECT_DIR / value.lstrip("/")
        return Path(value)

    def _photo_url(self, photo_path: str | None) -> str | None:
        if not photo_path:
            return None
        path = Path(photo_path)
        try:
            return f"/{path.relative_to(PROJECT_DIR).as_posix()}"
        except ValueError:
            return str(path)

    def _class_from_row(self, row: sqlite3.Row) -> ClassRecord:
        return ClassRecord(
            id=row["id"],
            name=row["name"],
            validity=row["validity"] or "",
            color=row["color"] or "#04733A",
            student_count=int(row["student_count"] if "student_count" in row.keys() else 0),
        )

    def _student_from_row(self, row: sqlite3.Row) -> StudentDbRecord:
        return StudentDbRecord(
            id=row["id"],
            student_name=row["student_name"] or "",
            dob=row["dob"] or "",
            id_number=row["id_number"] or "",
            class_id=row["class_id"],
            class_name=row["class_name"] or "Not assigned",
            validity=row["validity"] or "",
            comment=row["comment"] or "",
            photo_ref=row["photo_ref"] or "",
            photo_asset_id=row["photo_asset_id"] if "photo_asset_id" in row.keys() else None,
            photo_url=self._photo_url(row["photo_path"]),
            created_at=row["created_at"] or "",
            updated_at=row["updated_at"] or "",
        )

    def _image_asset_from_row(self, row: sqlite3.Row) -> ImageAssetRecord:
        return ImageAssetRecord(
            id=row["id"],
            student_name=row["student_name"] or "",
            class_name=row["class_name"] or "",
            original_filename=row["original_filename"] or "",
            stored_filename=row["stored_filename"] or "",
            version_number=int(row["version_number"] or 1),
            mime_type=row["mime_type"] or "image/jpeg",
            file_size=int(row["file_size"] or 0),
            width=int(row["width"] or 0),
            height=int(row["height"] or 0),
            assigned_student_id=row["assigned_student_id"],
            assigned_student_name=row["assigned_student_name"] or "",
            photo_url=self._photo_url(row["photo_path"]),
            created_at=row["created_at"] or "",
            updated_at=row["updated_at"] or row["created_at"] or "",
        )


local_db_service = LocalDbService()
