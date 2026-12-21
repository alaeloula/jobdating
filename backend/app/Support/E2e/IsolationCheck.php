<?php

namespace App\Support\E2e;

use Illuminate\Contracts\Config\Repository;

/**
 * Garde d'isolation du test de bout en bout (T-34, plan v1.2, § 2.3). Refuse tant que la configuration
 * EFFECTIVE ne vise pas exclusivement la base jobdating_e2e et le stockage e2e. Ordre : paramètres et
 * chemins d'abord, SANS connexion ; connexion seulement à une cible déjà reconnue comme e2e.
 */
final class IsolationCheck
{
    public const ENVIRONMENT = 'e2e';

    public const DATABASE = 'jobdating_e2e';

    /** Marqueur écrit par le lanceur à la racine du volume de stockage e2e (absent du stockage du poste). */
    public const VOLUME_MARKER = '.e2e-volume';

    /** Bases techniques toujours visibles. */
    private const SYSTEM_DATABASES = ['information_schema', 'performance_schema'];

    public function __construct(
        private readonly Repository $config,
        private readonly DatabaseProbe $probe,
        private readonly string $environment,
        private readonly string $envFile,
        private readonly string $storagePath,
        private readonly bool $configCached,
    ) {}

    /**
     * Problèmes trouvés ; vide = isolation vérifiée.
     *
     * @return list<string>
     */
    public function problems(): array
    {
        $problems = $this->parameterProblems();
        if ($problems !== []) {
            // Aucune connexion ouverte tant que la cible n'est pas reconnue comme e2e.
            return $problems;
        }

        $connection = (string) $this->config->get('database.default');
        $current = $this->probe->currentDatabase($connection);
        if ($current !== self::DATABASE) {
            return ['Base réellement utilisée : '.($current ?? 'aucune').' (attendu : '.self::DATABASE.').'];
        }
        $others = array_values(array_diff($this->probe->visibleDatabases($connection), [self::DATABASE, ...self::SYSTEM_DATABASES]));
        if ($others !== []) {
            return ['Le compte MySQL voit d’autres bases que '.self::DATABASE.' : ses droits sont trop larges.'];
        }

        return [];
    }

    /** @return list<string> */
    private function parameterProblems(): array
    {
        $problems = [];
        if ($this->environment !== self::ENVIRONMENT) {
            $problems[] = "Environnement « {$this->environment} » (attendu : e2e).";
        }
        if ($this->configCached) {
            $problems[] = 'Une configuration en cache est présente.';
        }
        if (! is_file($this->envFile) || filesize($this->envFile) !== 0) {
            $problems[] = 'Le fichier .env n’est pas le fichier vide du conteneur e2e.';
        }

        // Toutes les connexions que l'application peut utiliser doivent résoudre la base e2e.
        $default = $this->config->get('database.default');
        if ($default !== 'mysql') {
            $problems[] = 'Connexion par défaut « '.var_export($default, true).' » (attendu : mysql).';
        }
        foreach (['session.connection', 'queue.connections.database.connection', 'cache.stores.database.connection'] as $key) {
            $name = $this->config->get($key);
            if ($name !== null && $name !== 'mysql') {
                $problems[] = "Connexion « {$name} » utilisée par {$key} (attendu : mysql).";
            }
        }
        $mysql = (array) $this->config->get('database.connections.mysql', []);
        if (($mysql['driver'] ?? null) !== 'mysql') {
            $problems[] = 'Pilote de la connexion mysql inattendu.';
        }
        // TOUTE connexion configurée (revue du code T-34, constat 2) : base e2e, aucune adresse DB_URL.
        // Paramètres seulement : aucune de ces connexions n'est ouverte.
        foreach ((array) $this->config->get('database.connections', []) as $name => $connection) {
            $connection = (array) $connection;
            if (($connection['url'] ?? null) !== null && $connection['url'] !== '') {
                $problems[] = "Une adresse DB_URL est définie pour la connexion « {$name} » : elle pourrait viser une autre base.";
            }
            if (($connection['database'] ?? null) !== self::DATABASE) {
                $problems[] = "Connexion « {$name} » configurée vers la base « ".($connection['database'] ?? '').' » (attendu : '.self::DATABASE.').';
            }
        }

        // Stockage : volume e2e (marqueur), et racine de chaque disque local sous ce volume.
        $storage = rtrim($this->storagePath, '/\\');
        if (! is_file($storage.DIRECTORY_SEPARATOR.self::VOLUME_MARKER)) {
            $problems[] = 'Le stockage n’est pas le volume e2e (marqueur absent).';
        }
        // Avant le seeding, le stockage privé (CV) du volume e2e est vide (revue du code T-34, constat 3).
        $private = $storage.DIRECTORY_SEPARATOR.'app'.DIRECTORY_SEPARATOR.'private';
        if (is_dir($private) && self::hasFiles($private)) {
            $problems[] = 'Le stockage privé e2e contient déjà des fichiers (anciens CV fictifs) : volume non vidé.';
        }
        foreach ((array) $this->config->get('filesystems.disks', []) as $name => $disk) {
            if (! is_array($disk) || ($disk['driver'] ?? null) !== 'local') {
                continue;
            }
            $root = (string) ($disk['root'] ?? '');
            if (! str_starts_with(str_replace('\\', '/', $root), str_replace('\\', '/', $storage).'/')) {
                $problems[] = "Disque « {$name} » hors du stockage e2e.";
            }
        }

        return $problems;
    }

    private static function hasFiles(string $directory): bool
    {
        $files = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($directory, \FilesystemIterator::SKIP_DOTS));
        foreach ($files as $file) {
            if ($file instanceof \SplFileInfo && $file->isFile()) {
                return true;
            }
        }

        return false;
    }
}
