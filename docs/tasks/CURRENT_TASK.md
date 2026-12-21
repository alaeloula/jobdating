# Tâche courante – T-51 (JD-37) : test de charge du jour J

Branche prévue : `feature/T-51-charge` (base `develop`, après la fusion de la PR 43 de T-66).

Pas de `US-XXX.md` : ce fichier sert de référence. **Calendrier (mis à jour le 21/12)** : le JobDating a lieu en **janvier 2027** (date exacte à confirmer) ; développement à finir vers le 31/12.

T-01 (mise en ligne) reste ouverte en parallèle et passe **avant** T-51 dès que le domaine arrive.

## Références

- CDC **EXI-PERF-05** : connexion simultanée de tous les participants : jusqu'à **224 apprenants**, **7 membres de l'équipe CME** et toutes les entreprises (nombre à confirmer).
- CDC **EXI-PERF-01** : enregistrement d'un passage et de son évaluation en **500 ms ou moins pour 95 % des requêtes**.
- CDC **EXI-PERF-02** : statistiques en 2 s ou moins pour 95 % des requêtes, avec 50 000 passages. **EXI-PERF-03** : export de 10 000 lignes en moins de 60 s.
- CDC **RG-AUTH-01** : 5 connexions par minute pour un compte depuis une adresse IP, et 100 par minute pour une adresse IP.
- BACKLOG T-51. Réglages actuels : `docker/prod/php/`, `docker-compose.prod.yml`.

## Ce qui est déjà visible sans test

1. **Une seule adresse IP pour toute l'école.** Sur le Wi-Fi de l'école, tous les téléphones sortiront sans doute par la même adresse. La limite de **100 connexions par minute** s'applique alors à tout le monde ensemble : 224 apprenants, 7 CME et les entreprises ne peuvent pas tous se connecter dans la même minute. Les suivants voient un message d'attente. Limite voulue par le CDC, donc **pas modifiée sans décision**.
2. **Liens de mot de passe : 10 opérations par minute et par adresse IP** (demande « mot de passe oublié » d'un côté, ouverture et utilisation d'un lien de l'autre). Plusieurs apprenants qui ont oublié leur mot de passe le matin même peuvent se bloquer entre eux.
3. **8 requêtes PHP au plus en même temps** (`pm.max_children = 8`) : les autres attendent. C'est le premier réglage à mesurer.

## Points à trancher (proposés le 21/12)

1. **Lieu** : mon serveur simulé, sur le PC, avec les images de production et leurs limites de mémoire, bridé au même nombre de processeurs que le vrai serveur (à lire par une commande sans effet, avec le VPN). Jamais la recette de la CME pendant qu'elle s'en sert.
2. **Passage court sur le vrai serveur** : après la mise à jour, à une date à convenir, pendant quelques minutes, responsable prévenu et hors des sauvegardes. Le PC ne dit pas à lui seul si le vrai serveur suivra. Accord séparé demandé ce jour-là, avant la préparation des comptes de la CME.
3. **Participants simulés** : 224 apprenants, 7 CME, 1 administrateur, 1 Direction et **40 entreprises avec 2 téléphones chacune** (compte partagé). **Le nombre d'entreprises est une hypothèse à confirmer.**
4. **Scénarios** :
   - **A, arrivée** : tout le monde se connecte en 3 minutes ; puis le cas dur, tous dans la même minute, depuis une seule adresse IP puis depuis plusieurs ;
   - **B, journée** : 5 minutes de rythme normal ; entreprises : recherche, fiche, CV, début d'entretien, évaluation enregistrée automatiquement, fin ; apprenants : « Ma journée », « Entreprises », « Mes passages » ; CME, administrateur et Direction : tableau de bord, statistiques et suivi relus toutes les 60 secondes, conventions, quelques exports ;
   - **C, pointe** : les 80 téléphones d'entreprise démarrent un entretien en 30 secondes, pendant que les apprenants relisent leur page.
5. **Seuils de réussite** (95 % des requêtes) : enregistrement d'un passage ou d'une évaluation **500 ms** (CDC) ; statistiques **2 s** (CDC) ; et, **proposés car absents du CDC** : listes et pages 1 s, CV 2 s, connexion 3 s. Aucune erreur serveur (5xx), aucun passage perdu ou en double. Les refus de limite (429) sont comptés à part.
6. **Données** : fictives seulement, créées pour le test : comptes, 224 apprenants, faux CV de 1 Mo, environ 1 500 passages. La commande qui les crée refuse de tourner en production.
7. **Outil** : un script Node, sans nouvelle dépendance (l'autre choix, k6, demande une image Docker de plus).
8. **Mesures** : temps par type d'action, erreurs, attente PHP, processeur, mémoire, connexions MySQL. Contrôle final : nombre de passages et d'évaluations en base égal à ce que le script a envoyé.
9. **Corrections permises** : les réglages (nombre de processus PHP, mémoire), montrés avant d'être appliqués. Une requête lente dans le code ou une limite de connexion : signalée, puis décision.
10. **Reporté après l'événement** : EXI-PERF-02 avec 50 000 passages et EXI-PERF-03 avec 10 000 lignes. L'édition 2026 en est loin ; à mesurer avant d'accumuler plusieurs éditions.
11. **Non couvert** : le Wi-Fi de l'école, le réseau mobile et le tunnel du domaine. Le test mesure l'application et sa base.

## Critères d'acceptation

- Les trois scénarios ont tourné, chacun deux fois, avec des résultats notés : nombre de requêtes, 95 % des temps, erreurs, refus 429.
- Chaque seuil est marqué tenu ou non tenu, sans arrondi favorable.
- Aucun passage perdu ni en double.
- Pour chaque seuil non tenu : la cause, la correction proposée et le nouveau résultat après correction.
- Le comportement avec une seule adresse IP est décrit, avec une recommandation pour le matin de l'événement.
- Le serveur simulé et ses données sont supprimés à la fin.

## Hors périmètre

Changement des limites de connexion sans décision ; nouvelles fonctionnalités ; notifications en temps réel ; achat ou agrandissement du serveur.
