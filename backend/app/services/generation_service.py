from __future__ import annotations

import asyncio
import zipfile
from pathlib import Path
from uuid import uuid4

from PIL import Image, ImageDraw

from app.core.paths import OUTPUTS_ARCHIVES_DIR, OUTPUTS_PNG_DIR, PROJECT_DIR, UPLOADS_PHOTOS_DIR, UPLOADS_STUDENTS_DIR
from app.models.schemas import GeneratedFile, GenerationRequest, JobStatus, TemplateConfig
from app.services.image_ops import apply_shape_mask, build_missing_photo, load_font, prepare_profile_image
from app.services.template_service import template_service
from app.utils.dataframe import load_student_dataframe


class GenerationManager:
    def __init__(self) -> None:
        self.jobs: dict[str, JobStatus] = {}

    def list_recent_jobs(self) -> list[JobStatus]:
        return list(self.jobs.values())[-5:][::-1]

    def get_job(self, job_id: str) -> JobStatus:
        return self.jobs[job_id]

    def create_job(self, request: GenerationRequest) -> JobStatus:
        job_id = uuid4().hex
        job = JobStatus(id=job_id, state="queued", message="Queued for generation")
        self.jobs[job_id] = job
        asyncio.create_task(asyncio.to_thread(self._run_job, request, job_id))
        return job

    def _run_job(self, request: GenerationRequest, job_id: str) -> None:
        job = self.jobs[job_id]
        try:
            template = template_service.load_template(request.template_id)
            dataset_path = self._resolve_dataset_path(request.dataset_id)
            dataframe = load_student_dataframe(dataset_path)

            total = len(dataframe.index)
            job.state = "running"
            job.total = total
            job.message = "Rendering ID cards"

            output_folder = OUTPUTS_PNG_DIR / (request.output_name or f"job_{job_id[:8]}")
            output_folder.mkdir(parents=True, exist_ok=True)

            generated_files: list[GeneratedFile] = []
            errors: list[str] = []

            for index, row in dataframe.iterrows():
                try:
                    output_path = self._render_student_card(template, row.to_dict(), request.photo_collection_id, output_folder)
                    generated_files.append(
                        GeneratedFile(
                            name=output_path.name,
                            url=self._public_url(output_path),
                            student_name=str(row.get("student_name", "")),
                            student_id=str(row.get("id_number", "")),
                        )
                    )
                except Exception as exc:
                    error_message = f"{row.get('student_name', 'Unknown Student')}: {exc}"
                    errors.append(error_message)
                    if request.skip_missing_photos:
                        continue
                finally:
                    job.completed = index + 1
                    job.progress = round(((index + 1) / max(total, 1)) * 100, 2)

            zip_url = None
            if request.include_zip:
                archive_path = OUTPUTS_ARCHIVES_DIR / f"{output_folder.name}.zip"
                self._zip_folder(output_folder, archive_path)
                zip_url = self._public_url(archive_path)

            job.state = "completed"
            job.message = f"Generated {len(generated_files)} cards"
            job.outputs = generated_files
            job.zip_url = zip_url
            job.errors = errors
        except Exception as exc:
            job.state = "failed"
            job.message = str(exc)
            job.errors.append(str(exc))

    def _resolve_dataset_path(self, dataset_id: str) -> Path:
        dataset_path = UPLOADS_STUDENTS_DIR / dataset_id
        if dataset_path.exists():
            return dataset_path
        matches = list(UPLOADS_STUDENTS_DIR.glob(f"*{dataset_id}*"))
        if not matches:
            raise FileNotFoundError(f"Dataset '{dataset_id}' not found")
        return matches[0]

    def _render_student_card(self, template: TemplateConfig, student: dict, photo_collection_id: str, output_folder: Path) -> Path:
        background_path = PROJECT_DIR / template.background_image
        background = Image.open(background_path).convert("RGBA")
        scaled_size = (template.canvas_width * template.output_scale, template.canvas_height * template.output_scale)
        background = background.resize(scaled_size, Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", scaled_size, (0, 0, 0, 0))
        canvas.alpha_composite(background)
        draw = ImageDraw.Draw(canvas)

        photo_slot = template.photo
        photo_width = photo_slot.width * template.output_scale
        photo_height = photo_slot.height * template.output_scale
        photo = self._resolve_photo(student, photo_collection_id, photo_width, photo_height)
        photo = apply_shape_mask(photo, photo_slot.shape, photo_slot.radius * template.output_scale)
        canvas.alpha_composite(photo, (photo_slot.x * template.output_scale, photo_slot.y * template.output_scale))

        for field in template.fields:
            value = str(student.get(field.key, ""))
            if field.uppercase:
                value = value.upper()
            font = load_font(field.font_family, field.font_size * template.output_scale)
            max_width = field.width * template.output_scale
            text_box = draw.textbbox((0, 0), value, font=font)
            text_width = text_box[2] - text_box[0]

            if field.align == "center":
                x = field.x * template.output_scale + max((max_width - text_width) // 2, 0)
            elif field.align == "right":
                x = field.x * template.output_scale + max(max_width - text_width, 0)
            else:
                x = field.x * template.output_scale

            y = field.y * template.output_scale
            draw.text((x, y), value, fill=field.color, font=font)

        qr_value = student.get("qr_data") or student.get("id_number") or student.get("student_name")
        if template.qr.enabled and qr_value:
            qr_image = self._make_qr(str(qr_value), template.qr.size * template.output_scale)
            canvas.alpha_composite(qr_image, (template.qr.x * template.output_scale, template.qr.y * template.output_scale))

        output_name = f"{student.get('id_number', uuid4().hex[:8])}.png"
        output_path = output_folder / output_name
        canvas.save(output_path, format="PNG", optimize=True)
        return output_path

    def _resolve_photo(self, student: dict, photo_collection_id: str, width: int, height: int) -> Image.Image:
        photo_dir = UPLOADS_PHOTOS_DIR / photo_collection_id
        candidates = [
            str(student.get("image_filename", "")).strip(),
            f"{student.get('id_number', '')}.png",
            f"{student.get('id_number', '')}.jpg",
            f"{student.get('id_number', '')}.jpeg",
        ]

        for candidate in candidates:
            if not candidate:
                continue
            candidate_path = photo_dir / candidate
            if candidate_path.exists():
                return prepare_profile_image(candidate_path, width, height)
            fuzzy_matches = list(photo_dir.glob(f"{Path(candidate).stem}.*"))
            if fuzzy_matches:
                return prepare_profile_image(fuzzy_matches[0], width, height)

        return build_missing_photo(width, height, str(student.get("student_name", "Student")))

    def _make_qr(self, value: str, size: int) -> Image.Image:
        try:
            import qrcode

            qr = qrcode.QRCode(border=1, box_size=8)
            qr.add_data(value)
            qr.make(fit=True)
            image = qr.make_image(fill_color="black", back_color="white").convert("RGBA")
            return image.resize((size, size), Image.Resampling.NEAREST)
        except ModuleNotFoundError:
            image = Image.new("RGBA", (size, size), "white")
            draw = ImageDraw.Draw(image)
            cells = 21
            cell_size = max(size // cells, 2)
            for row in range(cells):
                for column in range(cells):
                    if (row * 3 + column * 5 + len(value)) % 7 < 3:
                        draw.rectangle(
                            (
                                column * cell_size,
                                row * cell_size,
                                (column + 1) * cell_size,
                                (row + 1) * cell_size,
                            ),
                            fill="black",
                        )
            return image

    def _zip_folder(self, folder: Path, archive_path: Path) -> None:
        archive_path.parent.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as zip_file:
            for file_path in sorted(folder.glob("*.png")):
                zip_file.write(file_path, arcname=file_path.name)

    def _public_url(self, path: Path) -> str:
        relative = path.relative_to(PROJECT_DIR).as_posix()
        return f"/{relative}"


generation_manager = GenerationManager()
