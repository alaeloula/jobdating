<?php

namespace App\Services\Companies;

use App\Models\Learner;
use App\Models\User;
use App\Services\Learners\LearnerFilters;
use App\Services\Passages\CompanyMeetings;
use Illuminate\Pagination\LengthAwarePaginator;

/**
 * Apprenants visibles par l'entreprise connectée (ENT-02, plan T-23 v1.1, § 2.2), selon le périmètre
 * commun `CompanyLearnerScope` (T-24).
 *
 * Tout est déduit du compte : son entreprise, l'événement COURANT (décision du 23/11) et sa
 * participation. Aucun identifiant reçu n'élargit le périmètre. Liste ouverte avant, pendant et
 * après le jour J tant que l'événement reste courant (DECISIONS du 30/11, écart avec RG-ENT-01).
 */
final class CompanyLearnerDirectory
{
    public const PER_PAGE = 50;

    public function __construct(private readonly CompanyLearnerScope $scope) {}

    /**
     * @param  array{search?: string, cv?: string, campus_id?: int, promotion_id?: int, class_id?: int, filiere_id?: int}  $filters  paramètres VALIDÉS seulement
     * @return array{state: 'open', context: array{id: int, name: string, date: string, location: string, floor: string|null, table_label: string|null}, page: LengthAwarePaginator<int, Learner>}|array{state: 'not_participating'}
     */
    public function list(User $viewer, array $filters, int $page): array
    {
        $company = $this->scope->company($viewer);
        abort_if($company === null, 403);
        $context = $this->scope->context($company);
        if ($context === null) {
            return ['state' => 'not_participating'];
        }

        // Statut imposé (comptes actifs) ; jamais de filtre de compétence ni de recherche par CNIE.
        $query = (new LearnerFilters($filters + ['status' => 'actif'], $viewer))->query()
            ->participatingIn($context['id'])
            ->with(['user', 'campus', 'promotion', 'schoolClass.filiere'])
            ->withExists('cv')
            // « Rencontré × n » (T-30) : passages non annulés de CETTE entreprise, une sous-requête.
            ->withCount(['passages as meetings' => CompanyMeetings::constraint($context['id'], $company->id)])
            ->orderBy('users.last_name')->orderBy('users.first_name')->orderBy('learners.id');

        return ['state' => 'open', 'context' => $context, 'page' => $query->paginate(self::PER_PAGE, page: $page)];
    }
}
