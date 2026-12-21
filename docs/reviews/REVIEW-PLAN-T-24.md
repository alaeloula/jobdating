# Revue du plan T-24 — Fiche apprenant côté entreprise

Date : 30/11/2026. Plan examiné : **v1.0**. Branche : `feature/T-24-fiche-apprenant-entreprise`. Base : `develop`, commit `0f0295c`, également HEAD. Documents non commités.

## Références et périmètre

Revue avant implémentation, selon AGENTS.md et CLAUDE.md : PLAN-T-24, CURRENT_TASK, deux nouvelles décisions du 30/11, CDC ENT-03/RG-CV-01 à 04, RG-ENT-01, PC-15, CV-03 et UX-09 ; plans T-21 v1.2 et T-23 v1.1. Les deux maquettes demandées ont été ouvertes.

Code de référence examiné : `CvAccess`, `CvConsultationController`, `AuditLogger`, `CvViewer`, `pdf.ts` ; annuaire, contrôleur, ressource, API et page entreprise T-23 ; relations et périmètre de Learner, routes et intégration existante de la visionneuse.

Les décisions 1 à 4 sont conservées. La modale sur ordinateur remplace volontairement le panneau de la maquette. La consultation après le jour J et les compétences actives sont bien enregistrées dans DECISIONS : ce sont des choix validés, pas des anomalies à corriger.

Aucun code modifié, aucun commit ni push ; seul ce rapport est ajouté. Aucun accès à `.env`, aux vrais CV, à Téléchargements ou au classeur métier ; aucune interrogation de `jobdating`. Exclusions respectées.

## Avis sur les décisions 5 et 6

**Décision 5 — favorable au 404 hors périmètre.** Appliquer la même réponse générique à un identifiant inexistant et à un apprenant existant hors périmètre, pour la fiche comme pour l'émission du lien. Le contrôle de périmètre doit précéder la distinction `no_cv`, afin de ne pas révéler la présence d'un CV hors périmètre. Les refus globaux restent distincts : session invalide → 401, rôle/permission refusés → 403. Le 404 proposé ne doit pas masquer ces contrôles d'accès généraux.

**Décision 6 — favorable à l'entreprise dans le journal.** RG-CV-02 la demande explicitement. Ajouter son identifiant et un instantané de son nom aux valeurs de la ligne existante, déduits côté serveur du compte lecteur. L'utilisateur reste l'auteur et l'apprenant reste le sujet ; la version et la date demeurent présentes. Ne pas ajouter une seconde ligne par requête ni journaliser la seule émission du lien comme consultation. Conserver l'ordre de T-21 : droits, lecture, journal, puis réponse ; une panne du journal empêche toujours l'envoi du PDF.

Ces deux propositions doivent être confirmées par le responsable technique ; les corrections techniques ci-dessous ne nécessitent pas de nouvelle décision métier.

## Constats

Les constats portent sur des insuffisances du **plan**, pas sur des bugs d'un code T-24 déjà écrit.

### 1. Majeur — L'arbitrage entre les deux couches modales reste à définir

**Plan : § 3, § 4 et § 5** (`PLAN-T-24.md:47`, `:48`, `:59`). Le plan prévoit `inert` et le retour du focus, mais suppose que le mécanisme T-21 suffit à rendre la fenêtre de fiche inactive pendant le plein écran. Il ne définit pas quelle couche traite Échap, Tab et les demandes de fermeture.

**Référence concrète :** `CvViewer.tsx:188` ajoute un écouteur Échap sur `document`, sans protocole avec une modale parente. Son plein écran est un portail vers `body` (`:340`) et dispose de son propre piège de focus. Rendre un élément inerte ne désactive pas les écouteurs globaux déjà installés par sa couche modale. Le piège de focus de la fiche doit également être suspendu lorsqu'il n'est plus la couche active.

