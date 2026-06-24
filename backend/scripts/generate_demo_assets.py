from __future__ import annotations

import shutil
from pathlib import Path

from PIL import Image, ImageDraw

from app.core.paths import CONFIGS_DIR, OUTPUTS_SAMPLE_DIR, TEMPLATE_ASSETS_DIR, UPLOADS_PHOTOS_DIR, UPLOADS_STUDENTS_DIR, ensure_project_dirs
from app.services.generation_service import generation_manager
from app.services.image_ops import load_font
from app.services.template_service import template_service


STUDENTS = [
    {"student_name": "Valdermac Kalukwete", "dob": "09/06/2008", "id_number": "63-2592441D75", "validity": "2026-2027", "student_class": "Form 4", "qr_data": "", "image_filename": "student_001.png", "accent": "#86EFAC"},
    {"student_name": "Tatenda Nyamande", "dob": "14/03/2009", "id_number": "52-1182304A14", "validity": "2026-2027", "student_class": "Form 3", "qr_data": "", "image_filename": "student_002.png", "accent": "#A7F3D0"},
    {"student_name": "Rutendo Moyo", "dob": "22/11/2008", "id_number": "41-7241938B20", "validity": "2026-2027", "student_class": "Form 4", "qr_data": "", "image_filename": "student_003.png", "accent": "#BFDBFE"},
]


