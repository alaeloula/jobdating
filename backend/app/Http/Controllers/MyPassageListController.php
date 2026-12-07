<?php

namespace App\Http\Controllers;

use App\Http\Resources\MyPassageRowResource;
use App\Models\Evaluation;
use App\Models\Passage;
use App\Models\User;
use App\Services\Passages\CompanyPassageList;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * « Mes passages » et résumé du tableau de bord (ENT-01, ENT-07 ; plan T-33 v1.2, § 2.2). Entreprise et
 * événement TOUJOURS déduits du compte ; aucun identifiant d'entreprise ou d'événement n'est lu.
 */
class MyPassageListController extends Controller
{
    public function __construct(private readonly CompanyPassageList $list) {}

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'status' => ['nullable', Rule::in([Passage::TO_EVALUATE, Passage::EVALUATED])],
            'filiere_id' => ['nullable', 'integer', 'min:1'],
            'campus_id' => ['nullable', 'integer', 'min:1'],
            'outcome' => ['nullable', Rule::in([...array_keys(Evaluation::OUTCOMES), CompanyPassageList::OUTCOME_NONE])],
            'view' => ['nullable', Rule::in(['passages', 'learners'])],
        ]);
        $view = $data['view'] ?? 'passages';
        $filters = array_filter([
            'status' => $data['status'] ?? null,
            'filiere_id' => isset($data['filiere_id']) ? (int) $data['filiere_id'] : null,
            'campus_id' => isset($data['campus_id']) ? (int) $data['campus_id'] : null,
            'outcome' => $data['outcome'] ?? null,
        ], fn ($value) => $value !== null);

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
