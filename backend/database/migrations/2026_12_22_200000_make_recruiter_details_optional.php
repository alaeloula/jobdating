<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * T-67 (DECISIONS 22/12) : nom, e-mail et téléphone du recruteur facultatifs, comme la fonction. Le service exige
 * au moins une information. Les recruteurs déjà enregistrés ne changent pas. Un texte vide vient d'un retour en
 * arrière (`down()`) : il redevient une information absente (revue du code T-67, constat 3).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('company_recruiters', function (Blueprint $table) {
            $table->string('name', 150)->nullable()->change();
            $table->string('email')->nullable()->change();
            $table->string('phone', 30)->nullable()->change();
        });
        foreach (['name', 'email', 'phone'] as $column) {
            DB::table('company_recruiters')->where($column, '')->update([$column => null]);
        }
    }

    public function down(): void
    {
        // Colonnes de nouveau obligatoires : une information absente devient un texte vide.
        foreach (['name', 'email', 'phone'] as $column) {
            DB::table('company_recruiters')->whereNull($column)->update([$column => '']);
        }
        Schema::table('company_recruiters', function (Blueprint $table) {
            $table->string('name', 150)->nullable(false)->change();
            $table->string('email')->nullable(false)->change();
            $table->string('phone', 30)->nullable(false)->change();
        });
    }
};
