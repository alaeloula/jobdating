<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

/**
 * `php artisan health:check` (T-01, plan v1.2, § 2.3) : contrôle de santé de la pile, utilisé par
 * Docker et par les scripts de déploiement. Échoue (code 1) si la base refuse la connexion, si une
 * migration est en attente, si les déclencheurs d'audit manquent, ou si le disque privé n'accepte
 * pas l'écriture puis la lecture d'un fichier témoin. N'affiche aucune donnée.
 */
class HealthCheck extends Command
{
    /** Déclencheurs du journal d'audit (migration 2026_11_16_120000). */
    public const AUDIT_TRIGGERS = ['audit_logs_no_update', 'audit_logs_purge_only'];

    /**
     * Liste effectivement contrôlée ; modifiable par les tests seulement (vérifier un déclencheur absent
     * sans supprimer un vrai déclencheur, opération qui sortirait de la transaction du test).
     *
     * @var list<string>
     */
    public static array $auditTriggers = self::AUDIT_TRIGGERS;

    /** Tests seulement : simule un compte sans le droit de voir les déclencheurs. */
    public static ?bool $triggersVisible = null;

    protected $signature = 'health:check {--audit-obligatoire : Échoue si les déclencheurs d’audit ne sont pas vérifiables avec ce compte}';

    protected $description = 'Vérifie la base, le schéma, le journal d’audit et le stockage privé.';

    public function handle(Migrator $migrator): int
    {
        $problems = [];

        try {
            DB::select('SELECT 1');
        } catch (Throwable) {
            $this->error('Base de données : connexion refusée.');

            return self::FAILURE;
        }

        try {
            $files = array_keys($migrator->getMigrationFiles([database_path('migrations')]));
            $ran = $migrator->getRepository()->repositoryExists() ? $migrator->getRepository()->getRan() : [];
            $pending = array_diff($files, $ran);
            if ($pending !== []) {
                $problems[] = count($pending).' migration(s) en attente.';
            }
        } catch (Throwable) {
            $problems[] = 'État des migrations illisible.';
        }

        if (DB::getDriverName() === 'mysql' && ! self::canSeeTriggers()) {
            // Compte courant sans le droit TRIGGER (revue du code, constat 11) : MySQL lui cache les
            // déclencheurs. Les scripts relancent ce contrôle avec le compte propriétaire.
            if ($this->option('audit-obligatoire')) {
                $problems[] = 'Déclencheurs d’audit : non vérifiables avec ce compte (compte propriétaire exigé).';
            } else {
                $this->warn('Déclencheurs d’audit : non vérifiables avec ce compte.');
            }
        } elseif (DB::getDriverName() === 'mysql') {
            $found = DB::table('information_schema.TRIGGERS')
                ->where('TRIGGER_SCHEMA', DB::getDatabaseName())
                ->whereIn('TRIGGER_NAME', self::$auditTriggers)
                ->pluck('TRIGGER_NAME')->all();
            $missing = array_diff(self::$auditTriggers, $found);
            if ($missing !== []) {
                $problems[] = 'Déclencheurs d’audit absents : '.implode(', ', $missing).'.';
            }
        }

        $probe = '.health/'.Str::random(16);
        try {
            $disk = Storage::disk('local');
            if (! $disk->put($probe, 'ok') || $disk->get($probe) !== 'ok') {
                $problems[] = 'Stockage privé : écriture ou lecture impossible.';
            }
            $disk->delete($probe);
        } catch (Throwable) {
            $problems[] = 'Stockage privé : écriture ou lecture impossible.';
        }

        if ($problems !== []) {
            foreach ($problems as $problem) {
                $this->error($problem);
            }

            return self::FAILURE;
        }
        $this->info('Santé : OK.');

        return self::SUCCESS;
    }

    /** Le compte courant voit-il les déclencheurs de la base (droit TRIGGER, direct ou par ALL) ? */
    private static function canSeeTriggers(): bool
    {
        if (self::$triggersVisible !== null) {
            return self::$triggersVisible;
        }
        foreach (DB::select('SHOW GRANTS FOR CURRENT_USER') as $row) {
            $grant = strtoupper((string) current((array) $row));
            if (str_contains($grant, 'ALL PRIVILEGES') || preg_match('/\bTRIGGER\b/', $grant) === 1) {
                return true;
            }
        }

        return false;
    }
}
