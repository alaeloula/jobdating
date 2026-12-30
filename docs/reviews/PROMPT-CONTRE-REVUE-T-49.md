# Prompt de contre-revue Codex n° 1 — code de T-49 (JD-51)

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue n° 1** du code de T-49 (2 au maximum). **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-49-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données, règle de revue et décisions acceptées** : celles de `docs/reviews/PROMPT-REVUE-T-49-erreurs-connues.md` s'appliquent toutes. En plus, **E-37** (décision hors de l'écran quand il ne reste qu'environ 240 px visibles sur une tablette couchée) est reportée : ne la signale pas de nouveau.

## 1. À lire

- Tes constats : `docs/reviews/REVIEW-T-49-erreurs-connues.md`. Corrections : `docs/PROGRESS.md`, dernière entrée, partie « Corrections après la revue Codex ».
- Branche `fix/T-49-erreurs-connues`, base `develop` (`4295ea8`), **non commitée** : `git diff develop` et fichiers non suivis (mêmes exclusions que la première revue).

## 2. À vérifier

Pour **chacun des 6 constats** : corrigé, corrigé en partie ou non corrigé, avec ta preuve. En particulier :

1. **Constat 1**, `pages/CompanyInterviewPage.tsx` (`recentRecruiter`, `suggestRecruiter`) : le nombre de lectures réussies (`dataUpdateCount`) décide qui l'emporte. Cherche un ordre de réponses où un ancien recruteur, un recruteur désactivé ou un choix refusé serait présélectionné et enregistré ; vérifie aussi une lecture lancée avant la confirmation et terminée après.
2. **Constat 2**, `passwords/useLinkToken.ts`, `pages/ActivationPage.tsx`, `pages/ResetPasswordPage.tsx` : `isCurrent`, reprise de la vérification (aucune boucle), identité affichée après le succès tardif d'une activation, jeton jamais dans l'adresse ni dans un cache.
3. **Constat 3**, `lib/api.ts` : une panne réseau de la session courante reste une erreur ; annulation inchangée.
4. **Constat 4**, `companies/useKeyboardArea.ts`, et la barre d'actions de `CompanyInterviewPage.tsx` et `PassageCorrectionPage.tsx` (`md:in-data-clavier:[@media(max-height:500px)]:static`) : aucun changement pour une fenêtre normale ; barre de retour après la saisie.
5. **Constat 5**, `lib/InlineConfirm.tsx`, `lib/reveal.ts`, `pages/CompaniesPage.tsx`, `events/ParticipantsPanel.tsx` : focus à l'ouverture, à l'annulation, après succès et après refus, sur les deux onglets ; aucun focus volé pendant une saisie ; réinitialisation du mot de passe ouverte depuis l'onglet des participantes.
6. **Constat 6**, `lib/HistoryStatus.tsx` et les deux pages d'import : premier chargement, page suivante en échec, nouvel essai lent, relecture en échec d'une page déjà lue.
7. **Tests ajoutés** : passeraient-ils sans la protection qu'ils vérifient ? Le constat 4 n'a pas de test automatique (vérifié au navigateur).

Signale aussi tout défaut évident que tu remarques dans les fichiers modifiés, même hors des constats.

## 3. Contrôles

Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2`, `npm run build` (attendu : 759 tests, 36 fichiers). Aucun fichier backend modifié depuis ta revue : pas de suite Laravel à relancer. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Contre-revue 1 du code T-49 — erreurs connues`. En-tête (date, branche, base) ; tableau des 6 constats ; nouveaux constats du plus grave au moins grave (fichier et ligne, scénario, correction proposée, **rare et sans impact ou non**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
