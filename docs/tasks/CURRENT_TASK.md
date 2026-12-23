# Tâche courante – T-42 (JD-34) : alertes et rappels de suivi

Branche prévue : `feature/T-42-alertes` (base `develop`, `bbb5a51`), créée le 23/12. Issue Jira : JD-34.

Pas de `US-XXX.md` : ce fichier sert de référence. **Calendrier** : JobDating en **janvier 2027** (date exacte à confirmer) ; développement à finir vers le 31/12. Nom de domaine en pause jusqu'au nouveau serveur.

**État : fiche, plan et aperçu des écrans validés le 23/12 ; code relu par Codex, 7 constats corrigés, puis les 5 de la contre-revue n° 1 et 3 des 4 de la contre-revue n° 2 (la dernière) ; le 4e est reporté (E-29).** Les seuils du point 1 restent à montrer à la CME : ils sont réglables sans nouvelle livraison.

## Références

- CDC **NOTIF-02** (alerte automatique), **STAT-06** et 5.2 (alertes du tableau de bord), 5.8 (droits), 6.1 (menu « Alertes »), RG-STAT-01, 04, 05, 07 et 08.
- Annexe C, « Export » : toutes les 2 heures de 8 h à 18 h, seuil « moins de 1 passage », paramétrables.
- DECISIONS 16/11 (rappels J+7, J+30, J+90), 15/12 (T-44), 22/12 (T-41 : rappels confiés à T-42 ; T-67 : « Non adéquat »).
- `PLAN-T-44.md`, décisions 7 et 17 : contrat des rappels.

## Ce qui existe déjà

- L'envoi de notifications internes et la cloche (T-41), relue toutes les 60 secondes.
- La mémorisation quotidienne des jalons J+7, J+30 et J+90 (`follow_up_reminders`, 8 h) et le bandeau du suivi. **Il manque la notification.**
- Le service de statistiques unique et le tableau de bord (T-60, T-62), sans alertes.

## Déjà décidé

- **Alerte automatique**, le jour de l'événement : apprenants inscrits sous le seuil de passages ; notification à l'équipe CME et à l'administrateur ; bouton pour lancer la vérification à la main.
- **Fréquence, plage horaire et seuil** réglables par l'administrateur seulement.
- **Alertes du tableau de bord**, recalculées à chaque ouverture : six listes, avec des seuils réglables.
- **Rappels de suivi** : une notification groupée par jalon à l'**équipe CME**. Seul le jalon le plus récent est notifié, jamais une ligne à 0, jamais deux fois ; un jalon dont la date ne correspond plus à celle de l'événement n'est pas envoyé.
- Aucun e-mail, aucune notification à l'apprenant sur ses évaluations.

## Points tranchés (validés le 23/12)

### Les quatre plus importants

1. **Seuils des six listes.** Le CDC ne donne que le premier. Proposition, à confirmer avec la CME :

   | Liste | Seuil proposé |
   |---|---|
   | Apprenants sans aucun passage | 0 (fixe) |
   | Apprenants avec peu de passages | moins de 3 |
   | Apprenants faiblement évalués | niveau moyen sous 2 sur 4, avec au moins 2 évaluations où un niveau est rempli |
   | Apprenants souvent « Non adéquat » | 75 % ou plus, avec au moins 3 décisions |
   | Entreprises avec beaucoup de passages « À évaluer » | 5 ou plus |
   | Entreprises peu actives | moins de 3 passages |

   Les minimums évitent de signaler un apprenant sur un seul avis. **Attention** : depuis T-67, les niveaux sont repliés et facultatifs ; la liste « faiblement évalués » sera souvent courte ou vide.

2. **Contenu de la notification : un écart avec le CDC.** Il demande que l'alerte liste chaque apprenant avec ses passages, sa filière et son campus. Un message contient au plus 1 000 caractères, et le matin la liste peut dépasser 200 noms. Proposition : le message donne le **nombre** et la répartition par campus, avec un bouton **« Voir la liste »** qui ouvre la liste complète et à jour (nom, passages, filière, campus). Les noms ne sont pas copiés dans les messages. Cet écart sera noté dans DECISIONS.

