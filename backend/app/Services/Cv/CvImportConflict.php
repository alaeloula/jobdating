<?php

namespace App\Services\Cv;

use RuntimeException;

/** Un import de groupe est déjà en attente ou en cours (plan T-22, décision 8). */
final class CvImportConflict extends RuntimeException
{
    public function __construct()
    {
        parent::__construct('Un import est déjà en cours.');
    }
}
