# Prompt de revue Codex — code de T-45 (JD-45) : suggestions d'entreprises aux apprenants

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-45. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-45-suggestions.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`.

**Base de test partagée :** avant de lancer un test backend, vérifie avec `docker ps` qu'aucune autre commande `php artisan test` ne tourne. N'en lance jamais deux à la fois. Commande : `docker compose run --rm -T php php artisan test <chemin>`.

## 1. Ce qui est à revoir

- Branche `feature/T-45-suggestions-entreprises`, base `develop` (`d2ac441`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-45.md` **v1.1** (décisions 1 à 5), `docs/tasks/CURRENT_TASK.md`, `docs/DECISIONS.md` (16/11, 19/11, 01/12), `docs/PROGRESS.md` (entrée T-45) ; CDC APP-00, APP-01 ; maquette `C:\Users\Youcode\Desktop\jobdating\maquettes\apprenant-01-ma-journee.png`.

Fichiers principaux : backend `app/Services/Learners/CompanySuggestions.php`, `app/Services/Events/EventParticipationService.php` (`learnerView`, `sortKey`) ; tests `tests/Feature/Events/LearnerSuggestionsTest.php`, `tests/Feature/Events/EventTest.php` (« Ma journée ») ; frontend `src/events/api.ts`, `src/pages/LearnerDayPage.tsx`, `src/events/suggestions.test.tsx`.

## 2. Décisions à ne pas remettre en cause

Décisions 1 à 5 du plan v1.1 (« Ma journée » ; suggérées en premier avec badge rouge ; raison affichée ; filière et compétence désactivées ne comptent plus ; seule l'intersection est montrée). Signale seulement un écart du code avec elles ou une conséquence non traitée.

## 3. Points à vérifier en priorité

- **Règle** : filière active de la classe actuelle OU au moins une compétence active ; chaque critère désactivé disparaît seul ; entreprise sans profil ; libellés sans confusion entre référentiels.
- **Confidentialité** : uniquement l'intersection dans la réponse ; rien du reste du profil recherché ; aucune donnée d'un autre apprenant ; périmètre « Ma journée » inchangé (inscription, retrait, comptes désactivés, autre événement).
- **Ordre** : suggérées puis nom sans accents ni majuscules puis identifiant ; stabilité.
- **Performance** : nombre de requêtes constant et budget annoncé (quatre au plus) sur la réponse HTTP réelle.
- **Frontend : enchaînements d'erreur** — chargement, erreur et Réessayer, aucun événement, aucune entreprise, aucune suggestion ; badge lisible sans la couleur (texte, contraste) ; mobile.
- **Tests** : cas importants manquants ; tests qui resteraient verts malgré un défaut.
- Signale aussi tout autre défaut évident, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Contrôles

Tu peux relancer, **seul sur la base de test**, `tests/Feature/Events`, ainsi que `src/events`. Cite les résultats de Claude (`docs/PROGRESS.md`) comme **communiqués, non rejoués**. Ne prétends jamais avoir exécuté un contrôle que tu n'as pas exécuté.

## 5. Format du rapport `docs/reviews/REVIEW-T-45-suggestions.md`

Première ligne : `# Revue du code T-45 — Suggestions d'entreprises aux apprenants`.

En-tête (date, branche, base) ; périmètre ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, scénario reproductible, correctif minimal, rare ou non) ; points vérifiés sans remarque ; validation et limites ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À corriger avant fusion »).
