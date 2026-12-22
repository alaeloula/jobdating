# Plan T-41 (JD-33) — Notifications internes

Version 1.3 du 22/12/2026 (après la contre-revue Codex : envois l'un après l'autre). Fiche `CURRENT_TASK.md` validée le 22/12 (sans limite d'envoi ; Reverb reporté en T-41b). Aucune dépendance nouvelle.

## 1. Données

- `notification_messages` : un envoi. `id`, `sender_id`, `sender_role`, `sender_label` (libellé affiché, figé à l'envoi), `type` (`annonce`, `rappel`, `alerte`), `title` (120), `body` (1 000), `target` (`role`, `all`, `event_participants`, `event_learners`), `target_role`, `event_id`, `attempt_id`, `recipients_count`, `created_at`. Unique (`sender_id`, `attempt_id`).
- `notifications` : une ligne par destinataire. `id`, `message_id`, `user_id`, `read_at`, `created_at`. Unique (`message_id`, `user_id`) ; index (`user_id`, `read_at`).
- `notification_send_locks` : une seule ligne, verrouillée par chaque envoi (même procédé que `event_locks` et `company_name_locks`).
- **Écart avec le CDC 8** (une seule table avec titre et message) : le texte n'est écrit qu'une fois, au lieu de 270 copies. Aucune information du CDC n'est perdue.

## 2. Envoi

1. La requête contrôle le droit, attend le **verrou d'envoi**, cherche si cette tentative est déjà enregistrée, verrouille l'événement en lecture et contrôle la cible, puis enregistre le message, ses destinataires, leur nombre et la trace d'audit dans **une seule transaction** : tout ou rien. Écart avec RG-NOT-01 accepté (DECISIONS 22/12).
2. Les destinataires sont écrits par une seule instruction (`INSERT … SELECT`) : la liste est celle du moment de l'envoi, jamais modifiée ensuite.
3. Destinataires : comptes non désactivés et non supprimés, sans l'expéditeur. Un compte pas encore activé trouve le message à sa première connexion.
4. Cible « événement » : l'événement courant, relu par le serveur. L'écran envoie l'événement qu'il a affiché ; s'il a changé entre-temps, l'envoi est refusé (409). Il ne peut plus changer entre ce contrôle et l'enregistrement des destinataires.
5. Même `attempt_id` : le message déjà créé est rendu, sans second envoi. Même identifiant avec un autre contenu : refus (409).
6. Audit `notification.sent` : type, cible et événement, sans titre ni message.

## 3. Routes (`/api/v1`)

| Route | Accès |
|---|---|
| `GET /notifications` (paginée, 20) | tous, les siennes |
| `GET /notifications/unread-count` | tous, le sien |
| `PATCH /notifications/{id}/read`, `POST /notifications/read-all` | tous, les siennes ; celle d'un autre : 404 |
| `GET /notifications/recipients-count` | `notifications.send` |
| `POST /notifications` | `notifications.send` ; entreprise : seule cible acceptée : l'équipe CME (sinon 403) |
| `GET /notifications/sent` (paginée) | administrateur et CME ; jamais les messages des entreprises |
| `GET /notifications/options` (événement courant) | administrateur et CME |

« Tout marquer comme lu » s'arrête à la dernière notification affichée : un message arrivé entre-temps reste non lu. Les envois passent l'un après l'autre : un message visible a toujours un numéro plus grand que les précédents.

## 4. Écrans

- **Cloche** dans l'en-tête des cinq rôles, sur téléphone et ordinateur ; nombre affiché jusqu'à 99 (« 99+ »). Relecture avec `useAutoRefresh` (60 s, onglet visible). Pendant une saisie, la relecture attend, comme sur les autres écrans. Échec : le dernier nombre disparaît, jamais un faux 0.
- **Page `/notifications`** : liste, type en couleur et en texte, expéditeur, heure, texte entier affiché, bouton « Marquer comme lue », « Tout marquer comme lu », page suivante.
- **Envoi** : administrateur et CME choisissent type et cible ; l'entreprise voit seulement « Écrire à l'équipe CME ». Confirmation avec le nombre de destinataires.
- **Brouillon** : il garde l'événement choisi, affiché à la confirmation ; si l'événement courant change, la cible est à choisir de nouveau. Un envoi sans réponse garde son propre événement et son contenu ; il est repris tel quel, même après fermeture de la fenêtre ou modification du brouillon (« Reprendre cet envoi »). La version modifiée est gardée.
- **Messages envoyés** : onglet pour l'administrateur et la CME.
- États prévus : vide, chargement, réseau coupé (saisie gardée), session expirée, événement changé, aucun destinataire (envoi refusé).

## 5. Tests

- **Serveur** : chaque cible (reçus et non reçus), les cinq rôles sur les huit routes, notification d'un autre compte, double envoi, panne pendant l'envoi (rien n'est enregistré), liste figée à l'envoi, compte désactivé, événement changé, « tout lu » pendant une arrivée, aucune notification lors d'une évaluation.
- **Écran** : compteur, lecture, formulaire par rôle, confirmation, double clic, états d'erreur, compteur pendant un entretien.
- **Mutations** sur les droits, les cibles et le double envoi ; navigateur à 375, 820 et 1 280 px ; relecture du compteur ajoutée à `loadtest/`.

## 6. Ordre

1. Tables, modèles et envoi. 2. Lecture et compteur. 3. Cloche et page. 4. Formulaire et messages envoyés. 5. Mutations, navigateur, charge. 6. Revue Codex, corrections, suite complète, E2E.

## 7. Risques

- **Événement supprimé** : `event_id` n'a pas de clé étrangère ; la cible d'origine reste connue et un renvoi identique est reconnu.
- **Session** : aucun effet. La session s'arrête toujours 12 h après la connexion, même avec un onglet actif.
