<?php

namespace Tests\Unit;

use App\Support\E2e\DatabaseProbe;
use App\Support\E2e\IsolationCheck;
use Illuminate\Config\Repository;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Garde d'isolation du test de bout en bout (T-34, plan v1.2, § 2.3). Tests NÉGATIFS sans aucune base :
 * fausse sonde, fichiers et dossiers temporaires. Chaque mauvaise configuration doit être refusée, et
 * aucune connexion ne doit être ouverte tant que les paramètres ne visent pas la base e2e.
 */
class E2eIsolationCheckTest extends TestCase
{
    private string $dir;

    private string $storage;

    private string $envFile;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dir = sys_get_temp_dir().'/e2e-check-'.bin2hex(random_bytes(4));
        $this->storage = $this->dir.'/storage';
        mkdir($this->storage.'/app/private', 0777, true);
        touch($this->storage.'/'.IsolationCheck::VOLUME_MARKER);
        $this->envFile = $this->dir.'/.env';
        touch($this->envFile);
    }

    protected function tearDown(): void
    {
        $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($this->dir, \FilesystemIterator::SKIP_DOTS), \RecursiveIteratorIterator::CHILD_FIRST);
        foreach ($it as $file) {
            $file->isDir() ? rmdir($file->getPathname()) : unlink($file->getPathname());
        }
        rmdir($this->dir);
        parent::tearDown();
    }

    /** @return array<string, mixed> */
    private function config(): array
    {
        return [
            'database' => ['default' => 'mysql', 'connections' => [
                'mysql' => ['driver' => 'mysql', 'url' => null, 'database' => 'jobdating_e2e'],
                // Connexions inutilisées : leurs paramètres résolvent aussi la base e2e (DB_DATABASE du conteneur).
                'mariadb' => ['driver' => 'mariadb', 'url' => null, 'database' => 'jobdating_e2e'],
                'sqlite' => ['driver' => 'sqlite', 'url' => null, 'database' => 'jobdating_e2e'],
            ]],
            'session' => ['connection' => 'mysql'],
            'queue' => ['connections' => ['database' => ['connection' => null]]],
            'cache' => ['stores' => ['database' => ['connection' => null]]],
            'filesystems' => ['disks' => [
                'local' => ['driver' => 'local', 'root' => $this->storage.'/app/private'],
                'public' => ['driver' => 'local', 'root' => $this->storage.'/app/public'],
                's3' => ['driver' => 's3'],
            ]],
        ];
    }

    /**
     * @param  array<string, mixed>  $overrides  clés pointées
     * @param  list<string>  $visible
     */
    private function check(array $overrides = [], string $environment = 'e2e', bool $cached = false, ?string $current = 'jobdating_e2e', array $visible = ['jobdating_e2e', 'information_schema', 'performance_schema'], ?FakeProbe &$probe = null): IsolationCheck
    {
        $config = new Repository($this->config());
        foreach ($overrides as $key => $value) {
            $config->set($key, $value);
        }
        $probe = new FakeProbe($current, $visible);

        return new IsolationCheck($config, $probe, $environment, $this->envFile, $this->storage, $cached);
    }

    public function test_configuration_isolee_acceptee(): void
    {
        $this->assertSame([], $this->check(probe: $probe)->problems());
        $this->assertSame(['current:mysql', 'visible:mysql'], $probe->calls);
    }

    /** @return array<string, array{0: array<string, mixed>, 1?: string, 2?: bool}> */
    public static function parametresRefuses(): array
    {
        return [
            'environnement local' => [[], 'local'],
            'cache de configuration' => [[], 'e2e', true],
            'base réelle' => [['database.connections.mysql.database' => 'jobdating']],
            'base PHPUnit' => [['database.connections.mysql.database' => 'jobdating_test']],
            'DB_URL définie' => [['database.connections.mysql.url' => 'mysql://u:p@h/jobdating']],
            'autre connexion par défaut' => [['database.default' => 'sqlite']],
            'session sur une autre connexion' => [['session.connection' => 'autre']],
            'file d’attente sur une autre connexion' => [['queue.connections.database.connection' => 'autre']],
            'cache sur une autre connexion' => [['cache.stores.database.connection' => 'autre']],
            'pilote inattendu' => [['database.connections.mysql.driver' => 'pgsql']],
            'connexion secondaire vers la base PHPUnit' => [['database.connections.secondaire' => ['driver' => 'mysql', 'url' => null, 'database' => 'jobdating_test']]],
            'connexion secondaire avec DB_URL' => [['database.connections.mariadb.url' => 'mysql://u:p@h/jobdating']],
            'disque hors du stockage e2e' => [['filesystems.disks.cvs' => ['driver' => 'local', 'root' => '/app-reel/storage/app/private']]],
        ];
    }

    /** @param  array<string, mixed>  $overrides */
    #[DataProvider('parametresRefuses')]
    public function test_parametre_refuse_sans_aucune_connexion(array $overrides, string $environment = 'e2e', bool $cached = false): void
    {
        $this->assertNotSame([], $this->check($overrides, $environment, $cached, probe: $probe)->problems());
        $this->assertSame([], $probe->calls, 'Aucune connexion tant que les paramètres ne visent pas la base e2e.');
    }

    public function test_fichier_env_non_vide_ou_absent_refuse(): void
    {
        file_put_contents($this->envFile, "DB_DATABASE=jobdating\n");
        $this->assertNotSame([], $this->check(probe: $probe)->problems());
        $this->assertSame([], $probe->calls);
        unlink($this->envFile);
        $this->assertNotSame([], $this->check()->problems());
    }

    public function test_stockage_sans_marqueur_du_volume_refuse(): void
    {
        unlink($this->storage.'/'.IsolationCheck::VOLUME_MARKER);
        $this->assertNotSame([], $this->check(probe: $probe)->problems());
        $this->assertSame([], $probe->calls);
    }

    public function test_stockage_prive_non_vide_refuse_avant_le_seeding(): void
    {
        mkdir($this->storage.'/app/private/cvs', 0777, true);
        file_put_contents($this->storage.'/app/private/cvs/fictif.bin', 'fictif');
        $this->assertNotSame([], $this->check(probe: $probe)->problems());
        $this->assertSame([], $probe->calls);
    }

    public function test_base_reellement_utilisee_differente_refusee(): void
    {
        $this->assertNotSame([], $this->check(current: 'jobdating', probe: $probe)->problems());
        $this->assertSame(['current:mysql'], $probe->calls, 'Aucune autre question après une base inattendue.');
    }

    public function test_compte_aux_droits_trop_larges_refuse(): void
    {
        $this->assertNotSame([], $this->check(visible: ['jobdating_e2e', 'jobdating', 'information_schema'])->problems());
        $this->assertNotSame([], $this->check(visible: ['jobdating_e2e', 'jobdating_test'])->problems());
    }
}

/** Fausse sonde : enregistre les questions posées ; ne se connecte à rien. */
final class FakeProbe implements DatabaseProbe
{
    /** @var list<string> */
    public array $calls = [];

    /** @param list<string> $visible */
    public function __construct(private readonly ?string $current, private readonly array $visible) {}

    public function currentDatabase(string $connection): ?string
    {
        $this->calls[] = "current:{$connection}";

        return $this->current;
    }

    public function visibleDatabases(string $connection): array
    {
        $this->calls[] = "visible:{$connection}";

        return $this->visible;
    }
}
