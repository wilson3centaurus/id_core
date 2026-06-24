# VPS Deployment

This project can run on a Linux VPS with:

- Nginx for the frontend and reverse proxy
- FastAPI behind `uvicorn`
- systemd for process management
- GitHub Actions for push-to-deploy automation
- Local runtime data kept on the VPS between deploys

## Live URL

The deployment templates in this repo target:

- `http://idcore.178.238.227.229.sslip.io`

This is a temporary DNS shortcut that resolves automatically to the VPS IP. It can be replaced later with a custom domain.

## Server layout

- App source: `/opt/idcore`
- Python venv: `/opt/idcore/.venv`
- Frontend build served from: `/var/www/idcore/current`
- Backend port: `127.0.0.1:8100`

## One-time server setup

```bash
apt update
apt install -y python3-venv python3-pip nginx rsync sqlite3
```

Then copy the project to `/opt/idcore`, make the deploy script executable, and run:

```bash
chmod +x /opt/idcore/deploy/scripts/deploy_server.sh
/opt/idcore/deploy/scripts/deploy_server.sh
```

## GitHub Actions deploy

Add these repository secrets:

- `VPS_HOST`
- `VPS_USER`
- `VPS_PASSWORD`

Then pushing to `main` triggers `.github/workflows/deploy-vps.yml`.

That workflow uploads code and template assets only. Student photos, generated PNGs, and the SQLite database stay on the VPS so a deploy does not wipe live records.

This password-based deploy is the quickest way to get automated releases going. Once the server is stable again, it is worth switching the workflow to an SSH deploy key.

## Backups

The backup script:

- creates a compressed archive
- keeps only the most recent 20 days locally
- can upload to Google Drive through `rclone`

Files:

- `deploy/scripts/backup_to_gdrive.sh`
- `deploy/systemd/idcore-backup.service`
- `deploy/systemd/idcore-backup.timer`

Enable it on the server with:

```bash
chmod +x /opt/idcore/deploy/scripts/backup_to_gdrive.sh
install -m 644 /opt/idcore/deploy/systemd/idcore-backup.service /etc/systemd/system/idcore-backup.service
install -m 644 /opt/idcore/deploy/systemd/idcore-backup.timer /etc/systemd/system/idcore-backup.timer
systemctl daemon-reload
systemctl enable --now idcore-backup.timer
```

## Google Drive note

Google Drive backup is possible, but it needs a one-time `rclone config` using your Google account or a service account you control.
