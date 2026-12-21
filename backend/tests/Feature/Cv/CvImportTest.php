<?php

namespace Tests\Feature\Cv;

use App\Enums\AuditAction;
use App\Enums\Role;
use App\Jobs\ProcessCvImportBatch;
use App\Models\AuditLog;
use App\Models\CvDocument;
use App\Models\CvHistoryEntry;
use App\Models\CvImport;
use App\Models\CvImportResult;
use App\Models\Learner;
use App\Models\Referentials\Campus;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\Promotion;
use App\Models\Referentials\SchoolClass;
use App\Models\User;
use App\Services\Cv\CvImportRunner;
use App\Services\Cv\CvImportStopped;
use App\Services\Cv\CvService;
use App\Services\Cv\CvStorage;
use App\Services\Cv\DbCvImportGuard;
use App\Services\Cv\HttpCmeCvClient;
use Database\Seeders\RolesAndPermissionsSeeder;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Promise\PromiseInterface;
use GuzzleHttp\Psr7\FnStream;
use GuzzleHttp\Psr7\Response as GuzzleResponse;
use GuzzleHttp\Psr7\Utils;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Sleep;
use Illuminate\Support\Str;
use Psr\Http\Message\StreamInterface;
use RuntimeException;
use Tests\Support\FakeCmeZip;
use Tests\Support\FakePdf;
use Tests\TestCase;

/**
 * Import du CV depuis la plateforme CME (CV-02, CDC 7.3, 7.4, 11.6 ; plan T-22 v1.2). API SIMULÉE
 * (`Http::fake`, aucune requête réelle), PDF et zip fictifs, jeton fictif.
 */
class CvImportTest extends TestCase
{
    use RefreshDatabase;

    private const URL = 'https://cme.example.test/api/jobdating/cvs';

    private const TOKEN = 'jeton-fictif-SENTINELLE-123';

    private User $admin;

    private User $cme;

