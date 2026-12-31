# Prompt de contre-revue Codex n° 1 — code de T-69 (JD-56)

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue n° 1** du code de T-69 (2 au maximum). **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-69-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données, règle de revue et décisions acceptées** : celles de `docs/reviews/PROMPT-REVUE-T-69-conventions-case.md` s'appliquent toutes. En plus, **E-42** (page restée ouverte pendant la mise à jour, ton constat 2) est reportée avec l'accord de l'utilisateur : ne la signale pas de nouveau.

## 1. À lire

- Tes constats : `docs/reviews/REVIEW-T-69-conventions-case.md`. Corrections : `docs/PROGRESS.md`, dernière entrée, partie « Corrections après la revue Codex ».
- Branche `feature/T-69-conventions-case`, base `develop` (`84fed9d`), **non commitée** : `git diff develop` et fichiers non suivis (mêmes exclusions que la première revue).

## 2. À vérifier

Pour les constats **1, 3, 4, 5, 6 et 7** : corrigé, corrigé en partie ou non corrigé, avec ta preuve. En particulier :

1. **Constat 1**, `frontend/src/agreements/useTicks.ts` (`createTicks`, `ticksOf`) : la file vit hors de la page, une par session. Quitter et revenir pendant un ou plusieurs envois ; revenir après plus de 5 minutes (liste sortie du cache) ; déconnexion, session finie et changement de compte ; aucun message, choix ou envoi de l'ancien compte.
2. **Constat 4**, même fichier : toute relecture réussie règle les échecs du même événement (abonnement au cache de TanStack Query). Cherche un ordre de réponses où un message disparaît ou change à tort, ou bien reste alors que la liste dit le contraire. « Non confirmé » seulement quand le serveur a peut-être enregistré.
3. **Constat 3**, `PartnershipAgreementService::overview` : lecture en transaction ; aucun effet sur les verrous ni sur les écritures. Le test passe-t-il sans la correction ?
4. **Constats 5 et 6**, `AgreementsPage.tsx`, `AgreementList.tsx`, `FailureMessage.tsx` : un message jamais affiché deux fois ni invisible ; focus après « Fermer » ; actualisation automatique toujours reprise.
5. **Constat 7**, `AgreementsPage.tsx` : total égal aux cases affichées à tout moment, y compris pour une entreprise retirée.
6. **Tests ajoutés** : passeraient-ils sans la protection qu'ils vérifient ?

Signale aussi tout défaut évident que tu remarques dans les fichiers modifiés, même hors des constats.

## 3. Contrôles

Frontend (dans `frontend/`) : `npm run lint`, `npx tsc -b`, `npx vitest run --maxWorkers=2` (attendu : 770 tests), `npm run build`. Backend : `docker compose run --rm -T php php artisan test tests/Feature/Agreements` (attendu : 20 tests), Pint (`--test`) sur les fichiers PHP modifiés, PHPStan. Ne prétends jamais avoir lancé un test qui n'a pas tourné.

## 4. Format du rapport

Première ligne : `# Contre-revue 1 du code T-69 — conventions, une case à cocher`. En-tête (date, branche, base) ; tableau des constats ; nouveaux constats du plus grave au moins grave (fichier et ligne, scénario, correction proposée, **rare et sans impact ou non**) ; contrôles lancés et résultats exacts ; **verdict** (« À fusionner », « À fusionner après corrections mineures », « À reprendre »).
