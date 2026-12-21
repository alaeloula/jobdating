<?php

namespace Tests\Feature\Exports;

use App\Support\PrivateTemp;
use Illuminate\Support\Facades\File;
use Tests\Support\RemovesLeftoverTempDirs;
use Tests\TestCase;

/**
 * Non-régression du nettoyage des tests de téléchargement réel (4e contre-revue du code T-61, suggestion 2) :
 * la racine propre au test est utilisée puis supprimée, le chemin de stockage est rétabli, et un dossier d'une
 * AUTRE opération dans la racine partagée n'est jamais touché. Aucune base utilisée ; fichiers fictifs.
 */
class RemovesLeftoverTempDirsTest extends TestCase
{
    use RemovesLeftoverTempDirs;

    public function test_racine_propre_supprimee_chemin_retabli_dossier_tiers_intact(): void
    {
        $sharedStorage = $this->app->storagePath();
        $sharedRoot = PrivateTemp::root();
        // Dossier témoin d'une autre opération (fictif, nom unique), dans la racine PARTAGÉE.
        $witness = $sharedRoot.DIRECTORY_SEPARATOR.'temoin-test-'.bin2hex(random_bytes(6));
        File::ensureDirectoryExists($witness);
        file_put_contents($witness.DIRECTORY_SEPARATOR.'temoin.txt', 'fichier témoin fictif');

        try {
            $this->rememberTempDirs();
            // Pendant le test : racine propre, distincte de la racine partagée.
            $ownRoot = PrivateTemp::root();
            self::assertNotSame($sharedRoot, $ownRoot);
            self::assertStringNotContainsString($sharedStorage, $ownRoot);

            // Un test interrompu avant la lecture de la réponse laisse le dossier du fichier préparé.
            $leftover = PrivateTemp::allocate();
            file_put_contents($leftover->file('export.csv'), 'contenu fictif');
            self::assertDirectoryExists($leftover->path);

            $this->removeLeftoverTempDirs();

            self::assertSame($sharedStorage, $this->app->storagePath());
            self::assertSame($sharedRoot, PrivateTemp::root());
            self::assertDirectoryDoesNotExist($leftover->path);
            self::assertDirectoryDoesNotExist(dirname($ownRoot, 3));
            self::assertFileExists($witness.DIRECTORY_SEPARATOR.'temoin.txt');
        } finally {
            File::deleteDirectory($witness);
        }
    }

    public function test_appel_sans_racine_propre_sans_effet(): void
    {
        $storage = $this->app->storagePath();
        $this->removeLeftoverTempDirs();
        self::assertSame($storage, $this->app->storagePath());
    }
}