    private int $sequence = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolesAndPermissionsSeeder::class);
        Storage::fake(CvStorage::DISK);
        Http::preventStrayRequests();
        Sleep::fake();
        Queue::fake();
        config([
            'services.cme_cv.enabled' => true,
            'services.cme_cv.url' => self::URL,
            'services.cme_cv.token' => self::TOKEN,
            'cv.transaction_base' => DB::transactionLevel(),
        ]);
        $this->admin = User::factory()->withRole(Role::Administrateur)->create(['first_name' => 'Admin', 'last_name' => 'Fictif']);
        $this->cme = User::factory()->withRole(Role::Cme)->create(['first_name' => 'Membre', 'last_name' => 'Cme']);
        $this->withHeader('Origin', 'http://localhost');
    }

    private function learner(): Learner
    {
        $n = ++$this->sequence;
        $class = SchoolClass::query()->first() ?? SchoolClass::query()->create([
            'name' => 'CLASSE-FICTIVE', 'filiere_id' => Filiere::query()->create(['code' => 'FIC', 'label' => 'Fictive'])->id,
        ]);
        $user = User::factory()->withRole(Role::Apprenant)->create(['first_name' => 'Prénom'.$n, 'last_name' => 'Fictif', 'email' => "apprenant{$n}@example.test"]);

        return Learner::query()->forceCreate([
            'user_id' => $user->id,
            'cnie' => 'ZZ'.str_pad((string) $n, 6, '0', STR_PAD_LEFT),
            'campus_id' => (Campus::query()->first() ?? Campus::query()->create(['name' => 'Campus Fictif']))->id,
            'promotion_id' => (Promotion::query()->first() ?? Promotion::query()->create(['label' => 'Promotion Fictive']))->id,
            'class_id' => $class->id,
        ]);
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($user, 'web');
    }

    private function pdfResponse(string $text = 'CV fictif'): PromiseInterface
    {
        return Http::response(FakePdf::classic($text), 200, ['Content-Type' => 'application/pdf']);
    }

    /** Réponse de lot construite à partir des couples réellement envoyés. */
    private function fakeBatches(array $missing = []): void
    {
        Http::fake([self::URL => fn (HttpRequest $r) => Http::response(FakeCmeZip::forStudents($r['students'], $missing), 200, ['Content-Type' => 'application/zip'])]);
    }

    private function runAll(int $importId): void
    {
        $runner = app(CvImportRunner::class);
        for ($batch = 0; $batch < 30; $batch++) {
            $import = CvImport::query()->findOrFail($importId);
            if (! $import->isActive()) {
                return;
            }
            $runner->runBatch($importId, $import->batch);
        }
    }

    private function createImport(User $user, array $selection): CvImport
    {
        $id = $this->as($user)->postJson('/api/v1/cv-imports', $selection + ['request_key' => (string) Str::uuid()])->assertCreated()->json('data.id');

        return CvImport::query()->findOrFail($id);
    }

    // ------------------------------------------------------------------ Droits et interrupteur

    public function test_droits_des_roles(): void
    {
        $learner = $this->learner();
        $direction = User::factory()->withRole(Role::Direction)->create();
        $company = User::factory()->withRole(Role::Entreprise)->create();
        foreach ([$direction, $company, $learner->user] as $user) {
            $this->as($user)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertForbidden();
            $this->as($user)->postJson('/api/v1/cv-imports', ['ids' => [$learner->id], 'request_key' => (string) Str::uuid()])->assertForbidden();
            $this->as($user)->getJson('/api/v1/cv-imports/latest')->assertForbidden();
        }
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/v1/cv-imports/count', ['ids' => [$learner->id]])->assertUnauthorized();
        Http::assertNothingSent();
    }

    public function test_interrupteur_desactive(): void
    {
        config(['services.cme_cv.enabled' => false]);
        $learner = $this->learner();

        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertStatus(503)->assertJsonPath('code', 'cme_disabled');
        $this->as($this->cme)->postJson('/api/v1/cv-imports/count', ['ids' => [$learner->id]])->assertStatus(503);
        $this->as($this->cme)->postJson('/api/v1/cv-imports', ['ids' => [$learner->id], 'request_key' => (string) Str::uuid()])->assertStatus(503);
        $this->as($this->cme)->getJson('/api/v1/cv-imports/latest')->assertOk()->assertJsonPath('enabled', false);
        Http::assertNothingSent();
    }

    // ------------------------------------------------------------------ Import d'un apprenant

    public function test_import_unitaire_ajout_remplacement_inchange(): void
    {
        $learner = $this->learner();
        Http::fakeSequence(self::URL)->pushResponse($this->pdfResponse('A'))->pushResponse($this->pdfResponse('B'))->pushResponse($this->pdfResponse('B'));

        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertOk()->assertJsonPath('status', 'created')->assertJsonPath('data.source', 'plateforme_cme');
        $first = CvDocument::query()->sole();
        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertOk()->assertJsonPath('status', 'replaced');
        $second = CvDocument::query()->sole();
        $this->assertNotSame($first->version, $second->version);
        $this->as($this->admin)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertOk()->assertJsonPath('status', 'unchanged');
        $this->assertSame($second->version, CvDocument::query()->sole()->version);
        $this->assertSame('Membre Cme', CvDocument::query()->sole()->added_by_name);
        $this->assertNull(CvDocument::query()->sole()->cme_reference);

        $this->assertSame([CvHistoryEntry::IMPORTED, CvHistoryEntry::IMPORTED, CvHistoryEntry::IMPORT_UNCHANGED], CvHistoryEntry::query()->orderBy('id')->pluck('action')->all());
        $this->assertSame(2, AuditLog::query()->where('action', AuditAction::CvImported->value)->count());

        Http::assertSent(fn (HttpRequest $r) => $r->hasHeader('Authorization', 'Bearer '.self::TOKEN)
            && $r['cnie'] === $learner->cnie && $r['email'] === $learner->user->email && $r->url() === self::URL);
    }

    public function test_import_unitaire_absent_invalide_et_cv_conserve(): void
    {
        $learner = $this->learner();
        $this->as($this->admin)->post("/api/v1/learners/{$learner->id}/cv", ['file' => FakePdf::upload(FakePdf::classic('Téléversé'))], ['Accept' => 'application/json'])->assertCreated();
        Http::fakeSequence(self::URL)->push('', 404)->pushResponse(Http::response('pas un pdf', 200));

        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertOk()->assertJsonPath('status', 'missing');
        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertOk()->assertJsonPath('status', 'invalid');

        $this->assertSame('televerse', CvDocument::query()->sole()->source);
        $this->assertSame([CvImportRunner::REASON_MISSING, 'Fichier reçu invalide'], CvHistoryEntry::query()->where('action', 'echec')->orderBy('id')->pluck('reason')->all());
    }

    public function test_import_unitaire_plateforme_indisponible_sans_historique(): void
    {
        $learner = $this->learner();
        $sentinel = 'reponse externe '.self::TOKEN.' '.$learner->cnie;
        Http::fakeSequence(self::URL)->push($sentinel, 500)->push($sentinel, 503)->push($sentinel, 401)->push('', 307, ['Location' => 'http://cme.example.test/api/jobdating/cvs']);

        $response = $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertStatus(503)->assertJsonPath('code', 'cme_unavailable');
        $this->assertStringNotContainsString(self::TOKEN, (string) $response->getContent());
        $this->assertStringNotContainsString($learner->cnie, (string) $response->getContent());
        // 503 puis 503 : un seul nouvel essai.
        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertStatus(503);
        // 401 : pas de nouvel essai.
        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertStatus(503);
        // 307 vers http : jamais suivie (aucune requête vers l'adresse http).
        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertStatus(503);

        Http::assertSentCount(4);
        Http::assertNotSent(fn (HttpRequest $r) => str_starts_with($r->url(), 'http://'));
        $this->assertSame(0, CvHistoryEntry::query()->count());
        $this->assertStringNotContainsString(self::TOKEN, (string) json_encode(AuditLog::query()->get()->toArray()));
    }

    /**
     * Revue Codex T-22, constat 4 : redirection RÉELLEMENT exercée par la pile Guzzle (transport simulé) ;
     * elle n'est jamais suivie, rien n'est renvoyé vers l'adresse http.
     */
    public function test_redirection_vers_http_jamais_suivie(): void
    {
        $learner = $this->learner();
        Http::allowStrayRequests();
        $mock = new MockHandler([
            new GuzzleResponse(307, ['Location' => 'http://cme.example.test/api/jobdating/cvs']),
            new GuzzleResponse(200, ['Content-Type' => 'application/pdf'], FakePdf::classic()),
        ]);
        $this->app->instance(HttpCmeCvClient::TEST_HANDLER, HandlerStack::create($mock));

        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertStatus(503);
        $this->assertSame(1, $mock->count(), 'La redirection a été suivie.');
        $this->assertSame(0, CvDocument::query()->count());
    }

    /** @return array<string, array{0: array<string, mixed>, 1: string}> */
    public static function configurationChanges(): array
    {
        return [
            'interrupteur coupé' => [['services.cme_cv.enabled' => false], 'Import depuis la plateforme CME non activé'],
            'jeton retiré' => [['services.cme_cv.token' => ''], 'Import depuis la plateforme CME non configuré'],
        ];
    }

    /**
     * Revue Codex T-22, constat 4 : la configuration est relue avant le SECOND envoi ; si elle a changé
     * après une première réponse 503, aucun nouvel envoi n'a lieu.
     *
     * @dataProvider configurationChanges
     */
    public function test_configuration_relue_avant_le_nouvel_essai(array $change, string $message): void
    {
        $learner = $this->learner();
        $calls = 0;
        Http::fake([self::URL => function () use (&$calls, $change) {
            $calls++;
            config($change);

            return $calls === 1 ? Http::response('', 503) : $this->pdfResponse();
        }]);

        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertStatus(503)->assertJsonPath('message', $message);
        $this->assertSame(1, $calls, 'Second envoi malgré la configuration modifiée.');
        $this->assertSame(0, CvDocument::query()->count());
    }

    /** Flux de réponse qui se rompt à la première lecture (coupure après les en-têtes). */
    private function brokenStream(): StreamInterface
    {
        return FnStream::decorate(Utils::streamFor('début'), [
            'eof' => fn () => false,
            'read' => fn () => throw new RuntimeException('coupure fictive'),
        ]);
    }

    /** Revue Codex T-22, constat 5 : une coupure pendant la réception bénéficie de l'unique nouvel essai. */
    public function test_coupure_pendant_la_reception_un_seul_nouvel_essai(): void
    {
        $learner = $this->learner();
        Http::allowStrayRequests();
        $mock = new MockHandler([
            new GuzzleResponse(200, ['Content-Type' => 'application/pdf'], $this->brokenStream()),
            new GuzzleResponse(200, ['Content-Type' => 'application/pdf'], FakePdf::classic('Après coupure')),
        ]);
        $this->app->instance(HttpCmeCvClient::TEST_HANDLER, HandlerStack::create($mock));

        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertOk()->assertJsonPath('status', 'created');
        $this->assertSame(0, $mock->count());
        Sleep::assertSleptTimes(1);

        // Deux coupures : indisponible, aucun troisième envoi, CV conservé.
        $mock = new MockHandler([
            new GuzzleResponse(200, [], $this->brokenStream()),
            new GuzzleResponse(200, [], $this->brokenStream()),
            new GuzzleResponse(200, ['Content-Type' => 'application/pdf'], FakePdf::classic('Jamais demandé')),
        ]);
        $this->app->instance(HttpCmeCvClient::TEST_HANDLER, HandlerStack::create($mock));
        $version = CvDocument::query()->sole()->version;
        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertStatus(503)->assertJsonPath('code', 'cme_unavailable');
        $this->assertSame(1, $mock->count());
        $this->assertSame($version, CvDocument::query()->sole()->version);
    }

    public function test_jeton_absent_ou_adresse_non_https(): void
    {
        $learner = $this->learner();
        config(['services.cme_cv.token' => '']);
        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertStatus(503)->assertJsonPath('message', 'Import depuis la plateforme CME non configuré');
        config(['services.cme_cv.token' => self::TOKEN, 'services.cme_cv.url' => 'http://cme.example.test/cvs']);
        $this->as($this->cme)->postJson("/api/v1/learners/{$learner->id}/cv/import")->assertStatus(503);
        Http::assertNothingSent();
    }

    // ------------------------------------------------------------------ Import d'un groupe

    public function test_groupe_par_paquets_de_100_avec_absents(): void
    {
        $learners = collect(range(1, 150))->map(fn () => $this->learner());
        $this->fakeBatches(missing: [$learners[3]->cnie, $learners[120]->cnie]);

        $import = $this->createImport($this->cme, ['ids' => $learners->pluck('id')->all()]);
        Queue::assertPushed(ProcessCvImportBatch::class, 1);
        $this->runAll($import->id);

        $import->refresh();
        $this->assertSame(CvImport::DONE, $import->status);
        Http::assertSentCount(2);
        $report = $this->as($this->cme)->getJson("/api/v1/cv-imports/{$import->id}")->assertOk();
        $this->assertSame(['imported' => 148, 'unchanged' => 0, 'failed' => 2, 'not_processed' => 0], $report->json('data.counts'));
        $this->assertSame([CvImportRunner::REASON_MISSING, CvImportRunner::REASON_MISSING], array_column($report->json('failures'), 'reason'));
        $this->assertStringNotContainsString('ZZ', (string) $report->getContent());
        $this->assertSame(148, CvDocument::query()->where('source', 'plateforme_cme')->count());
        $this->assertSame(150, CvHistoryEntry::query()->where('cv_import_id', $import->id)->count());
        $this->assertSame(1, AuditLog::query()->where('action', AuditAction::CvImportCompleted->value)->count());
    }

    /** @return array<string, array{0: bool}> */
    public static function sizeAnnouncements(): array
    {
        return ['avec Content-Length' => [true], 'sans Content-Length' => [false]];
    }

    /**
     * Revue Codex T-22, constat 1 : réponse trop volumineuse détectée PENDANT la réception (en-tête ou
     * flux) → les 100 apprenants du paquet en échec, puis le paquet suivant est traité (décision 13).
     *
     * @dataProvider sizeAnnouncements
     */
    public function test_reponse_trop_volumineuse_paquet_en_echec_puis_import_continue(bool $withLength): void
    {
        $learners = collect(range(1, 101))->map(fn () => $this->learner());
        config(['services.cme_cv.max_bytes' => 20_000]);
        $big = str_repeat('x', 50_000);
        Http::fake([self::URL => fn (HttpRequest $r) => count($r['students']) === 100
            ? Http::response($big, 200, $withLength ? ['Content-Length' => (string) strlen($big)] : [])
            : Http::response(FakeCmeZip::forStudents($r['students']), 200)]);

        $import = $this->createImport($this->admin, ['ids' => $learners->pluck('id')->all()]);
        $this->runAll($import->id);

        $this->assertSame(CvImport::DONE, $import->refresh()->status);
        Http::assertSentCount(2);
        $this->assertSame(['imported' => 1, 'unchanged' => 0, 'failed' => 100, 'not_processed' => 0], $this->as($this->admin)->getJson("/api/v1/cv-imports/{$import->id}")->json('data.counts'));
        $this->assertSame(100, CvImportResult::query()->where('outcome', 'echec')->where('reason', 'Réponse trop volumineuse')->count());
        $this->assertSame(1, CvDocument::query()->count());
    }

    public function test_lot_404_tous_absents_sans_nouvel_essai(): void
    {
        $learners = collect(range(1, 3))->map(fn () => $this->learner());
        Http::fake([self::URL => Http::response('', 404)]);

        $import = $this->createImport($this->admin, ['ids' => $learners->pluck('id')->all()]);
        $this->runAll($import->id);

        $this->assertSame(CvImport::DONE, $import->refresh()->status);
        Http::assertSentCount(1);
        $this->assertSame(3, CvImportResult::query()->where('outcome', 'echec')->where('reason', CvImportRunner::REASON_MISSING)->count());
    }

    /** @return array<string, array{0: callable(list<array{cnie: string, email: string}>): string}> */
    public static function incoherentResponses(): array
    {
        $pdf = FakePdf::classic();

        return [
            'couple non demandé' => [fn (array $s) => FakeCmeZip::build(['included' => [['cnie' => 'XX999999', 'email' => 'autre@example.test', 'file' => 'a.pdf']], 'missing' => []], ['a.pdf' => $pdf])],
            'doublon après normalisation' => [fn (array $s) => FakeCmeZip::build(['included' => [
                ['cnie' => $s[0]['cnie'], 'email' => $s[0]['email'], 'file' => 'a.pdf'],
                ['cnie' => ' '.strtolower($s[0]['cnie']), 'email' => strtoupper($s[0]['email']), 'file' => 'b.pdf'],
            ], 'missing' => []], ['a.pdf' => $pdf, 'b.pdf' => $pdf])],
            'inclus et absent' => [fn (array $s) => FakeCmeZip::build(['included' => [['cnie' => $s[0]['cnie'], 'email' => $s[0]['email'], 'file' => 'a.pdf']], 'missing' => [['cnie' => $s[0]['cnie'], 'email' => $s[0]['email']]]], ['a.pdf' => $pdf])],
            'fichier partagé' => [fn (array $s) => FakeCmeZip::build(['included' => [
                ['cnie' => $s[0]['cnie'], 'email' => $s[0]['email'], 'file' => 'a.pdf'],
                ['cnie' => $s[1]['cnie'], 'email' => $s[1]['email'], 'file' => 'a.pdf'],
            ], 'missing' => []], ['a.pdf' => $pdf])],
            'nom avec chemin' => [fn (array $s) => FakeCmeZip::build(['included' => [['cnie' => $s[0]['cnie'], 'email' => $s[0]['email'], 'file' => '../a.pdf']], 'missing' => []], ['../a.pdf' => $pdf])],
            'manifeste absent' => [fn (array $s) => FakeCmeZip::build('', ['a.pdf' => $pdf])],
            'manifeste invalide' => [fn (array $s) => FakeCmeZip::build('{"included": "non"}', [])],
            'pas un zip' => [fn (array $s) => 'ceci n’est pas un zip'],
        ];
    }

    /** @dataProvider incoherentResponses */
    public function test_reponse_incoherente_paquet_entier_en_echec_sans_adoption(callable $body): void
    {
        $learners = collect(range(1, 2))->map(fn () => $this->learner());
        Http::fake([self::URL => fn (HttpRequest $r) => Http::response($body($r['students']), 200)]);

        $import = $this->createImport($this->admin, ['ids' => $learners->pluck('id')->all()]);
        $this->runAll($import->id);

        $this->assertSame(0, CvDocument::query()->count());
        $this->assertSame(2, CvImportResult::query()->where('outcome', 'echec')->count());
        $this->assertSame(CvImport::DONE, $import->refresh()->status);
    }

    public function test_reponse_incomplete_pour_un_apprenant_seulement(): void
    {
        $learners = collect(range(1, 2))->map(fn () => $this->learner());
        Http::fake([self::URL => fn (HttpRequest $r) => Http::response(FakeCmeZip::build(
            ['included' => [['cnie' => $r['students'][0]['cnie'], 'email' => $r['students'][0]['email'], 'file' => 'a.pdf']], 'missing' => []],
            ['a.pdf' => FakePdf::classic()],
        ), 200)]);

        $import = $this->createImport($this->admin, ['ids' => $learners->pluck('id')->all()]);
        $this->runAll($import->id);

        $this->assertSame(1, CvDocument::query()->count());
        $this->assertSame(CvImportRunner::REASON_INCOMPLETE, CvImportResult::query()->where('outcome', 'echec')->value('reason'));
    }

    public function test_plateforme_indisponible_au_milieu_rapport_partiel(): void
    {
        $learners = collect(range(1, 120))->map(fn () => $this->learner());
        $calls = 0;
        Http::fake([self::URL => function (HttpRequest $r) use (&$calls) {
            $calls++;

            return $calls === 1 ? Http::response(FakeCmeZip::forStudents($r['students']), 200) : Http::response('', 503);
        }]);

        $import = $this->createImport($this->admin, ['ids' => $learners->pluck('id')->all()]);
        $this->runAll($import->id);

        $import->refresh();
        $this->assertSame(CvImport::FAILED, $import->status);
        $this->assertSame('Plateforme CME indisponible, réessayez plus tard', $import->error);
        $counts = $this->as($this->admin)->getJson('/api/v1/cv-imports/latest')->json('data.counts');
        $this->assertSame(['imported' => 100, 'unchanged' => 0, 'failed' => 0, 'not_processed' => 20], $counts);
        $this->assertSame(3, $calls); // 1 + (1 + 1 nouvel essai)
    }

    public function test_reservation_exclusive_et_ancien_message(): void
    {
        $learners = collect(range(1, 101))->map(fn () => $this->learner());
        $this->fakeBatches();
        $import = $this->createImport($this->admin, ['ids' => $learners->pluck('id')->all()]);
        $runner = app(CvImportRunner::class);

        // Paquet 0 réservé par une autre tâche : un second message du même paquet ne fait rien.
        CvImport::query()->whereKey($import->id)->update(['status' => CvImport::PROCESSING, 'batch_state' => CvImport::BATCH_RESERVED, 'reservation' => (string) Str::uuid()]);
        $runner->runBatch($import->id, 0);
        Http::assertNothingSent();
        $this->assertSame(0, CvImportResult::query()->count());

        // Libéré : traité une fois ; un ancien message du paquet 0 après passage au paquet 1 ne fait rien.
        CvImport::query()->whereKey($import->id)->update(['batch_state' => CvImport::BATCH_AVAILABLE, 'reservation' => null]);
        $runner->runBatch($import->id, 0);
        $runner->runBatch($import->id, 0);
        Http::assertSentCount(1);
        $this->assertSame(1, $import->refresh()->batch);
        $this->assertSame(100, CvImportResult::query()->count());
    }

    public function test_ecritures_tardives_refusees_apres_nettoyage(): void
    {
        $learner = $this->learner();
        $import = $this->createImport($this->admin, ['ids' => [$learner->id]]);
        $reservation = (string) Str::uuid();
        CvImport::query()->whereKey($import->id)->update(['status' => CvImport::PROCESSING, 'batch_state' => CvImport::BATCH_RESERVED, 'reservation' => $reservation, 'progress_at' => now()->subMinutes(20)]);

        $this->assertSame(1, app(CvImportRunner::class)->abandonStale());
        $guard = new DbCvImportGuard($import->id, 0, $reservation);

        try {
            app(CvService::class)->recordImportFailure($learner, 'Absent', $this->admin, $guard);
            $this->fail('Écriture tardive acceptée.');
        } catch (CvImportStopped) {
            // attendu
        }
        try {
            app(CvService::class)->import($learner, FakePdf::classic(), $this->admin, $guard);
            $this->fail('Adoption tardive acceptée.');
        } catch (CvImportStopped) {
            // attendu
        }
        $this->assertSame(0, CvImportResult::query()->count());
        $this->assertSame(0, CvHistoryEntry::query()->count());
        $this->assertSame(0, CvDocument::query()->count());
        $this->assertSame([], Storage::disk(CvStorage::DISK)->files(CvStorage::DIR));
        $this->assertSame(CvImportRunner::ABANDONED, $import->refresh()->error);
        // Une seule fin : un second nettoyage ne change rien.
        $this->assertSame(0, app(CvImportRunner::class)->abandonStale());
    }

    public function test_interrupteur_coupe_et_auteur_sans_droits_pendant_l_import(): void
    {
        $learner = $this->learner();
        $import = $this->createImport($this->cme, ['ids' => [$learner->id]]);
        config(['services.cme_cv.enabled' => false]);
        app(CvImportRunner::class)->runBatch($import->id, 0);
        $this->assertSame('Import depuis la plateforme CME non activé', $import->refresh()->error);
        Http::assertNothingSent();

        config(['services.cme_cv.enabled' => true]);
        $other = $this->createImport($this->cme, ['ids' => [$learner->id]]);
        $this->cme->forceFill(['deactivated_at' => now()])->save();
        app(CvImportRunner::class)->runBatch($other->id, 0);
        $this->assertSame(CvImportRunner::AUTHOR_FORBIDDEN, $other->refresh()->error);
        Http::assertNothingSent();
    }

    public function test_creation_idempotente_conflit_et_limites(): void
    {
        $learners = collect(range(1, 3))->map(fn () => $this->learner());
        $key = (string) Str::uuid();
        $ids = $learners->pluck('id')->all();

        $first = $this->as($this->cme)->postJson('/api/v1/cv-imports', ['ids' => $ids, 'request_key' => $key])->assertCreated()->json('data.id');
        // Même clé, même demande (ordre différent) : l'import existant, même s'il est actif.
        $this->as($this->cme)->postJson('/api/v1/cv-imports', ['ids' => array_reverse($ids), 'request_key' => $key])->assertOk()->assertJsonPath('data.id', $first);
        // Même clé, autre demande ou autre auteur : 422.
        $this->as($this->cme)->postJson('/api/v1/cv-imports', ['ids' => [$ids[0]], 'request_key' => $key])->assertUnprocessable();
        $this->as($this->admin)->postJson('/api/v1/cv-imports', ['ids' => $ids, 'request_key' => $key])->assertUnprocessable();
        // Autre clé pendant un import actif : 409.
        $this->as($this->admin)->postJson('/api/v1/cv-imports', ['ids' => $ids, 'request_key' => (string) Str::uuid()])->assertStatus(409)->assertJsonPath('code', 'import_running');
        Queue::assertPushed(ProcessCvImportBatch::class, 1);

        CvImport::query()->update(['status' => CvImport::DONE]);
        $this->as($this->admin)->postJson('/api/v1/cv-imports', ['ids' => [999999], 'request_key' => (string) Str::uuid()])->assertUnprocessable();
        $this->as($this->admin)->postJson('/api/v1/cv-imports', ['ids' => range(1, 2001), 'request_key' => (string) Str::uuid()])->assertUnprocessable();
        $this->as($this->admin)->postJson('/api/v1/cv-imports/count', ['filters' => ['cv' => 'without']])->assertOk()->assertJsonPath('data.count', 3);
    }

    public function test_apprenant_supprime_exclu_ou_en_echec(): void
    {
        $kept = $this->learner();
        $deleted = $this->learner();
        $import = $this->createImport($this->admin, ['ids' => [$kept->id, $deleted->id]]);
        $deleted->user->delete();
        $this->fakeBatches();
        $this->runAll($import->id);

        $this->assertSame(CvImportRunner::REASON_DELETED, CvImportResult::query()->where('learner_id', $deleted->id)->value('reason'));
        $this->assertSame('importe', CvImportResult::query()->where('learner_id', $kept->id)->value('outcome'));
        Http::assertSent(fn (HttpRequest $r) => count($r['students']) === 1);
    }
}
