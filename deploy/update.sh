#!/usr/bin/env bash
# Met à jour toutes les installations depuis le dépôt principal (branche main).
# Lit /etc/multica-3d/instances.conf ; ne redémarre que ce qui a changé.
# Une version qui ne démarre pas est notée dans le dépôt de l’installation, et n’est plus essayée avant la suivante.
# Usage : sudo multica-3d-update [--force]
# Rend 1 si une installation n’est pas à jour ou ne tourne pas ; les autres sont traitées quand même.
set -uo pipefail
CONF=${CONF:-/etc/multica-3d/instances.conf}
BRANCH=${BRANCH:-main}
FORCE=${1:-}
REFUSED=refs/multica-3d/refusee
log() { echo "[$(date '+%F %T')] $*"; }
started() { systemctl restart "$1" && sleep 3 && systemctl is-active --quiet "$1"; }

update() {
  local nom=$1 dir=$2 service=$3 owner local_rev remote_rev new_rev
  owner=$(stat -c %U "$dir") || { log "$nom: dossier illisible : $dir"; return 1; }
  g() { sudo -u "$owner" git -C "$dir" "$@"; }
  systemctl cat "$service" >/dev/null 2>&1 || { log "$nom: service systemd inconnu : $service"; return 1; }
  g fetch --quiet origin "$BRANCH" || { log "$nom: échec du téléchargement"; return 1; }
  local_rev=$(g rev-parse HEAD) && remote_rev=$(g rev-parse "origin/$BRANCH") || { log "$nom: dépôt illisible"; return 1; }
  if [ "$FORCE" != "--force" ]; then
    [ "$local_rev" = "$remote_rev" ] && return 0
    if [ "$(g rev-parse --verify --quiet "$REFUSED")" = "$remote_rev" ]; then
      log "$nom: reste en ${local_rev:0:7} ; ${remote_rev:0:7} ne démarre pas (--force pour réessayer)"; return 1
    fi
  fi
  g merge --ff-only --quiet "origin/$BRANCH" || { log "$nom: des modifications locales empêchent la mise à jour (rien n’a changé)"; return 1; }
  new_rev=$(g rev-parse HEAD)
  # Des commits locaux en avance sur GitHub : rien de nouveau à lancer.
  [ "$new_rev" = "$local_rev" ] && [ "$FORCE" != "--force" ] && return 0
  if started "$service"; then
    log "$nom: mis à jour ${local_rev:0:7} -> ${new_rev:0:7}"
    # Ce script n’est pas remplacé tout seul : il tourne en administrateur, le dossier non.
    cmp -s "${BASH_SOURCE[0]}" "$dir/deploy/update.sh" || log "$nom: deploy/update.sh diffère de $0 : relis-le, puis recopie-le"
    return 0
  fi
  [ "$new_rev" = "$local_rev" ] && { log "$nom: ÉCHEC du démarrage de ${local_rev:0:7}"; return 1; }
  log "$nom: ÉCHEC du démarrage de ${new_rev:0:7} ; retour à ${local_rev:0:7}"
  g reset --keep --quiet "$local_rev" || { log "$nom: retour impossible, $dir reste en ${new_rev:0:7}"; return 1; }
  # L’ancienne ne démarre pas non plus : la panne vient d’ailleurs, on réessaiera.
  if started "$service"; then g update-ref "$REFUSED" "$new_rev"; else log "$nom: ${local_rev:0:7} ne démarre pas non plus"; fi
  return 1
}

[ -f "$CONF" ] || { log "fichier absent : $CONF"; exit 1; }
failed=0
while read -r nom dir service <&3; do
  update "$nom" "$dir" "$service" || failed=1
done 3< <(grep -vE '^\s*(#|$)' "$CONF")
exit "$failed"
