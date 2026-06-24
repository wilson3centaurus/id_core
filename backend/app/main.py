from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes.dashboard import router as dashboard_router
from app.api.routes.generation import router as generation_router
from app.api.routes.records import router as records_router
from app.api.routes.templates import router as templates_router
from app.api.routes.uploads import router as uploads_router
from app.core.config import settings
from app.core.paths import CONFIGS_DIR, OUTPUTS_DIR, PROJECT_DIR, TEMPLATES_DIR, UPLOADS_DIR, ensure_project_dirs


ensure_project_dirs()

app = FastAPI(title=settings.app_name, version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin, "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(dashboard_router, prefix=settings.api_prefix)
app.include_router(uploads_router, prefix=settings.api_prefix)
app.include_router(templates_router, prefix=settings.api_prefix)
app.include_router(generation_router, prefix=settings.api_prefix)
app.include_router(records_router, prefix=settings.api_prefix)

app.mount("/outputs", StaticFiles(directory=OUTPUTS_DIR), name="outputs")
app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")
app.mount("/templates", StaticFiles(directory=TEMPLATES_DIR), name="templates")
app.mount("/configs", StaticFiles(directory=CONFIGS_DIR), name="configs")


@app.get("/")
def read_root() -> dict[str, str]:
    return {"status": "ok", "app": settings.app_name, "project_dir": str(PROJECT_DIR)}
