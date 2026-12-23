<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Notifications internes (NOTIF-01, T-41). Un envoi (`notification_messages`) et une ligne par destinataire
 * (`notifications`) : le texte n'est écrit qu'une fois. L'unicité (envoi, compte) interdit tout
 * doublon ; l'unicité (expéditeur, tentative) empêche le double envoi d'un même formulaire.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('notification_messages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('sender_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('sender_role', 30);
            $table->string('sender_label', 255);
            $table->uuid('attempt_id');
            $table->string('type', 20);
            $table->string('title', 120);
            $table->text('body');
            $table->string('target', 30);
            $table->string('target_role', 30)->nullable();
            // Sans clé étrangère : la cible d'origine reste connue si l'événement est supprimé (renvoi reconnu).
            $table->unsignedBigInteger('event_id')->nullable();
            $table->unsignedInteger('recipients_count')->default(0);
            $table->timestamps();

            $table->unique(['sender_id', 'attempt_id'], 'notification_messages_attempt_unique');
        });

        Schema::create('notifications', function (Blueprint $table) {
            $table->id();
            $table->foreignId('message_id')->constrained('notification_messages')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->timestamp('read_at')->nullable();
            $table->timestamp('created_at');

            $table->unique(['message_id', 'user_id'], 'notifications_message_user_unique');
            // Compteur de non lues, relu toutes les 60 s par chaque écran ouvert.
            $table->index(['user_id', 'read_at'], 'notifications_user_read_index');
        });

        // Une seule ligne, verrouillée par chaque envoi : les notifications deviennent visibles dans l'ordre de leurs
        // numéros, donc « tout lu jusqu'au n° X » ne touche jamais un message pas encore visible.
        Schema::create('notification_send_locks', function (Blueprint $table) {
            $table->unsignedTinyInteger('id')->primary();
        });
        DB::table('notification_send_locks')->insert(['id' => 1]);
    }

    public function down(): void
    {
        Schema::dropIfExists('notification_send_locks');
        Schema::dropIfExists('notifications');
        Schema::dropIfExists('notification_messages');
    }
};
