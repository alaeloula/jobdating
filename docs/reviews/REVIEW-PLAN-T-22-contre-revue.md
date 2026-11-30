# Contre-revue du plan T-22 — Import du CV depuis la plateforme CME

Date : 27/11/2026 (Africa/Casablanca). Branche : `feature/T-22-import-cv`. Base et HEAD : `develop`, `9991ca6`. Plan **v1.1**, documents non commités, avant implémentation.

## Périmètre

Contre-revue limitée aux six constats du rapport initial, aux précisions reprises et aux effets de bord demandés. Lus : `AGENTS.md`, `CLAUDE.md`, plan v1.1, `CURRENT_TASK.md` et son diff avec la base, contrat local `API-CV-PLATEFORME-CME.md` ; confrontation au service CV, à ses verrous, au nettoyage, aux répertoires temporaires et à la configuration de file existants.

Les décisions **1 à 15 sont acquises** : interrupteur désactivé par défaut, absence de reprise après interruption, rapport partiel, paquets de 100, limites de 300 Mo et actions manuelles permises. Les constats ci-dessous demandent de rendre ces décisions effectives, sans les remettre en cause. Aucun vrai CV, fichier de Téléchargements ou `backend/.env` ouvert ; **aucun appel à l'API réelle CME**.

## Constats précédents rejoués

| # | État | Résultat |
|---|---|---|
| 1 — Reprise et cohérence des résultats | **Partiel** | L'abandon avec rapport partiel, la table de résultats uniques, les compteurs calculés et l'insertion atomique avec l'adoption répondent au problème initial. Mais la requête de prise en charge autorise encore deux messages du même paquet : N1. Les écritures de résultats sans adoption doivent aussi respecter l'arrêt : N2. |
| 2 — Réconciliation des réponses | **Corrigé au niveau du plan** | Types vérifiés, couples normalisés et limités à la demande, résultats uniques et disjoints, fichiers et noms ZIP uniques, refus des ambiguïtés avant adoption. Les cas adverses sont ajoutés aux tests ; l'identité n'est pas tirée du nom du PDF. |
| 3 — CV validés uniquement | **Corrigé pour la condition d'activation** | Confirmation écrite requise, interrupteur désactivé par défaut, jeton insuffisant, refus côté serveur et boutons masqués. Le passage des tâches déjà en file par cette même protection doit être explicité : N3. |
| 4 — HTTPS et redirections | **Corrigé au niveau du plan** | Redirections désactivées, 3xx refusés, vérification TLS conservée. Exceptions internes sans chaînage externe ; sentinelles et transport simulé prévus. |
| 5 — Réception et limites ZIP | **Corrigé au niveau du plan** | Écriture sur disque et arrêt pendant réception, même sans taille annoncée ; plafonds 6/300 Mo ; lecture bornée des entrées réelles, une à la fois ; nettoyage sur échec et reprise HTTP. La limite choisie de 300 Mo est acquise. |
| 6 — 404 de lot | **Corrigé** | Tous les couples envoyés deviennent absents, sans nouvel essai. Test explicite, dernier paquet d'une personne également prévu. |

## Précisions reprises

- **Droits et sélection :** rôles administrateur/CME avec permission, comptage serveur dédié, sélection figée en IDs, vide et dépassement refusés, verrou nommé de création couvrant la table vide. L'auteur est relu avant le paquet ; suppression de la cible vérifiée avant appel puis sous verrou avant adoption.
- **Idempotence de création :** `request_key` unique et réutilisée après réponse perdue. Préciser l'ordre : rechercher la clé existante avant de refuser un import actif, sinon la répétition de la création de ce même import reçoit 409 au lieu du 200 promis. Associer la clé à l'auteur et à la demande initiale ; une réutilisation avec une autre sélection doit être refusée. Une répétition du même filtre doit retrouver la sélection déjà figée, sans la recalculer.
- **Métadonnées :** résultat « inchangé » sans changement de source/version/auteur/date ; `cme_reference` non conservé ; résultats, historique et rapport sans identifiants externes ni secret. La fermeture de l'import et son audit de synthèse doivent être conditionnels, pour qu'un nettoyage et un worker ne finalisent pas deux fois.
- **États et interface :** progression en attente et en cours, compteurs calculés, non traités distincts des échecs individuels, rafraîchissement après les deux états terminaux. Les réponses tardives et les imports successifs sont prévus dans les tests.
- **Appels externes :** plus de reprise différée du paquet. Au maximum deux appels HTTP par paquet en cas d'erreur transitoire ; aucun pour un import désactivé ou non configuré, et aucun second appel pour 404 métier ou 401/403. `Http::preventStrayRequests()` est bien demandé.

