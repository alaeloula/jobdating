# Prompt de deuxième contre-revue Codex — code de T-46 (JD-47) : page de connexion animée

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu as rendu `docs/reviews/REVIEW-T-46-contre-revue.md` (« À fusionner après corrections mineures » : bouton sous l'écran avec messages, lien « Mot de passe oublié ? » sur le libellé avec texte agrandi). Claude a traité ces deux points (option A choisie par le responsable technique pour le premier) : tu fais une **contre-revue limitée**. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-46-contre-revue-2.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV, aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`. Backend non modifié : aucun test backend requis.

## 1. Périmètre

- Branche `feature/T-46-connexion-animee`, base `develop` (`5d05053`), non commitée. Changements depuis ta contre-revue : `frontend/src/pages/LoginPage.tsx` (resserrement avec message, grille libellé / lien), `frontend/src/auth/LoginShowcase.tsx` (prop `bare` du bandeau mobile), `frontend/src/auth/loginShowcase.test.tsx` (trois tests « Contre-revue du code T-46 »), `docs/PROGRESS.md` (paragraphe « Contre-revue du code T-46 »).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Ce qu'il faut vérifier

- **Point 1 (option A)** : avec un message, bouton entièrement visible aux tailles 375 × 812, 768 × 1024, 1024 × 700, 1280 × 700, 1920 × 1080, dans les quatre états (sans message, session expirée, avis, les deux) ; contenu des messages intact ; tout revient sans message ; pastilles, aide et champs toujours présents.
- **Point 2** : libellé « Mot de passe » et lien sans chevauchement, texte normal et agrandi (200 %), écran étroit ; lien toujours après le champ au clavier.
- La connexion, les messages d'erreur, les pastilles, l'œil, le mode « moins d'animations » et les constats déjà corrigés restent conformes.
- Signale aussi tout défaut évident introduit ou laissé par ces corrections, même hors de cette liste.

## 3. Contrôles

`npm run lint`, `npx vitest run src/auth`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-46-contre-revue-2.md`

Première ligne : `# Deuxième contre-revue du code T-46 — Page de connexion animée`.

Pour chaque point : « Corrigé », « Partiellement corrigé » ou « Non corrigé », avec la preuve (fichier et ligne, mesure, test) ; nouveaux constats éventuels (gravité, scénario, correction, rare ou non) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
