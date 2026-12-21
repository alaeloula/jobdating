#!/usr/bin/env bash
# Chargement d'une version transférée depuis le PC (T-01, plan v1.2, § 2.1), en root sur le serveur.
#
#   bash /opt/jobdating/deploy/load.sh /opt/jobdating/releases/jobdating-<commit>.tar
#
# L'empreinte est calculée sur LE FICHIER donné, puis comparée à celle envoyée avec lui, avant le chargement.
source "$(dirname "$0")/lib.sh"
[ $# -eq 1 ] || die "usage : load.sh <archive.tar>"
ARCHIVE="$1"
[ -f "$ARCHIVE" ] && [ -f "$ARCHIVE.sha256" ] || die "archive ou empreinte absente."
check_space
read -r EXPECTED NAME < "$ARCHIVE.sha256" || true
[ "${NAME#\*}" = "$(basename "$ARCHIVE")" ] || die "l'empreinte fournie concerne un autre fichier (${NAME:-?})."
[ "$(sha256sum "$ARCHIVE" | cut -d' ' -f1)" = "$EXPECTED" ] || die "empreinte INCORRECTE : archive refusée."
docker load -i "$ARCHIVE"
echo "Images chargées. Garder l'archive tant qu'une sauvegarde de cette version est conservée (ou en garder une copie sur le PC)."
