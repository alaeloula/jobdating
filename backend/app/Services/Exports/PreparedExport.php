<?php

namespace App\Services\Exports;

use App\Support\PrivateTempDir;
use Carbon\CarbonImmutable;

/** Fichier d'export entièrement écrit et fermé, dans son dossier privé (plan T-61 v1.4, décision 11). */
final class PreparedExport
{
    /**
     * @param  list<array{label: string, values: list<string>}>  $filters
     */
    public function __construct(
        public readonly PrivateTempDir $dir,
        public readonly string $path,
        public readonly int $size,
        public readonly int $rowCount,
        public readonly array $filters,
        public readonly string $extension,
        public readonly string $contentType,
        public readonly CarbonImmutable $generatedAt,
    ) {}
}
