<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Journal des exports (TRA-02 ; plan T-61 v1.4, § 2.3) : auteur, type, vue, format, filtres résumés,
 * nombre de lignes de données, date. Aucune donnée exportée n'y figure. Purge à un an (EXI-DATA-02).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('export_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('actor_label', 255);
            $table->string('type', 30);
            $table->string('view', 30)->nullable();
            $table->string('format', 10);
            $table->json('filters');
            $table->unsignedInteger('row_count');
            $table->timestamp('created_at');

            $table->index('created_at');
            $table->index('user_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('export_logs');
    }
};
