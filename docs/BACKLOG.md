# Backlog – JobDating

Suivi dans Jira : https://alaaeloula.atlassian.net/jira/software/projects/JD/boards/35 (espace `JD`, un sprint par semaine, un epic par bloc). Le numéro Jira est indiqué entre parenthèses ; le citer dans le nom de branche et les commits, par ex. `feature/T-04-connexion` et « JD-11 T-04 : … ».

Une tâche à la fois, dans l'ordre. Chaque tâche est livrée complète : API + interface + tests (voir « Définition de terminé », ARCHITECTURE 11).

Références : user stories US-01 à US-12 (présentation fonctionnelle, partie 9) ; fonctionnalités et règles (CDC V2, sections 4 et 5).

Priorité : **J** = nécessaire le jour de l'événement ; **A** = utilisée après la journée (peut être livrée juste après l'événement si le planning glisse).

## Semaine 1 – Socle

Ordre de réalisation revu le 12/11/2026 : les rôles, la connexion et l'audit précèdent les référentiels, qui en ont besoin.

| # | Tâche | Références | Prio |
|---|---|---|---|
| T-00 (JD-8) | Installer les outils et paquets du socle (voir `tasks/CURRENT_TASK.md`) | ARCHITECTURE 1, 10 | J |
| T-03 (JD-10) | Rôles et permissions (seeder versionné) + test de chaque cellule de la matrice | CDC 3.2, 3.3 | J |
| T-04 (JD-11) | Connexion, déconnexion, accueil par rôle, limitation des tentatives, session 12 h | AUTH-01, RG-AUTH-01 à 05 | J |
| T-06 (JD-13) | Journal d'audit (service + table en ajout seul) | TRA-01 | J |
| T-02 (JD-9) | Référentiels : campus, filières, promotions, classes, secteurs, opportunités, étiquettes, **compétences** (décision du 16/11) | ADM-09, DECISIONS 16/11 | J |
| T-05 (JD-12) | Activation, oubli et changement du mot de passe | AUTH-02, AUTH-03 | J |

## Semaine 2 – Préparer l'événement (US-01)

| # | Tâche | Références | Prio |
|---|---|---|---|
| T-10 (JD-15) | Gestion des utilisateurs (CME, Direction, administrateurs) | ADM-01 | J |
| T-11 (JD-16) | Entreprises : création, nom d'utilisateur et mot de passe générés, fiche imprimable ; profils recherchés (filières et **compétences**) et bandeau d'avertissement, recruteurs enregistrés en consultation (V2) | ADM-02, RG-ENTR-08, DECISIONS 16/11 | J |
| T-12 (JD-17) | Apprenants : fiche, modification, réinitialisation, désactivation en masse ; **compétences des apprenants saisies par la CME et l'administrateur** (nouvelle permission ; saisie en masse à étudier, point ouvert COMP-01) | ADM-03, DECISIONS 16/11 | J |
| T-13 (JD-18) | Import du fichier YouCode School Admin (aperçu, contrôles, rapport, fichier des mots de passe) | ADM-04, RG-IMP-01 à 07 | J |
| T-14 (JD-19) | Événement courant, inscription automatique des participants, emplacements | ADM-05, ADM-07 | J |
| T-64 (JD-44) | Import des **entreprises** par fichier : modèle, aperçu, doublons signalés, comptes affectés à l'événement choisi, fiches imprimables en une fois, sans e-mail (à faire après T-14) | ADM-04, RG-ENTR-03 à 05, DECISIONS 14/11 | J |
| T-15 (JD-20) | Programme de l'événement — **reportée le 26/11 : en attente du programme partagé par l'équipe** ; le sprint S3 démarre avant elle | ADM-08 | J |
| ~~T-16 (JD-21)~~ | ~~Reprise des **entreprises** de l'ancienne application~~ **Abandonnée** (DECISIONS 25/11) | CDC 8.8, REP-04 | — |

## Semaine 3 – CV et profils (US-02, US-03, US-04)

