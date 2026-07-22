# Supabase Sync

IDCore Studio keeps a local SQLite database as the day-to-day source of truth while syncing students, classes, settings, layouts, base images, and archived image versions to the shared Supabase server in the background.

## What syncs

- `classes`
- `students`
- `image_assets`
- `app_settings`
- deletion tombstones, so deletes reach the other laptops
- archived image files into the `idcore-images` bucket
- the ID and report base images and their saved measurements

The desktop app keeps working offline. When the machine is online, the backend sync worker pushes local changes and pulls newer remote changes back down. A new laptop can rebuild its local database and image library from the cloud.

## Required environment

The backend reads these values from `.env`, `IDCORE_SHARED_ENV_FILE`, or the shared fallback env file:

```env
SUPABASE_URL=https://api.robokorda.duckdns.org
SUPABASE_SERVICE_ROLE_KEY=...
SUPABASE_SCHEMA=id_core
SUPABASE_IMAGES_BUCKET=idcore-images
IDCORE_SYNC_INTERVAL_SECONDS=180
```

`SUPABASE_URL` can also come from `NEXT_PUBLIC_SUPABASE_URL` if that is what already exists in the shared env file.

## One-time server bootstrap

Run the SQL in [deploy/sql/supabase_id_core_bootstrap.sql](../deploy/sql/supabase_id_core_bootstrap.sql) against the shared Supabase PostgreSQL instance.

That script:

- creates the `id_core` schema
- safely appends `id_core` to PostgREST schema visibility
- creates sync tables
- enables RLS
- limits table access to `service_role`

This is intentionally additive so it does not disturb the other projects on the same Supabase VPS.

## Desktop behavior

- local SQLite remains the live working database
- sync status is visible in Settings
- `Run sync now` triggers an immediate push/pull cycle
- background sync starts immediately and repeats every 180 seconds when Supabase credentials are available
- incremental sync is used normally, with a full reconciliation once per day
- failed cloud requests are logged and never stop normal local work
- last-write-wins conflict handling uses each record's `updated_at`

Runtime files are stored under `%LOCALAPPDATA%\IDCore Studio`:

- database: `data\id_core.sqlite3`
- images and base files: `uploads\`
- cloud configuration: `cloud-sync.env`
- sync diagnostics: `logs\cloud-sync.log`

## Build and install the Windows release

Build a distributable ZIP from the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File desktop\build_windows.ps1 -CloudEnvFile C:\path\to\shared.env
```

The build creates `dist-desktop\IDCore-Studio-Windows.zip`. On each school laptop:

1. Extract the whole ZIP to a permanent folder.
2. Keep `cloud-sync.env` beside `IDCore Studio.exe` for the first launch.
3. Run `IDCore Studio.exe`.

On first launch, the app provisions the cloud configuration into the laptop's local runtime folder. Do not distribute the ZIP publicly: `cloud-sync.env` contains the Supabase service-role credential and is intended only for trusted school computers.

## Notes

- image archive entries are versioned locally first, then uploaded to Supabase storage
- if the cloud side is unavailable, the desktop app still runs normally
- Settings shows the last attempt, last successful sync, interval, and pending records

## Related docs

- [README.md](../README.md)
- [docs/DEPLOY_VPS.md](DEPLOY_VPS.md)
