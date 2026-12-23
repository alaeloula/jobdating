<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Alertes (NOTIF-02, STAT-06 ; T-42, DECISIONS 23/12).
 * - `alert_settings` : une seule ligne, avec les valeurs par défaut ;
 * - `alert_checks` : une ligne par vérification. L'unicité (événement, créneau) interdit deux envois pour un même
 *   créneau ; `slot_at` vide : vérification lancée par le bouton ;
 * - `notification_messages` : page à ouvrir (`link`, jamais une adresse reçue du navigateur), liste d'alerte visée
 *   (`target_filter`) et expéditeur sans rôle pour les envois automatiques.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('alert_settings', function (Blueprint $table) {
            $table->unsignedTinyInteger('id')->primary();
            $table->boolean('enabled')->default(true);
            $table->unsignedTinyInteger('every_hours')->default(2);
            $table->unsignedTinyInteger('start_hour')->default(8);
            $table->unsignedTinyInteger('end_hour')->default(18);
            $table->unsignedTinyInteger('notify_below')->default(1);
            $table->unsignedTinyInteger('few_passages_below')->default(3);
            // Niveau moyen en DIXIÈMES (20 = 2 sur 4) : comparaisons exactes, sans nombre à virgule.
            $table->unsignedTinyInteger('low_level_tenths')->default(20);
            $table->unsignedTinyInteger('rejected_rate')->default(75);
            $table->unsignedTinyInteger('to_evaluate_from')->default(5);
            $table->unsignedTinyInteger('company_passages_below')->default(3);
            // Dernier changement de l'horaire : un créneau déjà commencé à ce moment n'est pas rattrapé.
            $table->timestamp('schedule_changed_at')->nullable();
            $table->timestamps();
        });
        DB::table('alert_settings')->insert(['id' => 1, 'created_at' => now(), 'updated_at' => now()]);

        Schema::create('alert_checks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('event_id')->constrained('events')->cascadeOnDelete();
            $table->dateTime('slot_at')->nullable();
            $table->string('outcome', 20);
            $table->unsignedInteger('learners_count')->default(0);
            $table->foreignId('message_id')->nullable()->constrained('notification_messages')->nullOnDelete();
            $table->timestamp('created_at');

            $table->unique(['event_id', 'slot_at'], 'alert_checks_slot_unique');
        });

        Schema::table('notification_messages', function (Blueprint $table) {
            $table->string('sender_role', 30)->nullable()->change();
            $table->string('target_filter', 500)->nullable()->after('target_role');
            $table->string('link', 20)->nullable()->after('event_id');
        });
    }

    public function down(): void
    {
        // L'ancienne version ne sait pas lire ces messages, et les effacer laisserait des rappels marqués « envoyés »
        // sans message. Contrôle AVANT toute modification : un refus laisse la base intacte.
        if (DB::table('notification_messages')->whereNull('sender_role')->orWhereNotNull('link')->orWhereIn('target', ['staff', 'alert_learners'])->exists()) {
            throw new RuntimeException('Retour en arrière refusé : des alertes ou des rappels T-42 ont déjà été envoyés. Restaurez plutôt la sauvegarde faite avant la mise à jour.');
        }
        Schema::dropIfExists('alert_checks');
        Schema::dropIfExists('alert_settings');
        Schema::table('notification_messages', function (Blueprint $table) {
            $table->dropColumn(['target_filter', 'link']);
            $table->string('sender_role', 30)->nullable(false)->change();
        });
    }
};
