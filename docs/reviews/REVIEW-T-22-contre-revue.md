# Contre-revue du code T-22 — Import des CV depuis la plateforme CME

Date : 30/11/2026. Branche : `feature/T-22-import-cv`. Base : `develop`, `9991ca6`, également HEAD. Modifications non commitées.

## Périmètre

Contre-revue limitée des cinq constats de `REVIEW-T-22-import-cv.md`, des corrections annoncées dans PROGRESS et des effets de bord demandés. Référence : plan T-22 v1.2, décisions 1 à 15 conservées ; AGENTS.md et CLAUDE.md appliqués. Les ajouts de recette antérieurs à la première revue sont pris en compte : titre daté du groupe et auteur, masquage du bandeau final, effacement du message de lancement et erreur de chargement de l'état.

Aucun code applicatif ou test du dépôt modifié, aucun commit ni push. Seul ce rapport est ajouté. Les contrôles complémentaires utilisent des fichiers temporaires extérieurs au dépôt.

## Constats rejoués

| Constat initial | État | Vérification et résultat |
|---|---|---|
| 1 — Majeur : réception trop volumineuse arrêtant tout le groupe | **Corrigé** | `backend/app/Services/Cv/CvImportRunner.php:149` intercepte maintenant `TOO_LARGE` dès `fetchMany()`. Les autres erreurs sont relancées vers l'arrêt global. Le test sur 101 apprenants couvre les variantes avec et sans `Content-Length` : 100 échecs « Réponse trop volumineuse », 1 importé, 0 non traité, deux appels, groupe terminé. |
| 2 — Mineur : message vide pour `invalid` | **Corrigé** | `frontend/src/cv/api.ts:105` inclut `invalid` ; `useCvOperations.ts:23` et `:85` fournissent le texte attendu et un résultat d'erreur. Test React rejoué : alerte « Fichier reçu invalide : le CV actuel est conservé. » et CV actuel encore affiché. |
| 3 — Mineur : ancienne création remplaçant le dernier import | **Corrigé** | `frontend/src/pages/CvPage.tsx:147` vérifie la génération avant l'écriture ; une réponse abandonnée invalide seulement la lecture du dernier import. À `:152`, une réponse active ne peut plus remplacer un identifiant supérieur connu. Le scénario 41 terminé reçu après 42 en attente est rejoué ; un contrôle temporaire supplémentaire vérifie la poursuite de l'interrogation. |
| 4 — Mineur : configuration capturée avant la boucle | **Corrigé** | `backend/app/Services/Cv/HttpCmeCvClient.php:57` puis `:60` : attente de deux secondes, puis garde, avant chaque envoi. Les tests couvrent interrupteur coupé et jeton retiré après une première réponse 503. Une sonde supplémentaire change l'URL en HTTP pendant l'attente simulée : aucun second envoi. |
| 5 — Mineur : coupure du corps sans nouvel essai | **Corrigé** | `HttpCmeCvClient.php:97` traite le retour de lecture interrompue dans le budget commun de deux tentatives. Le fichier partiel est supprimé avant la suite. Test de coupure puis succès, puis de deux coupures : refus sans troisième envoi et version existante conservée. Une sonde ajoute un préfixe effectivement reçu avant la coupure et une fermeture levant une exception. |

Les résultats backend et les commandes sont détaillés ci-dessous. Aucun constat initial ne nécessite de report dans `docs/ERREURS_A_CORRIGER.md`.

## Effets de bord

- **Ordre attente/garde :** contrôlé par lecture du code et sonde exécutée avec `Sleep::fake()` et callback. Séquence observée : premier envoi, attente simulée de **2 s**, configuration rendue non HTTPS, refus avant tout second envoi. Aucun délai réel de deux secondes n'est prétendu mesuré.
- **Écriture locale partielle :** `HttpCmeCvClient.php:159` compare le nombre d'octets écrits à la longueur du morceau. Sonde PHP avec substitution temporaire de `fwrite` dans l'espace de noms du client : erreur interne `indisponible`, **un seul appel**, sans nouvel essai réseau. Aucune modification du client dans le dépôt.
- **Flux rompu et nettoyage :** les lectures interrompues rendent `false` ; la fermeture est tentée dans `finally`, et une exception de fermeture est absorbée (`:166`). Sonde avec préfixe avant coupure, fermeture rompue et second corps valide : deux tentatives, seul le nouveau corps est retourné. Le fragment du premier essai n'est pas concaténé au second.
- **Trop volumineux au second essai :** sondes après une première réponse 503, avec et sans `Content-Length` : erreur `trop_volumineuse`, exactement deux appels, aucun troisième. L'erreur n'est pas transformée en lecture réseau réessayable.
- **Chemin unitaire `TOO_LARGE` :** contrôle HTTP complémentaire exécuté avec CV existant, dépassement annoncé au premier envoi puis dépassement effectif du flux au second essai : HTTP **503**, code `cme_unavailable`, version conservée, aucune nouvelle entrée d'historique. Le contrôleur renvoie le message générique d'indisponibilité, conformément à son traitement des erreurs du client (`CvImportController.php:195`).
- **Création abandonnée et interrogation :** le test React complémentaire conserve l'import 42 après réception du 41, avance l'horloge simulée de 3,1 s et observe une nouvelle lecture du dernier import ; une avance supplémentaire de 0,1 s ne révèle pas de boucle de relecture. L'invalidation est déclenchée une fois par réponse abandonnée, pas par un effet React récurrent.
- **Indisponibilités ordinaires :** la capture ajoutée au runner ne consomme que `TOO_LARGE` ; le scénario existant d'indisponibilité au milieu d'un groupe reste dans la suite rejouée pour vérifier l'arrêt avec rapport partiel. Le traitement unitaire ne passe toujours pas par l'historique en cas d'exception du client.

