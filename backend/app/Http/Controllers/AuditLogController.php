<?php

namespace App\Http\Controllers;

use App\Enums\AuditCategory;
use App\Http\Requests\AuditLogIndexRequest;
use App\Http\Resources\AuditLogResource;
use App\Models\AuditLog;
use App\Models\User;
use App\Services\Audit\AuditLogQuery;
use App\Services\Exports\AuditLogExport;
use App\Services\Exports\ExportRunner;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

/**
 * Consultation du journal d'audit (TRA-01), réservée à la permission audit.view (administrateur).
 */
class AuditLogController extends Controller
{
    private const DEFAULT_PER_PAGE = 50;

    public function index(AuditLogIndexRequest $request): AnonymousResourceCollection
    {
        $filters = $request->validated();

        $query = AuditLogQuery::build($filters);

        $perPage = (int) ($filters['per_page'] ?? self::DEFAULT_PER_PAGE);

        return AuditLogResource::collection($query->paginate($perPage)->withQueryString());
    }

    /**
     * Export du journal d'audit (plan T-61 v1.4, § 2.4) : `audit.view` (route) et `exports.create` ; mêmes
     * filtres que l'écran, toutes les lignes filtrées (pagination ignorée).
     */
    public function export(AuditLogIndexRequest $request, ExportRunner $runner): Response
    {
        $format = $request->validate(['format' => ['required', Rule::in(['xlsx', 'csv'])]], ['format.*' => 'Format d’export inconnu.'])['format'];
        $filters = $request->safe()->except(['page', 'per_page']);
        /** @var User $user */
        $user = $request->user();

        return $runner->download(new AuditLogExport($filters, $format), $user, $request);
    }

    /**
     * Auteurs présents dans le journal (filtre « Auteur ») et catégories (filtres rapides).
     */
    public function filters(): JsonResponse
    {
        $authors = AuditLog::query()
            ->whereNotNull('user_id')
            ->selectRaw('user_id, MAX(actor_label) AS label')
            ->groupBy('user_id')
            ->orderBy('label')
            ->get()
            ->map(fn (AuditLog $row) => ['id' => $row->user_id, 'label' => $row->getAttribute('label')]);

        $categories = array_map(
            fn (AuditCategory $c) => ['value' => $c->value, 'label' => $c->label()],
            AuditCategory::cases(),
        );

        return response()->json(['data' => ['authors' => $authors, 'categories' => $categories]]);
    }
}
