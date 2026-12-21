# Prompt de contre-revue Codex — code de T-15 (JD-20) : programme de l'événement

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu as rendu `docs/reviews/REVIEW-T-15-programme.md` (« À fusionner après corrections mineures » : 2 mineurs). Claude a traité ce rapport : tu fais une **contre-revue limitée**. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-15-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`.

**Base de test partagée :** avant de lancer un test backend, vérifie avec `docker ps` qu'aucune autre commande `php artisan test` ne tourne. N'en lance jamais deux à la fois. (Aucun fichier backend n'a changé depuis ta revue.)

## 1. Périmètre

- Branche `feature/T-15-programme`, base `develop` (`c179972`), non commitée. Changements depuis ta revue : `frontend/src/events/ProgramPanel.tsx`, `frontend/src/events/program.ts`, `frontend/src/events/program.test.tsx` ; `docs/PROGRESS.md` (entrée T-15, paragraphe « Revue du code »).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Ce qu'il faut vérifier

- **Constat 1** (lecture seule après archivage par un autre) : `ProgramSection` prend en compte l'état `archived` renvoyé avec le programme (mention « Événement archivé : le programme est en lecture seule. », boutons et formulaires retirés, message du refus conservé en tête) ; `useRefreshProgram` invalide aussi `['events']`. Test « constat 1 » : liste toujours « non archivée », programme relu archivé.
- **Constat 2** (blocs hors vue, focus) : formulaire de modification et confirmation de suppression rendus **sous la ligne concernée** ; focus dans le bloc ouvert (heure de début / confirmation), rendu au bouton d'origine à l'annulation et après l'enregistrement, à « Ajouter un créneau » après une suppression ; message d'erreur d'une suppression refusée affiché dans la confirmation. Test « constat 2 » avec assertions de focus.
- Les corrections ne cassent pas : changement d'événement (remise à zéro), double clic, 422 / 409 avec saisie conservée, écriture réussie puis relecture en échec, lecture seule Direction, liste participants.
- Signale aussi tout défaut évident introduit ou laissé par ces corrections, même hors de cette liste.

## 3. Contrôles

Frontend : `npm run lint`, `npx vitest run src/events src/layout`, `npm run build`. Backend inchangé : aucun test backend requis (si tu en lances, une seule suite à la fois). Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-15-contre-revue.md`

Première ligne : `# Contre-revue du code T-15 — Programme de l'événement`.

Pour chaque constat : « Corrigé », « Partiellement corrigé » ou « Non corrigé », avec la preuve (fichier et ligne, test) ; nouveaux constats éventuels (gravité, scénario, correction, rare ou non) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
