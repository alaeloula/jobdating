<?php

namespace App\Console\Commands;

use App\Support\E2e\IsolationCheck;
use App\Support\E2e\MysqlProbe;
use Illuminate\Console\Command;

/**
 * `php artisan e2e:check` (T-34, plan v1.2, § 2.3) : refuse (code 1) si l'environnement e2e n'est pas
 * isolé. Lancé par frontend/e2e/run.mjs AVANT toute remise à zéro et avant de démarrer l'API.
 */
class E2eCheck extends Command
{
    protected $signature = 'e2e:check';

    protected $description = 'Vérifie que le test de bout en bout est isolé (base, stockage, configuration).';

    public function handle(): int
    {
        $check = new IsolationCheck(
            config(),
            new MysqlProbe,
            (string) app()->environment(),
            base_path('.env'),
            storage_path(),
            app()->configurationIsCached(),
        );
        $problems = $check->problems();
        if ($problems !== []) {
            $this->error('Isolation du test de bout en bout NON vérifiée : arrêt.');
            foreach ($problems as $problem) {
                $this->line(' - '.$problem);
            }

            return self::FAILURE;
        }
        $this->info('Isolation vérifiée : base '.IsolationCheck::DATABASE.', stockage e2e.');

        return self::SUCCESS;
    }
}
