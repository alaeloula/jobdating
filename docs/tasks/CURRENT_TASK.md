# Tâche courante – T-22 (JD-24) : import du CV depuis la plateforme CME

Branche : `feature/T-22-import-cv` (base `develop`, `9991ca6`).

Plan : `docs/tasks/PLAN-T-22.md` (version 1.2 : revue et contre-revue Codex traitées ; décisions 1 à 15).

Contrat de l'API : `docs/reference/API-CV-PLATEFORME-CME.md` (sans aucun secret).

## Périmètre (CV-02, CDC 7.1, 7.3, 7.4, 7.5, 7.6, 11.6 ; maquette `cme-01-cv-apprenants`)

- bouton **« Importer (CME) »** par apprenant : import **immédiat**, résultat sur la ligne ;
- import d'un **groupe** : **sélection** (cases) **ou tout le filtre** courant (campus, filière, classe, « Sans CV »…), traité **en arrière-plan** par paquets de 100 ;
- pour chaque apprenant : CV trouvé → il devient le CV courant (source « plateforme CME ») ; identique → inchangé ; absent (`missing`), introuvable ou fichier invalide → **échec avec motif, CV actuel conservé** ;
- **rapport** : importés, inchangés, en échec avec motif ; **bandeau « Dernier import »** dans la page, suivi en direct ;
- historique des ajouts (`cv_history` : `importe`, `inchange`, `echec`) et journal d'audit ;
- plateforme indisponible : « Plateforme CME indisponible, réessayez plus tard », CV existants inchangés.

## Hors périmètre

- notification de fin d'import → **T-41** (le bandeau suffit d'ici là) ;
- import automatique ou planifié (CDC 7.1 : à la demande uniquement).

## Points tranchés le 27/11

1. Groupe : **sélection ou tout le filtre** (comme la désactivation en masse de T-12).
2. Import d'un apprenant : **immédiat**.
3. Fin d'un import de groupe : **bandeau dans la page** (notification en T-41).
4. Apprenant absent de la plateforme : **CV actuel conservé**, échec dans le rapport.
5. Identification de l'apprenant : **CNIE + e-mail de l'école** (contrat de l'API).
6. **Interrupteur `CME_CV_IMPORT_ENABLED` désactivé** tant que le responsable de la plateforme n'a pas confirmé par écrit que seuls les CV validés sont renvoyés.
7. Arrêt en cours de traitement : **import en échec avec rapport partiel**, pas de reprise automatique.
8. Paquets de **100**, réponse limitée à **300 Mo**.
9. Actions manuelles **permises** pendant un import de groupe.

## Secrets et données

- Jeton de l'API : **uniquement** dans `backend/.env` (`CME_CV_API_TOKEN`), placé par le responsable technique ; jamais dans le dépôt, les journaux, les réponses ou les rapports.
- Tests automatiques : API **simulée** (`Http::fake`), PDF fictifs ; aucun appel réel. Essais manuels avec la vraie API et de vrais CV, en local seulement.

## Contrôles locaux (MySQL Docker démarré ; une seule suite backend à la fois)

```powershell
# racine du dépôt : tests et style dans Docker, PHP 8.4
docker compose run --rm php php artisan test
docker compose run --rm php vendor/bin/pint --test
docker compose run --rm php vendor/bin/phpstan analyse --memory-limit=1G

# frontend/
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```
