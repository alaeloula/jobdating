<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\Agreements\PartnershipAgreementService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** Conventions de partenariat (T-66, T-69 ; DECISIONS 21/12 et 30/12). Rôles et permission vérifiés par les routes. */
class PartnershipAgreementController extends Controller
{
    public function __construct(private readonly PartnershipAgreementService $agreements) {}

    public function index(): JsonResponse
    {
        return response()->json($this->agreements->overview());
    }

    /** 201 (case cochée) ou 200 (déjà cochée : convention existante). */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'event_id' => ['required', 'integer', 'min:1'],
            'company_id' => ['required', 'integer', 'min:1'],
        ]);
        $agreement = $this->agreements->sign((int) $data['event_id'], (int) $data['company_id'], $this->user($request));

        return response()->json(['data' => PartnershipAgreementService::present($agreement)], $agreement->wasRecentlyCreated ? 201 : 200);
    }

    public function destroy(Request $request, int $convention): Response
    {
        $this->agreements->unsign($convention, $this->user($request));

        return response()->noContent();
    }

    private function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
