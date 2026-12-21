<?php

namespace App\Services\Exports;

use RuntimeException;

/**
 * L'écran a été lu pour un autre événement courant que celui trouvé dans l'instantané de l'export (2e contre-revue
 * du code T-61, constat 2) : aucun fichier, aucune ligne de journal ; l'utilisateur actualise puis réessaie.
 * Seulement quand l'événement est IMPLICITE (courant) : un événement choisi ne change pas de sens.
 */
final class ExportOutdated extends RuntimeException
{
    public const CODE = 'current_event_changed';

    public const MESSAGE = 'L’événement courant a changé depuis l’affichage : actualisez la page avant d’exporter.';

    /** Règle de validation du paramètre `current_event_id` : identifiant affiché, ou `none` (aucun événement). */
    public const RULE = ['nullable', 'string', 'regex:/^(none|[1-9][0-9]{0,17})$/'];

    public function __construct()
    {
        parent::__construct(self::MESSAGE);
    }

    /**
     * @param  string|null  $expected  événement courant affiché à l'écran (`none` si aucun), ou `null` (pas de contrôle)
     * @param  int|null  $actual  événement courant lu dans l'instantané
     */
    public static function check(?string $expected, ?int $actual): void
    {
        if ($expected === null) {
            return;
        }
        if (($expected === 'none' ? null : (int) $expected) !== $actual) {
            throw new self;
        }
    }
}
