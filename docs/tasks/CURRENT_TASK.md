# Tâche courante – T-66 (JD-53) : conventions de partenariat signées le jour J

Branche prévue : `feature/T-66-conventions` (base `develop`, `fcd431e`).

Pas de `US-XXX.md` : ce fichier sert de référence. **Délai** : gel le 24/12/2026, événement le 25/12.

T-01 (mise en ligne) reste ouverte en parallèle : domaine et tunnel (responsable du serveur), puis bascule du 24/12 (`docs/DEPLOIEMENT.md`). Elle passe **avant** T-66 dès que le domaine arrive.

## Références

- DECISIONS **16/12 « Conventions de partenariat signées le jour J »** : écran dédié ; **entreprise**, **date de signature** (par défaut le jour de l'événement), **remarque** facultative ; auteur et heure de saisie enregistrés. La CME et l'administrateur saisissent et corrigent ; la Direction consulte. Recherche, statistiques et export : plus tard. Fonction absente du CDC.
- BACKLOG T-66 : même contenu, avec le journal d'audit.
- Code proche : suivi des passages (T-44) pour les droits CME / administrateur / Direction, l'auteur enregistré et l'audit sans texte libre ; menu dans `AppLayout.tsx`.

## Points à trancher (proposés le 21/12) — **validés le 21/12**, avec le point 6 modifié par l'utilisateur

1. **Une convention** = un événement, une entreprise, une date de signature, une remarque facultative, plus l'auteur et l'heure de saisie (et de la dernière correction).
2. **Entreprises proposées** : celles qui **participent à l'événement**.
3. **Une seule convention par entreprise et par événement.** Un deuxième ajout est refusé avec un message clair (« déjà enregistrée, vous pouvez la corriger »), même si deux personnes enregistrent au même moment.
4. **Date de signature** : proposée au jour de l'événement ; aujourd'hui si l'événement est encore à venir. Jamais dans le futur (heure du Maroc).
5. **Remarque** : 500 caractères au plus. Son texte n'entre jamais dans le journal d'audit.
6. **Droits** (choix de l'utilisateur, 21/12 : remplace « la Direction consulte » du 16/12) : **administrateur, CME et Direction** ajoutent, corrigent et suppriment ; entreprise et apprenant n'ont aucun accès. La Direction reste en lecture seule partout ailleurs (T-62). Une permission nouvelle : `conventions.manage`.
7. **Suppression** (**non prévue par la décision du 16/12**) : sans elle, une convention saisie sur la mauvaise entreprise resterait. Proposition : suppression par les trois rôles, avec confirmation, tracée dans le journal d'audit. L'entreprise d'une convention ne se modifie pas : on supprime et on ressaisit.
8. **Écran** « Conventions » dans le menu (administrateur, CME, Direction) : nombre de conventions signées, liste de l'événement courant (la plus récente d'abord), ajout et correction dans un volet. Utilisable sur téléphone. Sans événement courant : dernier événement, en lecture seule.
9. **Cas particuliers** : une entreprise désactivée ou retirée de l'événement garde sa convention ; un événement archivé est en lecture seule.
10. **Mise à jour du serveur** : `deploy.sh` ne lance que les migrations, donc la permission nouvelle ne serait pas installée. Ajouter le peuplement des rôles (déjà relançable sans risque) après les migrations, et le tester.
11. **Hors périmètre** : recherche, statistiques, export, fichier de la convention signée, vue de l'entreprise, notification.

## Critères d'acceptation

- La CME enregistre une convention en choisissant l'entreprise et en validant ; elle apparaît dans la liste avec la date, l'auteur et l'heure.
- Un doublon, une date future ou une entreprise hors événement sont refusés, côté serveur aussi.
- Administrateur, CME et Direction ajoutent, corrigent et suppriment ; entreprise et apprenant sont refusés (403), et la Direction n'obtient aucun autre droit d'écriture.
- Chaque création, correction et suppression est dans le journal d'audit, sans le texte de la remarque.
- Après une mise à jour par `deploy.sh`, la CME accède à l'écran sans autre manipulation.
