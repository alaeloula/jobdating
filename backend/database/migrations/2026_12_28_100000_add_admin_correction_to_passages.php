<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Régularisation par l'administrateur (ADM-10, T-43 ; plan, § 1). Colonnes ajoutées seulement : aucune ligne
 * existante ne change de sens.
 *
 * - `start_time_known` : faux si l'heure est inconnue ; `started_at` vaut alors minuit (heure du Maroc) le jour
 *   de l'événement et ne doit JAMAIS être montré comme une heure ;
 * - `learner_changed_at` : protège une page de l'entreprise ouverte avant le changement d'apprenant.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('passages', function (Blueprint $table) {
            $table->boolean('start_time_known')->default(true)->after('started_at');
            $table->boolean('created_by_admin')->default(false)->after('created_by');
            $table->boolean('cancelled_by_admin')->default(false)->after('cancelled_by');
            $table->timestamp('admin_updated_at')->nullable()->after('cancelled_by_admin');
            $table->timestamp('learner_changed_at')->nullable()->after('admin_updated_at');
        });
    }

    public function down(): void
    {
        Schema::table('passages', function (Blueprint $table) {
            $table->dropColumn(['start_time_known', 'created_by_admin', 'cancelled_by_admin', 'admin_updated_at', 'learner_changed_at']);
        });
    }
};
