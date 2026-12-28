# Contre-revue n° 2 du code T-43 — régularisation d'un passage

**Date** 28 décembre 2026 · **Branche** `feature/T-43-regularisation` · **Base et HEAD** `c69203e`

**Tâche** JD-35 · **Événement** janvier 2027. Revue du diff de travail et des fichiers non suivis de T-43. Les décisions validées et E-01 à E-35 sont pris en compte. Le changement de cookie de la PR 49 est hors périmètre. [Première revue](REVIEW-T-43-regularisation.md) · [Première contre-revue](CONTRE-REVUE-T-43-regularisation.md) · [Corrections annoncées](../PROGRESS.md) · [Plan T-43](../tasks/PLAN-T-43.md)

## Vérification des quatre corrections

| Constat de la première contre-revue | Statut | Preuve |
| --- | --- | --- |
| 1. Création en double après perte de l’UUID | **Partiel** | Dans Chromium, une création intermédiaire traitée après la perte de réponse conserve l’UUID de la première. Un `201 {}`, un `401` ou un `429` permettent aussi de rejouer le même UUID. Après un succès complet, une seconde rencontre identique confirmée reçoit un nouvel UUID. Une réponse tardive d’un ancien formulaire ou un `201` qui contient seulement l’identifiant fait encore perdre la tentative avec un stockage fonctionnel. |
| 2. Reprise mélangée entre deux administrateurs | **Corrigé** | Dans le même onglet, le compte B reçoit un UUID distinct pour la même saisie. De retour sous A, le navigateur retrouve l’UUID d’A. Le test échoue si la clé de stockage perd l’identifiant du compte. |
| 4. Rejeu d’une ancienne affectation dans la même seconde | **Corrigé** | Laravel exécute un aller-retour à horloge figée sur un passage déjà affecté. La date utilisée pour la comparaison progresse à chaque changement et l’ancien rejeu reçoit `409`. Remettre l’heure brute fait échouer le test. |
| 6. Réponses composées à partir d’états différents | **Corrigé** | Le test MySQL fait attendre un rejeu de démarrage derrière une sauvegarde. La réponse contient le commentaire et le point fort du même état. Les lectures du détail entreprise et administrateur gardent ensemble l’ancienne identité et son commentaire lorsqu’une correction se valide après la première lecture. Chacune des trois protections est couverte par une mutation qui fait échouer son test. Le déplacement du contrôle d’inscription introduit un défaut distinct dans les refus hors périmètre. |

## Nouveaux constats

### 1. Majeure — La réponse tardive d’un formulaire efface une autre création incertaine

**Confirmé dans Chromium avec une API fictive. Rare et touche aux données, à corriger.** Soumettre A et retenir sa réponse après la création côté serveur. Cliquer sur « Suivi », rouvrir « Ajouter un passage » dans le même onglet et soumettre B. Le stockage contient alors les deux UUID. Le serveur crée B mais sa réponse se perd. Rendre ensuite le succès de A redirige vers la fiche de A et efface toute la clé du compte. L’ancien formulaire règle A à partir de sa copie locale, qui date d’avant B. Après rechargement, ressaisir B et confirmer l’avertissement crée un doublon. Le banc compte **quatre POST, trois UUID et trois passages, dont deux pour B**. Les écritures et effacements du stockage ont réussi.

**Correction minimale.** Mettre à jour la tentative concernée dans l’état courant du stockage, sans réécrire la copie d’une ancienne instance du formulaire. À la clôture, retirer seulement l’entrée qui porte encore l’UUID de la demande réglée, et rediriger uniquement si le formulaire d’origine est encore ouvert. Tester le retour du succès de A après l’envoi puis la perte de réponse de B dans le même onglet. `frontend/src/pages/PassageCreatePage.tsx:84–89,110–128` · `frontend/src/corrections/api.ts:114–131`

### 2. Majeure — Un succès avec l’identifiant seul fait perdre la reprise

**Confirmé dans Chromium avec une API fictive. Rare et touche aux données, à corriger.** Le serveur crée le passage puis renvoie `201 {"data":{"id":7}}`. La vérification accepte l’identifiant numérique. Le formulaire efface la tentative et place la réponse partielle dans le cache. En simulant ensuite un `503` sur la lecture du détail, Chromium affiche une erreur de rendu à la lecture de `learner.id`. Revenir au formulaire, ressaisir puis confirmer la rencontre existante utilise un nouvel UUID et crée un doublon. Le banc compte **trois POST, deux UUID et deux passages**. Le corps partiel et le `503` sont injectés par le banc.

