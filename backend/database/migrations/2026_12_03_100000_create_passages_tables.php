<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Passages (ENT-04, RG-PAS-01 à 12, plan T-30 v1.3, § 2.1).
 *
 * - `passages` : une ligne par occurrence de rencontre. AUCUNE unicité métier sur entreprise /
 *   apprenant / événement (RG-PAS-01). L'annulation est logique : la ligne reste (décision 9).
 * - `passage_attempts` : table TECHNIQUE des tentatives de démarrage (décision 8). Unicité
 *   `(user_id, attempt_id)` : une tentative vise un seul passage ; plusieurs tentatives peuvent viser
 *   le même passage. Jamais exposée par l'API.
 * - Clés étrangères restrictives : l'historique n'est jamais effacé en cascade.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('passages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('event_id')->constrained('events')->restrictOnDelete();
            $table->foreignId('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignId('learner_id')->constrained('learners')->restrictOnDelete();
            $table->timestamp('started_at');
            $table->timestamp('ended_at')->nullable();
            $table->string('status', 20);
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamp('cancelled_at')->nullable();
            $table->foreignId('cancelled_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamps();

            $table->index(['event_id', 'company_id', 'learner_id', 'started_at']);
            $table->index(['event_id', 'learner_id', 'status']);
            $table->index(['event_id', 'status']);
        });

        Schema::create('passage_attempts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->restrictOnDelete();
            $table->uuid('attempt_id');
            $table->foreignId('passage_id')->constrained('passages')->restrictOnDelete();
            $table->unsignedBigInteger('event_id');
            $table->unsignedBigInteger('learner_id');
            $table->timestamp('created_at');

            $table->unique(['user_id', 'attempt_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('passage_attempts');
        Schema::dropIfExists('passages');
    }
};
