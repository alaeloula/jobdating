<?php

namespace App\Console\Commands;

use App\Support\Deployment\Instance;
use Illuminate\Console\Command;

/**
 * `php artisan instance:init recette|prod` (T-01) : marque la base de l'installation, une seule fois.
 * Lancé par deploy/install.sh juste après les migrations. Refuse de changer une identité existante.
 */
class InstanceInit extends Command
{
    protected $signature = 'instance:init {name : recette ou prod}';

    protected $description = 'Marque la base de cette installation (recette ou prod), une seule fois.';

    public function handle(): int
    {
        $name = (string) $this->argument('name');
        if (! in_array($name, Instance::NAMES, true)) {
            $this->error('Identité inconnue : utilisez « recette » ou « prod ».');

            return self::FAILURE;
        }
        $expected = $name === Instance::RECETTE ? 'staging' : 'production';
        if (! app()->environment($expected)) {
            $this->error("Refusé : l'installation « {$name} » exige APP_ENV={$expected}.");

            return self::FAILURE;
        }

        $current = Instance::initialize($name);
        if ($current !== $name) {
            $this->error("Refusé : cette base est déjà marquée « {$current} ».");

            return self::FAILURE;
        }
        $this->info("Installation marquée : {$name}.");

        return self::SUCCESS;
    }
}
