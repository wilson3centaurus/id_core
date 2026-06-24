import os

from pydantic import BaseModel


class AppSettings(BaseModel):
    app_name: str = "NovaID School Card Studio"
    api_prefix: str = "/api"
    default_school_id: str = "default-school"
    max_batch_size: int = 5000
    frontend_origin: str = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")


settings = AppSettings()