3. **Écrire aux apprenants depuis la liste.** Le scénario CME du CDC (section 6) prévoit « alerte → liste → **notification ciblée** », mais NOTIF-01 et T-41 n'ont pas cette cible. Proposition : un bouton « Écrire à ces apprenants », **seulement** pour « sans aucun passage » et « peu de passages ». Jamais pour les listes liées aux évaluations : le message révélerait un avis (PC-12).

4. **Vérification de 8 h.** À l'ouverture, tous les apprenants sont sans passage : l'alerte n'apprend rien. Proposition : garder les horaires par défaut, mais ne rien envoyer **tant qu'aucun passage n'a commencé** dans l'événement. *Précisé le 23/12 (revue, constat 6) : même règle pour le bouton « Vérifier et prévenir l'équipe ».*

### Les autres

5. **Où voir les alertes.** Un bloc « À surveiller » sur le tableau de bord, avec les six nombres. Un clic ouvre la nouvelle page « Alertes » sur la bonne liste. Événement courant seulement, comme le tableau de bord ; filtres campus et filière sur les listes d'apprenants.
6. **Direction.** Le CDC se contredit : 3.2 lui donne les alertes en consultation, 5.8 et STAT-06 ne la citent pas. Proposition : elle **voit** les alertes, sans bouton ni réglage, et ne reçoit pas les notifications.
7. **Qui est compté.** Les mêmes personnes et les mêmes passages que « Statistiques » : inscriptions non retirées, passages annulés exclus, passage compté dès le démarrage. Un compte désactivé reste compté et signalé. Les nombres sont donc identiques d'un écran à l'autre.
8. **Avant et après l'événement.** Avant le jour J, le bloc affiche « Les alertes commencent le jour de l'événement ». Après, les listes restent consultables, sans envoi automatique.
9. **Bouton « Vérifier et prévenir l'équipe ».** Administrateur et CME, le jour J. Une confirmation montre le nombre d'apprenants et de destinataires. Un double clic n'envoie qu'un message. Il ne décale pas les vérifications automatiques.
10. **Aucun apprenant concerné** : aucun message automatique ; le bouton répond « Aucun apprenant sous le seuil ».
11. **Serveur arrêté à l'heure prévue.** La vérification manquée part dès la reprise si le créneau suivant n'est pas atteint ; les plus anciennes sont abandonnées. Jamais deux envois pour un même créneau. *Précisé le 23/12 (revue, constat 5) : au plus tard 30 minutes après l'heure de fin.*
12. **Expéditeur affiché** : « JobDating (automatique) ». Un envoi par le bouton garde « Équipe CME » ou « Administration ».
13. **Réglages.** Page « Alertes », bouton « Réglages » pour l'administrateur : fréquence (1, 2, 3 ou 4 heures), début et fin, seuil de l'alerte automatique (1 à 10) et seuils des listes. Un interrupteur permet de suspendre les envois automatiques. Chaque changement est inscrit au journal d'audit.
14. **Rappels de suivi.** Message : « 42 suivis sont encore En cours, 7 jours après [événement]. », avec un bouton vers le suivi filtré sur cet événement et « En cours ». Destinataires : équipe CME seulement, comme décidé le 16/11.
15. **Nombre du rappel.** Celui du moment de l'envoi, relu ; s'il est tombé à 0 entre-temps, rien n'est envoyé.

## Texte ajouté à DECISIONS (23/12)

> 23/12/2026 | **Alertes et rappels de suivi (T-42).** Six listes « À surveiller » sur le tableau de bord et une page « Alertes », pour l'administrateur, la CME et la Direction (lecture). Le jour de l'événement, une notification prévient l'administrateur et la CME quand des apprenants sont sous le seuil : par défaut toutes les 2 heures de 8 h à 18 h, « moins de 1 passage », rien tant qu'aucun passage n'a commencé. Le message donne le nombre et ouvre la liste complète, sans recopier les noms. Seuils par défaut des listes : moins de 3 passages ; niveau moyen sous 2 sur 4 (2 évaluations remplies au moins) ; « Non adéquat » à 75 % ou plus (3 décisions au moins) ; 5 passages « À évaluer » ou plus ; entreprise sous 3 passages. L'administrateur règle les seuils, la fréquence et la plage horaire. Depuis les listes « sans aucun passage » et « peu de passages », la CME peut écrire aux apprenants concernés. Les rappels J+7, J+30 et J+90 arrivent à la CME. | Écart avec NOTIF-02 : la liste est derrière un bouton. Précise STAT-06 et NOTIF-01 | Utilisateur (fiche T-42, 23/12)

