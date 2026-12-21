<?php

namespace App\Models;

use App\Contracts\HasAuditLabel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Journal des exports (TRA-02). Une ligne = « fichier préparé pour téléchargement » (plan T-61 v1.4,
 * décision 11), jamais une preuve de réception.
 *
 * @property int $id
 * @property int|null $user_id
 * @property string $actor_label
 * @property string $type
 * @property string|null $view
 * @property string $format
 * @property list<array{label: string, values: list<string>}> $filters
 * @property int $row_count
 * @property Carbon $created_at
 */
class ExportLog extends Model implements HasAuditLabel
{
    public const TYPES = [
        'statistiques' => 'Statistiques',
        'mes_passages' => 'Mes passages',
        'journal_audit' => 'Journal d’audit',
        'suivi_passages' => 'Suivi des passages',
    ];

    /** Vues exportées, par type (libellés du journal). */
    public const VIEW_LABELS = [
        'statistiques' => ['complet' => 'classeur complet', 'passages' => 'détail des passages', 'companies' => 'par entreprise', 'learners' => 'par apprenant'],
        'mes_passages' => ['passages' => 'liste des passages', 'learners' => 'par apprenant'],
    ];

    public const UPDATED_AT = null;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['filters' => 'array', 'row_count' => 'integer', 'created_at' => 'datetime'];
    }

    /** « Statistiques (xlsx, classeur complet) » : libellé de l'élément dans le journal d'audit. */
    public function auditLabel(): string
    {
        $view = $this->view === null ? null : (self::VIEW_LABELS[$this->type][$this->view] ?? $this->view);

        return (self::TYPES[$this->type] ?? $this->type).' ('.$this->format.($view === null ? '' : ', '.$view).')';
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
