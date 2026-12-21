# Prompt de contre-revue Codex — plan de T-34 (JD-31), version 1.1

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du plan** de T-34 (version 1.1), **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-34.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating` (elle contient des données réelles). N'installe aucune dépendance, ne lance aucun conteneur.

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-34.md` (**version 1.1**) et `docs/tasks/CURRENT_TASK.md` ; branche `feature/T-34-e2e-mobile` (base `develop`, `d54d709`), documents non commités.
- Première revue : `docs/reviews/REVIEW-PLAN-T-34.md` (« Plan à revoir » : 1 bloquant, 1 majeur, 2 mineurs, 2 questions).
- Décisions **1 à 9 validées** (dont 6 : isolation par montages Docker et utilisateur MySQL dédié ; 7 : même montage en local et en CI ; 8 : refus entre 23:30 et 23:59 ; 9 : déclencheur `pull_request` provisoire). Ne les remets pas en cause, sauf contradiction avec le CDC ou défaut technique.
- Code de référence : `docker-compose.yml`, `docker/php/`, `docker/mysql/init/`, `frontend/vite.config.ts`, `backend/.env.example` (jamais `backend/.env`), `backend/config/database.php`, `filesystems.php`, `session.php`, `sanctum.php`, le framework Laravel installé (`LoadEnvironmentVariables`, `ServeCommand`, `FreshCommand`), `.github/workflows/ci.yml`, service CV (`app/Services/Cv*`).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Points à vérifier

1. **Les 4 constats et les 2 questions de la première revue** : corrigé / partiel / non corrigé, avec la section du plan.
2. **Isolation** : les montages (fichier vide sur `/app/.env`, volumes sur `storage` et `bootstrap/cache`, code en lecture seule) et l'utilisateur MySQL dédié ferment-ils **tous** les chemins vers `jobdating`, `jobdating_test`, `backend/.env` et les vrais CV, y compris sur Docker Desktop Windows ? `e2e:check` vérifie-t-il la configuration **effective** avant toute écriture ? Ses tests négatifs sont-ils suffisants et réalisables sans toucher aux bases réelles ?
3. **Lanceur** : ordre, ports, verrou, attente de disponibilité, nettoyage sur succès / échec / interruption, préservation du MySQL et des volumes de développement ; même fonctionnement en CI.
4. **CV** : enregistrement par le service réel et vérification d'un vrai PDF.
5. **Scénario** : couverture, attentes de sauvegarde, confirmation de départ, vérification serveur avant déconnexion, cas `passage_closed`.
6. **CI** : déclencheur provisoire, artefacts, durée.
7. Signale aussi **tout autre défaut évident** du plan, même hors des constats de la première revue.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-34.md`

Première ligne : `# Contre-revue du plan T-34 — Test de bout en bout du parcours entreprise sur mobile`.

En-tête (date, version du plan, branche, base) ; tableau de suivi des 4 constats et des 2 questions ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; questions éventuelles ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
