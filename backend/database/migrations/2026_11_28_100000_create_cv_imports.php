<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Import des CV depuis la plateforme CME (T-22, plan v1.2, § 2.5) : un import de groupe, ses résultats
 * (UN par apprenant et par import) et le lien de l'historique des CV vers l'import. Données métier
 * conservées comme l'historique des CV ; aucune CNIE, aucun e-mail, aucun nom de fichier partenaire.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('cv_imports', function (Blueprint $table) {
            $table->id();
            $table->uuid('request_key')->unique();
            $table->char('request_hash', 64);
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('user_name', 255)->nullable();
            $table->string('status', 20)->index();
            $table->string('error', 255)->nullable();
            $table->json('learner_ids');
            $table->unsignedInteger('total');
            $table->unsignedInteger('batch')->default(0);
            $table->string('batch_state', 20)->default('disponible');
            $table->uuid('reservation')->nullable();
            $table->timestamp('progress_at')->nullable();
            $table->timestamp('created_at');
            $table->timestamp('started_at')->nullable();
            $table->timestamp('finished_at')->nullable();
        });

        Schema::create('cv_import_results', function (Blueprint $table) {
            $table->id();
            $table->foreignId('cv_import_id')->constrained('cv_imports')->cascadeOnDelete();
            $table->foreignId('learner_id')->constrained('learners')->restrictOnDelete();
            $table->string('outcome', 20);
            $table->string('reason', 255)->nullable();
            $table->timestamp('created_at');
            $table->unique(['cv_import_id', 'learner_id']);
            $table->index(['cv_import_id', 'outcome']);
        });

        Schema::table('cv_history', function (Blueprint $table) {
            $table->foreignId('cv_import_id')->nullable()->after('learner_id')->constrained('cv_imports')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('cv_history', function (Blueprint $table) {
            $table->dropConstrainedForeignId('cv_import_id');
        });
        Schema::dropIfExists('cv_import_results');
        Schema::dropIfExists('cv_imports');
    }
};
