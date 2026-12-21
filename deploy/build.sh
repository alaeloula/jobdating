#!/usr/bin/env bash
# Construction des images de production SUR LE PC (T-01, plan v1.2, § 2.1), sous Git Bash.
#
#   bash deploy/build.sh [<commit>] [--allow-branch]
#   bash deploy/build.sh --worktree   (qualification sur le PC, avant commit : fichiers suivis et nouveaux,
#                                      JAMAIS les fichiers ignorés par Git ; étiquette « worktree »)
#
# 1. Copie propre du commit (git archive) dans un dossier temporaire.
# 2. MARQUEURS FICTIFS placés DANS cette copie (faux .env, faux CV, faux journal…), donc réellement soumis à
#    Docker : seules les listes blanches (.dockerignore, COPY explicites) les écartent.
# 3. Recherche des marqueurs dans CHAQUE couche des images. La recherche est d'abord éprouvée sur une couche
#    piégée ; un fichier illisible fait échouer le contrôle.
# 4. Sortie : deploy/out/jobdating-<commit>.tar (images), jobdating-scripts-<commit>.tar (scripts et Compose),
#    et leurs empreintes. À envoyer par scp (jamais par un tuyau PowerShell, qui altère les octets).
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
COMMIT_REF="HEAD"
ALLOW_BRANCH="no"
WORKTREE="no"
for arg in "$@"; do
    case "$arg" in
        --allow-branch) ALLOW_BRANCH="yes" ;;
        --worktree) WORKTREE="yes"; ALLOW_BRANCH="yes" ;;
        *) COMMIT_REF="$arg" ;;
    esac
done

if [ "$WORKTREE" = "yes" ]; then
    COMMIT="worktree"
else
    COMMIT="$(git rev-parse --short=12 "$COMMIT_REF^{commit}")"
fi
if [ "$ALLOW_BRANCH" != "yes" ]; then
    git fetch -q origin main
    if ! git merge-base --is-ancestor "$COMMIT" origin/main; then
        echo "Refusé : le commit $COMMIT n'est pas sur origin/main (--allow-branch pour une qualification locale)." >&2
        exit 1
    fi
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
MARK="MARQUEUR-T01-$(date +%s)-$RANDOM"
SRC="$WORK/src"
mkdir -p "$SRC"

if [ "$WORKTREE" = "yes" ]; then
    echo "Copie du dossier de travail (fichiers ignorés par Git exclus)…"
    git ls-files -z --cached --others --exclude-standard -- backend frontend docker/prod deploy docker-compose.prod.yml | tar --null -T - -cf - | tar -x -C "$SRC"
else
    echo "Copie propre du commit $COMMIT…"
    git archive --format=tar "$COMMIT" backend frontend docker/prod deploy docker-compose.prod.yml | tar -x -C "$SRC"
fi

# --- Marqueurs, dans les contextes RÉELLEMENT envoyés à Docker --------------------------------------
MARKED=(
    backend/.env backend/.env.production backend/storage/app/private/cvs/marqueur.pdf
    backend/storage/logs/laravel.log backend/bootstrap/cache/config.php backend/tests/marqueur.txt
    frontend/.env frontend/.env.production frontend/marqueur.txt docker/prod/web/.env docker/prod/php/.env
)
for file in "${MARKED[@]}"; do
    mkdir -p "$(dirname "$SRC/$file")"
    case "$file" in   # contenus valides : une construction ne doit pas échouer pour une autre raison
        *.env*) printf 'T01_MARQUEUR=%s\n' "$MARK" ;;
        *.php) printf '<?php return []; // %s\n' "$MARK" ;;
        *) printf '%s\n' "$MARK" ;;
    esac > "$SRC/$file"
    grep -q "$MARK" "$SRC/$file" || { echo "Marqueur non écrit : $file" >&2; exit 1; }
done
echo "${#MARKED[@]} marqueurs fictifs présents dans les dossiers donnés à Docker."

