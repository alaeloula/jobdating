# Prompt de contre-revue Codex — code de T-46 (JD-47) : page de connexion animée

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu as rendu `docs/reviews/REVIEW-T-46-connexion.md` (« À fusionner après corrections mineures » : 2 mineurs, et la limite « bouton sous l'écran »). Claude a traité ce rapport et compacté le formulaire à la demande du responsable technique : tu fais une **contre-revue limitée**. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-46-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV, aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`. Backend non modifié : aucun test backend requis.

## 1. Périmètre

- Branche `feature/T-46-connexion-animee`, base `develop` (`5d05053`), non commitée. Changements depuis ta revue : `frontend/src/pages/LoginPage.tsx` (contraste du texte indicatif, compactage, position du lien « Mot de passe oublié ? »), `frontend/src/auth/LoginShowcase.tsx` (badge de fin dans le flux), `frontend/src/auth/loginShowcase.test.tsx` (trois tests « Revue du code T-46 »), `docs/PROGRESS.md` (paragraphe « Revue du code T-46 »).
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Ce qu'il faut vérifier

- **Constat 1** : contraste du texte indicatif de l'identifiant ≥ 4,5:1 mesuré (annoncé : 5,85:1).
- **Constat 2** : badge « Entretien commencé » sans chevauchement des lignes, avec et sans animation, mobile et ordinateur.
- **Compactage** : bouton « Se connecter » visible sans défilement aux tailles 375 × 812, 768 × 1024, 1024 × 700, 1280 × 700, 1920 × 1080 (avec et sans messages de session expirée / avis) ; aucun défilement horizontal ; lien « Mot de passe oublié ? » sur la ligne du libellé sans chevaucher le libellé (textes longs, zoom 200 %), et **après** le champ dans l'ordre du clavier ; lisibilité inchangée.
- La connexion, les messages, les pastilles, l'œil et le mode « moins d'animations » restent conformes à ta première revue.
- Signale aussi tout défaut évident introduit ou laissé par ces corrections, même hors de cette liste.

## 3. Contrôles

`npm run lint`, `npx vitest run src/auth`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport `docs/reviews/REVIEW-T-46-contre-revue.md`

Première ligne : `# Contre-revue du code T-46 — Page de connexion animée`.

Pour chaque constat et pour le compactage : « Corrigé », « Partiellement corrigé » ou « Non corrigé », avec la preuve (fichier et ligne, mesure, test) ; nouveaux constats éventuels (gravité, scénario, correction, rare ou non) ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