**Scénario à prévenir :** ouvrir la fiche, puis le CV en plein écran ; appuyer sur Échap. Un gestionnaire de fermeture de la fiche non suspendu peut fermer aussi la fiche, au lieu de quitter seulement le plein écran. Deux pièges de focus peuvent également entrer en conflit, et le focus de retour viser un bouton démonté ou encore inerte. Ce sont des risques d'intégration identifiés dans le code existant ; aucune reproduction d'une modale T-24 encore inexistante n'est prétendue.

**Correction proposée :** définir une coordination explicite : seule la couche supérieure traite Échap et retient le focus ; la fiche suspend sa fermeture et son piège pendant le plein écran. Préciser l'ordre de restauration de `inert` et du focus : plein écran → bouton de la visionneuse dans la fiche ; fiche → bouton de la liste. Prévoir aussi le nettoyage complet si la fiche est démontée pendant le plein écran (session expirée, navigation). Le mécanisme peut être une pile de couches ou un état partagé, sans nouvelle dépendance nécessaire.

**Tests :** intégrer le vrai `CvViewer` dans la modale, en simulant les octets/pdf.js plutôt que le composant entier. Vérifier un premier Échap qui ferme seulement le plein écran, un second qui ferme la fiche, Tab/Maj+Tab, le bouton de sortie et le démontage complet. La recette navigateur reste nécessaire, mais le test « CV présent » avec visionneuse entièrement simulée ne vérifie pas cette interaction.

**Fréquence et suites :** parcours normal dès l'usage du plein écran sur ordinateur ; impact direct sur UX-09 et sur la fiche réutilisée par les entretiens. Ce point ne convient pas à un report rare et sans impact. À cadrer avant implémentation.

### 2. Mineur — Le retour mobile promet un état que la liste ne conserve pas encore

**Plan : § 3 et § 4** (`PLAN-T-24.md:47`). La navigation mobile doit conserver recherche et filtres, mais aucun mécanisme de conservation ni de retour n'est choisi.

**Référence et scénario :** `CompanyLearnersPage.tsx:18` à `:25` stocke filtres, saisie et pagination dans des `useState`. Avec une route de fiche sœur qui démonte cette page, ouvrir un apprenant après une recherche filtrée puis revenir à `/entreprise/apprenants` remonte une liste avec ses valeurs initiales. Le cache des résultats ne restaure pas ces états locaux. Un simple lien vers la liste ne suffit donc pas.

**Correction proposée :** choisir explicitement une conservation de l'état de liste, par exemple paramètres d'URL ou état placé dans un parent de route qui reste monté. Préserver aussi la page lorsque le courant n'a pas changé ; au changement de courant, garder le retour en page 1 de T-23. Définir le bouton Retour de la fiche et le retour navigateur, ainsi que l'arrivée directe sur une URL de fiche sans historique interne (retour sûr vers la liste). Préciser le comportement si la largeur traverse 768 px pendant l'ouverture pour éviter deux fiches montées simultanément.

**Tests :** recherche non vide + plusieurs filtres + page 2 → fiche mobile → retour ; vérifier les valeurs et le résultat affiché. Ajouter arrivée directe et retour après changement de courant.

**Fréquence et suites :** fréquent sur mobile si l'état n'est pas conservé ; ne compromet pas les autorisations, mais concerne le parcours repris par T-30. Correction simple de conception ; report déconseillé pour une exigence explicite de T-24.

### 3. Mineur — Préciser l'identité de la visionneuse avec le nouveau `CvOwner` objet

**Plan : § 3 et § 4** (`PLAN-T-24.md:45`, `:46`). L'extension à `{ eventLearner: id }` est adaptée au routage, mais change la stabilité de la prop `owner`, aujourd'hui primitive. Le plan ne reprend pas explicitement le contrat de montage et de relecture de T-21.