# Renvoie 0 si le marqueur est présent dans une couche, 1 s'il est absent, 2 si un fichier est illisible.
# Chaque couche est lue JUSQU'AU BOUT dans un fichier (pas de « grep -q » dans un tuyau).
scan_dir() {
    local found=1 blob
    while IFS= read -r blob; do
        if tar -tf "$blob" >/dev/null 2>&1; then
            tar -xOf "$blob" > "$WORK/layer.bin" 2>/dev/null || return 2
            if [ "$(grep -a -c "$MARK" "$WORK/layer.bin" || true)" != "0" ]; then echo "MARQUEUR TROUVÉ dans $(basename "$blob")" >&2; found=0; fi
        elif [ "$(head -c 1 "$blob")" = "{" ]; then
            if [ "$(grep -a -c "$MARK" "$blob" || true)" != "0" ]; then echo "MARQUEUR TROUVÉ dans $(basename "$blob")" >&2; found=0; fi
        else
            echo "Fichier d'image illisible : $blob" >&2; return 2
        fi
    done < <(find "$1" -type f \( -path '*/blobs/sha256/*' -o -name 'layer.tar' \))
    return $found
}

# Épreuve de la recherche : une couche piégée, compressée, doit être détectée.
mkdir -p "$WORK/epreuve/blobs/sha256" "$WORK/piege"
printf 'APP_KEY=%s\n' "$MARK" > "$WORK/piege/.env"
tar -czf "$WORK/epreuve/blobs/sha256/piege" -C "$WORK/piege" .env
if scan_dir "$WORK/epreuve" 2>/dev/null; then echo "Recherche éprouvée : une couche piégée est bien détectée."; else echo "Refusé : la recherche de marqueurs ne détecte rien." >&2; exit 1; fi

echo "Construction de jobdating-php:$COMMIT…"
docker build -q -f "$SRC/docker/prod/php/Dockerfile" \
    --build-context jobdating-config="$SRC/docker/prod/php" \
    -t "jobdating-php:$COMMIT" "$SRC/backend"

echo "Construction de jobdating-web:$COMMIT…"
docker build -q -f "$SRC/docker/prod/web/Dockerfile" \
    --build-context frontend="$SRC/frontend" \
    -t "jobdating-web:$COMMIT" "$SRC/docker/prod/web"

OUT="$ROOT/deploy/out"
mkdir -p "$OUT"
IMAGES="jobdating-$COMMIT.tar"
SCRIPTS="jobdating-scripts-$COMMIT.tar"
echo "Export (fichier)…"
docker save -o "$OUT/$IMAGES" "jobdating-php:$COMMIT" "jobdating-web:$COMMIT"

echo "Recherche des marqueurs dans chaque couche…"
mkdir -p "$WORK/scan"
( cd "$OUT" && tar -xf "$IMAGES" -C "$WORK/scan" )
[ -n "$(find "$WORK/scan" -type f -path '*/blobs/sha256/*' -o -type f -name layer.tar | head -1)" ] || { echo "Refusé : aucune couche trouvée dans l'archive." >&2; exit 1; }
status=0; scan_dir "$WORK/scan" || status=$?
if [ "$status" -ne 1 ]; then
    rm -f "$OUT/$IMAGES"
    echo "Refusé : fichier local dans une image, ou couche illisible. Archive supprimée." >&2
    exit 1
fi
echo "Aucun marqueur dans les images."

# Scripts et Compose de CE commit, en une seule archive (jamais deploy/out ni un marqueur).
( cd "$SRC" && tar -cf "$WORK/$SCRIPTS" docker-compose.prod.yml deploy/*.sh deploy/*.example deploy/systemd )
cp "$WORK/$SCRIPTS" "$OUT/$SCRIPTS"
( cd "$OUT" && for f in "$IMAGES" "$SCRIPTS"; do sha256sum "$f" > "$f.sha256"; done )

echo
echo "Version $COMMIT prête dans deploy/out/ :"
docker image inspect --format '  {{index .RepoTags 0}}  {{.Id}}' "jobdating-php:$COMMIT" "jobdating-web:$COMMIT"
( cd "$OUT" && ls -1 "$IMAGES" "$SCRIPTS" "$IMAGES.sha256" "$SCRIPTS.sha256" | sed 's/^/  /' )
echo "Suite : docs/DEPLOIEMENT.md, § 2 (envoi)."