def draw_logo_box(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], side: str) -> None:
    green = "#04733A"
    yellow = "#F2DE00"
    left, top, right, bottom = box
    draw.rounded_rectangle(box, radius=24, fill="white", outline=green, width=4)

    if side == "left":
        draw.ellipse((left + 18, top + 18, right - 18, bottom - 18), outline=green, width=3)
        center_x = (left + right) // 2
        center_y = (top + bottom) // 2
        for offset in range(-4, 5):
            draw.line((center_x - 44, center_y + offset * 8, center_x + 34, center_y - 18), fill=green, width=3)
        draw.line((center_x - 28, center_y - 50, center_x + 22, center_y + 46), fill=yellow, width=8)
        font = load_font("DejaVuSans-Bold.ttf", 18)
        draw.text((left + 34, bottom - 34), "ZIMFEP", fill=green, font=font)
    else:
        shield = [(left + 42, top + 20), (right - 42, top + 20), (right - 30, bottom - 40), ((left + right) // 2, bottom - 14), (left + 30, bottom - 40)]
        draw.polygon(shield, fill=green, outline=yellow)
        draw.rectangle((left + 56, top + 54, right - 56, top + 102), fill="#B91C1C")
        draw.text((left + 63, top + 34), "RHS", fill=yellow, font=load_font("DejaVuSans-Bold.ttf", 20))
        draw.line((left + 54, bottom - 54, right - 54, top + 60), fill=yellow, width=5)
        draw.line((left + 54, top + 60, right - 54, bottom - 54), fill=yellow, width=5)


def draw_watermark(draw: ImageDraw.ImageDraw) -> None:
    color = (120, 120, 120, 70)
    hub = (718, 338)
    for index in range(12):
        start_x = hub[0]
        start_y = hub[1]
        end_x = hub[0] + int(118 * __import__("math").cos(index * 0.43))
        end_y = hub[1] + int(118 * __import__("math").sin(index * 0.43))
        draw.line((start_x, start_y, end_x, end_y), fill=color, width=12)
    draw.ellipse((hub[0] - 36, hub[1] - 36, hub[0] + 36, hub[1] + 36), outline=color, width=10)
    draw.polygon([(654, 286), (706, 250), (780, 310), (736, 362)], outline=color, fill=None, width=8)


def build_reference_background(background_path: Path) -> None:
    width, height = 1050, 650
    image = Image.new("RGBA", (width, height), "#F7F7F4")
    draw = ImageDraw.Draw(image)

    green = "#04733A"
    yellow = "#F2DE00"
    dark = "#101010"

    draw.rounded_rectangle((26, 26, width - 26, height - 26), radius=32, fill="#FAFAF8", outline=green, width=4)
    draw_logo_box(draw, (48, 28, 226, 178), "left")
    draw_logo_box(draw, (878, 28, 1048 - 48, 178), "right")
    draw.rectangle((218, 28, 880, 112), fill=green)

    title_font = load_font("DejaVuSans-Bold.ttf", 35)
    subtitle_font = load_font("DejaVuSerif-Italic.ttf", 18)
    heading_font = load_font("DejaVuSans-Bold.ttf", 24)
    draw.text((510 - draw.textbbox((0, 0), "RUSUNUNGUKO ZIMFEP HIGH SCHOOL", font=title_font)[2] / 2, 42), "RUSUNUNGUKO ZIMFEP HIGH SCHOOL", fill="white", font=title_font)
    draw.text((480, 92), "DISCIPLINE & INTEGRITY", fill=yellow, font=subtitle_font)

    school_card_font = load_font("DejaVuSans-Bold.ttf", 22)
    card_label = "SCHOOL IDENTIFICATION CARD"
    bbox = draw.textbbox((0, 0), card_label, font=school_card_font)
    draw.text(((width - (bbox[2] - bbox[0])) / 2, 130), card_label, fill=green, font=school_card_font)

    for x in range(0, width, 56):
        draw.line((x, 0, x, height), fill=(170, 170, 170, 40), width=1)
    for y in range(0, height, 56):
        draw.line((0, y, width, y), fill=(170, 170, 170, 40), width=1)

    draw_watermark(draw)

    photo_outline = (108, 192, 352, 436)
    draw.ellipse(photo_outline, outline=green, width=3)

    label_font = load_font("DejaVuSans-Bold.ttf", 24)
    draw.text((410, 200), "NAME :", fill=dark, font=label_font)
    draw.text((410, 284), "ID NO :", fill=dark, font=label_font)
    draw.text((410, 366), "D.O.B :", fill=dark, font=label_font)

    footer_top = 512
    wave_points = [
        (26, footer_top),
        (118, 548),
        (244, 560),
        (370, 542),
        (520, 506),
        (680, 472),
        (834, 452),
        (1024, 474),
        (1024, 624),
        (26, 624),
    ]
    draw.polygon(wave_points, fill=green)
    yellow_points = [
        (26, 534),
        (160, 566),
        (312, 562),
        (484, 526),
        (650, 488),
        (812, 454),
        (1024, 486),
        (1024, 506),
        (26, 558),
    ]
    draw.line(yellow_points, fill=yellow, width=10)

    signature_font = load_font("DejaVuSans-Bold.ttf", 20)
    script_font = load_font("DejaVuSerif-Italic.ttf", 30)
    draw.line((708, 526, 1004, 526), fill=(255, 255, 255, 180), width=3)
    draw.text((774, 538), "HEADMASTER SIGNATURE", fill="white", font=signature_font)
    draw.text((772, 478), "Mhere", fill="#7FE3BA", font=script_font)

    draw.text((404, 470), "Valid from", fill=green, font=load_font("DejaVuSerif-Italic.ttf", 22))

    image.save(background_path, format="PNG")


def build_demo_photo(student: dict, photo_path: Path) -> None:
    width, height = 900, 1200
    image = Image.new("RGBA", (width, height), "#D8DEE3")
    draw = ImageDraw.Draw(image)
    accent = student["accent"]
    draw.rectangle((0, 0, width, height), fill="#D5DEE6")
    draw.ellipse((222, 126, 678, 562), fill="#5B4638")
    draw.rounded_rectangle((170, 498, 730, 1144), radius=220, fill=accent)
    draw.polygon([(278, 562), (622, 562), (544, 812), (356, 812)], fill="#203D2B")
    draw.line((452, 562, 452, 812), fill="#E9E7DD", width=18)
    draw.text((160, 968), student["student_name"], fill="#0F172A", font=load_font("DejaVuSans-Bold.ttf", 34))
    image.save(photo_path, format="PNG")


def seed_upload_dataset() -> None:
    source_path = CONFIGS_DIR / "sample_students.csv"
    target_path = UPLOADS_STUDENTS_DIR / "demo_students.csv"
    shutil.copy2(source_path, target_path)


def generate_sample_cards() -> None:
    template = template_service.load_template("rusununguko_reference")
    sample_output_dir = OUTPUTS_SAMPLE_DIR
    sample_output_dir.mkdir(parents=True, exist_ok=True)

    for student in STUDENTS:
        output_path = generation_manager._render_student_card(template, student, "demo", sample_output_dir)
        desired_path = sample_output_dir / f"sample_{student['id_number'].lower().replace('-', '_')}.png"
        if output_path != desired_path:
            output_path.replace(desired_path)


def main() -> None:
    ensure_project_dirs()
    TEMPLATE_ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    (UPLOADS_PHOTOS_DIR / "demo").mkdir(parents=True, exist_ok=True)

    build_reference_background(TEMPLATE_ASSETS_DIR / "rusununguko-reference.png")
    for student in STUDENTS:
        build_demo_photo(student, UPLOADS_PHOTOS_DIR / "demo" / student["image_filename"])

    seed_upload_dataset()
    generate_sample_cards()


if __name__ == "__main__":
    main()
