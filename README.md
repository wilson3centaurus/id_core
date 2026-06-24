# NovaID School Card Studio

NovaID is a SaaS-grade school ID card generation platform built with a FastAPI backend and a React plus Tailwind frontend. It automates student data ingestion, photo matching, template-based compositing, and high-quality PNG exports.

## Stack

- Backend: FastAPI, Pillow, Pandas, qrcode, reportlab
- Frontend: React, Vite, TailwindCSS, Framer Motion, shadcn/ui-style components
- Storage: Filesystem-first architecture with JSON template configs

## Project Structure

```text
backend/          FastAPI services, routers, rendering engine
frontend/         React dashboard application
templates/        Background images and template JSON files
uploads/          Student datasets, photo collections, uploaded backgrounds
outputs/          Generated PNGs, archives, and demo output
configs/          Sample CSV files and environment examples
```

## Backend Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

The API will be available at `http://localhost:8000` and docs at `http://localhost:8000/docs`.

## Frontend Setup

```powershell
cd frontend
npm install
npm run dev
```

The frontend runs at `http://localhost:5173` and expects the backend URL from `VITE_API_BASE_URL`. By default it points to `http://localhost:8000`.

## Demo Assets

- Sample CSV: `configs/sample_students.csv`
- Sample template JSON: `templates/default_school_modern.json`
- Demo photos: `uploads/photos/demo/`
- Sample generated ID: `outputs/sample/sample_stu_001.png`

## Key Capabilities

- Upload CSV or Excel student datasets
- Upload photo collections and background images
- Import a CorelDRAW-exported PDF as a template background and auto-create a starter template
- Store multiple reusable templates as JSON
- Visual template editor with draggable fields
- Async batch generation with progress polling
- PNG export and ZIP bundling
- Missing-photo fallback rendering
- Dark/light mode modern admin dashboard

## PDF Template Import

You can export an ID design from CorelDRAW as PDF and import it from the Templates page.

- The system rasterizes page 1 of the PDF into a high-resolution PNG background.
- A starter template JSON is created automatically.
- You then fine-tune dynamic fields like photo, name, ID number, and validity in the template editor.

This supports the common workflow of designing the static card artwork in CorelDRAW and managing variable data rendering in NovaID.

Note: imported PDF elements are treated as a background image after conversion. Full layer-aware editing of native PDF objects inside the browser would be a significantly larger feature.

## Notes

- PDF sheet export is scaffolded for future extension through `reportlab`, but not yet exposed in the UI.
- Jobs are stored in memory for now to keep the project lightweight and future database-ready.
- For production, move job state and file metadata into PostgreSQL or Redis-backed workers.
