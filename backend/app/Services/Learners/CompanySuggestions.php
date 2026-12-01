<?php

namespace App\Services\Learners;

use App\Models\Learner;
use App\Models\Referentials\Competence;
use App\Models\Referentials\Filiere;
use Illuminate\Support\Facades\DB;

/**
 * Suggestions « Suggérée pour vous » (plan T-45 v1.1 ; DECISIONS du 16/11, 19/11 et 01/12).
 *
 * Une entreprise est suggérée si ses profils recherchés contiennent la filière ACTIVE de la classe de
 * l'apprenant OU au moins une de ses compétences ACTIVES. Chaque critère désactivé disparaît seul ;
 * l'autre branche du « OU » reste. Seule l'INTERSECTION est renvoyée (décision 5) : jamais le reste du
 * profil recherché de l'entreprise. Quatre requêtes au plus, quel que soit le nombre d'entreprises.
 */
final class CompanySuggestions
{
    /**
     * @param  list<int>  $companyIds  entreprises DÉJÀ autorisées pour cet apprenant (liste de « Ma journée »)
     * @return array<int, array{filiere: string|null, competences: list<string>}> entreprises suggérées seulement
     */
    public function for(Learner $learner, array $companyIds): array
    {
        if ($companyIds === []) {
            return [];
        }

        /** @var Filiere|null $filiere filière ACTUELLE de la classe, seulement si active */
        $filiere = Filiere::query()->select('filieres.*')
            ->join('classes', 'classes.filiere_id', '=', 'filieres.id')
            ->where('classes.id', $learner->class_id)
            ->where('filieres.active', true)
            ->first();

        $competences = Competence::query()->select('competences.*')
            ->join('learner_competence', 'learner_competence.competence_id', '=', 'competences.id')
            ->where('learner_competence.learner_id', $learner->id)
            ->where('competences.active', true)
            ->get()->keyBy('id');

        /** @var array<int, array{filiere: string|null, competences: list<string>}> $reasons */
        $reasons = [];
        if ($filiere !== null) {
            $byFiliere = DB::table('company_filiere')->whereIn('company_id', $companyIds)->where('filiere_id', $filiere->id)->pluck('company_id');
            foreach ($byFiliere as $companyId) {
                $reasons[(int) $companyId] = ['filiere' => $filiere->displayLabel(), 'competences' => []];
            }
        }
        if ($competences->isNotEmpty()) {
            $rows = DB::table('company_competence')->whereIn('company_id', $companyIds)->whereIn('competence_id', $competences->keys()->all())->get(['company_id', 'competence_id']);
            foreach ($rows as $row) {
                $companyId = (int) $row->company_id;
                $reasons[$companyId] ??= ['filiere' => null, 'competences' => []];
                /** @var Competence $competence */
                $competence = $competences->get((int) $row->competence_id);
                $reasons[$companyId]['competences'][] = $competence->displayLabel();
            }
        }
        foreach ($reasons as $companyId => $reason) {
            $labels = $reason['competences'];
            sort($labels, SORT_STRING | SORT_FLAG_CASE);
            $reasons[$companyId]['competences'] = $labels;
        }

        return $reasons;
    }
}
