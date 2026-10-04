# IDCore Studio

IDCore Studio is a school ID card generation platform built with a FastAPI backend and a React plus Tailwind frontend. It automates student data ingestion, photo matching, template-based compositing, and high-quality PNG exports.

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

## Documentation

- [Supabase Sync](docs/SUPABASE_SYNC.md)
- [VPS Deployment Notes](docs/DEPLOY_VPS.md)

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

This supports the common workflow of designing the static card artwork in CorelDRAW and managing variable data rendering in IDCore Studio.

Note: imported PDF elements are treated as a background image after conversion. Full layer-aware editing of native PDF objects inside the browser would be a significantly larger feature.

## Notes

- PDF sheet export is scaffolded for future extension through `reportlab`, but not yet exposed in the UI.
- Student records and image metadata are stored in local SQLite for reliable offline work.
- Supabase sync is optional and runs in the background whenever internet access is available.

## Windows Desktop Build

The project now includes a desktop launcher so the school can run IDCore Studio as a local Windows app without manually starting the backend and frontend.

```powershell
pip install -r requirements-desktop.txt
cd frontend
npm install
npm run build
cd ..
python desktop\launcher.py
```

The launcher starts the FastAPI backend locally, serves the built frontend, opens the app in the browser automatically, and keeps a small local control window open. Runtime data is stored in a local writable folder instead of inside the bundled app files.

For a one-click local launch during development on Windows:

- double-click [desktop/launch_idcore_studio.vbs](desktop/launch_idcore_studio.vbs) for a hidden startup
- or run [desktop/launch_idcore_studio.cmd](desktop/launch_idcore_studio.cmd) if you want the terminal visible

To build the school-laptop release with cloud sync configured:

```powershell
powershell -ExecutionPolicy Bypass -File desktop\build_windows.ps1 -CloudEnvFile C:\path\to\shared.env
```

Distribute `dist-desktop\IDCore-Studio-Windows.zip`, extract the complete folder on each trusted laptop, and run `IDCore Studio.exe`. Work is saved locally under `%LOCALAPPDATA%\IDCore Studio`; when internet is available, the app syncs with Supabase every three minutes. See [Supabase Sync](docs/SUPABASE_SYNC.md) for recovery, logs, and credential handling.

The release also includes `IDCore Live.vbs`. Double-click it to open the shared hosted workspace in a clean Edge or Chrome application window. The separate `IDCore-Live-Windows.zip` is for computers that only need the hosted system. Run `Install IDCore Live.vbs` once to add the live application to the Windows Desktop and Start Menu.

Local and hosted workspaces open directly without a username or password prompt.
