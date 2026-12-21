<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Suivi des passages par l'équipe CME (T-44 ; plan v1.2, § 2.1 ; DECISIONS 16/11 et 20/11).
 *
 * - `passage_follow_ups` : statut de suivi enregistré, créé au PREMIER changement (sans ligne : « En cours »,
 *   ou « Abandonné » pour un passage annulé) ; `revision` pour la concurrence (décision 12) ; type final
 *   obligatoire si et seulement si « Concluant » (contrainte CHECK, décision 5).
 * - `passage_follow_up_changes` : historique des changements, jamais modifié.
 * - `passage_follow_up_comments` : commentaires de l'équipe CME (2 000 caractères au plus), suppression définitive.
 * - `follow_up_reminders` : jalons J+7, J+30, J+90 atteints, mémorisés une fois par événement (rattrapage sans
 *   doublon) ; `notified_at` et `notification_outcome` réservés à T-41 (décision 17).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('passage_follow_ups', function (Blueprint $table) {
            $table->foreignId('passage_id')->primary()->constrained('passages')->restrictOnDelete();
            $table->string('status', 20);
            $table->foreignId('opportunity_type_id')->nullable()->constrained('opportunity_types')->restrictOnDelete();
            $table->unsignedInteger('revision');
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('updated_at');

            $table->index('status');
        });
        DB::statement("ALTER TABLE passage_follow_ups ADD CONSTRAINT passage_follow_ups_status_check
            CHECK (status IN ('en_cours', 'concluant', 'abandonne'))");
        DB::statement("ALTER TABLE passage_follow_ups ADD CONSTRAINT passage_follow_ups_type_check
            CHECK ((status = 'concluant') = (opportunity_type_id IS NOT NULL))");
        DB::statement('ALTER TABLE passage_follow_ups ADD CONSTRAINT passage_follow_ups_revision_check CHECK (revision >= 1)');

        Schema::create('passage_follow_up_changes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('passage_id')->constrained('passages')->restrictOnDelete();
            $table->string('from_status', 20);
            $table->string('to_status', 20);
            $table->foreignId('opportunity_type_id')->nullable()->constrained('opportunity_types')->restrictOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('actor_label', 255);
            $table->timestamp('created_at');

            $table->index(['passage_id', 'id']);
        });

        Schema::create('passage_follow_up_comments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('passage_id')->constrained('passages')->restrictOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('author_label', 255);
            $table->text('body');
            $table->timestamp('edited_at')->nullable();
            $table->timestamps();

            $table->index(['passage_id', 'id']);
        });

        Schema::create('follow_up_reminders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('event_id')->constrained('events')->cascadeOnDelete();
            $table->unsignedTinyInteger('milestone');
            $table->date('reached_on');
            $table->unsignedInteger('open_count');
            $table->timestamp('notified_at')->nullable();
            $table->string('notification_outcome', 10)->nullable();
            $table->timestamp('created_at');

            $table->unique(['event_id', 'milestone']);
        });
        DB::statement('ALTER TABLE follow_up_reminders ADD CONSTRAINT follow_up_reminders_milestone_check CHECK (milestone IN (7, 30, 90))');
    }

    public function down(): void
    {
        Schema::dropIfExists('follow_up_reminders');
        Schema::dropIfExists('passage_follow_up_comments');
        Schema::dropIfExists('passage_follow_up_changes');
        Schema::dropIfExists('passage_follow_ups');
    }
};
