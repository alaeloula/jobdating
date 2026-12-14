<?php

namespace Tests\Support;

use Illuminate\Support\Facades\File;

/**
 * Tests de téléchargement réel : chaque test travaille dans une racine de stockage QUI LUI EST PROPRE (dossier unique
 * dans le répertoire temporaire du conteneur, hors du volume partagé avec le poste), et seule cette racine est
 * supprimée à sa fin (3e contre-revue du code T-61, constat 1). Ainsi :
 * - un test qui échoue avant de lire la réponse (dossier du fichier préparé non libéré) ne laisse rien aux suivants ;
 * - aucun dossier d'une autre opération (application locale, autre import ou export) n'est jamais touché.
 * Les assertions « aucun dossier restant » de chaque test restent en place : une vraie fuite est toujours détectée.
 */
trait RemovesLeftoverTempDirs
{
    private ?string $ownStorage = null;

    private ?string $previousStorage = null;

    private function rememberTempDirs(): void
    {
        $this->ownStorage = sys_get_temp_dir().DIRECTORY_SEPARATOR.'jobdating-test-storage-'.bin2hex(random_bytes(8));
        File::ensureDirectoryExists($this->ownStorage, 0700);
        $this->previousStorage = $this->app->storagePath();
        // `PrivateTemp::root()` (storage_path) pointe désormais dans cette racine propre au test.
        $this->app->useStoragePath($this->ownStorage);
    }

    private function removeLeftoverTempDirs(): void
    {
        if ($this->previousStorage !== null) {
            $this->app->useStoragePath($this->previousStorage);
        }
        if ($this->ownStorage !== null) {
            File::deleteDirectory($this->ownStorage);
            $this->ownStorage = null;
        }
    }
}
