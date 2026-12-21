# Plan T-66 (JD-53) — Conventions de partenariat

**v1.1 (21/12/2026)** : écran d'après l'aperçu fourni par l'utilisateur (liste et formulaire côte à côte, avancement, recherche par nom) ; `revision` à la place de `updated_at` ; droits des rôles seuls dans `deploy.sh` (v1.0 : plan initial).

Plan court, sans revue Codex du plan (proposé à l'utilisateur vu le délai) ; une revue du code. Fiche : `docs/tasks/CURRENT_TASK.md` (validée le 21/12). Branche `feature/T-66-conventions` (base `develop`, `fcd431e`).

## 1. Serveur

- **Table `partnership_agreements`** : `event_id`, `company_id` (clés étrangères, suppression refusée), `signed_on` (date civile), `remark` (500, facultative), `created_by` + `created_by_label`, `updated_by` + `updated_by_label` + `corrected_at`, `revision`, horodatages. **Unique (`event_id`, `company_id`)** : protège aussi deux enregistrements simultanés.
- **Permission `conventions.manage`** : administrateur, CME, Direction. Routes : `role:administrateur|cme|direction` **et** permission. Matrice des droits complétée.
- **API** `/api/v1/conventions` :
  - `GET` : événement affiché (courant ; sinon dernier par date, lecture seule), nombre d'entreprises participantes, conventions, entreprises participantes, `editable`, date proposée ;
  - `POST` (`event_id` affiché, `company_id`, `signed_on`, `remark`), `PATCH /{id}` (`revision`, `signed_on`, `remark`), `DELETE /{id}` (`revision`).
- **Règles** (service, sous verrou de l'événement) : événement courant non archivé ; entreprise participante à l'ajout ; date réelle, non future (heure du Maroc) ; doublon → 409 « déjà enregistrée » ; correction d'une convention modifiée entre-temps → 409 (`revision` affichée envoyée), jamais d'écrasement silencieux ; un événement qui a des conventions ne peut pas être supprimé.
- **Date proposée** : jour de l'événement s'il est passé ou aujourd'hui, sinon aujourd'hui.
- **Audit** : `agreement.created`, `agreement.updated`, `agreement.deleted` (entreprise, date), jamais la remarque ; seulement « remarque modifiée ».
- **`deploy.sh`** : `db:seed --class=RolesAndPermissionsSeeder --force` après les migrations (rôles et permissions seulement : les référentiels corrigés à l'écran ne sont pas relus ; relançable). Échec → site laissé fermé, comme une migration.

## 2. Écran `/conventions` (aperçu montré le 21/12)

- Menu « Conventions » après « Suivi des passages », pour les trois rôles.
- Liste (la plus récente d'abord), nombre signé / participantes, volet d'ajout et de correction, confirmation avant suppression. Téléphone : lignes simples, volet en pleine largeur.
- États : chargement, aucune convention, aucun événement, lecture seule, échec avec « Réessayer », relecture en échec avec les dernières données. Bouton désactivé pendant l'envoi ; saisie gardée si l'envoi échoue.

## 3. Tests

- Serveur : cinq rôles, visiteur ; la Direction n'obtient aucun autre droit d'écriture ; doublon, date future, entreprise hors événement, événement archivé ou absent ; entreprise retirée ou désactivée ensuite ; conflit de correction ; audit sans remarque ; nombre de requêtes constant.
- Écran : ajout, correction, suppression, refus 409 et 422, états, menu par rôle, 375 px.
- `deploy.sh` sur le serveur simulé : version sans la permission → mise à jour → la CME accède à l'écran.
- Mutations sur les règles principales.

## 4. Ordre

Serveur et tests → écran et tests → essai de `deploy.sh` → PROGRESS → revue Codex du code (test de charge T-51 pendant ce temps) → PR.
