# Prompt de revue Codex — code de T-40 (JD-32) : espace apprenant

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-40. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-40-espace-apprenant.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`.

**Base de test partagée :** le backend n'a pas changé ; si tu lances un test backend, vérifie d'abord avec `docker ps` qu'aucune autre commande `php artisan test` ne tourne, et n'en lance jamais deux à la fois.

## 1. Ce qui est à revoir

- Branche `feature/T-40-espace-apprenant`, base `develop` (`921d105`), **non commitée** : `git diff develop` et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-40.md` **v1.1**, `docs/tasks/CURRENT_TASK.md`, `docs/DECISIONS.md` (01/12, T-40), `docs/PROGRESS.md` (entrée T-40), ta revue du plan `docs/reviews/REVIEW-PLAN-T-40.md` ; CDC APP-00, APP-01, APP-03 ; maquettes `C:\Users\Youcode\Desktop\jobdating\maquettes\apprenant-01-ma-journee.png` et `apprenant-02-entreprises.png`.

Fichiers (frontend seulement) : `src/learner/companyFilters.ts`, `src/learner/LearnerCompanyCard.tsx`, `src/learner/cv.ts`, `src/pages/LearnerCompaniesPage.tsx`, `src/pages/LearnerDayPage.tsx`, `src/pages/MyCvPage.tsx`, `src/layout/AppLayout.tsx`, `src/layout/icons.tsx`, `src/AppRoutes.tsx` ; tests `src/learner/learnerSpace.test.tsx`, `src/layout/navigation.test.tsx`, `src/events/events.test.tsx`.

## 2. Décisions à ne pas remettre en cause

Décisions 1 à 8 du plan v1.1 (informations disponibles seulement, sans description ni site web ; filtres nom, secteur, étage ; 3 entreprises dans « Ma journée » ; « Rencontrée » et « Mes passages » avec JD-46 ; aucune route nouvelle ; filtrage local avec état dans l'adresse ; options tirées de la liste complète ; état du CV sans événement). Signale seulement un écart du code avec elles ou une conséquence non traitée.

## 3. Points à vérifier en priorité

- **Filtres** : normalisation unique (options, comparaison, adresse) ; valeurs manquantes (« Secteur non renseigné », « Étage non renseigné » avec table seule) sans collision avec un libellé réel ; ordre du serveur conservé ; compteurs.
- **Adresse** : nettoyage des valeurs inconnues seulement après une lecture réussie avec un événement ; rien pendant un chargement, une erreur ou sans événement ; recherche et filtres valides gardés ; retour arrière ; aucune boucle de navigation.
- **« Ma journée »** : deux requêtes indépendantes (événement, CV) — chargement, erreur, reprise ciblée ; « CV manquant » seulement sur `null` réussi ; erreur du CV qui remplace l'ancien état ; date du CV à l'heure du Maroc ; résumé de 3 et « Tout voir (N) ».
- **Périmètre** : aucune donnée nouvelle exposée ; route `/ma-journee/entreprises` réservée à l'apprenant ; onglet actif correct.
- **Frontend : enchaînements d'erreur** — erreur complète / « dernières informations connues » exclusifs (y compris après `null`), une seule alerte par requête ; mobile 375 px (textes longs, menus, compteur, Effacer) ; défilement à l'ouverture de la page.
- **Tests** : cas importants manquants ; tests qui passeraient sans la protection qu'ils prétendent vérifier.
- Signale aussi tout autre défaut évident, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-T-40-espace-apprenant.md`

Première ligne : `# Revue du code T-40 — Espace apprenant`.

En-tête (date, branche, base) ; références et périmètre ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario reproductible, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés par toi et résultats exacts (ne jamais prétendre avoir lancé un test qui n'a pas tourné) ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