**Référence et scénario :** l'effet de chargement de `CvViewer.tsx:132` dépend de `[owner, version, attempt]`. Si la fiche crée un nouvel objet `owner` à chaque rendu, une simple relecture de ses métadonnées peut relancer le téléchargement et pdf.js alors que l'apprenant et la version sont inchangés. Inversement, réutiliser une instance lors d'un changement d'apprenant/version ne respecte pas le contrat de démontage utilisé par T-21 pour abandonner notamment les téléchargements tardifs. L'intégration actuelle dans `CvPage.tsx:398` fournit une clé apprenant/version.

**Correction proposée :** stabiliser `owner` pour un même apprenant ou faire dépendre le chargement d'une identité primitive stable ; conserver une clé de montage incluant l'apprenant et la version. Brancher `onOutdated` pour relire la fiche et la liste après `no_cv`/`cv_outdated`, puis remonter la bonne visionneuse ou afficher l'absence de CV. Ne pas transformer un refus de périmètre en boucle de renouvellement du lien.

**Tests :** rendu parent sans changement de version → aucun nouveau service PDF ; remplacement/retrait pendant l'ouverture → métadonnées et aperçu actualisés ; changement d'apprenant ou fermeture avant la fin d'un téléchargement → aucune action tardive dans la nouvelle fiche. Ces cas doivent compléter le test avec visionneuse simulée.

**Fréquence et suites :** conditionnel à l'intégration retenue, mais déclenchable lors de relectures ordinaires. Risque de chargements et de lignes d'audit inutiles, sans fuite confirmée. Le même composant sert aux autres rôles : préciser ce contrat avant de le modifier, plutôt que reporter une régression possible.

### 4. Mineur — Séparer explicitement les projections liste et fiche

**Plan : § 2.4 et § 4** (`PLAN-T-24.md:37`). « `CompanyLearnerResource` + compétences + CV » ne précise pas si la ressource T-23 est étendue globalement ou composée dans une ressource réservée à la fiche.

**Référence et scénario :** `CompanyLearnerController` utilise directement `CompanyLearnerResource` pour chaque ligne de liste. Ajouter sans condition les nouveaux champs à cette classe ferait aussi évoluer la liste, alors que le plan annonce T-23 inchangé et que sa liste blanche exclut compétences et version CV. Cela peut en outre provoquer des chargements supplémentaires par ligne si seules les relations de fiche sont préparées.

**Correction proposée :** une ressource de fiche distincte composant les champs autorisés de la liste, ou une projection explicitement sélectionnée par le contrôleur ; aucune extension implicite de la liste. Charger les relations de fiche en groupe et définir le tri des compétences, avec un départage stable. Tester les clés exactes des deux réponses et conserver le test du nombre de requêtes de la liste T-23.

**Fréquence et suites :** risque de régression systématique si la ressource commune est étendue sans distinction ; pas une fuite de CNIE ou de téléphone démontrée. Le correctif relève du découpage des ressources et peut être intégré immédiatement ; pas de raison de le reporter aux tâches suivantes.

## Points vérifiés sans autre remarque

- Les deux écarts métier nouveaux sont enregistrés dans DECISIONS : fiche/CV après le jour J comme la liste, compétences actives visibles. Le choix ne rouvre pas les anciennes éditions et n'expose aucune évaluation. La mention « à ajouter à DECISIONS » dans CURRENT_TASK peut désormais être actualisée, sans nouvelle question métier.
- `CompanyLearnerScope` commun est une bonne extraction : entreprise participante au courant et `participatingIn` doivent être utilisés par liste, fiche et CV, sans condition de date supplémentaire. Préserver explicitement les réponses T-23 (notamment entreprise sans fiche → 403 et non participante → état vide). `includes` doit rester une décision d'autorisation, sans contourner les refus existants par exception non maîtrisée.
- Extension limitée à la branche entreprise de `CvAccess` ; autres rôles inchangés. Le contrôle commun est prévu à l'émission et au service, avec session valide et permission CV ; les routes du personnel restent protégées par leur groupe de rôles.
- Lien relatif signé, compte et version liés, durée de 15 minutes, pas de lien permanent ni de stockage public ; réutilisation du service PDF isolé T-21 et du mécanisme d'expiration/renouvellement borné. Le journal proposé n'enregistre pas le lien signé ni son contenu.
- Liste blanche de fiche adaptée aux décisions : identité autorisée, compétences actives, seules métadonnées CV nécessaires. Aucun besoin de chemin, empreinte, auteur, CNIE, téléphone ou historique. Bouton d'entretien réellement désactivé avec explication ; aucune création de passage dans T-24.
- Tests de perte de périmètre entre lien et fichier déjà prévus : retrait apprenant/entreprise et changement de courant qui retire effectivement l'accès. Cette orientation est correcte ; elle doit être complétée par les cas ci-dessous.

