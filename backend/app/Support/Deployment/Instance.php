<?php

namespace App\Support\Deployment;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Identité de l'installation (T-01, plan v1.2) : « recette » (APP_ENV=staging, données fictives) ou
 * « prod ». Une seule ligne, écrite une fois, jamais modifiée.
 */
final class Instance
{
    public const RECETTE = 'recette';

    public const PROD = 'prod';

    public const NAMES = [self::RECETTE, self::PROD];

    public static function current(): ?string
    {
        if (! Schema::hasTable('app_instance')) {
            return null;
        }
        $name = DB::table('app_instance')->where('id', 1)->value('name');

        return is_string($name) ? $name : null;
    }

    /**
     * Écrit l'identité si elle est absente. Renvoie l'identité en place (celle écrite ou l'existante).
     */
    public static function initialize(string $name): string
    {
        DB::table('app_instance')->insertOrIgnore(['id' => 1, 'name' => $name, 'created_at' => now()]);

        return (string) self::current();
    }
}
