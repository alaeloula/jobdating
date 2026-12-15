# 6e contre-revue du code T-44 — Suivi des passages par l'équipe CME

15 décembre 2026 · Branche `feature/T-44-suivi-passages` · Base `develop` `dc20353` · Corrections non commitées.

Le passage fictif « Concluant / CDD » reste visible dans la liste et sa fiche conserve la mention « Recruteur non précisé » ainsi que le contact de l'entreprise, conformément à la décision 15. Aucun signe d'aggravation des cas acceptés E-10 à E-12 n'a été relevé dans les corrections.

## Suivi des constats de la cinquième contre-revue

| Constat | État | Vérification |
| --- | --- | --- |
| 2. Perte du focus pendant une écriture lente et déplacement à la réponse | **Corrigé.** | Dans Chromium, « Ajouter », « Enregistrer » et « Supprimer » gardent le focus pendant une réponse différée. Si l'utilisateur va sur « Fermer » avec Tab, le focus y reste après la réponse et la relecture, en cas de succès comme de rejet. S'il reste sur le bouton d'envoi, le focus est transféré à un contrôle de la fenêtre adapté au résultat. |
| 3. Restitution du focus après une correction réussie ou une suppression refusée non couverte par le test | **Corrigé.** | Le test échoue maintenant si l'on retire le retour vers « Corriger » après un PATCH réussi ou vers « Annuler » après un DELETE refusé. Chromium confirme les deux cibles après la relecture. |

Si l'utilisateur reste sur l'action, le focus revient au champ de nouveau commentaire après un ajout réussi ou refusé et après une suppression réussie. Une correction réussie cible « Corriger ». Une correction refusée cible son champ et une suppression refusée cible « Annuler » dans la confirmation. Les sondes ont vérifié ces cibles avant et après le GET du détail. `frontend/src/pages/FollowUpsPage.tsx:919` et `:1005`.

## Non-régression

- **Envoi.** Clic, Entrée et Espace ne produisent aucune requête supplémentaire pendant l'attente d'un POST, d'un PATCH ou d'un DELETE. Les mêmes activations sur « Ajouter » ou « Enregistrer » avec un champ vide ou contenant uniquement des espaces ne produisent aucune requête. Chromium expose les boutons concernés comme désactivés dans son arbre d'accessibilité tout en conservant le focus sur eux. `frontend/src/pages/FollowUpsPage.tsx:907`, `:946`, `:993`, `:1055` et `:1067`.
- **Lecture des champs pendant l'envoi.** Dans l'arbre d'accessibilité de Chromium, les deux champs conservent leur rôle de zone de texte, leur libellé et leur valeur. Ils exposent l'état lecture seule, restent focalisables et la frappe ne change pas leur valeur. Ces vérifications portent sur l'arbre d'accessibilité, sans essai avec un lecteur d'écran. `frontend/src/pages/FollowUpsPage.tsx:933` et `:1048`.

## Nouveau constat

1. **Suggestion — Étendre le test d'envoi lent à la suppression et aux gardes de saisie.** Les deux tests de commentaires passent quand le DELETE reprend le focus après que l'utilisateur a poursuivi au clavier. Ils passent aussi lorsqu'on retire la garde pendant un PATCH ou un DELETE, les gardes de texte vide ou l'état lecture seule pendant l'attente. Chaque mutation a été appliquée séparément. Les sondes Chromium ont confirmé le comportement attendu sur le code courant. **Correctif proposé.** Retarder un DELETE dans le test, déplacer le focus et vérifier sa position après la réponse. Tenter un nouvel envoi pendant un PATCH et un DELETE, puis vérifier aussi le nombre de requêtes avec un texte vide ou composé d'espaces et l'attribut `readonly` des champs pendant l'attente. **Lacune systématique pour les mutations rejouées, sans défaut utilisateur reproduit ni impact direct sur T-41.** `frontend/src/followups/followups.test.tsx:483` et `:545`, `frontend/src/pages/FollowUpsPage.tsx:908`, `:939`, `:994`, `:1010` et `:1048`.

## Contrôles locaux

| Contrôle | Résultat |
| --- | --- |
| `npm run lint` | Réussi. |
| `npx vitest run --maxWorkers=2` | **428 tests réussis dans 27 fichiers**, 79,92 s. |
| `npm run build` | Réussi. Vite signale un fragment principal de 932,71 kB après minification. |
| Deux mutations de la cinquième contre-revue | **1 échec attendu et 20 tests ignorés pour chacune.** Le retrait du retour vers « Corriger » fait échouer l'assertion ligne 524. Le retrait du retour vers « Annuler » fait échouer celle de la ligne 539 de `followups.test.tsx`. |
| Quatre mutations complémentaires en mémoire | **2 réussites et 19 tests ignorés pour chacune.** Les quatre lacunes de couverture sont détaillées ci-dessus. |
| Chromium sur le frontend compilé, API fictive, 375 px | **12 scénarios réussis.** Pour chaque action, réponse retardée réussie ou refusée, avec focus maintenu sur l'action ou déplacement au clavier. Les sondes incluent les activations répétées, les cas de texte vide et les contrôles dans l'arbre d'accessibilité. |
| `git diff --check develop` | Réussi. Git signale la conversion future LF/CRLF de `docs/tasks/CURRENT_TASK.md`. |

La suite backend n'a pas été relancée pour cette passe frontend. Les 415 réussites sont documentées dans `REVIEW-T-44-contre-revue-2.md`. `npm run e2e` n'a pas été lancé.

## Verdict

**À fusionner.** Les deux constats suivis sont corrigés et les vérifications Chromium passent. La suggestion concerne la couverture automatisée des protections déjà vérifiées dans le navigateur.
