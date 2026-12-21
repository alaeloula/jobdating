<?php

namespace App\Services\Cv;

use RuntimeException;

/**
 * Échec d'un appel à la plateforme CME (T-22, plan v1.2, § 2.1). Créée UNIQUEMENT par JobDating, avec
 * un code interne : jamais d'exception externe chaînée, jamais de corps de réponse, d'en-tête, de
 * jeton, de CNIE ni d'e-mail dans le message (constat 4 de la revue).
 */
final class CmeUnavailable extends RuntimeException
{
    public const NOT_CONFIGURED = 'non_configuree';

    public const DISABLED = 'desactivee';

    public const ACCESS_DENIED = 'acces_refuse';

    public const UNAVAILABLE = 'indisponible';

    public const INVALID_RESPONSE = 'reponse_invalide';

    public const TOO_LARGE = 'trop_volumineuse';

    public const REASONS = [
        self::NOT_CONFIGURED => 'Import depuis la plateforme CME non configuré',
        self::DISABLED => 'Import depuis la plateforme CME non activé',
        self::ACCESS_DENIED => 'Accès à la plateforme CME refusé',
        self::UNAVAILABLE => 'Plateforme CME indisponible, réessayez plus tard',
        self::INVALID_RESPONSE => 'Réponse invalide de la plateforme CME',
        self::TOO_LARGE => 'Réponse trop volumineuse',
    ];

    public function __construct(public readonly string $reasonCode)
    {
        parent::__construct(self::REASONS[$reasonCode] ?? self::REASONS[self::UNAVAILABLE]);
    }
}
