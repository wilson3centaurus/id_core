from pathlib import Path


PROJECT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = PROJECT_DIR / "backend"
TEMPLATES_DIR = PROJECT_DIR / "templates"
TEMPLATE_ASSETS_DIR = TEMPLATES_DIR / "assets"
UPLOADS_DIR = PROJECT_DIR / "uploads"
UPLOADS_STUDENTS_DIR = UPLOADS_DIR / "students"
UPLOADS_PHOTOS_DIR = UPLOADS_DIR / "photos"
UPLOADS_TEMPLATES_DIR = UPLOADS_DIR / "templates"
OUTPUTS_DIR = PROJECT_DIR / "outputs"
OUTPUTS_PNG_DIR = OUTPUTS_DIR / "png"
OUTPUTS_ARCHIVES_DIR = OUTPUTS_DIR / "archives"
OUTPUTS_SAMPLE_DIR = OUTPUTS_DIR / "sample"
CONFIGS_DIR = PROJECT_DIR / "configs"
DATA_DIR = PROJECT_DIR / "data"
LOCAL_DB_PATH = DATA_DIR / "id_core.sqlite3"


def ensure_project_dirs() -> None:
    for path in (
        TEMPLATES_DIR,
        TEMPLATE_ASSETS_DIR,
        UPLOADS_STUDENTS_DIR,
        UPLOADS_PHOTOS_DIR,
        UPLOADS_TEMPLATES_DIR,
        OUTPUTS_PNG_DIR,
        OUTPUTS_ARCHIVES_DIR,
        OUTPUTS_SAMPLE_DIR,
        CONFIGS_DIR,
        DATA_DIR,
    ):
        path.mkdir(parents=True, exist_ok=True)
