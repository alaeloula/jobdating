<?php

namespace App\Http\Resources;

use App\Models\Learner;
use App\Models\Passage;
use App\Services\Evaluations\EvaluationForm;
use App\Services\Passages\PassageService;
use App\Services\Stats\StatsService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Passage ouvert par l'administrateur pour le corriger (T-43). Ni CV, ni CNIE, ni e-mail de l'apprenant.
 *
 * @mixin Passage
 */
class PassageCorrectionResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        /** @var Passage $passage */
        $passage = $this->resource;
        $passage->loadMissing(['event', 'company', 'evaluation', 'learner.user', 'learner.campus', 'learner.schoolClass.filiere']);

        return [
            'id' => $passage->id,
            'status' => $passage->status,
            'started_at' => $passage->started_at->toIso8601String(),
            'start_time_known' => $passage->start_time_known,
            'ended_at' => $passage->ended_at?->toIso8601String(),
            'admin_mention' => $passage->adminMention(),
            'cancelled_by_admin' => $passage->cancelled_by_admin,
            'can_write' => PassageService::isCorrectable($passage->event) && ! $passage->isCancelled(),
            'event' => ['id' => $passage->event_id, 'name' => $passage->event->fullName(), 'date' => $passage->event->date->toDateString(), 'archived' => $passage->event->isArchived()],
            'company' => ['id' => $passage->company_id, 'name' => $passage->company->name],
            'learner' => self::learner($passage->learner),
            'learner_changed_at' => $passage->learner_changed_at?->toIso8601String(),
            'evaluation' => $passage->evaluation === null ? null : (new EvaluationResource($passage->evaluation))->resolve($request),
            // Le dernier recruteur choisi par l'entreprise n'est pas proposé d'office à l'administrateur.
            'options' => ['last_recruiter_id' => null] + EvaluationForm::options($passage->company),
        ];
    }

    /** @return array<string, mixed> */
    public static function learner(Learner $learner): array
    {
        $user = $learner->user;

        return [
            'id' => $learner->id,
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'filiere' => $learner->schoolClass->filiere->displayLabel(),
            'class' => $learner->schoolClass->name,
            'campus' => $learner->campus->displayLabel(),
            'account' => StatsService::accountState($user->deleted_at, $user->deactivated_at),
        ];
    }
}
