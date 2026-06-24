#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/idcore"
WEB_DIR="/var/www/idcore/current"
RUNTIME_DIRS=(data uploads outputs)
PYTHON_BIN="${PYTHON_BIN:-python3}"
NODE_BIN="${NODE_BIN:-node}"
NPM_BIN="${NPM_BIN:-npm}"

mkdir -p "$APP_DIR" "$WEB_DIR"
for dir in "${RUNTIME_DIRS[@]}"; do
  mkdir -p "$APP_DIR/$dir"
done

if ! id -u idcore >/dev/null 2>&1; then
  useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin idcore
fi

chown -R idcore:www-data "$APP_DIR"

if [ ! -d "$APP_DIR/.venv" ]; then
  "$PYTHON_BIN" -m venv "$APP_DIR/.venv"
fi

source "$APP_DIR/.venv/bin/activate"
pip install --upgrade pip
pip install -r "$APP_DIR/backend/requirements.txt"

cd "$APP_DIR/frontend"
"$NPM_BIN" ci
"$NPM_BIN" run build

rsync -a --delete "$APP_DIR/frontend/dist/" "$WEB_DIR/"
chown -R www-data:www-data /var/www/idcore
chown -R idcore:www-data "$APP_DIR"
chmod -R 775 "$APP_DIR/data" "$APP_DIR/uploads" "$APP_DIR/outputs"

install -m 644 "$APP_DIR/deploy/systemd/idcore-backend.service" /etc/systemd/system/idcore-backend.service
install -m 644 "$APP_DIR/deploy/nginx/idcore.sslip.io.conf" /etc/nginx/sites-available/idcore.sslip.io.conf

if [ ! -L /etc/nginx/sites-enabled/idcore.sslip.io.conf ]; then
  ln -s /etc/nginx/sites-available/idcore.sslip.io.conf /etc/nginx/sites-enabled/idcore.sslip.io.conf
fi

systemctl daemon-reload
systemctl enable idcore-backend
systemctl restart idcore-backend
nginx -t
systemctl reload nginx
