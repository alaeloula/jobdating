<?php

namespace App\Services\Evaluations;

use App\Models\CompanyRecruiter;
use Illuminate\Http\JsonResponse;
use RuntimeException;

/** Recruteur déjà enregistré pour cette entreprise (même e-mail) : 422 avec le contact existant, à sélectionner. */
class RecruiterExistsException extends RuntimeException
{
    public function __construct(public readonly CompanyRecruiter $existing)
    {
        parent::__construct('Ce recruteur est déjà enregistré : il a été sélectionné.');
    }

    public function render(): JsonResponse
    {
        return response()->json([
            'message' => $this->getMessage(),
            'code' => 'recruiter_exists',
            'errors' => ['email' => [$this->getMessage()]],
            'recruiter' => RecruiterView::of($this->existing),
        ], 422);
    }
}
