<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Identité de l'installation (T-01, plan v1.2, § 2.3) : « recette » ou « prod », écrite une seule fois
 * par `php artisan instance:init`. Empêche de peupler une base de production avec des données de recette.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('app_instance', function (Blueprint $table) {
            $table->unsignedTinyInteger('id')->primary();
            $table->string('name', 20);
            $table->timestamp('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('app_instance');
    }
};
