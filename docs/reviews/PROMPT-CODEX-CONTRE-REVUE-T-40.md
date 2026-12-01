# Prompt de contre-revue Codex — code de T-40 (JD-32) : espace apprenant

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu as rendu `docs/reviews/REVIEW-T-40-espace-apprenant.md` (« À fusionner après corrections mineures » : 1 mineur). Claude a traité ce rapport : tu fais une **contre-revue limitée**. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-40-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`.

**Backend inchangé** : aucun test backend requis (si tu en lances, vérifie `docker ps` et une seule suite à la fois).

## 1. Périmètre

- Branche `feature/T-40-espace-apprenant`, base `develop` (`921d105`), non commitée. Changements depuis ta revue : `frontend/src/pages/LearnerCompaniesPage.tsx` (condition de nettoyage de l'adresse), `frontend/src/learner/learnerSpace.test.tsx` (deux tests « revue du code, constat 1 »), `docs/PROGRESS.md` (paragraphe « Revue du code T-40 »).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Ce qu'il faut vérifier

- **Constat 1** : l'adresse n'est nettoyée qu'après la fin d'une lecture réussie (`isFetching` faux) ; jamais pendant une relecture avec ancienne liste en cache, ni après un échec ; les filtres valides pour la nouvelle liste sont gardés. Tests : ancienne liste en cache + relecture retardée ; ancienne liste en cache + relecture en échec.
- La correction ne casse pas : premier chargement sans cache, valeur inconnue retirée après lecture réussie (recherche gardée), aucun événement, erreur, retour arrière, aucune boucle de navigation, actualisations ultérieures (par exemple au retour sur l'onglet).
- Signale aussi tout défaut évident introduit ou laissé par cette correction, même hors de cette liste.

## 3. Contrôles

Frontend : `npm run lint`, `npx vitest run src/learner src/events src/layout`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-40-contre-revue.md`

Première ligne : `# Contre-revue du code T-40 — Espace apprenant`.

Pour le constat : « Corrigé », « Partiellement corrigé » ou « Non corrigé », avec la preuve (fichier et ligne, test) ; nouveaux constats éventuels (gravité, scénario, correction, rare ou non) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
