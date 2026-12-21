<?php

namespace App\Console\Commands;

use App\Models\Event;
use Illuminate\Console\Command;
use Throwable;

/**
 * `php artisan deploy:allowed` (T-01, plan v1.2, § 2.7 ; EXI-DISP-01) : code 0 si une maintenance est
 * permise aujourd'hui, 1 sinon. Refus si un événement, QUEL QU'IL SOIT (courant ou non, archivé compris),
 * a lieu aujourd'hui (heure du Maroc), et refus si la base ne peut pas être interrogée.
 */
class DeployAllowed extends Command
{
    protected $signature = 'deploy:allowed';

    protected $description = 'Refuse toute maintenance le jour d’un événement (ou si la vérification est impossible).';

    public function handle(): int
    {
        $today = now(Event::TIMEZONE)->toDateString();
        try {
            $event = Event::query()->whereDate('date', $today)->first(['id', 'name', 'school_year']);
        } catch (Throwable) {
            $this->error('Vérification impossible (base de données) : maintenance refusée.');

            return self::FAILURE;
        }
        if ($event !== null) {
            $this->error("Refusé : l'événement « {$event->fullName()} » a lieu aujourd'hui ({$today}). Aucune maintenance le jour d'un événement.");

            return self::FAILURE;
        }
        $this->info("Maintenance permise aujourd'hui ({$today}).");

        return self::SUCCESS;
    }
}
