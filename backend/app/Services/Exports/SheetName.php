<?php

namespace App\Services\Exports;

/**
 * Noms d'onglets Excel sûrs (plan T-61 v1.4, décision 14). Un nom tiré d'un libellé libre (campus) est :
 * nettoyé des caractères refusés (`\ / ? * : [ ]` → `-`), débarrassé des apostrophes et espaces en
 * extrémité, réduit à 31 caractères EN RÉSERVANT la place d'un suffixe d'unicité, puis VALIDÉ une fois
 * final (après troncature et suffixe) ; unicité sans distinction de casse, onglets fixes compris.
 */
final class SheetName
{
    public const MAX = 31;

    /** @var array<string, true> noms déjà pris, en minuscules */
    private array $used = [];

    public function make(string $label, string $fallback = 'Onglet'): string
    {
        $base = self::clean($label);
        if ($base === '') {
            $base = $fallback;
        }

        for ($n = 1; ; $n++) {
            $suffix = $n === 1 ? '' : " ({$n})";
            $name = self::trimEnds(mb_substr($base, 0, self::MAX - mb_strlen($suffix))).$suffix;
            if ($name === $suffix) {
                $name = $fallback.$suffix;
            }
            $key = mb_strtolower($name);
            if (self::valid($name) && ! isset($this->used[$key])) {
                $this->used[$key] = true;

                return $name;
            }
        }
    }

    public static function valid(string $name): bool
    {
        $length = mb_strlen($name);

        return $length >= 1 && $length <= self::MAX
            && preg_match('/[\\\\\/?*:\[\]]/u', $name) !== 1
            && ! str_starts_with($name, "'") && ! str_ends_with($name, "'")
            && trim($name) === $name;
    }

    private static function clean(string $label): string
    {
        $name = (string) preg_replace('/[\\\\\/?*:\[\]]/u', '-', $label);
        $name = (string) preg_replace('/[\x00-\x1F\x7F]/u', '', $name);
        $name = (string) preg_replace('/\s+/u', ' ', $name);

        return self::trimEnds($name);
    }

    private static function trimEnds(string $name): string
    {
        return trim($name, " '");
    }
}
