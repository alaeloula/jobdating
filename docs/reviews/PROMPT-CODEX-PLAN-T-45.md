# Prompt de revue Codex — plan de T-45 (JD-45) : suggestions d'entreprises aux apprenants

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du plan** de T-45, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-PLAN-T-45.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`.

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-45.md` (version 1.0), `docs/tasks/CURRENT_TASK.md` et la nouvelle ligne du **01/12** de `docs/DECISIONS.md` ; branche `feature/T-45-suggestions-entreprises` (base `develop`, `d2ac441`), documents non commités.
- Code de référence : `app/Services/Events/EventParticipationService.php` (`learnerView`), `app/Http/Controllers/MyEventController.php`, `app/Models/Company.php` (`filieres`, `competences`), `app/Models/Learner.php` (`competences`, `schoolClass`), `app/Models/Referentials/*` (`active`), migrations `create_companies_tables` et `create_learners_tables`, `tests/Feature/Events/EventTest.php` (« Ma journée ») ; frontend `src/pages/LearnerDayPage.tsx`, `src/events/api.ts`, `src/events/events.test.tsx`.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Références

1. `docs/DECISIONS.md` : 16/11 (« Profils recherchés d'une entreprise », « Compétences », « Référentiels, précisions après la revue du plan T-02 »), 19/11 (RG-ENTR-08 remplace PC-14), 01/12 (filière désactivée, présentation).
2. CDC V2 : APP-00, APP-01 ; maquettes `C:\Users\Youcode\Desktop\jobdating\maquettes\apprenant-01-ma-journee.png` et `apprenant-02-entreprises.png`.
3. **Décisions 1 à 4 du plan : ne les remets pas en cause** (« Ma journée » ; suggérées en premier avec badge rouge ; raison affichée ; filière et compétence désactivées ne comptent plus). La **décision 5** (seule l'intersection est montrée) est une **proposition** : donne ton avis.
4. Le texte des règles « V2 » RG-ENTR-08, RG-APP-01 et RG-APP-02 n'est pas dans le CDC du dépôt : le plan applique DECISIONS. Signale toute incohérence avec ce que DECISIONS dit.

## 3. Points à vérifier en priorité

- **Règle** : conforme à DECISIONS (filière OU au moins une compétence ; valeurs désactivées ; entreprise sans profil) ; cas limites (classe sans filière, filière d'un autre apprenant, plusieurs compétences).
- **Confidentialité** : rien du profil recherché de l'entreprise au-delà de l'intersection ; aucune donnée d'un autre apprenant ; périmètre « Ma journée » inchangé.
- **Performance** : nombre de requêtes constant ; index des tables d'association.
- **Ordre** : stable, insensible aux accents et aux majuscules.
- **Frontend : enchaînements d'erreur** — chargement, erreur, aucun événement, aucune entreprise, aucune suggestion ; accessibilité du badge (pas seulement la couleur, contraste) ; mobile.
- **Tests prévus** : cas importants manquants.
- Signale aussi tout autre défaut évident du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Format du rapport `docs/reviews/REVIEW-PLAN-T-45.md`

Première ligne : `# Revue du plan T-45 — Suggestions d'entreprises aux apprenants`.

En-tête ; références et périmètre ; avis sur la décision 5 ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions au responsable technique ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
