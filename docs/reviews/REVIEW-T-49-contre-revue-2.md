# Contre-revue 2 du code T-49 — erreurs connues

**Date** 30 décembre 2026 · **Branche** `fix/T-49-erreurs-connues` · **Base `develop` et HEAD** `4295ea8`

**Tâche** JD-51 · **Événement** janvier 2027. Revue du diff de travail et des nouveaux fichiers T-49. [Contre-revue 1](REVIEW-T-49-contre-revue.md) · [Corrections annoncées](../PROGRESS.md) · [Plan T-49](../tasks/PLAN-T-49.md)

## Vérification des deux constats

| Constat de la contre-revue 1 | Statut | Preuve |
| --- | --- | --- |
| 1. Une première lecture tardive impose un ancien recruteur | **Corrigé en partie** | Chromium retient une première lecture qui avait vu C. Quand B est confirmé, une deuxième lecture part et la réponse C ne modifie plus les choix. Après un `503` sur la deuxième lecture, « Recharger les choix » apparaît et la réactivation enregistre B. Deux choix rapides gardent le dernier choix confirmé. Après un `422` sur un choix, la réactivation reprend le recruteur autorisé renvoyé par la nouvelle lecture. Aucun ancien recruteur n’est enregistré dans ces quatre cas. Un `403` tardif de la requête abandonnée redirige encore l’écran (constat 4). |
| 2. Une réponse tardive ferme un autre formulaire | **Corrigé en partie** | Les succès tardifs d’une réinitialisation, d’une création et d’une modification conservent le champ, la valeur saisie et le focus. Le formulaire de la même entreprise, rouvert après être passé par ses profils, reste aussi en place. Un refus de réinitialisation s’affiche et garde la saisie. Les refus tardifs de création et de modification disparaissent avec leur formulaire d’origine. La fiche est bien rendue sous le formulaire, mais elle peut être effacée, remplacée ou retardée (constats 1, 3 et 5). Un reclic sur « Nouvelle entreprise » pendant l’envoi laisse le bouton de validation désactivé tant que le même formulaire reste monté. Après avoir changé de panneau, il est possible de soumettre deux créations (constat 2). |

À 375 px et hors saisie, la confirmation et le message de résultat arrivent à l’écran sur les deux onglets. Le formulaire « Modifier » arrive également à l’écran et reçoit le focus. L’arrivée d’une fiche pendant la saisie d’un champ texte conserve la position du champ dans la zone visible.

## À corriger avant fusion — données ou accès

### 1. Majeure — Une fiche de connexion valide disparaît ou est remplacée par une ancienne version

**Confirmé dans Chromium avec une API fictive. Touche aux identifiants remis aux entreprises.** Depuis les participantes, confirmer la réinitialisation de A et retenir sa réponse. Confirmer celle de B et rendre les réponses dans l’ordre B puis A. La fiche de B disparaît dès l’arrivée de A. Répéter sur une seule entreprise, en rendant d’abord la version 3 puis la 2, affiche le mot de passe de la version 2. Dans le banc, « J’ai imprimé la fiche » reçoit alors `409` pour cette version. Enfin, cliquer simplement sur « Nouvelle entreprise » alors qu’une fiche vient de s’afficher la fait disparaître, même sans soumission. Le serveur génère la version sous verrou, renvoie le mot de passe en clair une seule fois et refuse la confirmation d’impression d’une version ancienne. La fiche courante perdue oblige à réinitialiser de nouveau le mot de passe.

**Correction minimale.** Conserver en mémoire les fiches valides de chaque entreprise jusqu’à leur fermeture explicite. Pour une même entreprise, retenir la version la plus récente reçue, y compris après fermeture de sa fiche. Le bouton « Nouvelle entreprise » doit laisser la fiche disponible. Couvrir les deux ordres de réponse et l’ouverture du formulaire sans validation. `frontend/src/pages/CompaniesPage.tsx:52,67–76,105–110,306–309,329–339` · `backend/app/Services/Companies/CompanyService.php:287–308,318–325` · `backend/app/Http/Controllers/CompanyController.php:216–227`

### 2. Majeure — Revenir au formulaire pendant une création permet de recréer la même entreprise

**Confirmé dans Chromium avec une API fictive et comparé aux validations du serveur. Touche aux comptes et aux inscriptions.** Créer « Acme Fictive » avec le nom d’utilisateur `acme-fictive` et retenir le `201` après la création côté serveur. Ouvrir « Modifier » sur une autre fiche, revenir à « Nouvelle entreprise » et ressaisir le même nom. Le nouveau formulaire accepte la suggestion `acme-fictive-2` et son bouton est actif. Le banc enregistre deux POST valides et deux entreprises. Laravel exige un nom d’utilisateur unique et autorise les entreprises homonymes en création manuelle, conformément au plan T-64. La protection par `pending` appartient à l’instance du formulaire, qui a été démontée entre les deux envois.

**Correction minimale.** Garder l’état de la création en cours dans la page ou une mutation partagée par les deux instances. Empêcher un second envoi tant que la première création n’a pas de résultat, même après un changement de panneau. Tester la séquence création, modification d’une autre fiche, retour à la création et tentative de renvoi. `frontend/src/pages/CompaniesPage.tsx:87–91,102–110,300–314` · `frontend/src/companies/CompanyForm.tsx:45,75–90,239–240` · `backend/app/Http/Controllers/CompanyController.php:88–111` · `docs/tasks/PLAN-T-64.md:54–55`

### 3. Majeure — La fiche d’une entreprise créée attend la relecture de la liste

