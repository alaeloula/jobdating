# Prompt de contre-revue Codex — code de T-47 (JD-48) : apprenant, page « Entreprises » en cartes

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu as rendu `docs/reviews/REVIEW-T-47-cartes.md` (« À fusionner après corrections mineures » : 2 mineurs). Claude a traité ce rapport : tu fais une **contre-revue limitée**. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-47-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV, aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`. Backend non modifié : aucun test backend requis.

## 1. Périmètre

- Branche `feature/T-47-entreprises-cartes`, base `develop` (`9666337`), non commitée. Changements depuis ta revue : `frontend/src/learner/LearnerCompanyCard.tsx` (colonne emplacement de la ligne, couleur des libellés), `frontend/src/learner/companyViews.test.tsx` (deux tests « Revue du code T-47 »), `docs/PROGRESS.md` (paragraphe « Revue du code T-47 »).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Ce qu'il faut vérifier

- **Constat 1** : vue Liste avec étage et table de 50 caractères, nom long et raison : aucun débordement masqué, nom et raison lisibles, emplacement complet, à 1024 et 1280 px (et largeurs intermédiaires).
- **Constat 2** : contraste des libellés « Étage » / « Table » ≥ 4,5:1 mesuré sur le fond final (annoncé : 7,02:1) ; contraste de « À venir » dans la liste.
- La correction ne dégrade pas les cartes, la liste avec des valeurs courtes, ni le mobile.
- Signale aussi tout défaut évident introduit ou laissé par ces corrections, même hors de cette liste.

## 3. Contrôles

`npm run lint`, `npx vitest run src/learner src/events`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-47-contre-revue.md`

Première ligne : `# Contre-revue du code T-47 — Page « Entreprises » en cartes`.

Pour chaque constat : « Corrigé », « Partiellement corrigé » ou « Non corrigé », avec la preuve (fichier et ligne, mesure, test) ; nouveaux constats éventuels (gravité, scénario, correction, rare ou non) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
