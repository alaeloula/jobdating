<?php

namespace App\Services\FollowUps;

use App\Models\Passage;
use App\Models\PassageFollowUp;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Base UNIQUE du suivi des passages (T-44 ; plan v1.2, § 2.2, décisions 4, 14, 15, 16) : liste, compteurs,
 * bandeau, export et commande des rappels partent de ces requêtes et de ces expressions, jamais d'une copie.
 *
 * - passages ANNULÉS compris ; une ligne par passage (jointures EXTERNES sur l'évaluation et le suivi, une
 *   évaluation et un suivi au plus par passage) ;
 * - aucune jointure sur les recruteurs : le recruteur est facultatif (décision 15) et ne filtre jamais rien.
 */
final class FollowUpQuery
{
    /** Statut de suivi effectif (décision 4) : enregistré, sinon « Abandonné » si annulé, sinon « En cours ». */
    public const EFFECTIVE_STATUS = "COALESCE(f.status, CASE WHEN p.status = '".Passage::CANCELLED."' THEN '"
        .PassageFollowUp::ABANDONED."' ELSE '".PassageFollowUp::IN_PROGRESS."' END)";

    /** Choix du jour J (décision 14) : l'annulation d'abord, puis la suite envisagée, sinon `none`. */
    public const DAY_CHOICE = "CASE WHEN p.status = '".Passage::CANCELLED."' THEN '".FollowUpFilters::DAY_CANCELLED
        ."' ELSE COALESCE(e.outcome, '".FollowUpFilters::DAY_NONE."') END";

    /** Entretien complémentaire demandé (décision 13) : jamais pour un passage annulé (son évaluation ne compte plus). */
    public const FOLLOWUP_REQUESTED = "(p.status <> '".Passage::CANCELLED."' AND COALESCE(e.followup_requested, 0) = 1)";

    /** Nombre de commentaires de suivi du passage. */
    public const COMMENTS_COUNT = '(SELECT COUNT(*) FROM passage_follow_up_comments c WHERE c.passage_id = p.id)';

    /**
     * Passages des événements choisis, sans autre filtre (bandeau, décision 16 ; commande des rappels).
     *
     * @param  list<int>  $eventIds
     */
    public static function forEvents(array $eventIds): Builder
    {
        return DB::table('passages as p')
            ->leftJoin('evaluations as e', 'e.passage_id', '=', 'p.id')
            ->leftJoin('passage_follow_ups as f', 'f.passage_id', '=', 'p.id')
            ->whereIn('p.event_id', $eventIds);
    }

    /** Passages de la sélection filtrée (liste, compteurs, export). */
    public static function filtered(FollowUpFilters $filters): Builder
    {
        $q = self::forEvents($filters->eventIds);

        if ($filters->statuses !== null) {
            $q->whereIn(DB::raw(self::EFFECTIVE_STATUS), $filters->statuses);
        }
        if ($filters->dayChoices !== null) {
            $q->whereIn(DB::raw(self::DAY_CHOICE), $filters->dayChoices);
        }
        if ($filters->followup !== null) {
            $filters->followup === FollowUpFilters::YES
                ? $q->whereRaw(self::FOLLOWUP_REQUESTED)
                : $q->whereRaw('NOT '.self::FOLLOWUP_REQUESTED);
        }
        if ($filters->opportunityTypeIds !== null) {
            $q->whereIn('f.opportunity_type_id', $filters->opportunityTypeIds);
        }
        if ($filters->companyIds !== null) {
            $q->whereIn('p.company_id', $filters->companyIds);
        }
        if ($filters->filiereIds !== null || $filters->campusIds !== null) {
            $learners = DB::table('learners as l')->select('l.id');
            if ($filters->campusIds !== null) {
                $learners->whereIn('l.campus_id', $filters->campusIds);
            }
            if ($filters->filiereIds !== null) {
                $learners->join('classes as cl', 'cl.id', '=', 'l.class_id')->whereIn('cl.filiere_id', $filters->filiereIds);
            }
            $q->whereIn('p.learner_id', $learners);
        }
        if ($filters->withComments !== null) {
            $exists = DB::table('passage_follow_up_comments as wc')->selectRaw('1')->whereColumn('wc.passage_id', 'p.id');
            $filters->withComments === FollowUpFilters::YES ? $q->whereExists($exists) : $q->whereNotExists($exists);
        }

        return $q;
    }
}
