<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Conventions de partenariat signées (T-66 ; DECISIONS 16/12 et 21/12) : une seule par entreprise et par
 * événement, garantie par l'index unique, même pour deux enregistrements simultanés. `revision` : une
 * correction faite sur un affichage périmé est refusée.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('partnership_agreements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('event_id')->constrained('events')->restrictOnDelete();
            $table->foreignId('company_id')->constrained('companies')->restrictOnDelete();
            $table->date('signed_on');
            $table->string('remark', 500)->nullable();
            $table->unsignedInteger('revision')->default(1);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('created_by_label', 255);
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('updated_by_label', 255)->nullable();
            $table->timestamp('corrected_at')->nullable();
            $table->timestamps();

            $table->unique(['event_id', 'company_id'], 'partnership_agreements_event_company_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('partnership_agreements');
    }
};
