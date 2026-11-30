<?php

namespace App\Jobs;

use App\Services\Cv\CvImportRunner;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;

/**
 * Un paquet (100 apprenants au plus) d'un import de CV depuis la plateforme CME (plan T-22 v1.2,
 * § 2.5). Une seule tentative, délai inférieur au `retry_after` (900 s) de `database-imports` ; pas de
 * reprise : un arrêt est rattrapé par `imports:cleanup` (échec avec rapport partiel).
 */
class ProcessCvImportBatch implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public int $tries = 1;

    public int $timeout = 300;

    public bool $failOnTimeout = true;

    public function __construct(public readonly int $importId, public readonly int $batch) {}

    public function handle(CvImportRunner $runner): void
    {
        $runner->runBatch($this->importId, $this->batch);
    }
}
