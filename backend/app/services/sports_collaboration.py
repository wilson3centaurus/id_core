from __future__ import annotations

import threading
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

from app.services.local_db import local_db_service
from app.services.supabase_sync import supabase_sync_service


LOCK_SECONDS = 20
ALLOWED_FIELDS = {"name", "dob", "club", "photo"}


class CollaborationConflict(RuntimeError):
    pass


class SportsCollaborationService:
    def __init__(self) -> None:
        self._locks: dict[tuple[str, str, str], dict[str, str]] = {}
        self._mutex = threading.RLock()

    @staticmethod
    def _now() -> datetime:
        return datetime.now(timezone.utc)

    @staticmethod
    def _iso(value: datetime) -> str:
        return value.isoformat().replace("+00:00", "Z")

    @staticmethod
    def _parse(value: str) -> datetime:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))

    def _clean_expired(self) -> None:
        now = self._now()
        expired = [key for key, lock in self._locks.items() if self._parse(lock["expires_at"]) <= now]
        for key in expired:
            self._locks.pop(key, None)

    def _draft(self) -> dict[str, Any]:
        return local_db_service.get_sports_sheet_draft()

    def _save_draft(self, draft: dict[str, Any]) -> dict[str, Any]:
        saved = local_db_service.save_sports_sheet_draft(draft)
        supabase_sync_service.schedule_sports_draft_push()
        return saved

    def state(self, workspace_id: str = "sports-default") -> dict[str, Any]:
        with self._mutex:
            self._clean_expired()
            return {
                "draft": self._draft(),
                "locks": [dict(lock) for lock in self._locks.values() if lock["workspace_id"] == workspace_id],
            }

    def acquire(self, payload: dict[str, Any]) -> dict[str, str]:
        field = str(payload.get("field", ""))
        if field not in ALLOWED_FIELDS:
            raise ValueError(f"Unsupported sports-sheet field: {field}")
        workspace_id = str(payload.get("workspace_id") or "sports-default")
        row_id = str(payload.get("row_id") or "")
        owner_id = str(payload.get("owner_id") or "")
        if not row_id or not owner_id:
            raise ValueError("row_id and owner_id are required")
        key = (workspace_id, row_id, field)
        with self._mutex:
            self._clean_expired()
            existing = self._locks.get(key)
            if existing and existing["owner_id"] != owner_id:
                raise CollaborationConflict(f"{existing['owner_name']} is editing this field")
            lock = {
                "workspace_id": workspace_id,
                "row_id": row_id,
                "field": field,
                "owner_id": owner_id,
                "owner_name": str(payload.get("owner_name") or "Operator")[:80],
                "expires_at": self._iso(self._now() + timedelta(seconds=LOCK_SECONDS)),
            }
            self._locks[key] = lock
            return dict(lock)

    def release(self, payload: dict[str, Any]) -> None:
        key = (
            str(payload.get("workspace_id") or "sports-default"),
            str(payload.get("row_id") or ""),
            str(payload.get("field") or ""),
        )
        with self._mutex:
            existing = self._locks.get(key)
            if existing and existing["owner_id"] == str(payload.get("owner_id") or ""):
                self._locks.pop(key, None)

    def save_field(self, payload: dict[str, Any]) -> dict[str, Any]:
        lock = self.acquire(payload)
        field = lock["field"]
        with self._mutex:
            draft = self._draft()
            players = list(draft.get("players") or [])
            player = next((item for item in players if str(item.get("id")) == lock["row_id"]), None)
            if player is None:
                raise KeyError(lock["row_id"])
            value = payload.get("value")
            if field == "name":
                player["fullName"] = str(value or "").upper()
            elif field == "dob":
                player["dob"] = str(value or "")
            elif field == "club":
                player["club"] = str(value or "").upper()
            elif field == "photo":
                if not isinstance(value, dict):
                    raise ValueError("Photo updates must be an object")
                for key in ("photoUrl", "originalPhotoUrl", "photoBox"):
                    if key in value:
                        player[key] = value[key]
            draft["players"] = players
            draft["last_editor_id"] = lock["owner_id"]
            draft["last_editor_name"] = lock["owner_name"]
            saved = self._save_draft(draft)
            return saved

    def add_rows(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self._mutex:
            draft = self._draft()
            players = list(draft.get("players") or [])
            photo_box = dict((draft.get("layout") or {}).get("photo") or {"x": 48, "y": 135, "width": 306, "height": 440})
            for _ in range(int(payload.get("count") or 1)):
                players.append(
                    {
                        "id": str(uuid4()),
                        "fullName": "",
                        "dob": "",
                        "club": "",
                        "photoUrl": "",
                        "originalPhotoUrl": "",
                        "photoBox": dict(photo_box),
                    }
                )
            draft["players"] = players
            draft["last_editor_id"] = str(payload.get("owner_id") or "")
            draft["last_editor_name"] = str(payload.get("owner_name") or "Operator")
            return self._save_draft(draft)

    def delete_row(self, payload: dict[str, Any]) -> dict[str, Any]:
        workspace_id = str(payload.get("workspace_id") or "sports-default")
        row_id = str(payload.get("row_id") or "")
        owner_id = str(payload.get("owner_id") or "")
        with self._mutex:
            self._clean_expired()
            locked = [
                lock
                for lock in self._locks.values()
                if lock["workspace_id"] == workspace_id and lock["row_id"] == row_id and lock["owner_id"] != owner_id
            ]
            if locked:
                raise CollaborationConflict(f"{locked[0]['owner_name']} is editing this row")
            draft = self._draft()
            draft["players"] = [item for item in list(draft.get("players") or []) if str(item.get("id")) != row_id]
            for key in [key for key in self._locks if key[0] == workspace_id and key[1] == row_id]:
                self._locks.pop(key, None)
            return self._save_draft(draft)

    def save_meta(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self._mutex:
            draft = self._draft()
            if payload.get("layout") is not None:
                current_photo_box = (draft.get("layout") or {}).get("photo")
                draft["layout"] = payload["layout"]
                photo_box = payload["layout"].get("photo") if isinstance(payload["layout"], dict) else None
                if isinstance(photo_box, dict) and photo_box != current_photo_box:
                    for player in draft.get("players") or []:
                        player["photoBox"] = dict(photo_box)
            if payload.get("settings") is not None:
                draft["settings"] = payload["settings"]
            if payload.get("default_club") is not None:
                draft["default_club"] = str(payload["default_club"]).upper()
            draft["last_editor_id"] = str(payload.get("owner_id") or "")
            draft["last_editor_name"] = str(payload.get("owner_name") or "Operator")
            return self._save_draft(draft)


sports_collaboration_service = SportsCollaborationService()