## Effets de bord

**Ordre des verrous et nettoyage.** L'ordre compte → fiche → CV → import est compatible avec les opérations manuelles existantes si le nettoyage verrouille seulement l'import pour sa transition terminale, sans ensuite demander un verrou de compte/fiche/CV. Aucun cycle de verrouillage n'est imposé par ce schéma. Ne pas conserver un verrou d'import pendant un appel HTTP ou tout un paquet. Vérifier statut, paquet et droit de produire le résultat sous le verrou final ; l'ordre des verrous ne remplace pas cette vérification. Les résultats sans mutation du CV sont concernés par N2.

**Arrêt avant dispatch du paquet suivant.** La fenêtre est désormais assumée : le paquet suivant peut rester sans tâche, puis le nettoyage termine l'import en échec. Cela respecte la décision « pas de reprise » et n'impose pas d'ajouter une outbox ou un mécanisme de relance. Le numéro de paquet et `progress_at` doivent être avancés ensemble par le worker légitime. Sans progression, le bandeau peut rester actif environ 15 minutes, plus la période du planificateur et son délai d'exécution : ne pas présenter ce délai comme une reprise ni comme un échec détecté immédiatement.

**Timeout.** 300 s est bien inférieur aux 900 s de relivraison de `database-imports`. `tries = 1` ne protège pas contre deux messages distincts pour le même paquet : N1. Fixer aussi le traitement de l'échec/timeout du job et l'effet d'une relivraison sur un import encore actif ; aucun ancien message ne doit poursuivre un paquet déjà réservé. La fin en échec peut être immédiate ou assurée par le nettoyage, conformément à la décision 12.

**Mémoire et disque.** Recevoir un ZIP de 300 Mo sur disque puis lire des PDF de 5 Mo un par un évite une chaîne PHP contenant tout le lot. Le code devra conserver cette propriété : pas de `body()` global, de copie du ZIP en mémoire ou d'extraction intégrale avant traitement. Budget disque à prévoir pour l'archive, les fichiers temporaires éventuels et les fichiers chiffrés préparés ; fermer les handles avant suppression. Une nouvelle tentative HTTP doit nettoyer la réception précédente. La borne non compressée ne doit pas reposer uniquement sur les métadonnées du ZIP.

`PrivateTemp` supprime actuellement les dossiers abandonnés après 55 minutes, plus longtemps que le timeout de 300 s d'une tâche. Ne pas laisser un dossier attaché au groupe pendant son attente entre paquets : créer et nettoyer les temporaires dans la tâche qui les utilise. Les coûts réels de 300 Mo n'ont pas été mesurés ici ; la mesure de RAM/disque doit faire partie de la validation de l'implémentation, avec des fichiers fictifs.

**Import unitaire.** Le contrôle serveur avant appel répond bien à la décision 11. Deux tentatives HTTP de 30 s et une pause de 2 s représentent déjà jusqu'à 62 s avant adoption ; vérifier les délais du serveur HTTP/proxy pour conserver le comportement immédiat décidé. Ne pas tenir de verrou CV pendant ce temps. L'interrupteur désactivé doit empêcher aussi cette première requête externe, quel que soit le bouton ou l'URL utilisés.

## Nouveaux constats et reliquats

### N1 — Majeur : la requête de prise en charge n'exclut pas un paquet déjà réservé

