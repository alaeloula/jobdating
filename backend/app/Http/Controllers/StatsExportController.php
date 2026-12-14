<?php

namespace App\Http\Controllers;

use App\Enums\Permission;
use App\Http\Requests\StatsRequest;
use App\Models\User;
use App\Services\Exports\ExportOutdated;
use App\Services\Exports\ExportRunner;
use App\Services\Exports\StatsExport;
use App\Services\Stats\StatsService;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

/**
 * Export des statistiques (STAT-05 ; plan T-61 v1.4, § 2.4). Rôle administrateur ou CME et `exports.create`
 * vérifiés par la route ; ici, les permissions de CHAQUE vue incluse (cumul pour l'Excel complet) : un export
 * n'est jamais plus permissif que l'écran (RG-EXP-03). Mêmes filtres que l'écran (`StatsRequest`).
 */
class StatsExportController extends Controller
{
    /** Permissions exigées par vue (tableau 2.4). */
    public const PERMISSIONS = [
        'complet' => [Permission::DashboardGlobal, Permission::StatsCompanies, Permission::StatsLearners, Permission::EvaluationsView],
        'passages' => [Permission::DashboardGlobal, Permission::StatsLearners, Permission::EvaluationsView],
        'companies' => [Permission::StatsCompanies],
        'learners' => [Permission::StatsLearners],
    ];

    public function __construct(private readonly StatsService $stats, private readonly ExportRunner $runner) {}

    public function export(StatsRequest $request): Response
    {
        $data = $request->validate([
            'format' => ['required', Rule::in(['xlsx', 'csv'])],
            'view' => ['nullable', 'required_if:format,csv', Rule::in(StatsExport::VIEWS)],
            'tab' => ['nullable', Rule::in(['companies', 'learners'])],
            // Événement courant affiché par l'écran (sans événement choisi) : refus 409 s'il a changé.
            'current_event_id' => ExportOutdated::RULE,
        ], [
            'format.*' => 'Format d’export inconnu.',
            'view.*' => 'Vue d’export inconnue.',
            'tab.in' => 'Onglet inconnu.',
            'current_event_id.*' => 'Événement affiché invalide.',
        ]);

        $view = $data['format'] === 'xlsx' ? 'complet' : (string) $data['view'];
        /** @var User $user */
        $user = $request->user();
        foreach (self::PERMISSIONS[$view] as $permission) {
            abort_unless($user->can($permission->value), 403, 'Vous n’avez pas accès à cet export.');
        }

        // Tri de la liste affichée à l'écran : appliqué à la vue correspondante du fichier.
        $sort = (string) $request->input('sort', '');
        $direction = (string) $request->input('direction', '');
        $tab = $view === 'complet' ? ($data['tab'] ?? null) : $view;
        // Tri valable pour l'onglet exporté seulement, comme la liste correspondante (revue T-61, constat 6).
        $allowed = match ($tab) {
            'companies' => StatsService::COMPANY_SORTS,
            'learners' => StatsService::LEARNER_SORTS,
            default => [],
        };
        if ($sort !== '' && ! in_array($sort, $allowed, true)) {
            throw ValidationException::withMessages(['sort' => 'Tri inconnu pour cette vue.']);
        }
        $companySort = $tab === 'companies' && $sort !== '' ? $sort : 'passages';
        $learnerSort = $tab === 'learners' && $sort !== '' ? $sort : 'name';

        // Paramètres validés seulement : les filtres (événement courant compris) sont construits dans l'instantané.
        $definition = new StatsExport(
            $this->stats, $request->validated(), $data['format'], $data['format'] === 'csv' ? $view : null,
            $companySort, $tab === 'companies' && $direction === 'asc' ? 'asc' : 'desc',
            $learnerSort, $tab === 'learners' && $direction === 'desc' ? 'desc' : 'asc',
            $data['current_event_id'] ?? null,
        );

        return $this->runner->download($definition, $user, $request);
    }
}
