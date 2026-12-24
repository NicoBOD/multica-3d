#!/usr/bin/env bash
# Met à jour toutes les installations depuis le dépôt principal (branche main).
# Lit /etc/multica-3d/instances.conf ; ne redémarre que ce qui a changé.
# Usage : sudo multica-3d-update [--force]
set -euo pipefail
CONF=${CONF:-/etc/multica-3d/instances.conf}
BRANCH=${BRANCH:-main}
FORCE=${1:-}
log() { echo "[$(date '+%F %T')] $*"; }
[ -f "$CONF" ] || { log "fichier absent : $CONF"; exit 1; }
grep -vE '^\s*(#|$)' "$CONF" | while read -r nom dir service; do
  owner=$(stat -c %U "$dir")
  g() { sudo -u "$owner" git -C "$dir" "$@"; }
  g fetch --quiet origin "$BRANCH" || { log "$nom: échec du téléchargement"; continue; }
  local_rev=$(g rev-parse HEAD); remote_rev=$(g rev-parse "origin/$BRANCH")
  if [ "$local_rev" = "$remote_rev" ] && [ "$FORCE" != "--force" ]; then continue; fi
  if ! g merge --ff-only --quiet "origin/$BRANCH"; then
    log "$nom: des modifications locales empêchent la mise à jour (rien n’a changé)"; continue
  fi
  systemctl restart "$service"
  sleep 3
  if systemctl is-active --quiet "$service"; then
    log "$nom: mis à jour ${local_rev:0:7} -> ${remote_rev:0:7}"
  else
    log "$nom: ÉCHEC du démarrage ; retour à ${local_rev:0:7}"
    g reset --hard --quiet "$local_rev"
    systemctl restart "$service"
  fi
done
