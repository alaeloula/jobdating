<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Évaluations (ENT-05, RG-EVA-01 à 15, plan T-31 v1.2, § 2.1).
 *
 * - `evaluations` : au plus une par passage (RG-EVA-01) ; tous les champs facultatifs (RG-EVA-02).
 * - `evaluation_opportunities`, `evaluation_tags` : rubriques 2 et 4 (modèle 8.2).
 * - `evaluation_saves` : table TECHNIQUE (décision 10) ; identifiant de chaque sauvegarde acceptée, lié à son
 *   passage et à l'empreinte de son contenu, pour reconnaître un renvoi. Jamais exposée.
 * - `companies.last_recruiter_id` : dernier recruteur choisi dans une demande d'entretien complémentaire
 *   (décision 13).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('evaluations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('passage_id')->unique()->constrained('passages')->restrictOnDelete();
            $table->string('outcome', 20)->nullable();
            $table->unsignedTinyInteger('level_technical')->nullable();
            $table->unsignedTinyInteger('level_communication')->nullable();
            $table->unsignedTinyInteger('level_motivation')->nullable();
            $table->unsignedTinyInteger('level_fit')->nullable();
            $table->text('comment')->nullable();
            $table->boolean('followup_requested')->default(false);
            $table->foreignId('recruiter_id')->nullable()->constrained('company_recruiters')->restrictOnDelete();
            $table->foreignId('updated_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();
        });

        Schema::create('evaluation_opportunities', function (Blueprint $table) {
            $table->foreignId('evaluation_id')->constrained('evaluations')->cascadeOnDelete();
            $table->foreignId('opportunity_type_id')->constrained('opportunity_types')->restrictOnDelete();
            $table->primary(['evaluation_id', 'opportunity_type_id']);
        });

        Schema::create('evaluation_tags', function (Blueprint $table) {
            $table->foreignId('evaluation_id')->constrained('evaluations')->cascadeOnDelete();
            $table->foreignId('tag_id')->constrained('evaluation_tags_ref')->restrictOnDelete();
            $table->primary(['evaluation_id', 'tag_id']);
            $table->index('tag_id');
        });

        Schema::create('evaluation_saves', function (Blueprint $table) {
            $table->id();
            $table->foreignId('passage_id')->constrained('passages')->restrictOnDelete();
            $table->foreignId('user_id')->constrained('users')->restrictOnDelete();
            $table->uuid('save_id');
            $table->char('payload_hash', 64);
            $table->timestamp('created_at');

            $table->unique(['user_id', 'save_id']);
        });

        Schema::table('companies', function (Blueprint $table) {
            $table->foreignId('last_recruiter_id')->nullable()->after('credentials_printed_at')
                ->constrained('company_recruiters')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('companies', function (Blueprint $table) {
            $table->dropConstrainedForeignId('last_recruiter_id');
        });
        Schema::dropIfExists('evaluation_saves');
        Schema::dropIfExists('evaluation_tags');
        Schema::dropIfExists('evaluation_opportunities');
        Schema::dropIfExists('evaluations');
    }
};
