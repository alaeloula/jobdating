<?php

namespace App\Services\Exports;

use App\Models\Event;
use DateTimeInterface;
use Illuminate\Support\Carbon;

/**
 * Valeur d'une cellule exportée (plan T-61 v1.4, décision 6 ; RG-EXP-05). Règle UNIQUE pour tous les
 * fichiers (exports et fichier des mots de passe) :
 * - tout TEXTE commençant par `=`, `+`, `-`, `@`, une tabulation ou un retour chariot est préfixé d'une
 *   apostrophe (OpenSpout ferait sinon d'un texte commençant par `=` une formule) ;
 * - les nombres restent des nombres ; `null` → cellule vide ; booléens → « Oui » / « Non » ;
 * - dates → `JJ/MM/AAAA HH:MM`, heure du Maroc.
 */
final class ExportCell
{
    public static function value(mixed $value): string|int|float|null
    {
        return match (true) {
            $value === null => null,
            is_bool($value) => $value ? 'Oui' : 'Non',
            is_int($value), is_float($value) => $value,
            $value instanceof DateTimeInterface => self::dateTime($value),
            default => self::neutralize((string) $value),
        };
    }

    public static function neutralize(string $value): string
    {
        return preg_match('/^[=+\-@\t\r]/', $value) === 1 ? "'".$value : $value;
    }

    /** Début d'un passage : sans l'heure si elle est inconnue (T-43), jamais « 00:00 ». */
    public static function startedAt(DateTimeInterface $at, bool $known): string
    {
        return $known ? self::dateTime($at) : Carbon::instance($at)->setTimezone(Event::TIMEZONE)->format('d/m/Y').' · heure non renseignée';
    }

    public static function dateTime(DateTimeInterface $at): string
    {
        return Carbon::instance($at)->setTimezone(Event::TIMEZONE)->format('d/m/Y H:i');
    }
}
