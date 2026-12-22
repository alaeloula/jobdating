# Tâche courante – T-41 (JD-33) : notifications internes

Branche : `feature/T-41-notifications` (base `develop`, `80b9e23`).

Pas de `US-XXX.md` : ce fichier sert de référence. **Calendrier** : JobDating en **janvier 2027** (date exacte à confirmer) ; développement à finir vers le 31/12.

**État : validée le 22/12.** Plan : `PLAN-T-41.md`. Écrans validés sur aperçu le 22/12.

## Références

- CDC **NOTIF-01** : titre, message, type (annonce, rappel, alerte), cible ; envoi immédiat, sans validation ni délai.
- CDC **RG-NOT-01** (envoi en arrière-plan ; une panne du temps réel ne bloque rien), **RG-NOT-02** (compteur de non lues, marquer une ou toutes comme lues, historique paginé), **RG-NOT-03** (participants d'un événement = entreprises et apprenants inscrits).
- CDC 3.2 : l'administrateur et la CME envoient ; l'entreprise n'écrit **qu'à l'équipe CME** ; la Direction et l'apprenant n'envoient rien. Tous reçoivent.
- **PC-12** : aucune notification à l'apprenant quand il est évalué. **PC-17** : pas de notification push du navigateur.
- DECISIONS 16/12 : cible supplémentaire « **apprenants inscrits à l'événement** », envoi manuel.
- CDC 9.7 et ARCHITECTURE 7.3 : diffusion en direct par Reverb.

## Déjà en place

- Permission `notifications.send` (administrateur, CME, entreprise). Le périmètre de l'entreprise reste à contrôler côté serveur.
- File d'attente et processus `worker-default` en production.
- Actualisation automatique toutes les 60 s, onglet visible seulement (`useAutoRefresh`, T-62).

## Points à trancher (proposés le 22/12)

1. **Découpage.** Maintenant : les notifications complètes, avec un compteur relu **toutes les 60 secondes** sans recharger la page. Plus tard (T-41b) : l'affichage instantané par Reverb. Reverb demande 3 dépendances (`laravel/reverb`, `laravel-echo`, `pusher-js`), un service de plus sur le serveur et des WebSockets à travers le domaine, qui n'est pas encore relié. **Écart avec le CDC** : un message arrive en une minute au plus, et non « aussitôt ». À inscrire dans DECISIONS si c'est accepté.
2. **Cibles pour l'administrateur et la CME** : un rôle ; tous les utilisateurs ; participants de l'événement (entreprises et apprenants) ; apprenants inscrits. « L'événement » est toujours **l'événement courant**.
3. **Entreprise** : une seule cible, l'équipe CME, sans choix affiché. L'administrateur ne reçoit pas ces messages (CDC : « à l'équipe CME uniquement »).
4. **Destinataires** : comptes non désactivés au moment de l'envoi (un compte pas encore activé trouve le message à sa première connexion). L'expéditeur ne reçoit pas son propre message. Un participant ajouté après l'envoi ne le reçoit pas.
5. **Expéditeur affiché** : « Équipe CME », « Administration » ou le nom de l'entreprise ; jamais le nom de la personne.
6. **Avant l'envoi** : une confirmation montre la cible et le nombre de destinataires. Un message envoyé ne peut pas être rappelé.
7. **Texte simple** : titre de 120 caractères et message de 1 000 caractères au plus, sans pièce jointe ni mise en forme.
8. **Aucune limite d'envoi** (décision de l'utilisateur, 22/12) : l'administrateur, la CME et les entreprises envoient autant de messages qu'ils veulent. Seul le double envoi du même formulaire est bloqué.
9. **Messages envoyés** (absent du CDC) : l'administrateur et la CME voient la liste des envois avec l'expéditeur, la cible, l'heure et le nombre de destinataires. Cela évite d'envoyer deux fois la même annonce.
10. **Journal d'audit** : chaque envoi est tracé (auteur, type, cible, nombre), sans le texte.
11. **Rappels J+7, J+30, J+90** (prévus dans T-41 par le plan T-44) : déplacés dans **T-42**, avec les autres notifications automatiques. Le contrat du plan T-44 (décision 17) reste valable. T-42 doit être en service avant J+7.
12. **Durée de conservation** : le CDC n'en donne pas. Rien n'est supprimé pour l'instant.

## Périmètre

- **Serveur** : une table des envois et une table des destinataires (`lu_le`), unique par envoi et par compte ; destinataires enregistrés directement à l'envoi (décision du 22/12, écart avec RG-NOT-01) ; routes sous `/api/v1/notifications` : liste paginée, compteur, marquer une ou toutes comme lues, nombre de destinataires, envoi, messages envoyés.
- **Écrans** : cloche et compteur pour les cinq rôles, sur téléphone et ordinateur ; page « Notifications » ; formulaire d'envoi. Pendant un entretien, seul le compteur change : rien ne s'affiche par-dessus la saisie.

## Critères d'acceptation

- Un envoi aux participants de l'événement est reçu par chaque entreprise et chaque apprenant inscrit, une seule fois, et par personne d'autre.
- La cible « apprenants inscrits » n'atteint aucune entreprise.
- Une entreprise qui demande une autre cible que l'équipe CME est refusée par le serveur ; la Direction et l'apprenant ne peuvent rien envoyer.
- Personne ne lit ni ne marque la notification d'un autre compte.
- Le compteur se met à jour sans recharger la page, en 60 secondes au plus onglet visible.
- Un double envoi du même formulaire (réseau lent, double clic) ne crée qu'un message.
- L'enregistrement d'une évaluation n'envoie rien à l'apprenant.
- Écrans vérifiés à 375, 820 et 1 280 px, avec données fictives.
- La relecture du compteur est ajoutée au scénario de charge et mesurée avant la mise en service.

## Hors périmètre

Reverb (T-41b) ; alertes automatiques et rappels (T-42) ; e-mail ; push du navigateur ; réponse à un message ; envoi programmé ; modification ou rappel d'un message envoyé.
