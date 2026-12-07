-- Exécuté une seule fois, à la création du volume MySQL (développement local uniquement).
-- Test de bout en bout (T-34, plan v1.2, § 2.2) : base et compte DÉDIÉS, sans aucun droit sur
-- jobdating (données réelles) ni jobdating_test (PHPUnit). Volume déjà créé : le lanceur
-- (frontend/e2e/run.mjs) applique ces mêmes instructions en administrateur à chaque exécution.
CREATE DATABASE IF NOT EXISTS jobdating_e2e CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'jobdating_e2e'@'%' IDENTIFIED BY 'e2e-mot-de-passe-fictif';
GRANT ALL PRIVILEGES ON jobdating_e2e.* TO 'jobdating_e2e'@'%';
FLUSH PRIVILEGES;
