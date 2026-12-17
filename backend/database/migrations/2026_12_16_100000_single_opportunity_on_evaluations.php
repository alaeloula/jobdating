<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

/**
 * Opportunité à choix unique (T-65, DECISIONS 16/12, plan T-65 § 2.1).
 *
 * - `evaluations.opportunity_type_id` (facultatif) et `evaluations.opportunity_other` (texte « Autre »,
 *   150 caractères au plus) remplacent la table `evaluation_opportunities`.
 * - Reprise : chaque évaluation garde l'opportunité de plus petite `(position, id)` de l'ancienne table.
 * - Alternance et Freelance sont désactivées (clés fixes), jamais supprimées (décision du 16/11).
 *
 * MySQL valide implicitement chaque changement de structure : la migration est RELANÇABLE plutôt que
 * transactionnelle. Chaque étape vérifie l'état avant d'agir ; tant que l'ancienne table existe, toutes les
 * valeurs sont recalculées, puis contrôlées (schéma et valeur exacte) AVANT la suppression de la table.
 * Procédure de bascule (plan § 2.1) : jamais un jour d'événement, en maintenance, après une sauvegarde.
 *
 * `down()` : pertes ASSUMÉES — une seule opportunité par évaluation, textes « Autre » perdus, désactivation
 * d'Alternance et de Freelance conservée.
 */
