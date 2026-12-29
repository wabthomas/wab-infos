#!/bin/bash
# Watchdog automatique du site public (port 3010).
# Vérifie http://127.0.0.1:3010/ ; en cas d'arrêt, relance apps/web et envoie une alerte admin.
set -uo pipefail

REPO_DIR="$HOME/wab-infos"
APP_DIR="${1:-$REPO_DIR/apps/web}"
STATE_FILE="$HOME/tmp/wab-watchdog-last-alert"
LOCK_FILE="$HOME/tmp/wab-watchdog.lock"
NODE_BIN="/opt/alt/alt-nodejs20/root/usr/bin/node"
if [ ! -x "${NODE_BIN}" ]; then
  NODE_BIN="$HOME/nodevenv/wab-infos/apps/web/20/bin/node"
fi

mkdir -p "$HOME/tmp" "$REPO_DIR/logs"

# Évite deux exécutions simultanées
if [ -f "${LOCK_FILE}" ]; then
  lock_age=$(( $(date +%s) - $(stat -c %Y "${LOCK_FILE}" 2>/dev/null || echo 0) ))
  if [ "${lock_age}" -lt 90 ]; then
    exit 0
  fi
fi
touch "${LOCK_FILE}"
trap 'rm -f "${LOCK_FILE}"' EXIT

check_local_http() {
  local code
  code="$(curl -sS -m 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:3010/ || echo 000)"
  case "${code}" in
    200|301|302|307|308) return 0 ;;
    *) return 1 ;;
  esac
}

if check_local_http; then
  rm -f "$HOME/tmp/wab-watchdog-down"
  exit 0
fi

# Double contrôle après 4 s (évite faux positif pendant un déploiement)
sleep 4
if check_local_http; then
  rm -f "$HOME/tmp/wab-watchdog-down"
  exit 0
fi

ts="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "${ts} [watchdog] http://127.0.0.1:3010 unreachable -> running restart-web-node.sh"
restart_out="$(bash "${REPO_DIR}/scripts/restart-web-node.sh" "${APP_DIR}" 2>&1 || true)"
echo "${ts} [watchdog] ${restart_out}"

sleep 6
status="down"
title="ALERTE : Wab-infos hors ligne (503)"
body="Le site public (port 3010) ne répondait plus à ${ts} et la relance automatique (${restart_out}) n'a pas encore rétabli HTTP 200."

if check_local_http; then
  status="recovered"
  title="Wab-infos relancé automatiquement"
  body="Le site https://wab-infos.com (port 3010) s'était arrêté à ${ts} et a été relancé automatiquement par le watchdog (${restart_out})."
  rm -f "$HOME/tmp/wab-watchdog-down"
else
  touch "$HOME/tmp/wab-watchdog-down"
fi

should_notify=1
if [ -f "${STATE_FILE}" ]; then
  last_ts="$(cut -d'|' -f1 "${STATE_FILE}" 2>/dev/null || echo 0)"
  last_status="$(cut -d'|' -f2 "${STATE_FILE}" 2>/dev/null || echo '')"
  now_ts="$(date +%s)"
  if [ "${last_status}" = "${status}" ] && [ $((now_ts - last_ts)) -lt 900 ]; then
    should_notify=0
  fi
fi

if [ "${should_notify}" -eq 1 ]; then
  echo "$(date +%s)|${status}" > "${STATE_FILE}"
  notify_out="$("${NODE_BIN}" "${REPO_DIR}/scripts/notify-ops.mjs" --status "${status}" --title "${title}" --body "${body}" 2>&1 || true)"
  echo "${ts} [watchdog] notify=${notify_out}"
fi
