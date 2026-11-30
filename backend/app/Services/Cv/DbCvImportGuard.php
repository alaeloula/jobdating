<?php

namespace App\Services\Cv;

use App\Models\CvImport;
use App\Models\CvImportResult;
use App\Models\Learner;

/**
 * Garde d'un paquet réservé (plan T-22 v1.2, § 2.5, points 4 et 5 ; contre-revue, N1 et N2) : à
 * appeler DANS une transaction. Verrouille l'import, vérifie statut, paquet et réservation, refuse un
 * résultat déjà présent, puis écrit le résultat unique et la progression.
 */
final class DbCvImportGuard implements CvImportGuard
{
    public function __construct(private readonly int $importId, private readonly int $batch, private readonly string $reservation) {}

    public function importId(): int
    {
        return $this->importId;
    }

    public function claim(Learner $learner, string $outcome, ?string $reason = null): void
    {
        $this->lockOwned();
        if (CvImportResult::query()->where('cv_import_id', $this->importId)->where('learner_id', $learner->id)->exists()) {
            throw new CvImportStopped;
        }
        CvImportResult::query()->forceCreate([
            'cv_import_id' => $this->importId,
            'learner_id' => $learner->id,
            'outcome' => $outcome,
            'reason' => $reason,
            'created_at' => now(),
        ]);
        CvImport::query()->whereKey($this->importId)->update(['progress_at' => now()]);
    }

    /** Verrouille l'import et vérifie que CETTE tâche en détient toujours le paquet réservé. */
    public function lockOwned(): CvImport
    {
        $import = CvImport::query()->whereKey($this->importId)->lockForUpdate()->first();
        if ($import === null || $import->status !== CvImport::PROCESSING || $import->batch !== $this->batch
            || $import->batch_state !== CvImport::BATCH_RESERVED || $import->reservation !== $this->reservation) {
            throw new CvImportStopped;
        }

        return $import;
    }
}