**Correction minimale.** Vérifier la structure nécessaire au détail avant de solder la tentative et d’alimenter le cache. Avec une réponse partielle, traiter l’issue comme incertaine et conserver l’UUID jusqu’à une réponse exploitable. Tester un `201` dont `data` contient seulement l’identifiant, puis une lecture du détail en échec et un rejeu. `frontend/src/corrections/api.ts:86–90` · `frontend/src/pages/PassageCreatePage.tsx:119–125` · `frontend/src/pages/PassageCorrectionPage.tsx:59–69`

### 3. Mineure — Le rejeu peut renseigner sur l’état d’un passage après la sortie du périmètre

**Confirmé dans Laravel sur MySQL. Rare et touche au contrôle du périmètre, à corriger.** Une entreprise démarre un passage pour A, puis l’administration réaffecte le passage et retire A de l’événement. Le rejeu du démarrage d’A reçoit `409 passage_learner_changed`. Avec un nouvel UUID, la même demande reçoit `404`. Un passage annulé avant la désactivation du compte d’A produit de même `409 passage_cancelled` au rejeu, alors qu’un passage actif reçoit `404` après désactivation. Le `409` révèle l’état de la rencontre par son code. Les deux sondes confirment l’absence de fiche ou d’évaluation dans la réponse et l’absence de nouvelle écriture dans les passages, les tentatives et l’audit.

**Correction minimale.** Garder les lectures verrouillantes avant la première lecture simple. Appliquer ensuite le contrôle d’inscription avant les refus qui dépendent de la tentative ou de l’état du passage. Couvrir les réponses au rejeu après retrait et après désactivation, en plus des scénarios où l’apprenant reste inscrit. `backend/app/Services/Passages/PassageService.php:88–103,118–134` · `backend/app/Models/Learner.php:104–112` · `backend/app/Services/Events/EventParticipationService.php:126–140`

## Contrôles lancés

- **Frontend.** `npm run lint`, `npx tsc -b` et `npm run build` réussis. Vitest avec `--maxWorkers=2` donne **724 tests réussis dans 35 fichiers, en 176,73 s**. Vite signale un fichier JavaScript minifié supérieur à 500 kB.
- **Chromium avec application compilée et API fictive.** Les ressources compilées sont servies par interception. Le banc couvre le rechargement suivi d’un rejeu, une nouvelle rencontre identique après succès, une création intermédiaire, la séparation entre deux comptes et la reprise après `201 {}`, `401` et `429`. Il reproduit aussi les deux doublons décrits ci-dessus.
- **PHPStan et Pint.** PHPStan sur `app/` avec `--memory-limit=1G --no-progress` donne zéro erreur. Pint `--test` passe sur **27 fichiers PHP** du périmètre.
- **Laravel ciblé.** `php artisan test tests/Feature/Passages tests/Feature/Evaluations tests/Feature/FollowUps tests/Feature/Stats` sous Docker Compose sur MySQL 8.0 dédié et `jobdating_test`, groupe lent inclus. Le premier lancement donne **239 réussis, 1 en échec, 2 218 assertions, 309,28 s**. Le test de détail reçoit `500 Session store not set on request` parce que le domaine d’origine `localhost:5173` manque dans la configuration de la copie isolée. Le témoin relancé avec les domaines de `.env.example` donne **1 test réussi, 6 assertions, 3,07 s**. La relance des quatre suites avec ce réglage donne **240 tests réussis, 2 223 assertions, 229,03 s**.
- **Banc Laravel.** **2 tests réussis, 19 assertions, 2,88 s**. Il vérifie les refus après retrait ou désactivation et compare le nombre de passages, de tentatives et de lignes d’audit avant et après.
- **Sensibilité des tests.** Les cinq variantes frontend temporaires produisent chacune l’échec attendu. Elles retirent la conservation lors d’une autre création, le contrôle du succès sans données, la conservation après `401` ou `429`, puis la séparation par compte. Les quatre variantes Laravel font aussi échouer leur test ciblé. Elles avancent la lecture de l’inscription, retirent séparément les transactions des deux routes de détail ou remettent l’heure brute de l’affectation.
- **Données et diff.** Suites Laravel lancées successivement dans une copie isolée. `git diff --check` réussi, avec avertissements de conversion de fins de ligne. Aucun `.env.testing` dans `backend/`. Campagne E2E et tests de charge hors périmètre.

## Verdict

**À reprendre.** Préserver les UUID encore incertains lors des réponses tardives ou partielles. Appliquer le refus hors périmètre avant de rendre l’état d’une ancienne rencontre.