## Compléments de validation à inscrire au plan

Sans nouveau constat distinct, préciser la matrice de sécurité et de journalisation :

- Identifiant inexistant et existant hors périmètre : même 404 générique ; pas de `no_cv` avant contrôle de périmètre. Absence de fiche entreprise et absence de courant : comportement explicite, sans régression de la liste.
- Lien déjà émis puis apprenant désactivé/supprimé, retrait du courant, permission `cv.view` retirée, compte entreprise désactivé ou session expirée : fichier refusé, aucune ligne de consultation/téléchargement. Conserver les tests de signature, de remplacement de version et d'autres comptes de T-21.
- Aperçu et téléchargement : actions distinctes, une seule ligne par service réussi, utilisateur/entreprise/apprenant/version/date corrects ; aucune ligne à l'émission du lien. Fichier illisible et panne du journal : pas d'envoi PDF. Vérifier aussi que le comportement du personnel reste inchangé.
- Frontend : 401 pendant la fiche ou le PDF, fermeture/démontage propre des deux couches ; 404 pendant une relecture avec ancienne donnée en cache, sans ancienne fiche présentée comme disponible. Le plan annonce « non participante → retour liste », mais l'API de fiche ne renvoie que 404 dans ce cas : expliciter que la relecture de la liste permet d'obtenir cet état, sans multiplier les appels ou distinguer l'existence de l'apprenant.

## Validation et limites

Lectures croisées des documents et du code de référence, diff des deux décisions nouvelles, vérification de la branche/base et examen des maquettes. **Aucun test T-24 exécuté : son implémentation n'est pas encore écrite.** Aucun accès aux données métier ni recette navigateur réelle.

Référence locale **communiquée dans PROGRESS, non rejouée pendant cette revue du plan** : backend complet **665 tests réussis, 3 575 assertions**, code de sortie 0 ; derniers contrôles frontend, lint, **173 tests** et build réussis. La contre-revue T-23 communique également les trois corrections rejouées et les effets de bord vérifiés. Ces résultats concernent l'existant, pas les modifications futures de T-24.

Après implémentation, prévoir les suites fiche/consultation/liste, les tests frontend intégrant les deux couches, la recette desktop/mobile et les contrôles complets prévus ; une seule suite backend à la fois. La mesure de charge reste en T-51.

## Questions au responsable technique

1. Confirmez-vous la décision 5 : même 404 générique pour un apprenant inexistant ou hors périmètre, sans modifier les 401/403 des contrôles globaux ? Avis de la revue : favorable.
2. Confirmez-vous la décision 6 : entreprise identifiée par son identifiant et un instantané de son nom dans la ligne d'audit CV existante, sans seconde ligne ni journal de la seule émission du lien ? Avis de la revue : favorable.

## Verdict

**Plan à revoir.** Le périmètre métier et les propositions d'autorisation/journalisation sont cohérents. Définir la coordination des deux couches modales et compléter les trois contrats d'intégration mineurs avant d'implémenter ; confirmer les décisions 5 et 6. Aucun défaut de confidentialité d'un code T-24 inexistant n'est affirmé par cette revue.