## Périmètre

- **Serveur** : réglages des alertes et trace des vérifications (migration) ; service des alertes appuyé sur le service de statistiques ; commande planifiée ; notification des rappels ; lien facultatif dans une notification ; destinataires « administrateur et CME » et « apprenants d'une liste » ; droits et journal d'audit.
- **Écrans** : bloc du tableau de bord, page « Alertes », réglages, bouton d'une notification.
- Aucune nouvelle dépendance. Une migration et de nouveaux droits, à appliquer aussi sur les bases existantes.

## Plan

1. **Migration** : `alert_settings` (une seule ligne : fréquence, plage, envois actifs, seuils), `alert_checks` (une ligne par événement et par créneau, clé unique) ; dans `notification_messages`, une page à ouvrir, la liste visée et ses filtres, et un rôle d'expéditeur vide pour les envois automatiques.
2. **Service des alertes** : les six listes partent des mêmes bases que « Statistiques » (`passages()`, `learnerPopulation()`, `companyPopulation()`). Le nombre et la liste viennent de la même requête. Niveau moyen : moyenne de toutes les notes remplies de l'apprenant.
3. **Envoi** : `NotificationSender` gagne un envoi automatique et deux destinataires (« administrateur et CME », « apprenants d'une liste »). Même verrou, même transaction, même protection contre les doubles envois. La page à ouvrir est choisie par le serveur parmi une liste fermée, jamais reçue du navigateur.
4. **Commande `alerts:check`**, lancée toutes les cinq minutes : elle calcule le créneau en cours à l'heure du Maroc et le réserve dans `alert_checks`, dans la même transaction que l'envoi. Un créneau sans envoi (aucun passage commencé, personne sous le seuil) est aussi noté.
5. **Rappels** : `follow-ups:reminders` mémorise puis notifie, sous le verrou de l'événement. Une reprise reste possible si l'envoi échoue.
6. **Droits** : lecture avec `dashboard.global` pour les trois rôles ; deux nouveaux droits, `alerts.notify` (administrateur et CME) et `alerts.settings` (administrateur).
7. **Écrans** : bloc « À surveiller », page `/alertes` (liste et filtres dans l'adresse), réglages, bouton dans les notifications.
8. **Tests** : calculs de chaque liste et limites des seuils, droits des cinq rôles, créneaux et heure du Maroc, deux commandes en même temps, rattrapage des rappels, écrans ; puis mutations et vérification au navigateur avec données fictives.

## Critères d'acceptation

- Chaque nombre du bloc est égal au nombre de lignes de sa liste, et cohérent avec « Statistiques » pour le même événement.
- Un passage démarré retire aussitôt l'apprenant de « sans aucun passage » ; un passage annulé l'y remet.
- Le jour J, un message par créneau au plus, même si la commande est lancée deux fois en même temps. Aucun message un autre jour, hors plage (rattrapage de 30 minutes au plus après la fin) ou envois suspendus.
- Un réglage modifié s'applique à la vérification suivante, sans redémarrage. Des valeurs incohérentes (fin avant début) sont refusées par le serveur.
- Entreprise et apprenant : refus du serveur sur les alertes et les réglages. CME et Direction : refus sur les réglages. Direction : refus du bouton.
- « Écrire à ces apprenants » touche exactement les apprenants de la liste au moment de l'envoi, et rien n'indique une évaluation.
- Rappels : un seul message par événement au rattrapage, pour le jalon le plus récent ; les autres sont classés sans envoi et ne redeviennent jamais éligibles ; un changement de date simultané n'envoie aucun rappel faux.
- Heures et dates calculées à l'heure du Maroc.
- Le bloc « À surveiller » et la page « Alertes » se mettent à jour seuls toutes les 60 secondes, comme « Statistiques », sans recharger la page (demande du 23/12). Pas de relecture pendant une saisie.
- Écrans vérifiés à 375, 820 et 1 280 px, avec données fictives, états vide, chargement et erreur compris.

## Hors périmètre

Modifier le CDC ; e-mail ou notification push ; Reverb (T-41b) ; exporter les listes d'alertes ; alertes sur plusieurs événements ; régularisation d'un passage (T-43) ; erreurs notées E-01 à E-28 (T-49) ; nom de domaine.