**Section/ligne :** § 2.5, `docs/tasks/PLAN-T-22.md:73`.

**Défaut confirmé de la requête du plan :** après une première exécution, `status` vaut `en_cours` et `batch` n'a pas changé. La condition `status IN ('en_attente','en_cours')` est donc encore vraie pour un deuxième message du même paquet. Mettre à jour `progress_at` ne crée pas de réservation exclusive.

**Scénario :** deux tâches distinctes `(import=1, batch=0)` sont livrées avant la fin du paquet. Les deux effectuent la prise en charge, relisent l'auteur et peuvent appeler la plateforme. La contrainte unique des résultats protège leur unicité, mais elle ne donne pas la propriété du paquet à un seul worker et ne protège pas à elle seule son avancement/finalisation.

**Vérification locale :** la requête proposée a été exécutée deux fois sur une table SQLite en mémoire, d'abord `en_attente`, puis `en_cours`. Les deux exécutions affectent une ligne (`[1, 1]`). C'est une démonstration du prédicat SQL, pas un test d'intégration MySQL de T-22. Le défaut se lit indépendamment du moteur : les deux états figurent expressément dans la condition.

**Impact :** appels externes doublés et workers concurrents sur le même paquet ; traitement d'un résultat existant, passage au paquet suivant et clôture peuvent interférer. Aucun double CV n'est affirmé comme reproduit dans un code qui n'existe pas encore.

**Correction minimale :** prévoir une véritable transition « paquet disponible → réservé » qui ne peut réussir qu'une fois. Par exemple, réserver uniquement un état disponible et remettre explicitement le paquet suivant dans cet état, ou ajouter un champ de réservation propre au paquet. L'adoption et l'avancement doivent vérifier le numéro de paquet et la réservation courants, pas seulement `status = en_cours`. Ne pas ajouter de reprise automatique pour résoudre ce point.

**Test :** deux messages du même paquet, dont un second livré pendant que le premier attend l'API ; une seule prise en charge et un seul appel externe, aucun avancement par le second. Vérifier aussi un message ancien après passage au paquet suivant.

**Rare / suites / report :** duplication de message rare, mais sûreté nécessaire du traitement différé ; impact sur l'import et son rapport avant consultation T-24. À corriger avant implémentation, sans report recommandé.

### N2 — Mineur : les résultats d'échec ne sont pas explicitement protégés contre un import terminé

**Section/ligne :** § 2.3/2.5, `docs/tasks/PLAN-T-22.md:58`, `:76`, `:79`.

**Omission du plan :** statut verrouillé et résultat unique sont décrits dans la transaction d'adoption. Pour absent/invalide/incohérent, le texte prévoit seulement un « résultat inséré seul ». Il ne précise pas la même vérification du statut/paquet ni l'atomicité avec l'historique. Le résultat inchangé doit lui aussi passer par le contexte, malgré l'absence d'adoption d'un nouveau fichier.

**Scénario et impact :** le nettoyage clôture l'import ; un worker périmé reçoit ensuite une réponse `missing` ou détecte un PDF invalide et inscrit encore des résultats/historiques. Les compteurs d'un rapport déjà terminal changent, même si le contrôle empêche correctement l'adoption d'un fichier. Ce défaut d'exécution reste hypothétique ; l'absence de consigne sur cette branche est confirmée.

**Correction minimale :** soumettre toutes les issues — importé, inchangé, échec — à une courte transaction qui vérifie la même réservation et l'état autorisé de l'import, puis écrit ensemble résultat, historique et progression. Pour un résultat sans mutation du CV, ne pas prendre inutilement ses verrous ; ne pas inverser l'ordre lorsqu'ils sont nécessaires. Placer le callback de contexte avant la sortie « inchangé » du service commun, qui est aujourd'hui anticipée dans T-20.

**Tests :** clôture par nettoyage avant une issue `missing`, avant un PDF invalide et avant une issue inchangée ; aucune écriture tardive ni changement de compteurs/historique.

