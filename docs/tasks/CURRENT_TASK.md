# Tâche courante – T-24 (JD-26) : fiche apprenant côté entreprise

Branche : `feature/T-24-fiche-apprenant-entreprise` (base `develop`, `0f0295c`).

Pas de `US-XXX.md` pour cette tâche : ce fichier sert de référence (processus du 14/11).

## Références

- CDC V2 : **ENT-03** (RG-CV-01 à 04, exceptions « CV non disponible » et « fichier momentanément inaccessible → Réessayer », téléchargement journalisé), RG-ENT-01, PC-15, CV-03.
- DECISIONS : 23/11 (événement courant seulement), 30/11 (liste ouverte après le jour J), 16/11 (compétences des apprenants).
- T-21 : lien temporaire signé lié au compte et à la version, `CvAccess` (règle unique à l'émission et au service), journal d'audit `cv.viewed` / `cv.downloaded`, visionneuse pdf.js (`CvViewer`).
- T-23 : liste « Apprenants » (`/me/event-learners`), périmètre de l'entreprise.
- Maquettes : `entreprise-03-fiche-apprenant.png` (mobile), `entreprise-ordi-02-apprenants-fiche.png` (ordinateur).

## Périmètre proposé

- **Fiche** d'un apprenant ouverte depuis la liste « Apprenants » : initiales, prénom et nom, filière, campus, classe, promotion, e-mail ; **compétences actives** (décision ci-dessous).
- **CV** : aperçu dans le site (visionneuse pdf.js de T-21), plein écran, téléchargement, date d'ajout ; « CV non disponible » s'il n'y en a pas ; fichier inaccessible → message et « Réessayer ».
- **Droits côté serveur** : `CvAccess` étendu à l'entreprise ; même périmètre que la liste T-23 (entreprise participante à l'événement courant, apprenant inscrit, actif, non retiré). Chaque consultation et téléchargement journalisé (RG-CV-02).
- Bouton **« Démarrer l'entretien »** visible mais **désactivé**, avec une mention (fonction livrée par T-30).
- Jamais : téléphone, CNIE (PC-15), évaluations des autres entreprises (RG-CV-04).

## Hors périmètre

- Passages, « Pas encore rencontré », « Déjà évalué », « Modifier l'évaluation », « Nouvel entretien » → **T-30 à T-32** (maquette `entreprise-04`).

## Points tranchés le 30/11

1. **Après le jour J** : fiche et CV ouverts **comme la liste**, tant que l'événement reste courant (écart avec RG-ENT-01, `DECISIONS.md` du 30/11).
2. **Ordinateur** : la fiche s'ouvre dans une **fenêtre (popup)** par-dessus la liste — à la place du panneau à droite de la maquette `entreprise-ordi-02` (écart de maquette). **Mobile** : page séparée avec retour (maquette `entreprise-03`).
3. **« Démarrer l'entretien »** : visible mais désactivé jusqu'à T-30.
4. **Compétences** de l'apprenant **affichées** à l'entreprise (écart avec PC-15 et ENT-03, `DECISIONS.md` du 30/11).

5. Apprenant inexistant ou hors périmètre : **même 404** (revue Codex, confirmé).
6. Journal des consultations : **entreprise** (identifiant et nom) dans la même ligne (RG-CV-02, confirmé).

Plan : `docs/tasks/PLAN-T-24.md` **v1.1** (revue Codex « Plan à revoir » traitée ; contre-revue demandée).

## Contrôles locaux (MySQL Docker démarré ; une seule suite backend à la fois)

- Pendant le développement : `docker compose run --rm -T php php artisan test --exclude-group=lent`
- Avant la PR, seule : `docker compose run --rm -T php php artisan test`
- Frontend : `npm run lint`, `npx vitest run`, `npm run build`
