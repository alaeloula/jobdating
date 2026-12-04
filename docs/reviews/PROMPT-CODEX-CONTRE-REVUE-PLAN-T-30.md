# Prompt de contre-revue Codex — plan de T-30 (JD-27), version 1.1

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du plan** de T-30 (version 1.1), **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-30.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-30.md` (**version 1.1**) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-30-entretien` (base `develop`, `d48dff7`), documents non commités.
- Première revue : `docs/reviews/REVIEW-PLAN-T-30.md` (verdict « Plan à revoir », 5 constats, 4 questions).
- Le responsable technique a **confirmé** les décisions 1 à 7 et ajouté les décisions 8 (identifiant de tentative), 9 (passages annulés comptés pour les règles des événements, ignorés pour les statistiques et l'affichage) et 10 (matrice des droits par route). Ces choix sont **validés** : ne les remets pas en cause, sauf contradiction avec le CDC ou défaut technique.
- Code de référence : `backend/app/Contracts/EventUsage.php`, `backend/app/Services/Events/EventService.php` (`delete`, verrous), `EventParticipationService.php` (`lockWritable`, retraits), `backend/app/Models/Event.php` (`TIMEZONE`, `today()`), `Learner.php` (`participatingIn`), `backend/database/migrations/2026_11_23_100000_create_events_tables.php`, `backend/app/Enums/Permission.php`, `AuditCategory.php`, `backend/app/Http/Resources/CompanyLearnerResource.php`, `CompanyLearnerSheetResource.php` ; frontend `src/companies/CompanyLearnerSheet.tsx`, `src/companies/learnersApi.ts`, `src/pages/CompanyLearnersPage.tsx`, `src/pages/CompanyLearnerPage.tsx`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Points à vérifier

1. **Les 5 constats de la première revue** : pour chacun, dis s'il est **corrigé**, **partiellement corrigé** ou **non corrigé** dans la v1.1, avec la section du plan.
2. **Concurrence** (§2.2) : ordre des verrous événement (partagé) → `event_companies` (`FOR UPDATE`) → `passages` (`FOR UPDATE`) ; lectures verrouillantes de la reprise et du filet des 10 s ; absence de chemin inverse avec `finish`, `cancel` et les mutations T-14 ; risque d'interblocage ; capture de l'heure après les verrous ; tests à deux connexions décrits.
3. **Identifiant de tentative** (décision 8) : unicité technique `(created_by, attempt_id)` sans unicité métier ; cas trouvé / annulé entre-temps / autre apprenant ; articulation avec `new_meeting` et les 10 s ; comportement si deux requêtes portent le même identifiant en même temps ; réponse tardive côté écran.
4. **Décision 9** : cohérence entre `PassageEventUsage` (annulés compris) et l'affichage (`Passage::counted()`, annulés exclus) ; aucun appel existant de `EventUsage` qui servirait à de l'affichage ou à des statistiques et deviendrait faux ; message `event_has_passages` adapté à un événement n'ayant que des passages annulés.
5. **Matrice des droits** (§2.4) : rôle + permission + périmètre ; 404 identiques ; GET d'un passage annulé rendu avec son statut (fuite éventuelle ?) ; GET après le jour J ; choix de `passages.create` pour la lecture.
6. **Frontend** (§3) : table état / action, « Reprendre » sans POST, Réessayer avec le même identifiant, retour à la liste avec filtres, invalidations, réponses tardives, mobile ; **enchaînements d'erreur** (404, 409 `passage_closed` / `passage_cancelled` / `event_busy`, réseau) non couverts.
7. **Tests prévus** (§4) : cas importants encore manquants.
8. Signale aussi **tout autre défaut évident** du plan, même hors des constats de la première revue.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-30.md`

Première ligne : `# Contre-revue du plan T-30 — Démarrer et terminer un entretien`.

En-tête (date, version du plan, branche, base) ; tableau de suivi des 5 constats de la première revue (corrigé / partiel / non corrigé, section) ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions éventuelles au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
