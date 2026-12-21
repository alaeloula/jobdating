<?php

namespace App\Console\Commands;

use App\Models\CvDocument;
use App\Services\Cv\CvStorage;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * `php artisan restore:verify` (T-01, revue du code, constats 2 et 6) : contrôle d'une base et de fichiers
 * RESTAURÉS, avant toute remise en service. Relit et déchiffre les derniers CV avec la clé configurée et
 * compare leur empreinte ; compte les fichiers manquants. Affiche des nombres seulement, aucune donnée.
 *
 * `--fermer-sessions` : supprime les sessions restaurées (chacun se reconnecte).
 */
class RestoreVerify extends Command
{
    private const SAMPLE = 5;

    protected $signature = 'restore:verify {--fermer-sessions : Supprime les sessions restaurées}';

    protected $description = 'Vérifie une restauration : base, fichiers et déchiffrement des CV.';

    public function handle(CvStorage $storage): int
    {
        try {
            $counts = [];
            foreach (['users', 'learners', 'companies', 'passages', 'evaluations', 'cv_documents'] as $table) {
                $counts[] = $table.'='.DB::table($table)->count();
            }
            $this->line('Lignes : '.implode(', ', $counts));
            $this->line('Tâches de fond en attente dans la sauvegarde : '.DB::table('jobs')->count());
        } catch (Throwable) {
            $this->error('Base restaurée illisible.');

            return self::FAILURE;
        }

        $missing = 0;
        foreach (CvDocument::query()->orderBy('id')->cursor() as $cv) {
            $missing += $storage->exists($cv->path) ? 0 : 1;
        }
        $unreadable = 0;
        $sample = CvDocument::query()->latest('id')->limit(self::SAMPLE)->get();
        foreach ($sample as $cv) {
            try {
                $unreadable += hash_equals($cv->sha256, hash('sha256', $storage->read($cv->path))) ? 0 : 1;
            } catch (Throwable) {
                $unreadable++;
            }
        }
        $this->line("CV : {$missing} fichier(s) manquant(s) ; {$sample->count()} relu(s), {$unreadable} illisible(s).");
        if ($missing > 0 || $unreadable > 0) {
            $this->error('Restauration incomplète, ou clé Laravel différente de celle de la sauvegarde.');

            return self::FAILURE;
        }

        if ($this->option('fermer-sessions')) {
            $this->line('Sessions supprimées : '.DB::table('sessions')->delete());
        }
        $this->info('Restauration vérifiée.');

        return self::SUCCESS;
    }
}