**Confirmé dans Chromium avec une API fictive. Touche à la remise des identifiants.** Répondre `201` à la création, puis retenir le `GET /companies` lancé pour actualiser la liste. Le serveur a renvoyé les identifiants, mais l’écran reste sur « Enregistrement… » et la fiche n’apparaît qu’au retour du `GET`. Si l’administrateur quitte la page pendant cette attente, le mot de passe reçu avec la création ne peut plus être récupéré à l’ouverture suivante.

**Correction minimale.** Transmettre les identifiants à la page dès réception du `201` et actualiser la liste indépendamment. Tester l’affichage de la fiche alors que la liste reste en attente. `frontend/src/companies/CompanyForm.tsx:81–90` · `frontend/src/companies/api.ts:106–108` · `frontend/src/pages/CompaniesPage.tsx:306–311` · `docs/reference/CAHIER_DES_CHARGES_V2.md:388–396`

### 4. Mineure — Un refus tardif d’une lecture abandonnée ferme la grille

**Confirmé dans Chromium avec une API fictive. Rare, interrompt l’accès à l’évaluation.** Retenir le premier `GET /me/evaluation-options`. Enregistrer B et rendre la nouvelle lecture avec `200`. Une fois la nouvelle liste visible, rendre l’ancien `GET` avec `403`. L’écran revient à `/entreprise` alors que la lecture valide vient de réussir et que la session est la même. `cancelQueries` écarte le résultat du cache. Comme la requête n’utilise pas le signal d’annulation, le client HTTP reçoit encore le refus et déclenche la redirection globale.

**Correction minimale.** Transmettre le signal de TanStack à la requête HTTP et vérifier l’annulation avant les effets globaux, y compris pendant la lecture du corps de la réponse. Tester qu’un `403` abandonné reste sans effet et qu’un refus de la lecture courante continue d’être traité. `frontend/src/pages/CompanyInterviewPage.tsx:388–393` · `frontend/src/companies/evaluationApi.ts:146–152` · `frontend/src/lib/api.ts:165–201` · `frontend/src/auth/guards.tsx:27–50`

### 5. Mineure — Un refus tardif de création ou de modification reste silencieux

**Confirmé dans Chromium avec une API fictive. Touche au suivi des écritures refusées.** Soumettre une création ou une modification, passer à un autre panneau et rendre un `422` sur le nom. Le formulaire ouvert conserve sa saisie, mais aucun message n’indique que l’enregistrement demandé a échoué. Même résultat quand on revient entre-temps sur la fiche de la même entreprise. Le même `422` donne bien un message sous le champ si le formulaire initial est encore monté. Le refus de réinitialisation, traité au niveau de la page, reste visible pendant la saisie d’un autre formulaire.

**Correction minimale.** Si le formulaire envoyé a été remplacé, publier le refus sur la page avec le nom de l’entreprise et l’action concernée. Garder les erreurs par champ lorsque le formulaire qui a envoyé la demande est encore à l’écran. `frontend/src/companies/CompanyForm.tsx:61–65,75–100` · `frontend/src/pages/CompaniesPage.tsx:59–63,87–91,300–325`

## À reporter — interface

### 6. Mineure — La fiche tardive déplace le focus pendant la sélection des profils

**Confirmé dans Chromium à 375 px. Sans perte des choix.** Retenir le succès d’une réinitialisation de A, ouvrir les profils recherchés de B et cocher une filière au clavier. Au retour de A, la case reste cochée, mais la page descend de 700 px et la fiche prend le focus. Les profils restent enregistrables. La règle de protection de la saisie exclut les cases à cocher.

**Correction minimale.** Lors de l’arrivée asynchrone d’une fiche, conserver le focus s’il se trouve dans les profils recherchés. Appliquer la même condition au défilement du message associé. `frontend/src/lib/reveal.ts:9–23` · `frontend/src/companies/ProfilesPanel.tsx:48–57` · `frontend/src/pages/CompaniesPage.tsx:324–338`

## Contrôles lancés

- **Frontend.** `npm run lint`, `npx tsc -b` et `npm run build` réussis. Vitest `run --maxWorkers=2` donne **764 tests réussis dans 36 fichiers, en 184,14 s**. Vite signale un fichier JavaScript minifié de 1 089,44 kB.
- **Chromium.** Application compilée et API fictive interceptées. Cinq ordres de réponses pour la grille, dont le `403` abandonné. Succès et refus tardifs sur les formulaires, réouverture de la même fiche, profils recherchés, créations et réinitialisations concurrentes, rafraîchissement retardé de la liste et affichage des messages sur les deux onglets à 375 px. Les sondes de création contrôlent les identifiants des POST et la fiche affichée. Les écritures et refus serveur de ces sondes sont simulés, avec lecture des validations et règles Laravel correspondantes.
- **Sensibilité des tests.** Dans une copie temporaire, **six variantes sur six** provoquent les échecs attendus. Annulation de la lecture des options retirée (**1**), fermeture du panneau au retour de la réinitialisation rétablie (**1**), formulaire remonté à l’arrivée de la fiche (**2**), garde de fermeture retirée (**2**), protection de la saisie retirée (**2**), identité du panneau perdue au reclic (**1**). Le test du reclic protège le formulaire resté monté. Il ne couvre pas le retour par un autre panneau ni un second POST.
- **Diff.** `git diff develop --check` réussi avec avertissements de conversion de fins de ligne. La suite Laravel n’a pas été relancée, conformément au périmètre. E2E et tests de charge hors périmètre.

## Verdict

**À reprendre.** Deux créations peuvent partir pour la même saisie et une fiche de connexion valide peut disparaître ou laisser place à une version obsolète. Corriger ces parcours ainsi que le traitement des réponses abandonnées ou refusées avant fusion.
