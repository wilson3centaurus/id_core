import os
import shutil
import sys
from pathlib import Path


def _resolve_bundle_root() -> Path:
    frozen_bundle = getattr(sys, "_MEIPASS", None)
    if frozen_bundle:
        return Path(frozen_bundle).resolve()
    return Path(__file__).resolve().parents[3]


BUNDLE_ROOT = Path(os.getenv("IDCORE_BUNDLE_ROOT", _resolve_bundle_root())).resolve()
PROJECT_DIR = Path(os.getenv("IDCORE_RUNTIME_ROOT", BUNDLE_ROOT)).resolve()
BACKEND_DIR = Path(__file__).resolve().parents[1]
FRONTEND_DIST_DIR = BUNDLE_ROOT / "frontend" / "dist"
TEMPLATES_DIR = PROJECT_DIR / "templates"
TEMPLATE_ASSETS_DIR = TEMPLATES_DIR / "assets"
UPLOADS_DIR = PROJECT_DIR / "uploads"
UPLOADS_STUDENTS_DIR = UPLOADS_DIR / "students"
UPLOADS_PHOTOS_DIR = UPLOADS_DIR / "photos"
UPLOADS_PHOTOS_LIBRARY_DIR = UPLOADS_PHOTOS_DIR / "library"
UPLOADS_REPORTS_DIR = UPLOADS_DIR / "reports"
UPLOADS_SPORTS_DIR = UPLOADS_DIR / "sports"
UPLOADS_TEMPLATES_DIR = UPLOADS_DIR / "templates"
OUTPUTS_DIR = PROJECT_DIR / "outputs"
OUTPUTS_PNG_DIR = OUTPUTS_DIR / "png"
OUTPUTS_ARCHIVES_DIR = OUTPUTS_DIR / "archives"
OUTPUTS_SAMPLE_DIR = OUTPUTS_DIR / "sample"
CONFIGS_DIR = PROJECT_DIR / "configs"
DATA_DIR = PROJECT_DIR / "data"
LOCAL_DB_PATH = DATA_DIR / "id_core.sqlite3"
BUNDLED_TEMPLATES_DIR = BUNDLE_ROOT / "templates"
BUNDLED_UPLOADS_DIR = BUNDLE_ROOT / "uploads"
BUNDLED_CONFIGS_DIR = BUNDLE_ROOT / "configs"
BUNDLED_OUTPUTS_DIR = BUNDLE_ROOT / "outputs"


def _copy_missing(source: Path, target: Path) -> None:
    if not source.exists():
        return
    if source.is_file():
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
        return
    for item in source.rglob("*"):
        relative = item.relative_to(source)
        destination = target / relative
        if item.is_dir():
            destination.mkdir(parents=True, exist_ok=True)
            continue
        if not destination.exists():
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(item, destination)


def seed_runtime_files() -> None:
    if PROJECT_DIR == BUNDLE_ROOT:
        return
    _copy_missing(BUNDLED_TEMPLATES_DIR, TEMPLATES_DIR)
    _copy_missing(BUNDLED_CONFIGS_DIR, CONFIGS_DIR)
    _copy_missing(BUNDLED_UPLOADS_DIR / "photos" / "demo", UPLOADS_PHOTOS_DIR / "demo")
    _copy_missing(BUNDLED_OUTPUTS_DIR / "sample", OUTPUTS_SAMPLE_DIR)


def ensure_project_dirs() -> None:
    for path in (
        TEMPLATES_DIR,
        TEMPLATE_ASSETS_DIR,
        UPLOADS_STUDENTS_DIR,
        UPLOADS_PHOTOS_DIR,
        UPLOADS_PHOTOS_LIBRARY_DIR,
        UPLOADS_REPORTS_DIR,
        UPLOADS_SPORTS_DIR,
        UPLOADS_TEMPLATES_DIR,
        OUTPUTS_PNG_DIR,
        OUTPUTS_ARCHIVES_DIR,
        OUTPUTS_SAMPLE_DIR,
        CONFIGS_DIR,
        DATA_DIR,
    ):
        path.mkdir(parents=True, exist_ok=True)
    seed_runtime_files()
