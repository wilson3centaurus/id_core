from __future__ import annotations

import json
import re
import shutil
import sqlite3
from datetime import datetime
from difflib import SequenceMatcher
from pathlib import Path
from uuid import uuid4

from fastapi import UploadFile

from app.core.paths import LOCAL_DB_PATH, PROJECT_DIR, UPLOADS_PHOTOS_DIR
from app.models.schemas import (
    ClassPayload,
    ClassRecord,
    CsvImportResult,
    DuplicateCandidate,
    IdLayout,
    StudentDbRecord,
)
from app.utils.dataframe import load_student_dataframe


DEFAULT_LAYOUT = {
    "photo": {"x": 110, "y": 194, "width": 240, "height": 240, "zoom": 1.1, "offset_x": 0, "offset_y": 0, "background_color": "#F8FAFC"},
    "name": {"x": 544, "y": 196, "width": 390, "height": 40, "font_size": 25},
    "id_number": {"x": 544, "y": 280, "width": 360, "height": 40, "font_size": 25},
    "dob": {"x": 544, "y": 362, "width": 260, "height": 40, "font_size": 25},
    "validity": {"x": 516, "y": 468, "width": 250, "height": 36, "font_size": 22},
}


def normalize_name(value: str) -> str:
    return re.sub(r"[^a-z]+", "", value.lower())


def now_iso() -> str:
    return datetime.utcnow().isoformat(timespec="seconds") + "Z"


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
                    created_at TEXT NOT NULL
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
                    photo_path TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE SET NULL
                );

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                """
            )
            existing = connection.execute("SELECT value FROM settings WHERE key = 'id_layout'").fetchone()
            if not existing:
                connection.execute("INSERT INTO settings (key, value) VALUES (?, ?)", ("id_layout", json.dumps(DEFAULT_LAYOUT)))

    def list_classes(self) -> list[ClassRecord]:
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
                validity="",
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
                INSERT INTO classes (id, name, validity, color, created_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET name = excluded.name, validity = excluded.validity, color = excluded.color
                """,
                (record_id, payload.name.strip(), payload.validity.strip(), payload.color or "#04733A", now_iso()),
            )
        return next(item for item in self.list_classes() if item.id == record_id)

    def delete_class(self, class_id: str) -> None:
        with self.connect() as connection:
            connection.execute("UPDATE students SET class_id = NULL WHERE class_id = ?", (class_id,))
            connection.execute("DELETE FROM classes WHERE id = ?", (class_id,))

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
        with self.connect() as connection:
            connection.execute("DELETE FROM students WHERE id = ?", (student_id,))

    async def save_student(
        self,
        *,
        student_name: str = "",
        dob: str = "",
        id_number: str = "",
        class_id: str | None = None,
        validity: str = "",
        comment: str = "",
        photo: UploadFile | None = None,
        student_id: str | None = None,
    ) -> tuple[StudentDbRecord, list[DuplicateCandidate]]:
        saved_photo_path = await self._save_student_photo(photo, student_id or uuid4().hex) if photo else None
        record_id = student_id or uuid4().hex
        current = None
        if student_id:
            try:
                current = self.get_student(student_id)
            except KeyError:
                current = None
        effective_photo_path = saved_photo_path or (self._path_from_url(current.photo_url) if current and current.photo_url else None)
        timestamp = now_iso()
        normalized = normalize_name(student_name)
        class_value = None if class_id in {"", "not_assigned", None} else class_id

        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO students (id, student_name, normalized_name, dob, id_number, class_id, validity, comment, photo_path, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    student_name = excluded.student_name,
                    normalized_name = excluded.normalized_name,
                    dob = excluded.dob,
                    id_number = excluded.id_number,
                    class_id = excluded.class_id,
                    validity = excluded.validity,
                    comment = excluded.comment,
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
                    str(effective_photo_path) if effective_photo_path else None,
                    timestamp,
                    timestamp,
                ),
            )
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
        dataframe = load_student_dataframe(saved_path, require_class=False)
        result = CsvImportResult()
        for index, row in dataframe.iterrows():
            try:
                class_id = self._class_id_by_name(str(row.get("student_class", "")).strip())
                name = str(row.get("student_name", "")).strip()
                id_number = str(row.get("id_number", "")).strip()
                if self.find_duplicates(name, id_number):
                    result.skipped_duplicates += 1
                    continue
                photo_path = self._resolve_import_photo(str(row.get("image_filename", "")).strip())
                timestamp = now_iso()
                with self.connect() as connection:
                    connection.execute(
                        """
                        INSERT INTO students (id, student_name, normalized_name, dob, id_number, class_id, validity, comment, photo_path, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            uuid4().hex,
                            name,
                            normalize_name(name),
                            str(row.get("dob", "")).strip(),
                            id_number,
                            class_id,
                            str(row.get("validity", "")).strip(),
                            str(row.get("comment", "")).strip(),
                            str(photo_path) if photo_path else None,
                            timestamp,
                            timestamp,
                        ),
                    )
                result.created += 1
            except Exception as exc:
                result.errors.append(f"Row {index + 2}: {exc}")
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
                "INSERT INTO classes (id, name, validity, color, created_at) VALUES (?, ?, '', '#04733A', ?)",
                (record_id, class_name, now_iso()),
            )
        return record_id

    async def _save_student_photo(self, upload: UploadFile | None, student_id: str) -> Path | None:
        if not upload or not upload.filename:
            return None
        target_dir = UPLOADS_PHOTOS_DIR / "db"
        target_dir.mkdir(parents=True, exist_ok=True)
        suffix = Path(upload.filename).suffix.lower() or ".png"
        target_path = target_dir / f"{student_id}_{uuid4().hex[:8]}{suffix}"
        target_path.write_bytes(await upload.read())
        return target_path

    def _resolve_import_photo(self, value: str) -> Path | None:
        if not value:
            return None
        candidate = Path(value)
        if candidate.exists():
            return candidate
        for root in (UPLOADS_PHOTOS_DIR, PROJECT_DIR):
            matches = list(root.glob(f"**/{candidate.name}"))
            if matches:
                source = matches[0]
                target_dir = UPLOADS_PHOTOS_DIR / "db"
                target_dir.mkdir(parents=True, exist_ok=True)
                target = target_dir / f"{uuid4().hex[:8]}_{source.name}"
                if source.resolve() != target.resolve():
                    shutil.copy2(source, target)
                return target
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
            photo_url=self._photo_url(row["photo_path"]),
            created_at=row["created_at"] or "",
            updated_at=row["updated_at"] or "",
        )


local_db_service = LocalDbService()
