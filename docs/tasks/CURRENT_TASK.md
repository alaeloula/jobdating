# Tâche courante – T-45 (JD-45) : suggestions d'entreprises aux apprenants (« Suggérée pour vous »)

Branche : `feature/T-45-suggestions-entreprises` (base `develop`, `d2ac441`).

Pas de `US-XXX.md` pour cette tâche : ce fichier et le ticket Jira JD-45 servent de référence (processus du 14/11).

## Références

- `docs/DECISIONS.md` : 16/11 (« Profils recherchés d'une entreprise », « Compétences », « Référentiels, précisions après la revue du plan T-02 ») et 19/11 (« Profils recherchés des entreprises » : RG-ENTR-08 remplace PC-14).
- CDC V2 : APP-00 (« Ma journée »), APP-01.
- Données déjà en place : profils recherchés des entreprises (`company_filiere`, `company_competence`, T-11) ; compétences des apprenants (`learner_competence`, T-12) ; liste des entreprises de « Ma journée » (`EventParticipationService::learnerView`, T-14).
- Maquettes : `apprenant-01-ma-journee.png`, `apprenant-02-entreprises.png`.

**Signalé** : les règles RG-ENTR-08, RG-APP-01 et RG-APP-02 (« évolutions V2 du 16/11 ») sont citées par DECISIONS et le BACKLOG, mais **leur texte n'est pas dans le CDC V2 du dépôt**. La règle appliquée est celle écrite dans DECISIONS (16/11) : une entreprise est suggérée à un apprenant si elle participe à l'événement et si ses profils recherchés contiennent **sa filière ou au moins une de ses compétences**.

## Périmètre

- Calcul **côté serveur**, dans la réponse de « Ma journée » : pour chaque entreprise présente, indicateur « suggérée » et **raison** (la filière et / ou les compétences de l'apprenant qui correspondent).
- Seules les valeurs **actives** comptent (compétences, et filières : décision ci-dessous) ; une entreprise sans profil recherché n'est jamais suggérée.
- « Ma journée » : entreprises **suggérées en premier**, avec un **badge « Suggérée pour vous » en rouge** et la raison ; puis les autres ; chaque groupe par ordre alphabétique.
- Jamais montrés à l'apprenant : le reste du profil recherché de l'entreprise, ses contacts, ses recruteurs, ses évaluations.

## Hors périmètre

- Page « Entreprises » (recherche, filtres secteur et étage, maquette `apprenant-02`) → **T-40**, qui reprendra le badge.

## Points tranchés le 01/12

1. Badge dans **« Ma journée »** (la page « Entreprises » le reprendra avec T-40).
2. **Suggérées en premier**, avec un **badge « Suggérée pour vous » en rouge**.
3. **Raison affichée** : filière et / ou compétences de l'apprenant qui correspondent.
4. **Filière désactivée** : ne compte plus pour la suggestion, comme une compétence désactivée (`DECISIONS.md` du 01/12).

## Contrôles locaux (MySQL Docker démarré ; une seule suite backend à la fois)

- Pendant le développement : `docker compose run --rm -T php php artisan test --exclude-group=lent`
- Avant la PR, seule : `docker compose run --rm -T php php artisan test`
- Frontend : `npm run lint`, `npx vitest run`, `npm run build`
