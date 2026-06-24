from __future__ import annotations

import json
from pathlib import Path

from app.core.paths import TEMPLATES_DIR
from app.models.schemas import TemplateConfig


class TemplateService:
    def list_templates(self) -> list[TemplateConfig]:
        templates: list[TemplateConfig] = []
        for file_path in sorted(TEMPLATES_DIR.glob("*.json")):
            try:
                templates.append(self.load_template(file_path.stem))
            except Exception:
                continue
        return templates

    def load_template(self, template_id: str) -> TemplateConfig:
        file_path = TEMPLATES_DIR / f"{template_id}.json"
        data = json.loads(file_path.read_text(encoding="utf-8"))
        return TemplateConfig.model_validate(data)

    def save_template(self, template: TemplateConfig) -> TemplateConfig:
        file_path = TEMPLATES_DIR / f"{template.id}.json"
        file_path.write_text(template.model_dump_json(indent=2), encoding="utf-8")
        return template


template_service = TemplateService()
