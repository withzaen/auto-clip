cat <<'EOF' > /home/zaen/auto-clip/start-auto-clip.sh
#!/usr/bin/env bash
set -e
cd /home/zaen/auto-clip

source .venv/bin/activate
if [ -f env.sh ]; then
  source env.sh
fi

# Jalankan server jika port 8000 belum dipakai
if ! curl -s http://127.0.0.1:8000/api/status >/dev/null 2>&1; then
  uvicorn server:app --host 127.0.0.1 --port 8000 >/tmp/auto-clip-server.log 2>&1 &
  SERVER_PID=$!
  trap 'kill $SERVER_PID 2>/dev/null || true' EXIT
fi

# Jika sudah ada build Electron / web, jalankan sesuai setup Anda
if [ -d "ui" ] && [ -f "ui/package.json" ]; then
  cd ui
  npm run dev -- --open >/tmp/auto-clip-ui.log 2>&1 &
  UI_PID=$!
  trap 'kill $UI_PID ${SERVER_PID:-} 2>/dev/null || true' EXIT
  wait
else
  xdg-open http://127.0.0.1:8000 >/dev/null 2>&1 || true
  wait ${SERVER_PID:-}
fi
EOF

chmod +x /home/zaen/auto-clip/start-auto-clip.sh
