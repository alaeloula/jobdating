<?php

namespace App\Services\Evaluations;

use App\Models\CompanyRecruiter;

/** Projection d'un recruteur pour SA propre entreprise (RG-EVA-15) : jamais pour un apprenant. */
final class RecruiterView
{
    /** @return array{id: int, name: string|null, email: string|null, phone: string|null, job_title: string|null} */
    public static function of(CompanyRecruiter $recruiter): array
    {
        return [
            'id' => $recruiter->id,
            'name' => $recruiter->name,
            'email' => $recruiter->email,
            'phone' => $recruiter->phone,
            'job_title' => $recruiter->job_title,
        ];
    }
}
