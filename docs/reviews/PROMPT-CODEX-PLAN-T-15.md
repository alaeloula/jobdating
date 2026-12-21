# Prompt de revue Codex — plan de T-15 (JD-20) : programme de l'événement

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-15, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-15.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`.

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-15.md` (version 1.0), `docs/tasks/CURRENT_TASK.md` et la nouvelle ligne du **01/12** de `docs/DECISIONS.md` (« Programme de l'événement : salle et intervenants ») ; branche `feature/T-15-programme` (base `develop`, `c179972`), documents non commités.
- Code de référence : `app/Http/Controllers/EventController.php`, `app/Services/Events/EventService.php` (verrous, archivage, statut), `app/Services/Events/EventParticipationService.php` (`learnerView`, `companyView`), `app/Http/Controllers/MyEventController.php`, `app/Enums/Permission.php` (`program.manage`, `program.view`), `app/Enums/Role.php`, `app/Enums/AuditAction.php`, `routes/api.php`, `tests/Feature/Events/*` ; frontend `src/pages/EventsPage.tsx`, `src/pages/LearnerDayPage.tsx`, `src/pages/CompanyHomePage.tsx`, `src/events/api.ts`, `src/layout/AppLayout.tsx`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Références

1. CDC V2 : ADM-08 (RG-PRG-01 à 03), APP-00, APP-01, ENT-01, matrice des droits (« Gérer le programme », « Consulter le programme »), modèle `event_program_items` (CDC 8) ; maquette `C:\Users\Youcode\Desktop\jobdating\maquettes\admin-02-evenement-programme.png`.
2. `docs/DECISIONS.md` : 23/11 (événement courant seulement pour entreprise et apprenant ; événement archivé en lecture seule) et 01/12 (salle et intervenants).
3. **Décisions 1 à 4 du plan : ne les remets pas en cause.** Les **décisions 5 à 9** (heures sans date, ordre horaire sans réordonnancement, créneaux contigus permis, archivé en lecture seule, page « Programme » sur l'événement courant pour la CME et la Direction) sont des **propositions** : donne ton avis. Note que le CDC (ADM-08) cite « réordonne » : dis si la décision 6 te paraît une lecture acceptable.

## 3. Points à vérifier en priorité

- **Règles** : RG-PRG-01 (chevauchement, contigus, modification d'un créneau existant), RG-PRG-02, RG-PRG-03 ; messages explicites.
- **Concurrence** : verrou choisi pour deux ajouts ou modifications simultanés ; cohérence avec les verrous existants des événements.
- **Droits** côté serveur : gestion, consultation, entreprise et apprenant limités à l'événement courant ; créneau d'un autre événement ; événement archivé ; suppression d'un événement.
- **Données exposées** dans « Ma journée » et l'accueil entreprise.
- **Journal d'audit** : actions et contenu.
- **Frontend : enchaînements d'erreur** — chargement, erreur et Réessayer, vide, erreurs de validation et de chevauchement sur le formulaire, double clic, réponse tardive, lecture seule ; menu CME / Direction ; mobile.
- **Tests prévus** : cas importants manquants.
- Signale aussi tout autre défaut évident du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-15.md`

Première ligne : `# Revue du plan T-15 — Programme de l'événement`.

En-tête ; références et périmètre ; avis sur les décisions 5 à 9 ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
