# Prompt de contre-revue Codex — code de T-22 (JD-24) : import des CV depuis la plateforme CME

À copier tel quel dans Codex (nouvelle conversation), lancé à la racine du dépôt `C:\Users\Youcode\Desktop\JobDating Starter Pack`.

---

Tu es le **relecteur technique** du projet JobDating. Tu as rendu `docs/reviews/REVIEW-T-22-import-cv.md` (« À corriger avant fusion » : 1 majeur, 4 mineurs). Claude a traité ce rapport : tu fais une **contre-revue limitée**. **Tu ne modifies aucun fichier de code, tu ne commites rien, tu ne pousses rien.** Seul livrable : `docs/reviews/REVIEW-T-22-contre-revue.md`. Applique `AGENTS.md` et `CLAUDE.md`. Réponds en français, simplement.

**Règles de confidentialité (strictes) :**
- n'ouvre **jamais** `backend/.env` ;
- n'appelle **jamais** l'API réelle de la plateforme CME : simulations uniquement, avec URL et jeton fictifs ;
- n'ouvre aucun vrai CV (dont `backend/storage/app/private/cvs`), aucun fichier du dossier Téléchargements, ni le classeur `JobDating 2027 YouCode .xlsx`. Données fictives uniquement ;
- `backend/.env.example` a été remis à `CME_CV_IMPORT_ENABLED=false` et `CME_CV_API_TOKEN=` (vide). Tu peux vérifier **seulement ces deux lignes**, par exemple avec `git diff develop -- backend/.env.example`, sans recopier d'autre valeur.

**Base de test partagée :** avant de lancer un test backend, vérifie avec `docker ps` qu'aucune autre commande `php artisan test` ne tourne. N'en lance jamais deux à la fois. Lance les tests avec `-e CME_CV_IMPORT_ENABLED=false -e CME_CV_API_TOKEN= -e CME_CV_API_URL=https://cme.example.test/api/jobdating/cvs`, comme pendant ta revue.

## 1. Périmètre

- Branche `feature/T-22-import-cv`, base `develop` (`9991ca6`), non commitée. Exclusions : `.claude/`, `.vscode/settings.json`, `mysql.session.sql`, `backend/.env`.
- Référence : `docs/PROGRESS.md`, entrée T-22, paragraphe « Revue du code T-22 par Codex… » ; plan `docs/tasks/PLAN-T-22.md` v1.2 (décisions 1 à 15, à ne pas remettre en cause).
- Modifications faites pendant la recette, avant ta revue, à connaître : bandeau « Dernier import de groupe · date · auteur », bouton « Masquer » à l'état final (mémorisé dans le navigateur), message « Import lancé » effacé quand l'import n'est plus en cours ; message d'erreur si l'état de l'import ne se charge pas.

## 2. Ce qu'il faut vérifier

**A. Rejouer tes constats** avec les mêmes scénarios : corrigé / partiel / non corrigé.

| # | Correction annoncée | Fichiers et tests |
|---|---|---|
| 1 | Trop volumineux détecté pendant la réception → chaque apprenant du paquet en échec « Réponse trop volumineuse », puis avancement normal ; les autres indisponibilités arrêtent toujours l'import | `app/Services/Cv/CvImportRunner.php` (`processBatch`, autour de `fetchMany`) ; `test_reponse_trop_volumineuse_paquet_en_echec_puis_import_continue` (avec et sans `Content-Length`, 101 apprenants, 2 paquets) |
| 2 | Résultat unitaire `invalid` → « Fichier reçu invalide : le CV actuel est conservé. » en erreur | `src/cv/api.ts` (`ImportOneResult`), `src/cv/useCvOperations.ts` ; test « fichier reçu invalide… (constat 2) » |
| 3 | Réponse d'une création abandonnée → relecture du dernier import seulement ; jamais d'écriture vers un import plus ancien que celui connu | `src/pages/CvPage.tsx` (`confirmImport`) ; test « réponse tardive d'une création abandonnée… (constat 3) » |
| 4 | Interrupteur, jeton et HTTPS relus juste avant chaque envoi, y compris le second | `app/Services/Cv/HttpCmeCvClient.php` (`send`) ; `test_configuration_relue_avant_le_nouvel_essai` (interrupteur coupé, jeton retiré) |
| 5 | Coupure pendant la lecture du flux → même budget de deux tentatives, fichier partiel effacé ; trop volumineux et erreur d'écriture locale sans nouvel essai | `HttpCmeCvClient.php` (`copyBody` renvoie `false`, `send`) ; `test_coupure_pendant_la_reception_un_seul_nouvel_essai` (une coupure puis succès ; deux coupures → 503, aucun troisième envoi, CV conservé) |

**B. Effets de bord** : l'attente de 2 s se fait-elle bien avant le second envoi, et la garde après l'attente ? `fwrite` partiel traité comme erreur locale ; fermeture d'un flux rompu ; une réponse trop volumineuse au 2ᵉ essai ; le chemin unitaire (`importOne`) face à `TOO_LARGE` (503 attendu, sans historique) ; relecture du dernier import après une création abandonnée (pas de boucle, pas de perte de l'interrogation toutes les 3 s).

**C.** Signale aussi tout défaut évident dans les fichiers modifiés, même hors de cette liste. Indique pour chaque constat s'il est rare et sans impact sur les tâches suivantes (report possible dans `docs/ERREURS_A_CORRIGER.md`).

## 3. Contrôles

Tu peux relancer, **seul sur la base de test**, `tests/Feature/Cv` et `src/cv`. Cite les résultats de Claude (`docs/PROGRESS.md`) comme **communiqués, non rejoués**. Ne prétends jamais avoir exécuté un contrôle que tu n'as pas exécuté.

## 4. Format du rapport

Première ligne : `# Contre-revue du code T-22 — Import des CV depuis la plateforme CME`. Puis : en-tête (date, branche), tableau des constats rejoués, effets de bord, nouveaux constats éventuels (gravité, fichier et ligne, scénario, correctif minimal, rare ou non), validation et limites, **verdict** (« À fusionner », « À fusionner après corrections mineures », « À corriger avant fusion »).