| # | Tâche | Références | Prio |
|---|---|---|---|
| T-20 (JD-22) | Téléversement et remplacement du CV (PDF, chiffré, historique) | CV-01, CV-04 | J |
| T-21 (JD-23) | Consultation du CV par lien temporaire, journalisée | CV-03, RG-CV-01 à 03 | J |
| T-22 (JD-24) | Import du CV depuis la plateforme CME (client factice tant que PC-26 est ouvert) | CV-02 | A |
| T-23 (JD-25) | Liste des apprenants côté entreprise (recherche, badge « Rencontré × n ») | ENT-02, RG-ENT-01 | J |
| T-24 (JD-26) | Fiche apprenant côté entreprise | ENT-03 | J |

## Semaine 4 – Rencontre et évaluation (US-05, US-06) : cœur du jour J

| # | Tâche | Références | Prio |
|---|---|---|---|
| T-30 (JD-27) | Démarrer et terminer un entretien (passage, anti double soumission) | ENT-04, RG-PAS-01 à 12 | J |
| T-31 (JD-28) | Grille d'évaluation avec sauvegarde automatique ; rubrique 6 « Entretien complémentaire » et recruteurs de l'entreprise (V2) | ENT-05, RG-PAS-11, RG-EVA, RG-EVA-11 à 15 | J |
| T-32 (JD-29) | Compléter, modifier, annuler (règle du jour de l'événement) | ENT-06 | J |
| T-33 (JD-30) | Tableau de bord entreprise et « Mes passages » | ENT-01, ENT-07 | J |
| T-34 (JD-31) | Test de bout en bout du parcours entreprise sur mobile (375 px) | CDC 11.1 | J |

## Replanification du 07/12/2026

Décision du responsable technique (07/12) : **tout est livré avant l'événement du 25/12/2026**, y compris les tâches « après la journée ». Sprints Jira : S4 clôturé le 07/12 ; **S5** (nouveau, actif) 08 → 13/12 ; **S6** (ancien S5) 14 → 19/12 ; **S7** (ancien S6) 20 → 24/12. La priorité J / A reste indicative.

## S5 – Statistiques, exports et suivi (08 → 13/12)

Ordre : T-60, puis T-61 (mêmes filtres et même calcul que les statistiques), puis T-44 et T-62 (s'appuient sur les statistiques) ; T-40b en parallèle.

| # | Tâche | Références | Prio |
|---|---|---|---|
| T-60 (JD-40) | Service de statistiques unique et filtres | STAT-01 à STAT-04, RG-STAT, RG-FIL | A |
| T-61 (JD-41) | Exports CSV et Excel en flux (modèle PC-43) + journal des exports ; **vue croisée apprenant × entreprise** dans l'Excel, un onglet par campus (décision 11 du plan T-60, 07/12) | STAT-05, ENT-09, TRA-02 | A |
| T-44 (JD-50) | Suivi des passages (CME) : liste de tous les passages, statut de suivi, détail, historique, **commentaires de l'équipe CME** (DECISIONS 20/11), rappels J+7, J+30, J+90, export. Remplace l'écran « Passages des entreprises » | DECISIONS 16/11 (V2), 20/11 | A |
| T-62 (JD-42) | Espace Direction en lecture seule ; **actualisation automatique toutes les 60 s** des écrans Statistiques, Tableau de bord et Suivi des passages (onglet visible, jamais pendant une saisie ; DECISIONS 16/12) | CDC 3.1, DECISIONS 16/12 | A |
| T-40b (JD-46) | Espace apprenant : « Mes passages » (entreprises rencontrées et heure de chaque passage, sans évaluation ni commentaire ; séparée de T-40 le 01/12) | APP-02, RG-EVA-04, PC-04, PC-12, matrice des droits | A |

## S6 – Suivi de la journée (US-07, US-11, US-12) et mise en ligne (14 → 19/12)

| # | Tâche | Références | Prio |
|---|---|---|---|
| T-40 (JD-32) | ✅ Livrée (01/12) : espace apprenant, « Ma journée », programme, état du CV ; suggestions d'entreprises par filière **ou compétence** (V2, décision du 16/11) | APP-00 à APP-03, RG-APP-01, RG-APP-02, DECISIONS 16/11 | J |
| T-65 (JD-52) | **À faire en premier.** Opportunité à **choix unique** : Stage de pré-embauche, Emploi (CDI / CDD), Autre (texte facultatif, 150 caractères) ; Alternance et Freelance désactivées ; même liste pour le type final du suivi (T-44) ; statistiques, exports et migration des données (DECISIONS 16/12) | ENT-05, RG-EVA-07, RG-EVA-08, DECISIONS 16/12 | J |
| T-41 (JD-33) | Notifications internes, compteur relu toutes les 60 s ; **temps réel (Reverb) reporté en T-41b** (DECISIONS 22/12) ; cible supplémentaire « **apprenants inscrits à l'événement** », envoi manuel par la CME ou l'administrateur (DECISIONS 16/12) | NOTIF-01, DECISIONS 16/12 | J |
| T-66 (JD-53) | **Conventions de partenariat** signées le jour J : écran dédié (entreprise, date de signature, remarque), saisie administrateur, CME **et Direction**, journal d'audit, recherche par nom ; statistiques et export plus tard (DECISIONS 16/12 et 21/12) | DECISIONS 16/12 et 21/12 | J |
| T-67 | **Écran d'évaluation allégé** (maquette `docs/maquettes/T-67-evaluation.png`) : appréciation et points cités repliés dans « Plus de détails » ; « Adéquat / Non adéquat » à la place de « Retenu / Non retenu » partout ; annulation dans le menu « … » ; décision toujours visible ; informations du recruteur facultatives. JD-54, terminée le 23/12 (PR n° 46) | ENT-05, DECISIONS 21/12 et 22/12 | J |
| T-42 (JD-34) | Alertes automatiques des apprenants sans rencontre ; **rappels de suivi J+7, J+30, J+90** (contrat : `PLAN-T-44.md`, décision 17 ; à mettre en service avant J+7). **Terminée** le 23/12 (PR 47) | NOTIF-02, STAT-06 | J |
| T-43 (JD-35) | Régularisation d'un passage par l'administrateur | ADM-10 | J |
| T-01 (JD-14) | Mise en ligne sur le VPS YouCode / 1337 : Docker, HTTPS, déploiement automatique depuis `main`, sauvegardes hors VPS. **À commencer au plus tôt, en parallèle** (dépend d'ARCH-01) ; au plus tard avant la recette | ARCHITECTURE 9, ARCH-01 | J |
| T-63 (JD-43) | Reprise des **passages historiques**. **Bloquée tant que REP-01 à REP-04 ne sont pas tranchés** (DECISIONS) et que l'export de l'ancienne application n'est pas fourni ; sans T-16, elle devra reprendre elle-même les entreprises (DECISIONS 25/11) | CDC 8.8, REP-01 à 04 | A |

## S7 – Recette et répétition (20 → 24/12)

| # | Tâche | Références | Prio |
|---|---|---|---|
| T-49 (JD-51) | Corriger les erreurs connues de `docs/ERREURS_A_CORRIGER.md` (cas rares reportés, sans impact sur les développements suivants), **avant la recette** | `ERREURS_A_CORRIGER.md` | J |
| T-50 (JD-36) | Recette par l'équipe CME en préproduction | CDC 11.8, EXI-ERG-02 | J |
| T-51 (JD-37) | Test de charge (224 apprenants, 7 CME, entreprises) | EXI-PERF-05 | J |
| T-52 (JD-38) | Sauvegarde et restauration testées | EXI-FIA-02 | J |
| T-53 (JD-39) | Répétition générale | — | J |

## Après le JobDating de janvier 2027 (proposition)

| # | Tâche | Références | Prio |
|---|---|---|---|
| T-68 (JD-55) | **Assistant IA de l'administrateur**, lecture seule : 1. bilan automatique sans IA ; 2. essai avec l'offre gratuite de Gemini sur données fictives ; 3. même test avec Claude Haiku 5.5, puis choix de l'IA payante. Chiffres calculés par le serveur, aucun nom d'apprenant envoyé. **À décider** : accord du responsable des données, compte et budget, date | Demande du 29/12, absente du CDC ; RG-STAT-01 à RG-STAT-08, EXI-DATA-01, EXI-DATA-03 | A |
| T-69 (JD-56) | **Conventions : une simple case à cocher** par entreprise sur la page « Conventions », avec l'auteur et l'heure ; plus de date ni de remarque à saisir | DECISIONS 30/12 (retour des CME) ; remplace en partie T-66 | J |
| T-70 (JD-57) | **Conventions : filtre Toutes / Non signées / Signées**, avec le nombre de chaque liste ; écran seulement | DECISIONS 31/12 ; complète T-66 et T-69 | J |
