<?php

namespace Tests\Feature\Alerts;

use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\Group;
use RuntimeException;
use Tests\TestCase;

/**
 * Retour en arrière de la migration T-42 (revue du code, constat 2) : possible tant que rien n'a été envoyé, refusé
 * ensuite sans rien modifier. Données fictives.
 */
#[Group('lent')]
class AlertMigrationTest extends TestCase
{
    use DatabaseMigrations;

    /** @param array<string, mixed> $values */
    private function message(array $values): int
    {
        return DB::table('notification_messages')->insertGetId($values + ['type' => 'rappel', 'title' => 'Titre fictif', 'body' => 'Texte fictif',
            'target' => 'role', 'target_role' => 'cme', 'sender_role' => 'administrateur', 'sender_label' => 'Administration',
            'attempt_id' => (string) Str::uuid(), 'recipients_count' => 1, 'created_at' => now()]);
    }

    public function test_retour_possible_sans_envoi_puis_refuse_et_base_intacte(): void
    {
        $migration = require database_path('migrations/2026_12_23_100000_create_alert_tables.php');
        $old = $this->message([]);
        $migration->down();
        self::assertFalse(Schema::hasTable('alert_checks'));
        $migration->up();
        self::assertTrue(DB::table('notification_messages')->where('id', $old)->exists());

        foreach ([['sender_role' => null, 'link' => 'follow_ups'], ['target' => 'staff', 'target_role' => null, 'link' => 'alerts'], ['target' => 'alert_learners', 'target_role' => null]] as $values) {
            $id = $this->message($values);
            try {
                $migration->down();
                self::fail('Refus attendu.');
            } catch (RuntimeException $e) {
                self::assertStringContainsString('Retour en arrière refusé', $e->getMessage());
            }
            self::assertTrue(Schema::hasTable('alert_checks') && Schema::hasTable('alert_settings') && Schema::hasColumn('notification_messages', 'link'));
            self::assertSame(2, DB::table('notification_messages')->count());
            DB::table('notification_messages')->where('id', $id)->delete();
        }
    }
}
