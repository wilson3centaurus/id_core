from __future__ import annotations

import json
import logging
import mimetypes
import os
import ssl
import threading
import time
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any
from urllib import error, parse, request

import certifi

from app.core.config import settings
from app.core.paths import BUNDLE_ROOT, PROJECT_DIR, TEMPLATE_ASSETS_DIR, UPLOADS_PHOTOS_LIBRARY_DIR, UPLOADS_SPORTS_DIR
from app.models.schemas import CloudSyncStatus
from app.services.local_db import local_db_service, now_iso


class SupabaseSyncService:
    def __init__(self) -> None:
        self.interval_seconds = max(30, int(os.getenv("IDCORE_SYNC_INTERVAL_SECONDS", "180") or "180"))
        self._thread: threading.Thread | None = None
        self._stop_event = threading.Event()
        self._lock = threading.Lock()
        self._sports_timer_lock = threading.Lock()
        self._sports_timer: threading.Timer | None = None
        self._ssl_context = ssl.create_default_context(cafile=certifi.where())
        self._logger = self._configure_logger()

    def _configure_logger(self) -> logging.Logger:
        logger = logging.getLogger("idcore.cloud_sync")
        logger.setLevel(logging.INFO)
        if logger.handlers:
            return logger
        log_dir = PROJECT_DIR / "logs"
        log_dir.mkdir(parents=True, exist_ok=True)
        handler = RotatingFileHandler(log_dir / "cloud-sync.log", maxBytes=1_000_000, backupCount=3, encoding="utf-8")
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
        logger.addHandler(handler)
        logger.propagate = False
        return logger

    def is_configured(self) -> bool:
        return bool(settings.supabase_url and settings.supabase_service_role_key)

    def is_runtime_enabled(self) -> bool:
        return PROJECT_DIR != BUNDLE_ROOT or os.getenv("IDCORE_ALLOW_DEV_SYNC", "").strip() == "1"

    def start_background_worker(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run_loop, daemon=True, name="idcore-supabase-sync")
        self._thread.start()

    def stop_background_worker(self) -> None:
        self._stop_event.set()
        with self._sports_timer_lock:
            if self._sports_timer:
                self._sports_timer.cancel()
                self._sports_timer = None

    def schedule_sports_draft_push(self) -> None:
        if not self.is_configured() or not self.is_runtime_enabled():
            return
        with self._sports_timer_lock:
            if self._sports_timer:
                self._sports_timer.cancel()
            self._sports_timer = threading.Timer(0.8, self._push_sports_draft_safely)
            self._sports_timer.daemon = True
            self._sports_timer.start()

    def schedule_sports_photo_upload(self, photo_path: Path) -> None:
        if not self.is_configured() or not self.is_runtime_enabled():
            return
        worker = threading.Thread(target=self._upload_sports_photo_safely, args=(photo_path,), daemon=True)
        worker.start()

    def _push_sports_draft_safely(self) -> None:
        try:
            with self._lock:
                self._push_sports_draft()
        except Exception:
            self._logger.exception("Immediate sports-sheet cloud save failed")

    def _upload_sports_photo_safely(self, photo_path: Path) -> None:
        try:
            with self._lock:
                self._upload_sports_photo(photo_path)
        except Exception:
            self._logger.exception("Sports photo cloud upload failed: %s", photo_path)

    def run_sync_now(self) -> CloudSyncStatus:
        with self._lock:
            return self._run_sync_once()

    def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                self.run_sync_now()
            except Exception:
                self._logger.exception("Background sync crashed")
            self._stop_event.wait(self.interval_seconds)

    def _run_sync_once(self) -> CloudSyncStatus:
        attempt_time = now_iso()
        local_db_service.set_setting("last_cloud_sync_attempt_at", attempt_time)
        if not self.is_configured():
            self._set_sync_meta("Supabase credentials not configured", "Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before cloud sync can run.")
            return local_db_service.get_cloud_sync_status()
        if not self.is_runtime_enabled():
            self._set_sync_meta(
                "Cloud sync paused for repo workspace",
                "Open IDCore Studio through the desktop launcher to sync the live local database, or set IDCORE_ALLOW_DEV_SYNC=1 if you intentionally want this workspace to push to Supabase.",
            )
            return local_db_service.get_cloud_sync_status()

        try:
            self._logger.info("Sync started device=%s schema=%s", local_db_service.get_setting("cloud_sync_device_id", ""), settings.supabase_schema)
            self._ensure_bucket()
            self._probe_remote_schema()
            self._pull_remote_tombstones()
            self._pull_remote_state()
            self._push_local_tombstones()
            full_sync = self._push_local_state()
            sync_time = now_iso()
            local_db_service.set_setting("last_cloud_sync_at", sync_time)
            if full_sync:
                local_db_service.set_setting("last_cloud_full_sync_at", sync_time)
            self._set_sync_meta("Cloud sync healthy", "Local students, classes, settings, and archived images synced with Supabase.")
            self._logger.info("Sync completed full=%s", full_sync)
        except Exception as exc:
            self._set_sync_meta("Cloud sync needs attention", str(exc))
            self._logger.exception("Sync failed: %s", exc)
        return local_db_service.get_cloud_sync_status()

    def _set_sync_meta(self, status: str, detail: str) -> None:
        local_db_service.set_setting("last_cloud_sync_status", status)
        local_db_service.set_setting("last_cloud_sync_detail", detail)

    def _probe_remote_schema(self) -> None:
        self._request_json(
            "GET",
            "/rest/v1/classes?select=id&limit=1",
            headers=self._rest_headers(read=True),
            allow_empty=True,
        )

    def _ensure_bucket(self) -> None:
        bucket_name = settings.supabase_images_bucket
        buckets = self._request_json("GET", "/storage/v1/bucket", headers=self._auth_headers(), allow_empty=True)
        if any(bucket.get("id") == bucket_name for bucket in buckets or []):
            return
        payload = {"id": bucket_name, "name": bucket_name, "public": False}
        self._request_json("POST", "/storage/v1/bucket", headers=self._json_headers(), payload=payload, allow_status={200, 201, 409})

    def _push_local_state(self) -> bool:
        last_sync_at = local_db_service.get_setting("last_cloud_sync_at", "")
        last_full_sync_at = local_db_service.get_setting("last_cloud_full_sync_at", "")
        full_sync = not last_full_sync_at or time.time() - self._iso_to_epoch(last_full_sync_at) >= 86400
        changed_since = "" if full_sync else last_sync_at
        classes = self._local_classes(changed_since)
        image_assets = self._local_image_assets(changed_since)
        students = self._local_students(changed_since)
        app_settings = [self._local_app_settings_row()]

        for asset in image_assets:
            photo_path = Path(asset["photo_path"])
            if photo_path.exists():
                self._upload_image_asset(photo_path, asset["id"], asset["stored_filename"], asset["mime_type"])

        self._upsert_rows("classes", classes)
        self._upsert_rows("image_assets", image_assets)
        self._upsert_rows("students", students)
        if full_sync or not last_sync_at or app_settings[0]["updated_at"] > last_sync_at:
            self._upload_setting_assets(app_settings[0])
            self._upsert_rows("app_settings", app_settings)
        sports_draft = local_db_service.get_sports_sheet_draft()
        if sports_draft.get("players") and (full_sync or not last_sync_at or str(sports_draft.get("saved_at") or "") > last_sync_at):
            self._push_sports_draft(sports_draft)
        return full_sync

    def _iso_to_epoch(self, value: str) -> float:
        try:
            from datetime import datetime

            return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
        except (TypeError, ValueError):
            return 0

    def _pull_remote_state(self) -> None:
        self._apply_remote_classes(self._fetch_rows("classes"))
        self._apply_remote_image_assets(self._fetch_rows("image_assets"))
        self._apply_remote_students(self._fetch_rows("students"))
        remote_settings = self._fetch_rows("app_settings")
        if remote_settings:
            self._apply_remote_settings(remote_settings[0])
        elif not local_db_service.get_setting("app_settings_updated_at", ""):
            local_db_service.set_setting("app_settings_updated_at", now_iso())
        self._pull_sports_draft()

    def _pull_remote_tombstones(self) -> None:
        self._apply_remote_tombstones(self._fetch_rows("sync_tombstones"))

    def _push_local_tombstones(self) -> None:
        with local_db_service.connect() as connection:
            rows = connection.execute(
                "SELECT entity_type, record_id, deleted_at, device_id FROM sync_tombstones WHERE synced_at = '' OR synced_at < deleted_at ORDER BY deleted_at"
            ).fetchall()
        tombstones = [dict(row) for row in rows]
        if not tombstones:
            return
        self._upsert_rows("sync_tombstones", tombstones)
        sync_time = now_iso()
        for row in tombstones:
            table = row["entity_type"]
            if table not in {"students", "classes"}:
                continue
            self._delete_remote_record(table, row["record_id"])
            with local_db_service.connect() as connection:
                connection.execute(
                    "UPDATE sync_tombstones SET synced_at = ? WHERE entity_type = ? AND record_id = ?",
                    (sync_time, table, row["record_id"]),
                )

    def _delete_remote_record(self, table: str, record_id: str) -> None:
        encoded_id = parse.quote(record_id, safe="")
        self._request_bytes(
            "DELETE",
            f"/rest/v1/{table}?id=eq.{encoded_id}",
            headers=self._rest_headers(write=True),
            allow_status={200, 204},
            allow_empty=True,
        )

    def _delete_remote_tombstone(self, entity_type: str, record_id: str) -> None:
        entity = parse.quote(entity_type, safe="")
        record = parse.quote(record_id, safe="")
        self._request_bytes(
            "DELETE",
            f"/rest/v1/sync_tombstones?entity_type=eq.{entity}&record_id=eq.{record}",
            headers=self._rest_headers(write=True),
            allow_status={200, 204},
            allow_empty=True,
        )

    def _upload_image_asset(self, photo_path: Path, image_id: str, stored_filename: str, mime_type: str) -> None:
        object_key = self._storage_key(image_id, stored_filename)
        self._request_bytes(
            "POST",
            f"/storage/v1/object/{settings.supabase_images_bucket}/{parse.quote(object_key, safe='/')}",
            headers={**self._auth_headers(), "x-upsert": "true", "content-type": mime_type or "image/jpeg"},
            body=photo_path.read_bytes(),
            allow_status={200, 201},
        )

    def _upload_sports_photo(self, photo_path: Path) -> None:
        if not photo_path.exists():
            return
        mime_type = mimetypes.guess_type(photo_path.name)[0] or "image/jpeg"
        object_key = f"sports/{photo_path.name}"
        self._request_bytes(
            "POST",
            f"/storage/v1/object/{settings.supabase_images_bucket}/{parse.quote(object_key, safe='/')}",
            headers={**self._auth_headers(), "x-upsert": "true", "content-type": mime_type},
            body=photo_path.read_bytes(),
            allow_status={200, 201},
        )

    def _push_sports_draft(self, draft: dict[str, Any] | None = None) -> None:
        value = draft or local_db_service.get_sports_sheet_draft()
        if not value.get("players"):
            return
        self._upsert_rows(
            "sports_sheet_documents",
            [
                {
                    "id": "sports-default",
                    "draft": value,
                    "source_device_id": local_db_service.get_setting("cloud_sync_device_id", ""),
                    "updated_at": str(value.get("saved_at") or now_iso()),
                }
            ],
        )

    def _pull_sports_draft(self) -> None:
        rows = self._fetch_rows("sports_sheet_documents")
        if not rows:
            return
        remote = rows[0]
        remote_draft = remote.get("draft") or {}
        if not isinstance(remote_draft, dict) or not remote_draft.get("players"):
            return
        local = local_db_service.get_sports_sheet_draft()
        if str(remote_draft.get("saved_at") or remote.get("updated_at") or "") <= str(local.get("saved_at") or ""):
            return
        local_db_service.save_sports_sheet_draft(remote_draft)
        self._download_sports_photos(remote_draft)

    def _download_sports_photos(self, draft: dict[str, Any]) -> None:
        UPLOADS_SPORTS_DIR.mkdir(parents=True, exist_ok=True)
        for player in draft.get("players") or []:
            for key in ("photoUrl", "originalPhotoUrl"):
                source = str(player.get(key) or "")
                if "/uploads/sports/" not in source:
                    continue
                filename = Path(source).name
                target = UPLOADS_SPORTS_DIR / filename
                if target.exists():
                    continue
                payload = self._request_bytes(
                    "GET",
                    f"/storage/v1/object/{settings.supabase_images_bucket}/{parse.quote(f'sports/{filename}', safe='/')}",
                    headers=self._auth_headers(),
                    allow_status={200},
                )
                target.write_bytes(payload)

    def _upsert_rows(self, table: str, rows: list[dict[str, Any]]) -> None:
        if not rows:
            return
        for start in range(0, len(rows), 200):
            chunk = rows[start : start + 200]
            self._request_json(
                "POST",
                f"/rest/v1/{table}",
                headers={**self._rest_headers(write=True), "Prefer": "resolution=merge-duplicates,return=minimal"},
                payload=chunk,
                allow_status={200, 201},
            )

    def _fetch_rows(self, table: str) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        page_size = 1000
        offset = 0
        while True:
            data = self._request_json(
                "GET",
                f"/rest/v1/{table}?select=*&limit={page_size}&offset={offset}",
                headers=self._rest_headers(read=True),
                allow_empty=True,
            )
            page = list(data or [])
            rows.extend(page)
            if len(page) < page_size:
                break
            offset += page_size
        return rows

    def _apply_remote_tombstones(self, rows: list[dict[str, Any]]) -> None:
        remote_tombstones_to_remove: list[tuple[str, str]] = []
        with local_db_service.connect() as connection:
            for row in rows:
                entity_type = str(row.get("entity_type") or "")
                record_id = str(row.get("record_id") or "")
                deleted_at = str(row.get("deleted_at") or "")
                if entity_type not in {"students", "classes"} or not record_id or not deleted_at:
                    continue
                existing = connection.execute(f"SELECT updated_at FROM {entity_type} WHERE id = ?", (record_id,)).fetchone()
                if existing and str(existing["updated_at"] or "") > deleted_at:
                    connection.execute("DELETE FROM sync_tombstones WHERE entity_type = ? AND record_id = ?", (entity_type, record_id))
                    remote_tombstones_to_remove.append((entity_type, record_id))
                    continue

                if entity_type == "students":
                    connection.execute("UPDATE image_assets SET assigned_student_id = NULL, updated_at = ? WHERE assigned_student_id = ?", (deleted_at, record_id))
                    connection.execute("DELETE FROM students WHERE id = ?", (record_id,))
                else:
                    connection.execute("UPDATE students SET class_id = NULL, updated_at = ? WHERE class_id = ?", (deleted_at, record_id))
                    connection.execute("DELETE FROM classes WHERE id = ?", (record_id,))
                connection.execute(
                    """
                    INSERT INTO sync_tombstones (entity_type, record_id, deleted_at, device_id, synced_at)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(entity_type, record_id) DO UPDATE SET
                        deleted_at = CASE WHEN excluded.deleted_at > deleted_at THEN excluded.deleted_at ELSE deleted_at END,
                        device_id = excluded.device_id,
                        synced_at = excluded.synced_at
                    """,
                    (entity_type, record_id, deleted_at, str(row.get("device_id") or ""), deleted_at),
                )

        for entity_type, record_id in remote_tombstones_to_remove:
            self._delete_remote_tombstone(entity_type, record_id)

    def _is_tombstoned(self, entity_type: str, record_id: str, updated_at: str) -> bool:
        with local_db_service.connect() as connection:
            row = connection.execute(
                "SELECT deleted_at FROM sync_tombstones WHERE entity_type = ? AND record_id = ?",
                (entity_type, record_id),
            ).fetchone()
        return bool(row and str(row["deleted_at"] or "") >= str(updated_at or ""))

    def _apply_remote_classes(self, rows: list[dict[str, Any]]) -> None:
        with local_db_service.connect() as connection:
            for row in rows:
                if self._is_tombstoned("classes", row["id"], str(row.get("updated_at") or "")):
                    continue
                existing = connection.execute("SELECT * FROM classes WHERE id = ?", (row["id"],)).fetchone()
                if existing and str(existing["updated_at"] or "") >= str(row.get("updated_at") or ""):
                    continue

                same_name = connection.execute(
                    "SELECT * FROM classes WHERE name = ? AND id <> ?",
                    (row.get("name", ""), row["id"]),
                ).fetchone()
                if same_name:
                    remote_updated_at = str(row.get("updated_at") or "")
                    local_updated_at = str(same_name["updated_at"] or "")
                    if local_updated_at > remote_updated_at:
                        row = {
                            **row,
                            "validity": same_name["validity"],
                            "color": same_name["color"],
                            "updated_at": local_updated_at,
                        }

                    temporary_name = f"{same_name['name']} (merging {same_name['id']})"
                    connection.execute(
                        "UPDATE classes SET name = ? WHERE id = ?",
                        (temporary_name, same_name["id"]),
                    )
                    connection.execute(
                        """
                        INSERT INTO classes (id, name, validity, color, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        ON CONFLICT(id) DO UPDATE SET
                            name = excluded.name,
                            validity = excluded.validity,
                            color = excluded.color,
                            updated_at = excluded.updated_at
                        """,
                        (
                            row["id"],
                            row.get("name", ""),
                            row.get("validity", ""),
                            row.get("color", "#04733A"),
                            row.get("created_at", now_iso()),
                            row.get("updated_at", row.get("created_at", now_iso())),
                        ),
                    )
                    connection.execute(
                        "UPDATE students SET class_id = ? WHERE class_id = ?",
                        (row["id"], same_name["id"]),
                    )
                    connection.execute("DELETE FROM classes WHERE id = ?", (same_name["id"],))
                    continue

                connection.execute(
                    """
                    INSERT INTO classes (id, name, validity, color, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        name = excluded.name,
                        validity = excluded.validity,
                        color = excluded.color,
                        updated_at = excluded.updated_at
                    """,
                    (
                        row["id"],
                        row.get("name", ""),
                        row.get("validity", ""),
                        row.get("color", "#04733A"),
                        row.get("created_at", now_iso()),
                        row.get("updated_at", row.get("created_at", now_iso())),
                    ),
                )

    def _apply_remote_image_assets(self, rows: list[dict[str, Any]]) -> None:
        with local_db_service.connect() as connection:
            for row in rows:
                existing = connection.execute("SELECT updated_at, photo_path FROM image_assets WHERE id = ?", (row["id"],)).fetchone()
                storage_key = self._storage_key(row["id"], row.get("stored_filename", "image.jpg"))
                local_path = UPLOADS_PHOTOS_LIBRARY_DIR / str(row.get("stored_filename") or f"{row['id']}.jpg")
                remote_is_newer = not existing or str(existing["updated_at"] or "") < str(row.get("updated_at") or "")
                needs_download = remote_is_newer or not local_path.exists()
                if existing and not needs_download:
                    continue
                if needs_download:
                    payload = self._request_bytes("GET", f"/storage/v1/object/{settings.supabase_images_bucket}/{parse.quote(storage_key, safe='/')}", headers=self._auth_headers(), allow_status={200})
                    local_path.parent.mkdir(parents=True, exist_ok=True)
                    local_path.write_bytes(payload)
                connection.execute(
                    """
                    INSERT INTO image_assets (id, student_name, class_name, original_filename, stored_filename, version_number, mime_type, file_size, width, height, assigned_student_id, photo_path, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        student_name = excluded.student_name,
                        class_name = excluded.class_name,
                        original_filename = excluded.original_filename,
                        stored_filename = excluded.stored_filename,
                        version_number = excluded.version_number,
                        mime_type = excluded.mime_type,
                        file_size = excluded.file_size,
                        width = excluded.width,
                        height = excluded.height,
                        assigned_student_id = excluded.assigned_student_id,
                        photo_path = excluded.photo_path,
                        updated_at = excluded.updated_at
                    """,
                    (
                        row["id"],
                        row.get("student_name", ""),
                        row.get("class_name", ""),
                        row.get("original_filename", ""),
                        row.get("stored_filename", ""),
                        int(row.get("version_number", 1)),
                        row.get("mime_type", "image/jpeg"),
                        int(row.get("file_size", 0)),
                        int(row.get("width", 0)),
                        int(row.get("height", 0)),
                        row.get("assigned_student_id"),
                        str(local_path),
                        row.get("created_at", now_iso()),
                        row.get("updated_at", row.get("created_at", now_iso())),
                    ),
                )

    def _apply_remote_students(self, rows: list[dict[str, Any]]) -> None:
        with local_db_service.connect() as connection:
            for row in rows:
                if self._is_tombstoned("students", row["id"], str(row.get("updated_at") or "")):
                    continue
                existing = connection.execute("SELECT updated_at FROM students WHERE id = ?", (row["id"],)).fetchone()
                if existing and str(existing["updated_at"] or "") >= str(row.get("updated_at") or ""):
                    continue
                photo_path = None
                if row.get("photo_asset_id"):
                    asset = connection.execute("SELECT photo_path FROM image_assets WHERE id = ?", (row["photo_asset_id"],)).fetchone()
                    if asset:
                        photo_path = asset["photo_path"]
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
                        photo_asset_id = excluded.photo_asset_id,
                        photo_path = COALESCE(excluded.photo_path, students.photo_path),
                        updated_at = excluded.updated_at
                    """,
                    (
                        row["id"],
                        row.get("student_name", ""),
                        row.get("normalized_name", ""),
                        row.get("dob", ""),
                        row.get("id_number", ""),
                        row.get("class_id"),
                        row.get("validity", ""),
                        row.get("comment", ""),
                        row.get("photo_ref", ""),
                        row.get("photo_asset_id"),
                        photo_path,
                        row.get("created_at", now_iso()),
                        row.get("updated_at", row.get("created_at", now_iso())),
                    ),
                )

    def _apply_remote_settings(self, row: dict[str, Any]) -> None:
        remote_updated_at = str(row.get("updated_at") or "")
        local_updated_at = local_db_service.get_setting("app_settings_updated_at", "")
        if local_updated_at and local_updated_at >= remote_updated_at:
            return

        base_image = self._download_setting_asset(str(row.get("base_image_storage_key") or ""), str(row.get("base_image") or ""))
        report_base_image = self._download_setting_asset(
            str(row.get("report_base_image_storage_key") or ""), str(row.get("report_base_image") or "")
        )
        if base_image:
            local_db_service.set_setting("base_image", base_image)
        if report_base_image:
            local_db_service.set_setting("report_base_image", report_base_image)
        if "not_assigned_validity" in row:
            local_db_service.set_setting("not_assigned_validity", str(row.get("not_assigned_validity") or ""))
        if row.get("id_layout"):
            local_db_service.set_setting("id_layout", json.dumps(row["id_layout"]))
        if row.get("report_layout"):
            local_db_service.set_setting("report_layout", json.dumps(row["report_layout"]))
        local_db_service.set_setting("app_settings_updated_at", remote_updated_at or now_iso())

    def _download_setting_asset(self, storage_key: str, fallback_path: str) -> str:
        if not storage_key:
            return fallback_path
        payload = self._request_bytes(
            "GET",
            f"/storage/v1/object/{settings.supabase_images_bucket}/{parse.quote(storage_key, safe='/')}",
            headers=self._auth_headers(),
            allow_status={200},
        )
        filename = Path(storage_key).name
        target = TEMPLATE_ASSETS_DIR / filename
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(payload)
        return f"templates/assets/{filename}"

    def _upload_setting_assets(self, row: dict[str, Any]) -> None:
        for path_field, key_field in (
            ("base_image", "base_image_storage_key"),
            ("report_base_image", "report_base_image_storage_key"),
        ):
            relative_path = str(row.get(path_field) or "")
            source = PROJECT_DIR / relative_path
            if not relative_path or not source.exists() or not source.is_file():
                row[key_field] = ""
                continue
            storage_key = f"settings/{source.name}"
            mime_type = mimetypes.guess_type(source.name)[0] or "image/png"
            self._request_bytes(
                "POST",
                f"/storage/v1/object/{settings.supabase_images_bucket}/{parse.quote(storage_key, safe='/')}",
                headers={**self._auth_headers(), "x-upsert": "true", "content-type": mime_type},
                body=source.read_bytes(),
                allow_status={200, 201},
            )
            row[key_field] = storage_key

    def _local_classes(self, changed_since: str = "") -> list[dict[str, Any]]:
        with local_db_service.connect() as connection:
            rows = connection.execute(
                "SELECT id, name, validity, color, created_at, updated_at FROM classes WHERE ? = '' OR updated_at > ? ORDER BY name COLLATE NOCASE",
                (changed_since, changed_since),
            ).fetchall()
        return [dict(row) for row in rows]

    def _local_students(self, changed_since: str = "") -> list[dict[str, Any]]:
        with local_db_service.connect() as connection:
            rows = connection.execute(
                "SELECT id, student_name, normalized_name, dob, id_number, class_id, validity, comment, photo_ref, photo_asset_id, created_at, updated_at FROM students WHERE ? = '' OR updated_at > ? ORDER BY updated_at DESC",
                (changed_since, changed_since),
            ).fetchall()
        return [dict(row) for row in rows]

    def _local_image_assets(self, changed_since: str = "") -> list[dict[str, Any]]:
        with local_db_service.connect() as connection:
            rows = connection.execute(
                "SELECT id, student_name, class_name, original_filename, stored_filename, version_number, mime_type, file_size, width, height, assigned_student_id, photo_path, created_at, updated_at FROM image_assets WHERE ? = '' OR updated_at > ? ORDER BY updated_at DESC",
                (changed_since, changed_since),
            ).fetchall()
        return [dict(row) for row in rows]

    def _local_app_settings_row(self) -> dict[str, Any]:
        app_settings = local_db_service.get_app_settings()
        return {
            "id": "default",
            "base_image": app_settings.base_image,
            "report_base_image": app_settings.report_base_image,
            "not_assigned_validity": app_settings.not_assigned_validity,
            "id_layout": json.loads(local_db_service.get_setting("id_layout", "{}") or "{}"),
            "report_layout": json.loads(local_db_service.get_setting("report_layout", "{}") or "{}"),
            "source_device_id": local_db_service.get_setting("cloud_sync_device_id", ""),
            "updated_at": local_db_service.get_setting("app_settings_updated_at", "") or now_iso(),
        }

    def _storage_key(self, image_id: str, stored_filename: str) -> str:
        return f"images/{image_id}/{stored_filename}"

    def _rest_headers(self, *, read: bool = False, write: bool = False) -> dict[str, str]:
        headers = self._auth_headers()
        if read:
            headers["Accept-Profile"] = settings.supabase_schema
        if write:
            headers["Content-Profile"] = settings.supabase_schema
            headers["Accept-Profile"] = settings.supabase_schema
            headers["Content-Type"] = "application/json"
        return headers

    def _json_headers(self) -> dict[str, str]:
        return {**self._auth_headers(), "Content-Type": "application/json"}

    def _auth_headers(self) -> dict[str, str]:
        token = settings.supabase_service_role_key
        return {"apikey": token, "Authorization": f"Bearer {token}"}

    def _request_json(
        self,
        method: str,
        path: str,
        *,
        headers: dict[str, str],
        payload: Any | None = None,
        allow_status: set[int] | None = None,
        allow_empty: bool = False,
    ) -> Any:
        body = None if payload is None else json.dumps(payload).encode("utf-8")
        raw = self._request_bytes(method, path, headers=headers, body=body, allow_status=allow_status or {200}, allow_empty=allow_empty)
        if allow_empty and not raw:
            return [] if method == "GET" else {}
        return json.loads(raw.decode("utf-8")) if raw else {}

    def _request_bytes(
        self,
        method: str,
        path: str,
        *,
        headers: dict[str, str],
        body: bytes | None = None,
        allow_status: set[int],
        allow_empty: bool = False,
    ) -> bytes:
        url = f"{settings.supabase_url.rstrip('/')}{path}"
        req = request.Request(url, data=body, headers=headers, method=method)
        try:
            with request.urlopen(req, timeout=30, context=self._ssl_context) as response:
                raw = response.read()
                if response.status not in allow_status:
                    raise RuntimeError(f"Supabase request failed with status {response.status} for {path}")
                return raw
        except error.HTTPError as exc:
            details = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"Supabase {method} {path} failed with {exc.code}: {details}") from exc
        except error.URLError as exc:
            raise RuntimeError(f"Could not reach Supabase at {settings.supabase_url}: {exc.reason}") from exc


supabase_sync_service = SupabaseSyncService()
