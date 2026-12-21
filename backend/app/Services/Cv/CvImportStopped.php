<?php

namespace App\Services\Cv;

use RuntimeException;

/** L'import de groupe n'est plus actif pour cette tâche (terminé, interrompu, autre réservation, résultat déjà présent). */
final class CvImportStopped extends RuntimeException {}
