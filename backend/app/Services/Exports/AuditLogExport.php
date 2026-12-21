<?php

namespace App\Services\Exports;

use App\Models\AuditLog;
use App\Services\Audit\AuditLogQuery;

/**
 * Export du journal d'audit (administrateur ; DECISIONS 16/11, plan T-61 v1.4, § 2.2). Même requête que
 * l'écran (`AuditLogQuery`), TOUTES les lignes filtrées, lues par morceaux, sans pagination. Mêmes
 * informations que l'écran (date, auteur, action, élément, valeurs avant et après, adresse IP).
 */
final class AuditLogExport implements ExportDefinition
{
    public const HEADER = ['Date', 'Auteur', 'Catégorie', 'Action', 'Type d’élément', 'Élément n°', 'Élément', 'Valeurs avant', 'Valeurs après', 'Adresse IP'];

    public const LAZY_CHUNK = 500;

    /** @param array<string, mixed> $filters paramètres VALIDÉS par `AuditLogIndexRequest` */
    public function __construct(
        private readonly array $filters,
        private readonly string $format,
    ) {}

    public function type(): string
    {
        return 'journal_audit';
    }

    public function view(): ?string
    {
        return null;
    }

    public function format(): string
    {
        return $this->format;
    }

    public function fileStem(): string
    {
        return 'jobdating-journal-audit';
    }

    public function write(ExportWriter $writer, ExportContext $context): array
    {
        $summary = AuditLogQuery::summary($this->filters);
        $writer->mentions('Journal d’audit', $summary, $context->generatedLabel(), $context->authorLabel());
        $writer->sheet('Journal d’audit', self::HEADER);

        foreach (AuditLogQuery::build($this->filters)->lazy(self::LAZY_CHUNK) as $log) {
            /** @var AuditLog $log */
            $writer->row([
                $log->created_at,
                $log->actor_label,
                $log->category->label(),
                $log->action->label(),
                $log->subject_type,
                $log->subject_id,
                $log->subject_label,
                self::json($log->old_values),
                self::json($log->new_values),
                $log->ip,
            ]);
        }

        return $summary;
    }

    /** @param array<string, mixed>|null $values */
    private static function json(?array $values): ?string
    {
        return $values === null || $values === [] ? null : (string) json_encode($values, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
}