**Rare / suites / report :** course rare avec une interruption ; impact sur le rapport d'import et l'historique, sans nouvelle consultation non autorisée démontrée. À préciser maintenant ; ne pas reporter comme défaut sans impact.

### N3 — Mineur : le contrôle de l'interrupteur n'est pas explicité pour les tâches déjà en file

**Section/ligne :** décision 11 et § 2.5, `docs/tasks/PLAN-T-22.md:71`, `:74` à `:75`.

**Omission du plan :** la création et l'import unitaire vérifient l'interrupteur, mais les étapes du worker ne relisent que l'auteur avant `fetchMany`.

**Scénario et impact :** un import est créé lorsque l'interrupteur est actif ; il est désactivé et un worker démarre avec cette nouvelle configuration avant le traitement du paquet. En suivant seulement les contrôles listés, le worker peut encore appeler l'API. Ce n'est pas un comportement reproduit d'une implémentation T-22 ; c'est une conséquence non traitée de la décision d'activation.

**Correction minimale :** faire passer tout appel réel, y compris depuis un job, par un contrôle commun de `enabled` avant l'envoi ; définir l'arrêt avec rapport partiel si l'import n'est plus autorisé. Préciser le comportement pour une réponse déjà reçue. Une modification de `.env` n'est pas à elle seule une reconfiguration d'un worker Laravel durable : documenter la mise à jour de configuration et le redémarrage nécessaires, sans promettre une lecture dynamique du fichier à chaque requête.

**Test :** création avec `enabled=true`, exécution du job dans une application configurée avec `enabled=false` ; aucun appel HTTP, aucun CV modifié, état terminal et compteurs cohérents.

**Rare / suites / report :** rare, changement de configuration pendant l'attente ; concerne la protection décidée pour les imports réels. Petite précision à inclure dans T-22, sans remettre en cause les essais locaux autorisés au responsable technique.

## Autres précisions de contrat

- Distinguer les routes de lancement des routes de consultation lorsque l'interrupteur est coupé. Le § 2.5 annonce `enabled` dans les GET, mais le § 4 attend 503 sur « toutes les routes d'import ». Définir une réponse lisible par le frontend pour masquer les boutons et le sort des rapports existants ; aucun appel CME n'est nécessaire pour les consulter.
- Préciser si une réponse trop volumineuse produit des échecs individuels pour le paquet ou un arrêt technique avec non-traités. La décision 13 parle de « tout le paquet en échec », tandis que le point 6 arrête l'import et laisse les non-traités distincts. Garder une seule convention pour résultat, compteurs et libellés, sans changer la limite ou le découpage décidés.
- Les routes GET de rapport doivent conserver les mêmes rôles/permission que la création. La réutilisation de `request_key`, les exceptions et les messages de validation ne doivent jamais renvoyer la sélection ou une réponse partenaire brute.

## Validation et limites

Exécutés : vérification de la branche/base/statut, lecture des documents et du diff de `CURRENT_TASK.md`, confrontation au code de référence, essai SQL autonome **en mémoire uniquement**, `git diff --check` sans erreur d'espacement (avertissement LF/CRLF sur `CURRENT_TASK.md`). Aucun accès à une base applicative ou de test, aucun appel HTTP à CME, aucune modification de code/configuration et aucun commit/push.

Aucun test d'une implémentation T-22 encore inexistante, aucune suite backend/frontend, analyse statique ou mesure de charge de 300 Mo exécutés. Résultats locaux de la base **communiqués dans `PROGRESS.md`, non rejoués ici** : backend **613 tests réussis, 3288 assertions**, Pint/PHPStan sans erreur ; frontend lint, **144 tests** et build réussis. Ces contrôles ne valident pas le protocole proposé de T-22.

## Verdict

**Plan à revoir.**

Les réponses aux constats 2 à 6 sont largement satisfaisantes au niveau du plan. Corriger la réservation du paquet N1, puis expliciter les écritures sans adoption et le contrôle commun d'activation N2/N3. La politique sans reprise et les autres décisions 1 à 15 restent inchangées. Seul livrable ajouté : ce rapport.
