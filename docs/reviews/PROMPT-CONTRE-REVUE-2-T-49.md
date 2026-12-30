# Prompt de contre-revue Codex n° 2 (dernière) — code de T-49 (JD-51)

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue n° 2, la dernière**, du code de T-49. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-49-contre-revue-2.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données, règle de revue et décisions acceptées** : celles de `docs/reviews/PROMPT-REVUE-T-49-erreurs-connues.md` s'appliquent toutes. En plus, **E-37, E-38 et E-39** sont reportées : ne les signale pas de nouveau. Le décalage de 58 px du formulaire quand un message s'ajoute en haut de la page sur ordinateur est accepté.

## 1. À lire

- Tes constats : `docs/reviews/REVIEW-T-49-contre-revue.md`. Corrections : `docs/PROGRESS.md`, dernière entrée, partie « Corrections après la contre-revue Codex n° 1 ».
- Branche `fix/T-49-erreurs-connues`, base `develop` (`4295ea8`), **non commitée** : `git diff develop` et fichiers non suivis (mêmes exclusions que la première revue).

## 2. À vérifier

Pour les **constats 1 et 2** : corrigé, corrigé en partie ou non corrigé, avec ta preuve.

1. **Constat 1**, `pages/CompanyInterviewPage.tsx` (`rereadOptions`, `suggestRecruiter`) : première lecture lente, relecture en échec après l'abandon, deux choix rapides, choix refusé. Aucun ancien recruteur enregistré ; la grille n'affiche ni erreur ni chargement sans fin à cause de l'abandon.
2. **Constat 2**, `pages/CompaniesPage.tsx` (`openPanel`, `closePanel`, deux blocs séparés) et `lib/reveal.ts` (`typing`) : réinitialisation, création et modification tardives ; succès et refus ; formulaire de la même entreprise rouvert ; profils recherchés. La fiche de connexion, visible une seule fois, s'affiche toujours et n'est jamais perdue. Aucune double création possible.
3. **Messages et formulaires** des deux onglets toujours amenés à l'écran sur téléphone hors saisie, avec la nouvelle règle `typing`.
4. **Tests ajoutés** : passeraient-ils sans la protection qu'ils vérifient ?

Signale aussi tout défaut évident que tu remarques dans les fichiers modifiés, même hors des constats. Comme c'est la dernière contre-revue, sépare clairement ce qui touche **aux données ou aux droits** (à corriger) du reste (à reporter dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build` (attendu : 764 tests, 36 fichiers). Aucun fichier backend modifié depuis ta première revue : pas de suite Laravel à relancer. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Contre-revue 2 du code T-49 — erreurs connues`. En-tête (date, branche, base) ; état des constats 1 et 2 ; nouveaux constats du plus grave au moins grave (fichier et ligne, scénario, correction proposée, **touche aux données ou aux droits, ou non**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
