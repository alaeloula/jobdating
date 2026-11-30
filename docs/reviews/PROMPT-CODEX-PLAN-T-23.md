# Prompt de revue Codex — plan de T-23 (JD-25) : liste des apprenants côté entreprise

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-23, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-23.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`.

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-23.md` (version 1.0) et `docs/tasks/CURRENT_TASK.md`, branche `feature/T-23-apprenants-entreprise` (base `develop`, `51ae72d`), documents non commités.
- Code de référence : `app/Services/Learners/LearnerFilters.php`, `app/Http/Controllers/LearnerController.php` (recherche CME), `app/Http/Controllers/MyEventController.php`, `app/Services/Events/EventParticipationService.php` (`companyView`), `app/Models/Learner.php` (`scopeParticipatingIn`), `app/Models/Event.php` (`status`, `isFinished`), `app/Enums/Role.php` (permissions de l'entreprise), `routes/api.php` ; frontend `src/pages/CompanyHomePage.tsx`, `src/events/api.ts`, `src/AppRoutes.tsx`, la mise en page de l'espace entreprise.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Références

1. CDC V2 : ENT-02 (RG-ENT-01 à 05), ENT-04 étape 2, UX-04, PC-04 (entreprise), PC-15, PC-38 ; maquettes `C:\Users\Youcode\Desktop\jobdating\maquettes\entreprise-02-recherche-apprenants.png` et `entreprise-ordi-02-apprenants-fiche.png`.
2. `docs/DECISIONS.md` du 23/11 : l'entreprise voit **uniquement l'événement courant**, sans sélecteur.
3. **Décisions 1, 2, 4, 5, 6 et 7 du plan : ne les remets pas en cause** (rencontré avec T-30, liste visible avant le jour J, désactivés masqués, initiales, rien de cliquable avant T-24, tri). La **décision 3** (liste fermée après le jour J) est une **proposition** : donne ton avis au regard de RG-ENT-01.

## 3. Points à vérifier en priorité

- **Couverture** d'ENT-02 et de RG-ENT-01 à 05 pour le périmètre de T-23 ; ce qui est renvoyé à T-24, T-30 et T-33 est-il cohérent ?
- **Droits côté serveur** : seule l'entreprise participante à l'événement courant ; aucun identifiant reçu ; autres rôles ; entreprise désactivée ; entreprise d'un autre événement ; changement d'événement courant entre deux requêtes.
- **Données exposées** : liste blanche de la réponse (PC-15 : jamais CNIE ni téléphone) ; aucune fuite par la recherche (CNIE, numéro de téléphone) ou par les filtres.
- **Recherche** (RG-ENT-05) : accents et majuscules avec la collation réelle des colonnes, saisie partielle, ordre « prénom nom » et « nom prénom », e-mail ; effet de la modification de `LearnerFilters` sur la liste CME.
- **Performance** : nombre de requêtes, pagination, index ; « résultats pendant la frappe » sans attente perceptible.
- **Frontend : enchaînements d'erreur** — chargement, erreur et Réessayer, aucun résultat, non participante, événement terminé, réponses tardives pendant la frappe, filtres et pagination, mobile 375 px.
- **Tests prévus** : cas importants manquants.
- Signale aussi tout autre défaut évident du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-23.md`

Première ligne : `# Revue du plan T-23 — Liste des apprenants côté entreprise`.

En-tête ; références et périmètre ; avis sur la décision 3 ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
