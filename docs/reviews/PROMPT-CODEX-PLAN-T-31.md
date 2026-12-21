# Prompt de revue Codex — plan de T-31 (JD-28) : grille d'évaluation avec sauvegarde automatique

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-31, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-31.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-31.md` (version 1.0) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-31-evaluation` (base `develop`, `ba6f769`), documents non commités.
- Code de référence : `backend/app/Services/Passages/PassageService.php` (verrous, jour J, contrôles), `backend/app/Http/Resources/PassageResource.php`, `backend/app/Contracts/TagUsage.php`, `backend/app/Services/Referentials/ReferentialService.php` (changement de type d'étiquette, désactivation, réordonnancement), `backend/database/migrations/2026_11_16_170000_create_referentials_tables.php`, `2026_11_19_100000_create_companies_tables.php` (`company_recruiters`), `backend/app/Enums/Permission.php`, `Role.php`, `AuditAction.php`, `backend/routes/api.php` ; frontend `src/pages/CompanyInterviewPage.tsx`, `src/companies/passagesApi.ts`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Références

1. CDC V2 : **ENT-05** (grille, RG-EVA-01 à 04, 07, 08, critères d'acceptation), ENT-06 (RG-EVA-05, 06, 09, 10), **RG-PAS-11** et ENT-04 « perte de connexion », PC-23, PC-40, PC-42, modèle 8.2.
2. Présentation V2 (`C:\Users\Youcode\Desktop\jobdating\PRESENTATION_FONCTIONNELLE_JOBDATING_V2.pdf`), évolution 1 : rubrique 6 « Entretien complémentaire », RG-EVA-11 à 15, RG-SUI-01 à 03.
3. Maquettes : `C:\Users\Youcode\Desktop\jobdating\maquettes\entreprise-05-entretien-en-cours.png`, `entreprise-ordi-03-entretien.png`.
4. `docs/DECISIONS.md` : 16/11 (rubrique 6, suivi CME), 03/12 (T-30).
5. Décisions **1 à 6** du plan : **validées** par le responsable technique (ne les remets pas en cause, sauf contradiction avec le CDC ou défaut technique). Décisions **7 à 9** : **proposées**, donne ton avis.

## 3. Points à vérifier en priorité

- **Règles** RG-EVA-01 à 15, RG-PAS-11 : couverture, écarts, cas oubliés.
- **Sauvegarde automatique** : idempotence des nouvelles tentatives, ordre des écritures, fusion par champ, deux recruteurs sur le même passage, réponse tardive qui écraserait une saisie plus récente, Terminer pendant une sauvegarde, départ de l'écran, perte de réseau prolongée.
- **Concurrence** : ordre des verrous avec T-30 (`PassageService`) et T-02 (`ReferentialService` : changement de type, désactivation, réordonnancement) ; création concurrente de l'évaluation ; interblocages.
- **Droits côté serveur** : rôle, permissions (`evaluations.update`, `passages.create`), périmètre (404 identiques), recruteurs d'une autre entreprise, aucune fuite vers l'apprenant.
- **Valeurs désactivées** dans les référentiels : ajout refusé, conservation, affichage.
- **Journal d'audit** : contenu, volume, données sensibles.
- **Frontend : enchaînements d'erreur** — échec réseau, 409, 422 sur une rubrique, nouvelle tentative, saisie pendant une nouvelle tentative, grille passée en lecture ; accessibilité (radio, boutons de niveau) ; mobile.
- **Tests prévus** : cas importants manquants.
- Signale aussi tout autre défaut évident du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-31.md`

Première ligne : `# Revue du plan T-31 — Grille d'évaluation avec sauvegarde automatique`.

En-tête ; références et périmètre ; avis sur les décisions 7 à 9 ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
