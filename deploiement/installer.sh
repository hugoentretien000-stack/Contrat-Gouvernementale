#!/usr/bin/env bash
# Installe le site sur un serveur Ubuntu neuf (24.04 ou plus récent). On peut le relancer sans danger.
#   sudo bash installer.sh                      installation neuve, l'historique se télécharge ensuite tout seul
#   sudo bash installer.sh archive.zip          reconstruction à partir de l'archive privée
# Options par variables : DOSSIER, DEPOT, PARE_FEU=non (si l'hébergeur gère déjà le pare-feu)
set -euo pipefail

DOSSIER="${DOSSIER:-/opt/contrats-publics}"
DEPOT="${DEPOT:-https://github.com/hugoentretien000-stack/Contrat-Gouvernementale.git}"
ARCHIVE="${1:-}"
etape() { printf '\n== %s\n' "$1"; }
arreter() { printf '\nArrêt : %s\n' "$1" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || arreter "relance avec sudo."
grep -qi ubuntu /etc/os-release || arreter "ce script est fait pour Ubuntu. Ailleurs, suis docs/MIGRATION.md."
[ -z "$ARCHIVE" ] || ARCHIVE="$(realpath -e "$ARCHIVE")" || arreter "archive introuvable : $1"
[ "$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)" -ge 3500 ] || arreter "il faut au moins 4 Go de mémoire."
mkdir -p "$DOSSIER"
[ "$(df -Pm "$DOSSIER" | awk 'NR==2 {print $4}')" -ge 10000 ] || arreter "il faut au moins 10 Go d'espace libre."

etape "Programmes nécessaires et mises à jour de sécurité automatiques"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q ca-certificates curl git unzip nodejs ufw unattended-upgrades docker.io docker-compose-v2 docker-buildx
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
docker info >/dev/null 2>&1 || systemctl enable --now docker

if [ "${PARE_FEU:-oui}" = oui ]; then
  etape "Pare-feu : seulement l'accès à distance et le site"
  # Le vrai port SSH, pour ne jamais s'enfermer dehors.
  port_ssh="$(sshd -T 2>/dev/null | awk '$1 == "port" {print $2; exit}' || true)"
  ufw allow "${port_ssh:-22}/tcp" >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw --force enable
fi

if [ -d "$DOSSIER/.git" ]; then
  etape "Projet déjà présent : mise à jour"
  git -C "$DOSSIER" pull --ff-only
elif [ -n "$ARCHIVE" ]; then
  etape "Reconstruction à partir de l'archive"
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  unzip -q "$ARCHIVE" -d "$tmp"
  node "$tmp/importer-tout.mjs" "$DOSSIER"
  git -C "$DOSSIER" remote add origin "$DEPOT"
  git -C "$DOSSIER" fetch -q origin main
  git -C "$DOSSIER" branch -q --set-upstream-to=origin/main main
  git -C "$DOSSIER" merge -q --ff-only origin/main || echo "Attention : l'archive et GitHub ont divergé. La version de l'archive est gardée."
else
  etape "Téléchargement du projet"
  git clone -q "$DEPOT" "$DOSSIER"
fi

cd "$DOSSIER"
if [ ! -f .env ]; then
  etape "Configuration"
  node scripts/configurer.mjs
fi
domaine="$(sed -n 's/^DOMAINE=//p' .env)"
[ -n "$domaine" ] || arreter "aucun domaine choisi. Relance : cd $DOSSIER && sudo node scripts/configurer.mjs, puis ce script."

etape "Construction et démarrage (quelques minutes)"
docker compose --profile production up -d --build --wait

if [ "$(docker compose exec -T db psql -U hugo -d hugo -Atc 'select count(*) from utilisateurs' 2>/dev/null || echo 0)" = 0 ]; then
  etape "Ton compte"
  docker compose exec travailleur npm run -s compte
fi

etape "Terminé"
echo "Site : https://$domaine"
echo "Le domaine doit pointer vers ce serveur : $(hostname -I | awk '{print $1}')"
[ -z "$ARCHIVE" ] || echo "Compte venu de l'archive ? Redéfinis ton mot de passe : cd $DOSSIER && sudo docker compose exec travailleur npm run compte"