## Nouveaux constats

Aucun nouveau bug confirmé dans les corrections examinées. Les avertissements PHPUnit sur les métadonnées en commentaire sont des dépréciations de l'outillage, sans échec fonctionnel ; ils ne changent pas le verdict de cette contre-revue. Cette conclusion porte sur le périmètre limité, sans nouvelle revue exhaustive de T-22.

## Validation et limites

### Exécuté localement

- `docker ps` avant la suite backend : uniquement MySQL et Mailpit, aucun autre conteneur de tests. Une seule commande de tests backend à la fois.
- Commande backend : `docker compose run --rm -e CME_CV_IMPORT_ENABLED=false -e CME_CV_API_TOKEN= -e CME_CV_API_URL=https://cme.example.test/api/jobdating/cvs php php artisan test tests/Feature/Cv`. **88 tests réussis, 546 assertions**, code de sortie 0, 412,44 s. Les cinq nouveaux cas backend sont inclus. Dépréciations PHPUnit sur les métadonnées en commentaire, sans échec.
- `npm.cmd run test -- src/cv` : **38 tests réussis, 3 fichiers**, code de sortie 0, 17,08 s. Les deux nouveaux tests frontend sont inclus.
- Sonde PHP isolée, sans démarrage complet de l'application ni lecture de `.env`, configuration uniquement fictive : **5 vérifications réussies**, code de sortie 0 (garde après attente ; dépassement au second essai avec et sans en-tête ; écriture partielle ; coupure après préfixe avec fermeture rompue). Le dernier scénario utilise un transport Guzzle simulé pour exercer directement le flux.
- Contrôle React temporaire renforçant le scénario de création abandonnée : **1 test réussi, 15 désélectionnés**, code de sortie 0, 11,54 s. Horloge et API simulées ; nouvelle interrogation après trois secondes vérifiée.
- Contrôle HTTP unitaire complémentaire temporaire, exécuté seulement après la fin de la suite backend et une nouvelle vérification des conteneurs actifs, avec les mêmes trois variables d'environnement de protection : **1 test réussi, 8 assertions**, code de sortie 0, 47,20 s. Trois dépréciations PHPUnit sur les fournisseurs de données copiés. La première exécution avait échoué sur une assertion temporaire trop restrictive qui attendait le motif détaillé ; assertion corrigée pour vérifier le statut 503 et le code générique prévu par le contrôleur, sans modification applicative.
- Dans `.env.example`, seules les deux valeurs autorisées ont été vérifiées : `CME_CV_IMPORT_ENABLED=false` et `CME_CV_API_TOKEN=` vide, conformes. Aucune autre valeur recopiée.

### Communiqué par l'implémenteur, non rejoué intégralement

PROGRESS, corrections du 30/11 : Pint et PHPStan sans erreur ; frontend lint, **160 tests** et build réussis ; suite backend complète **643 tests réussis, 3 468 assertions**, code de sortie 0. L'implémenteur indique aussi avoir vérifié chaque nouveau test rouge sans sa correction ; cette vérification par retrait des protections n'a pas été reproduite pendant la contre-revue.

Aucun accès à `backend/.env`, aux vrais CV, au dossier Téléchargements ou au classeur métier ; exclusions de fichiers respectées. Aucun appel à la plateforme réelle. Les tests emploient des identités, documents, URL et jetons fictifs ; les rares tests autorisant les requêtes hors simulation Laravel utilisent explicitement un transport Guzzle simulé. Les CV de test sont isolés sur stockage simulé.

Pas de nouvelle recette navigateur réelle, de mesure à 300 Mo ni de validation de l'API partenaire. La confirmation écrite « CV validés uniquement » et les limites d'appels demeurent des prérequis externes avant activation ; le choix de garder l'interrupteur désactivé par défaut est conservé.

## Verdict

**À fusionner.** Les cinq constats initiaux sont corrigés et leurs scénarios sont rejoués avec succès. Aucun nouveau défaut confirmé dans le périmètre limité de cette contre-revue. L'activation de l'intégration reste soumise aux prérequis partenaires déjà décidés, sans remise en cause du défaut désactivé.