return new class extends Migration
{
    private const TABLE = 'evaluations';

    private const PIVOT = 'evaluation_opportunities';

    private const COLUMN = 'opportunity_type_id';

    private const INDEX = 'evaluations_opportunity_type_id_index';

    private const FOREIGN = 'evaluations_opportunity_type_id_foreign';

    /** Valeurs désactivées par la décision du 16/12. */
    private const DEACTIVATED = ['opportunity.alternance', 'opportunity.freelance'];

    public function up(): void
    {
        $this->addColumns();
        if (Schema::hasTable(self::PIVOT)) {
            $this->copy();
            $this->assertCopied();
            $this->summarize();
            Schema::drop(self::PIVOT);
        }
        DB::table('opportunity_types')->whereIn('seed_key', self::DEACTIVATED)->where('active', true)
            ->update(['active' => false, 'updated_at' => now()]);
    }

    public function down(): void
    {
        if (! Schema::hasTable(self::PIVOT)) {
            Schema::create(self::PIVOT, function (Blueprint $table) {
                $table->foreignId('evaluation_id')->constrained('evaluations')->cascadeOnDelete();
                $table->foreignId('opportunity_type_id')->constrained('opportunity_types')->restrictOnDelete();
                $table->primary(['evaluation_id', 'opportunity_type_id']);
            });
        }
        if (Schema::hasColumn(self::TABLE, self::COLUMN)) {
            DB::statement('INSERT IGNORE INTO '.self::PIVOT.' (evaluation_id, opportunity_type_id)
                SELECT id, opportunity_type_id FROM evaluations WHERE opportunity_type_id IS NOT NULL');
        }
        if ($this->hasForeign()) {
            Schema::table(self::TABLE, fn (Blueprint $table) => $table->dropForeign(self::FOREIGN));
        }
        if (Schema::hasIndex(self::TABLE, self::INDEX)) {
            Schema::table(self::TABLE, fn (Blueprint $table) => $table->dropIndex(self::INDEX));
        }
        foreach (['opportunity_other', self::COLUMN] as $column) {
            if (Schema::hasColumn(self::TABLE, $column)) {
                Schema::table(self::TABLE, fn (Blueprint $table) => $table->dropColumn($column));
            }
        }
    }

    /** Étapes 1 et 1 bis : colonnes, index et clé étrangère, chacun créé seulement s'il manque. */
    public function addColumns(): void
    {
        if (! Schema::hasColumn(self::TABLE, self::COLUMN)) {
            Schema::table(self::TABLE, fn (Blueprint $table) => $table->unsignedBigInteger(self::COLUMN)->nullable()->after('outcome'));
        }
        if (! Schema::hasColumn(self::TABLE, 'opportunity_other')) {
            Schema::table(self::TABLE, fn (Blueprint $table) => $table->string('opportunity_other', 150)->nullable()->after(self::COLUMN));
        }
        if (! Schema::hasIndex(self::TABLE, self::INDEX)) {
            Schema::table(self::TABLE, fn (Blueprint $table) => $table->index(self::COLUMN, self::INDEX));
        }
        if (! $this->hasForeign()) {
            Schema::table(self::TABLE, fn (Blueprint $table) => $table->foreign(self::COLUMN, self::FOREIGN)
                ->references('id')->on('opportunity_types')->restrictOnDelete());
        }
    }

    /** Étape 2 : TOUTES les valeurs recalculées depuis l'ancienne table (une relance corrige un écart). */
    public function copy(): void
    {
        DB::statement('UPDATE evaluations e SET e.opportunity_type_id = ('.$this->expected('e').')');
    }

    /**
     * Étape 3 : contrôle avant suppression — schéma complet, et chaque colonne vaut EXACTEMENT l'opportunité
     * attendue (ni une autre, ni NULL). Sinon exception : l'ancienne table n'est pas supprimée.
     */
    public function assertCopied(): void
    {
        $missing = array_filter([
            Schema::hasColumn(self::TABLE, self::COLUMN) ? null : self::COLUMN,
            Schema::hasColumn(self::TABLE, 'opportunity_other') ? null : 'opportunity_other',
            Schema::hasIndex(self::TABLE, self::INDEX) ? null : self::INDEX,
            $this->hasForeign() ? null : self::FOREIGN,
        ]);
        if ($missing !== []) {
            throw new RuntimeException('T-65 : schéma incomplet, ancienne table conservée ('.implode(', ', $missing).'). Relancez la migration.');
        }

        $ids = DB::table('evaluations as e')->whereRaw('NOT (e.opportunity_type_id <=> ('.$this->expected('e').'))')
            ->orderBy('e.id')->pluck('e.id')->map(fn ($id) => (int) $id)->all();
        if ($ids !== []) {
            throw new RuntimeException(sprintf(
                'T-65 : %d évaluation(s) sans l’opportunité attendue (identifiants : %s), ancienne table conservée. Relancez la migration ; si l’écart persiste, restaurez la sauvegarde.',
                count($ids), implode(', ', $ids),
            ));
        }
    }

    /** Opportunité attendue pour l'évaluation `$alias` : la plus petite `(position, id)` de l'ancienne table. */
    private function expected(string $alias): string
    {
        return 'SELECT eo.opportunity_type_id FROM '.self::PIVOT.' eo JOIN opportunity_types t ON t.id = eo.opportunity_type_id
            WHERE eo.evaluation_id = '.$alias.'.id ORDER BY t.position, t.id LIMIT 1';
    }

    /** Résumé de la reprise (décision 10) : journal technique et sortie de la console. */
    private function summarize(): void
    {
        $kept = DB::table(self::TABLE)->whereNotNull(self::COLUMN)->count();
        $multiple = DB::table(self::PIVOT)->select('evaluation_id')->groupBy('evaluation_id')->havingRaw('COUNT(*) > 1')->get()->count();
        $message = sprintf('T-65 : opportunité reprise pour %d évaluation(s), dont %d qui en avaient plusieurs (première gardée).', $kept, $multiple);
        Log::info($message);
        if (app()->runningInConsole() && ! app()->runningUnitTests()) {
            fwrite(STDOUT, '  '.$message.PHP_EOL);
        }
    }

    private function hasForeign(): bool
    {
        return collect(Schema::getForeignKeys(self::TABLE))->contains(fn (array $key) => $key['name'] === self::FOREIGN);
    }
};
