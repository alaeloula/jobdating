# Prompt de contre-revue Codex n° 2 — code de T-69 (JD-56)

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue n° 2, la dernière**, du code de T-69. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-69-contre-revue-2.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données, règle de revue et décisions acceptées** : celles de `docs/reviews/PROMPT-REVUE-T-69-conventions-case.md` s'appliquent toutes. **E-42** (page restée ouverte pendant la mise à jour) est acceptée : ne la signale pas de nouveau.

Après cette contre-revue, les défauts **rares et sans impact** sur les données ou les droits seront notés dans `docs/ERREURS_A_CORRIGER.md`, pas corrigés. Classe donc chaque constat avec soin.

## 1. À lire

- Tes constats : `docs/reviews/REVIEW-T-69-contre-revue.md`. Corrections : `docs/PROGRESS.md`, dernière entrée, partie « Corrections après la contre-revue Codex n° 1 ».
- Branche `feature/T-69-conventions-case`, base `develop` (`84fed9d`), **non commitée** : `git diff develop` et fichiers non suivis (mêmes exclusions que la première revue). Depuis la contre-revue n° 1, seuls des fichiers de `frontend/src/agreements/` et des documents ont changé.

## 2. À vérifier

Pour les constats **1 à 5** de la contre-revue n° 1 : corrigé, corrigé en partie ou non corrigé, avec ta preuve. En particulier :

1. **Constat 1**, `useTicks.ts` (`reload`) : la lecture part toujours après l'écriture, y compris cache vide, page quittée, lecture déjà en route ou réseau coupé. L'annulation suivie de `fetchQuery` laisse-t-elle un jour la page sans liste, en chargement sans fin ou en erreur à tort ? L'actualisation automatique reprend-elle ensuite ?
2. **Constat 2**, `api.ts` (`callApi`) : 403 sans effet hors de la page, redirection gardée quand la page est affichée, 401 traité partout. Aucun refus passé sous silence sur la page.
3. **Constat 3**, `useTicks.ts` (`announce`, `resultOf`) : annonce juste après plusieurs envois, une suppression recochée ou une relecture en échec ; aucune annonce répétée à tort.
4. **Constat 4**, `AgreementList.tsx` : confirmation oubliée quand l'événement ou la convention change ; pas de boucle d'affichage ; actualisation reprise.
5. **Constat 5**, `focus.ts`, `AgreementRow.tsx`, `FailureMessage.tsx` : focus après « Fermer », « Annuler » et « Décocher ».
6. **Changement de compte** : la fin d'une ancienne file ne touche ni la liste, ni les messages, ni la session du compte suivant.
7. **Tests ajoutés** (`CR1-…` et « changement de compte entre deux enregistrements ») : passeraient-ils sans la protection qu'ils vérifient ?

Signale aussi tout défaut évident que tu remarques dans les fichiers modifiés, même hors des constats.

## 3. Contrôles

Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2` (attendu : 778 tests), `npm run build`. Backend : `docker compose run --rm -T php php artisan test tests/Feature/Agreements` (attendu : 20 tests). Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Contre-revue 2 du code T-69 — conventions, une case à cocher`. En-tête (date, branche, base) ; tableau des constats ; nouveaux constats du plus grave au moins grave (fichier et ligne, scénario, correction proposée, **rare et sans impact ou non**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
