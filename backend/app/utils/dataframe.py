from __future__ import annotations

from pathlib import Path

import pandas as pd


COLUMN_ALIASES = {
    "student name": "student_name",
    "name": "student_name",
    "full name": "student_name",
    "dob": "dob",
    "date of birth": "dob",
    "id number": "id_number",
    "student id": "id_number",
    "validity": "validity",
    "valid until": "validity",
    "class": "student_class",
    "grade": "student_class",
    "student class": "student_class",
    "qr data": "qr_data",
    "optional qr data": "qr_data",
    "qr": "qr_data",
    "image filename": "image_filename",
    "image filename/path": "image_filename",
    "image": "image_filename",
    "image path": "image_filename",
    "photo": "image_filename",
    "photo path": "image_filename",
    "photo number": "photo_ref",
    "photo ref": "photo_ref",
    "picture number": "photo_ref",
    "camera number": "photo_ref",
    "image number": "photo_ref",
    "img number": "photo_ref",
    "comment": "comment",
    "comments": "comment",
}


def load_student_dataframe(file_path: Path, require_class: bool = True, require_identity: bool = True) -> pd.DataFrame:
    if file_path.suffix.lower() in {".xlsx", ".xls"}:
        dataframe = pd.read_excel(file_path)
    else:
        dataframe = pd.read_csv(file_path)

    dataframe.columns = [normalize_column_name(column) for column in dataframe.columns]
    dataframe = dataframe.rename(columns={column: COLUMN_ALIASES.get(column, column) for column in dataframe.columns})

    required = ["student_name"]
    if require_identity:
        required.extend(["dob", "id_number", "validity"])
    if require_class:
        required.append("student_class")
    missing = [column for column in required if column not in dataframe.columns]
    if missing:
        raise ValueError(f"Dataset is missing required columns: {', '.join(missing)}")

    for optional in ("student_class", "dob", "id_number", "validity", "qr_data", "image_filename", "photo_ref", "comment"):
        if optional not in dataframe.columns:
            dataframe[optional] = ""

    dataframe = dataframe.fillna("")
    return dataframe


def normalize_column_name(value: str) -> str:
    return " ".join(str(value).strip().lower().replace("_", " ").split())
