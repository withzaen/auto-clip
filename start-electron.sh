#!/usr/bin/env bash
set -euo pipefail

export PATH="$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1)/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

APP_DIR="/home/zaen/auto-clip"
cd "$APP_DIR"

if [ -f "$APP_DIR/.venv/bin/activate" ]; then
source "$APP_DIR/.venv/bin/activate"
fi

if [ -f "$APP_DIR/env.sh" ]; then
set +u
source "$APP_DIR/env.sh"
set -u
fi

if [ -z "${UI_DEV:-}" ] && [ -d "$APP_DIR/ui" ] && [ ! -f "$APP_DIR/ui/dist/index.html" ]; then
npm --prefix "$APP_DIR/ui" run build
fi

if [ -x "$APP_DIR/ui/node_modules/.bin/electron" ]; then
exec "$APP_DIR/ui/node_modules/.bin/electron" "$APP_DIR/ui/electron/main.cjs"
elif [ -x "$APP_DIR/node_modules/.bin/electron" ]; then
exec "$APP_DIR/node_modules/.bin/electron" "$APP_DIR/ui/electron/main.cjs"
elif command -v electron >/dev/null 2>&1; then
exec electron "$APP_DIR/ui/electron/main.cjs"
else
echo "Electron binary tidak ditemukan. Cek lokasi package.json / dist." >&2
exit 1
fi
