<?php

namespace App\Http\Controllers;

use App\Http\Requests\ExportLogIndexRequest;
use App\Models\ExportLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;

/**
 * Consultation du journal des exports (TRA-02 ; plan T-61 v1.4, décision 5) : permission `audit.view`
 * (administrateur). Aucune donnée exportée n'y figure, seulement le résumé des filtres.
 */
class ExportLogController extends Controller
{
    private const DEFAULT_PER_PAGE = 50;

    public function index(ExportLogIndexRequest $request): JsonResponse
    {
        $filters = $request->validated();

        $page = ExportLog::query()
            ->when($filters['user_id'] ?? null, fn ($q, $id) => $q->where('user_id', $id))
            ->when($filters['type'] ?? null, fn ($q, $t) => $q->where('type', $t))
            ->when($filters['from'] ?? null, fn ($q, $d) => $q->where('created_at', '>=', Carbon::parse($d)->startOfDay()))
            ->when($filters['to'] ?? null, fn ($q, $d) => $q->where('created_at', '<=', Carbon::parse($d)->endOfDay()))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate((int) ($filters['per_page'] ?? self::DEFAULT_PER_PAGE))
            ->withQueryString();

        return response()->json([
            'data' => array_map(fn (ExportLog $log) => self::row($log), $page->items()),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ]);
    }

    /** Auteurs présents dans le journal des exports et types d'export (filtres). */
    public function filters(): JsonResponse
    {
        $authors = ExportLog::query()
            ->whereNotNull('user_id')
            ->selectRaw('user_id, MAX(actor_label) AS label')
            ->groupBy('user_id')
            ->orderBy('label')
            ->get()
            ->map(fn (ExportLog $row) => ['id' => $row->user_id, 'label' => $row->getAttribute('label')]);

        $types = array_map(fn (string $value, string $label) => ['value' => $value, 'label' => $label], array_keys(ExportLog::TYPES), ExportLog::TYPES);

        return response()->json(['data' => ['authors' => $authors, 'types' => $types]]);
    }

    /** @return array<string, mixed> */
    private static function row(ExportLog $log): array
    {
        return [
            'id' => $log->id,
            'created_at' => $log->created_at->toIso8601String(),
            'actor' => ['id' => $log->user_id, 'label' => $log->actor_label],
            'type' => $log->type,
            'type_label' => ExportLog::TYPES[$log->type] ?? $log->type,
            'view' => $log->view,
            'format' => $log->format,
            'filters' => $log->filters,
            'row_count' => $log->row_count,
        ];
    }
}
