# Prompt de contre-revue Codex — plan de T-61 (JD-41) : exports CSV et Excel, journal des exports

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu fais la **contre-revue du plan** de T-61, après corrections, **avant** l'écriture du code. **Tu ne modifies aucun fichier, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/CONTRE-REVUE-PLAN-T-61.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Données :** n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni `backend/.env`, ni le classeur `JobDating 2027 YouCode .xlsx` (jamais, même pour le modèle). N'interroge pas la base locale `jobdating` (données réelles).

## 1. Ce qui est à revoir

- `docs/tasks/PLAN-T-61.md` **version 1.1** (décisions 9 à 15 ajoutées ou reformulées) ; ta revue précédente : `docs/reviews/REVIEW-PLAN-T-61.md` (« Plan à revoir » : 2 majeurs, 2 mineurs, 1 suggestion, 2 questions).
- Mêmes références et même code de référence que ta première revue ; vérifie en plus, dans les dépendances installées, ce dont dépend la v1.1 : envoi d'un fichier temporaire avec `Content-Length` par `StreamedResponse`, `START TRANSACTION WITH CONSISTENT SNAPSHOT` sous MySQL 8 avec la connexion Laravel du projet, règles de noms d'onglets d'OpenSpout.
- Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.

## 2. Points à vérifier

1. **Suivi de tes 5 constats et 2 questions** : traité / partiel / non traité, avec justification.
2. **Décision 11 (préparer, journaliser, envoyer)** : frontière de réussite claire ; erreurs en préparation, à la fermeture et à l'insertion du journal → JSON sans octet du fichier ni ligne réussie ; suppression des temporaires après envoi et après échec ; ce que le journal prétend (préparé et envoyé, pas reçu). Reste-t-il un cas où des données sortent sans trace ?
3. **Décision 13 (instantané cohérent)** : faisabilité réelle avec Laravel et MySQL 8 (isolement, connexion utilisée par toutes les lectures, chargements groupés compris) ; effet sur les tests (`RefreshDatabase` et transactions imbriquées) ; test de concurrence prévu réaliste.
4. **Droits (tableau 2.4)** : complet et cohérent avec les routes existantes (`/me/passages`, `/audit-logs`, `/stats/*`) ; cumul pour l'Excel complet ; aucun export plus permissif que l'écran.
5. **Décisions 12, 14, 15** : unité de `row_count`, noms d'onglets compatibles Excel, mentions sur les six combinaisons.
6. **Tests prévus** : oracle indépendant du Détail, comparaison écran / fichier, neutralisation de toutes les surfaces, échecs, concurrence.
7. Signale aussi **tout autre défaut évident** du plan, même hors de cette liste.

Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (il pourrait alors être reporté dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Format du rapport `docs/reviews/CONTRE-REVUE-PLAN-T-61.md`

Première ligne : `# Contre-revue du plan T-61 — Exports CSV et Excel, journal des exports`.

En-tête ; tableau de suivi des 5 constats et 2 questions ; nouveaux constats numérotés du plus grave au moins grave (Bloquant / Majeur / Mineur / Suggestion, section du plan, problème, scénario ou référence, correction proposée, rare ou non) ; points vérifiés sans remarque ; **verdict** (« Plan validé », « Plan validé après corrections mineures », « Plan à revoir »).
