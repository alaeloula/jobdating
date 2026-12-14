<?php

namespace App\Http\Controllers;

use App\Http\Resources\MyPassageRowResource;
use App\Models\Evaluation;
use App\Models\Passage;
use App\Models\User;
use App\Services\Exports\CompanyPassagesExport;
use App\Services\Exports\ExportOutdated;
use App\Services\Exports\ExportRunner;
use App\Services\Passages\CompanyPassageList;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

/**
 * « Mes passages » et résumé du tableau de bord (ENT-01, ENT-07 ; plan T-33 v1.2, § 2.2). Entreprise et
 * événement TOUJOURS déduits du compte ; aucun identifiant d'entreprise ou d'événement n'est lu.
 */
class MyPassageListController extends Controller
{
    public function __construct(private readonly CompanyPassageList $list) {}

    public function index(Request $request): JsonResponse
    {
        [$filters, $view] = $this->filters($request);

        $result = $this->list->list($this->actor($request), $filters, $view);
        $result['view'] = $view;
        $result['data'] = array_map(
            fn (array $row) => $view === 'learners'
                ? MyPassageRowResource::learnerRow($row['last'], $row['last_number'], $row['meetings'])
                : MyPassageRowResource::passage($row['passage'], $row['number']),
            $result['data'],
        );

        return response()->json(self::public($result));
    }

    /**
     * Export de « Mes passages » (ENT-09 ; plan T-61 v1.4, § 2.4) : mêmes middlewares que la liste, plus
     * `exports.create` et la limite ; mêmes filtres et même vue, même périmètre (déduit du compte).
     */
    public function export(Request $request, ExportRunner $runner): Response
    {
        $data = $request->validate([
            'format' => ['required', Rule::in(['xlsx', 'csv'])],
            // Événement courant affiché par la liste (`none` si aucun) : refus 409 s'il a changé (contre-revue).
            'current_event_id' => ExportOutdated::RULE,
        ], ['format.*' => 'Format d’export inconnu.', 'current_event_id.*' => 'Événement affiché invalide.']);
        [$filters, $view] = $this->filters($request);

        return $runner->download(
            new CompanyPassagesExport($this->list, $this->actor($request), $filters, $view, $data['format'], $data['current_event_id'] ?? null),
            $this->actor($request), $request,
        );
    }

    /**
     * Filtres et vue VALIDÉS de « Mes passages » (une seule définition pour la liste et l'export).
     *
     * @return array{0: array{status?: string, filiere_id?: int, campus_id?: int, outcome?: string}, 1: string}
     */
    private function filters(Request $request): array
    {
        $data = $request->validate([
            'status' => ['nullable', Rule::in([Passage::TO_EVALUATE, Passage::EVALUATED])],
            'filiere_id' => ['nullable', 'integer', 'min:1'],
            'campus_id' => ['nullable', 'integer', 'min:1'],
            'outcome' => ['nullable', Rule::in([...array_keys(Evaluation::OUTCOMES), CompanyPassageList::OUTCOME_NONE])],
            'view' => ['nullable', Rule::in(CompanyPassagesExport::VIEWS)],
        ]);
        /** @var array{status?: string, filiere_id?: int, campus_id?: int, outcome?: string} $filters */
        $filters = array_filter([
            'status' => $data['status'] ?? null,
            'filiere_id' => isset($data['filiere_id']) ? (int) $data['filiere_id'] : null,
            'campus_id' => isset($data['campus_id']) ? (int) $data['campus_id'] : null,
            'outcome' => $data['outcome'] ?? null,
        ], fn ($value) => $value !== null);

        return [$filters, $data['view'] ?? 'passages'];
    }

    public function summary(Request $request): JsonResponse
    {
        $result = $this->list->summary($this->actor($request));
        $result['recent'] = array_map(fn (array $row) => MyPassageRowResource::passage($row['passage'], $row['number']), $result['recent']);

        return response()->json(self::public($result));
    }

    /**
     * Identifiants internes retirés de la réponse.
     *
     * @param  array<string, mixed>  $result
     * @return array<string, mixed>
     */
    private static function public(array $result): array
    {
        unset($result['event_id'], $result['company_id']);

        return $result;
    }

    private function actor(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
