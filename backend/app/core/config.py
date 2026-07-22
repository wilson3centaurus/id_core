import os
from pathlib import Path

from pydantic import BaseModel

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover - optional during bootstrap
    load_dotenv = None


if load_dotenv:
    runtime_root = os.getenv("IDCORE_RUNTIME_ROOT", "").strip()
    env_candidates = [
        Path(runtime_root) / "cloud-sync.env" if runtime_root else None,
        Path(__file__).resolve().parents[3] / ".env",
        Path(os.getenv("IDCORE_SHARED_ENV_FILE", "")) if os.getenv("IDCORE_SHARED_ENV_FILE") else None,
        Path(r"C:\Users\XO\Desktop\icecream-erp\.env"),
    ]
    for env_path in env_candidates:
        if env_path and env_path.exists():
            load_dotenv(env_path, override=False)


class AppSettings(BaseModel):
    app_name: str = "IDCore Studio"
    api_prefix: str = "/api"
    default_school_id: str = "default-school"
    max_batch_size: int = 5000
    frontend_origin: str = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")
    supabase_url: str = os.getenv("SUPABASE_URL", os.getenv("NEXT_PUBLIC_SUPABASE_URL", ""))
    supabase_anon_key: str = os.getenv("SUPABASE_ANON_KEY", os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", ""))
    supabase_service_role_key: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    supabase_schema: str = os.getenv("SUPABASE_SCHEMA", "id_core")
    supabase_images_bucket: str = os.getenv("SUPABASE_IMAGES_BUCKET", "idcore-images")
    supabase_backups_bucket: str = os.getenv("SUPABASE_BACKUPS_BUCKET", "idcore-backups")


settings = AppSettings()
