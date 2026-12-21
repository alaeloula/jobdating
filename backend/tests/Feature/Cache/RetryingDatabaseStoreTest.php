<?php

namespace Tests\Feature\Cache;

use App\Enums\Role;
use App\Models\User;
use App\Support\Cache\RetryingDatabaseStore;
use Closure;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Cache\RateLimiter;
use Illuminate\Database\Connection;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use PDOException;
use Tests\TestCase;

/**
 * Reprise des écritures du cache après un interblocage MySQL (T-51). Le cache passe par une connexion à part,
 * hors de la transaction du test, comme en service. L'interblocage est provoqué juste avant la requête visée.
 */
class RetryingDatabaseStoreTest extends TestCase
{
    use RefreshDatabase;

    private Connection $connection;

    /** Interblocages restant à provoquer. */
    private int $failures = 0;

    private int $code = 1213;

    protected function setUp(): void
    {
        parent::setUp();
        config(['database.connections.cache-essai' => config('database.connections.'.config('database.default')),
            'cache.stores.database.connection' => 'cache-essai', 'cache.prefix' => 'essai-t51-']);
        Cache::purge('database');
        $this->connection = DB::connection('cache-essai');
        $this->connection->beforeExecuting(function (string $sql, array $bindings): void {
            if ($this->failures > 0 && preg_match('/\A(insert|update|delete)/', $sql) === 1) {
                $this->failures--;
                $cause = new PDOException('SQLSTATE[40001]: Serialization failure: '.$this->code);
                $cause->errorInfo = ['40001', $this->code, 'fictif'];
                throw new QueryException('cache-essai', $sql, $bindings, $cause);
            }
        });
    }

    protected function tearDown(): void
    {
        $this->failures = 0;
        $this->connection->table('cache')->where('key', 'like', 'essai-t51-%')->delete();
        $this->connection->disconnect();
        parent::tearDown();
    }

    public function test_le_cache_en_base_de_l_application_utilise_la_reprise(): void
    {
        self::assertInstanceOf(RetryingDatabaseStore::class, Cache::store('database')->getStore());
    }

    /**
     * Application démarrée comme en service (`CACHE_STORE=database`) : les limites comptent bien dans ce cache.
     * Les autres tests ne le prouvent pas : leur cache par défaut est en mémoire.
     */
    public function test_les_limites_l_utilisent_des_le_demarrage(): void
    {
        $before = $_ENV['CACHE_STORE'] ?? null;
        try {
            $_ENV['CACHE_STORE'] = $_SERVER['CACHE_STORE'] = 'database';
            putenv('CACHE_STORE=database');
            $app = $this->createApplication();
            self::assertSame('database', $app['config']['cache.default']);
            $cache = (fn () => $this->cache)->call($app->make(RateLimiter::class));
            self::assertInstanceOf(RetryingDatabaseStore::class, $cache->getStore());
        } finally {
            $_ENV['CACHE_STORE'] = $_SERVER['CACHE_STORE'] = (string) $before;
            putenv('CACHE_STORE='.$before);
            $this->refreshApplication();
        }
    }

    public function test_chaque_ecriture_est_rejouee_une_seule_fois_comptee(): void
    {
        $limiter = new RateLimiter(Cache::store('database'));
        foreach ([1, 2, 3] as $expected) {
            $this->failures = 3;
            self::assertSame($expected, $limiter->hit('compteur', 60));
            self::assertSame(0, $this->failures);
        }
        self::assertSame(3, (int) $limiter->attempts('compteur'));

        $this->failures = 2;
        Cache::store('database')->put('cle', 'valeur', 60);
        self::assertSame('valeur', Cache::store('database')->get('cle'));
        $this->failures = 2;
        Cache::store('database')->forget('cle');
        self::assertNull(Cache::store('database')->get('cle'));
        // Valeur expirée : nettoyée pendant une lecture.
        Cache::store('database')->put('cle', 'valeur', 60);
        $this->travel(2)->minutes();
        $this->failures = 2;
        self::assertNull(Cache::store('database')->get('cle'));
        self::assertSame(0, $this->failures);
    }

    public function test_abandon_apres_cinq_essais(): void
    {
        $this->failures = 100;
        $this->assertFailure(fn () => Cache::store('database')->put('cle', 'valeur', 60));
        self::assertSame(100 - RetryingDatabaseStore::ATTEMPTS, $this->failures);
    }

    public function test_autre_erreur_ou_transaction_ouverte_jamais_rejouee(): void
    {
        $this->code = 1205; // attente de verrou trop longue : la rejouer bloquerait la page plusieurs minutes
        $this->failures = 5;
        $this->assertFailure(fn () => Cache::store('database')->put('cle', 'valeur', 60));
        self::assertSame(4, $this->failures);

        $this->code = 1213;
        $this->connection->beginTransaction();
        $this->assertFailure(fn () => Cache::store('database')->put('cle', 'valeur', 60));
        $this->connection->rollBack();
        self::assertSame(3, $this->failures);
    }

    public function test_connexion_reussie_malgre_un_interblocage_et_limite_inchangee(): void
    {
        $this->seed(RolesAndPermissionsSeeder::class);
        // Limites réelles de l'application, comptées dans le cache en base (le cache des tests est en mémoire).
        (function ($cache): void {
            $this->cache = $cache;
        })->call(app(RateLimiter::class), Cache::store('database'));
        $this->withHeader('Origin', 'http://localhost');
        $user = User::factory()->withRole(Role::Cme)->create();
        $body = ['identifier' => $user->email, 'password' => 'mot de passe faux'];

        $this->failures = 3;
        $this->postJson('/api/v1/login', $body)->assertUnprocessable();
        self::assertSame(0, $this->failures);
        for ($i = 2; $i <= 5; $i++) {
            $this->postJson('/api/v1/login', $body)->assertUnprocessable();
        }
        $this->postJson('/api/v1/login', $body)->assertTooManyRequests();
    }

    private function assertFailure(Closure $operation): void
    {
        try {
            $operation();
            self::fail('Une erreur était attendue.');
        } catch (QueryException $e) {
            self::assertSame($this->code, $e->errorInfo[1]);
        }
    }
}
