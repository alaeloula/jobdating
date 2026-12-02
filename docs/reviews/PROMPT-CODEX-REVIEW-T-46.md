# Prompt de revue Codex — code de T-46 (JD-47) : page de connexion animée

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **revue du code** de T-46. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-46-connexion.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV, aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx`. N'interroge pas la base locale `jobdating`. Backend non modifié : aucun test backend requis.

## 1. Ce qui est à revoir

- Branche `feature/T-46-connexion-animee`, base `develop` (`5d05053`), **non commitée** : `git diff develop` (dont la suppression de `frontend/src/assets/campus-youcode.jpg`) et fichiers non suivis. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/tasks/PLAN-T-46.md` **v1.1**, `docs/tasks/CURRENT_TASK.md`, `docs/PROGRESS.md` (entrée T-46) ; CDC AUTH-01.
- Fichiers : `frontend/src/pages/LoginPage.tsx` (formulaire « terminal »), `frontend/src/auth/LoginShowcase.tsx`, `frontend/src/auth/showcaseStyles.ts`, `frontend/src/pages/LoginPage.tsx`, test `frontend/src/auth/loginShowcase.test.tsx`.

## 2. Décisions à ne pas remettre en cause

Animation D + E (symboles du métier, éditeur qui tape une « rencontre »), bandeau sur mobile, photo supprimée, formulaire en style terminal en grand (œil, icônes, pastilles de profil, bouton animé), aucune dépendance. Signale seulement un écart du code avec elles ou une conséquence non traitée.

## 3. Points à vérifier en priorité

- **Accessibilité** : panneau entièrement décoratif (`aria-hidden`, rien de focalisable) ; titre de la page pour les lecteurs d'écran ; `prefers-reduced-motion` respecté (aucune animation, état final lisible) ; contraste des textes visibles ; pas de clignotement gênant.
- **Connexion inchangée** : formulaire, messages (session expirée, compte non activé, erreurs), soumission, redirections.
- **Formulaire « terminal »** (refait à la demande du responsable technique) : pastilles de profil (aide de l'identifiant, `aria-pressed`, rien envoyé au serveur), œil afficher / masquer (type du champ, libellé, gestionnaires de mots de passe), bouton animé et état « Connexion… », lisibilité et contraste en thème sombre, focus visible au clavier, libellés intacts pour les lecteurs d'écran.
- **Mise en page** : grand écran (1024, 1280, 1920 px de large ; hauteurs 700 à 1080 px), tablette, mobile 375 px : rien ne déborde, le formulaire reste accessible sans défilement inutile, aucun défilement horizontal.
- **Technique** : styles injectés par `<style>` (deux instances) — conflits, coût, alternative ; animation de `width` en `steps()` avec `ch` (polices, caractères accentués et « ✓ ») ; performances (halos flous, 14 symboles) ; textes fictifs uniquement.
- **Tests** : cas manquants ; tests qui passeraient sans la protection qu'ils vérifient.
- Signale aussi tout autre défaut évident, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 4. Contrôles

`npm run lint`, `npx vitest run src/auth`, `npm run build`. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 5. Format du rapport `docs/reviews/REVIEW-T-46-connexion.md`

Première ligne : `# Revue du code T-46 — Page de connexion animée`.

En-tête (date, branche, base) ; références et périmètre ; constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, fichier et ligne, problème, scénario, correction proposée, rare ou non) ; points vérifiés sans remarque ; tests lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
