#!/bin/bash
# Le site public tourne via node server.js (port 3010), pas via Passenger.
# Démarre le processus s'il est absent, ou le redémarre proprement s'il tourne déjà dans APP_DIR.
set -euo pipefail

APP_DIR="${1:-$HOME/wab-infos/apps/web}"
NODE_BIN="/opt/alt/alt-nodejs20/root/usr/bin/node"
if [ ! -x "${NODE_BIN}" ]; then
  NODE_BIN="$HOME/nodevenv/wab-infos/apps/web/20/bin/node"
fi

target_pid=""
for candidate in $(ps -u "$(whoami)" -o pid=,cmd= | awk '/node .*server\.js/ || /node server\.js/ {print $1}'); do
  cwd="$(readlink "/proc/${candidate}/cwd" 2>/dev/null || true)"
  if [ "${cwd}" = "${APP_DIR}" ]; then
    target_pid="${candidate}"
    break
  fi
done

if [ -n "${target_pid}" ]; then
  kill "${target_pid}" 2>/dev/null || true
  for _ in 1 2 3 4; do
    if ! kill -0 "${target_pid}" 2>/dev/null; then
      break
    fi
    sleep 1
  done
  if kill -0 "${target_pid}" 2>/dev/null; then
    kill -9 "${target_pid}" 2>/dev/null || true
    sleep 1
  fi
  cd "${APP_DIR}"
  NODE_ENV=production PORT=3010 nohup "${NODE_BIN}" server.js >> server-restart.log 2>&1 < /dev/null &
  echo "web-node-restarted:$!"
else
  cd "${APP_DIR}"
  NODE_ENV=production PORT=3010 nohup "${NODE_BIN}" server.js >> server-restart.log 2>&1 < /dev/null &
  echo "web-node-started:$!"
fi
