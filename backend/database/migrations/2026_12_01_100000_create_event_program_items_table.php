<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Programme de l'événement (ADM-08, T-15). Modèle `event_program_items` (CDC 8) complété par la salle
 * et les intervenants (décision du 01/12). Heures sans date : un événement dure une journée (décision
 * du 01/12) ; l'ordre est celui de l'heure de début (pas de colonne de position).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('event_program_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('event_id')->constrained('events')->cascadeOnDelete();
            $table->time('starts_at');
            $table->time('ends_at');
            $table->string('label', 150);
            $table->text('description')->nullable();
            $table->string('room', 150)->nullable();
            $table->string('speakers', 255)->nullable();
            $table->timestamps();

            $table->index(['event_id', 'starts_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('event_program_items');
    }
};
