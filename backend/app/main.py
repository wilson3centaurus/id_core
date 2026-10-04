from __future__ import annotations

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes.dashboard import router as dashboard_router
from app.api.routes.generation import router as generation_router
from app.api.routes.records import router as records_router
from app.api.routes.templates import router as templates_router
from app.api.routes.uploads import router as uploads_router
from app.api.routes.portraits import router as portraits_router
from app.core.config import settings
from app.core.paths import CONFIGS_DIR, FRONTEND_DIST_DIR, OUTPUTS_DIR, PROJECT_DIR, TEMPLATES_DIR, UPLOADS_DIR, ensure_project_dirs
from app.services.supabase_sync import supabase_sync_service


ensure_project_dirs()

app = FastAPI(title=settings.app_name, version="1.0.0")


@app.on_event("startup")
def start_background_services() -> None:
    if supabase_sync_service.is_configured() and supabase_sync_service.is_runtime_enabled():
        supabase_sync_service.start_background_worker()


@app.on_event("shutdown")
def stop_background_services() -> None:
    supabase_sync_service.stop_background_worker()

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
app.include_router(portraits_router, prefix=settings.api_prefix)

app.mount("/outputs", StaticFiles(directory=OUTPUTS_DIR), name="outputs")
app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")
app.mount("/templates", StaticFiles(directory=TEMPLATES_DIR), name="templates")
app.mount("/configs", StaticFiles(directory=CONFIGS_DIR), name="configs")


@app.get("/api/health", include_in_schema=False)
def healthcheck() -> dict[str, str]:
    return {"status": "ok", "app": settings.app_name, "project_dir": str(PROJECT_DIR)}


if FRONTEND_DIST_DIR.exists():
    @app.get("/", include_in_schema=False)
    def serve_frontend_root() -> FileResponse:
        return FileResponse(FRONTEND_DIST_DIR / "index.html")


    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_frontend_app(full_path: str) -> FileResponse:
        requested_path = FRONTEND_DIST_DIR / full_path
        if full_path and requested_path.exists() and requested_path.is_file():
            return FileResponse(requested_path)
        return FileResponse(FRONTEND_DIST_DIR / "index.html")
else:
    @app.get("/")
    def read_root() -> dict[str, str]:
        return {"status": "ok", "app": settings.app_name, "project_dir": str(PROJECT_DIR)}
