<?php

namespace App\Http\Controllers;

use App\Models\PartnershipAgreement;
use App\Models\User;
use App\Services\Agreements\PartnershipAgreementService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** Conventions de partenariat (T-66 ; DECISIONS 16/12 et 21/12). Rôles et permission vérifiés par les routes. */
class PartnershipAgreementController extends Controller
{
    public function __construct(private readonly PartnershipAgreementService $agreements) {}

    public function index(): JsonResponse
    {
        return response()->json($this->agreements->overview());
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'event_id' => ['required', 'integer', 'min:1'],
            'company_id' => ['required', 'integer', 'min:1'],
        ] + $this->contentRules(), $this->messages());
        $agreement = $this->agreements->create((int) $data['event_id'], (int) $data['company_id'], $data['signed_on'], $data['remark'] ?? null, $this->user($request));

        return response()->json(['data' => PartnershipAgreementService::present($agreement)], 201);
    }

    public function update(Request $request, int $convention): JsonResponse
    {
        $data = $request->validate(['revision' => ['required', 'integer', 'min:1']] + $this->contentRules(), $this->messages());
        $agreement = $this->agreements->update($convention, (int) $data['revision'], $data['signed_on'], $data['remark'] ?? null, $this->user($request));

        return response()->json(['data' => PartnershipAgreementService::present($agreement)]);
    }

    public function destroy(Request $request, int $convention): Response
    {
        $data = $request->validate(['revision' => ['required', 'integer', 'min:1']], $this->messages());
        $this->agreements->delete($convention, (int) $data['revision'], $this->user($request));

        return response()->noContent();
    }

    /** @return array<string, list<string>> `remark` toujours envoyée : une correction ne l'efface jamais par oubli. */
    private function contentRules(): array
    {
        return [
            // Borne basse : « 26 » saisi pour l'année donne 0026 dans un champ de date.
            'signed_on' => ['required', 'date_format:Y-m-d', 'after_or_equal:2000-01-01'],
            'remark' => ['present', 'nullable', 'string', 'max:'.PartnershipAgreement::REMARK_MAX],
        ];
    }

    /** @return array<string, string> */
    private function messages(): array
    {
        return [
            'company_id.required' => 'Choisissez une entreprise.',
            'signed_on.required' => 'Indiquez la date de signature.',
            'signed_on.date_format' => 'La date de signature n’est pas valide.',
            'signed_on.after_or_equal' => 'La date de signature n’est pas valide.',
            'remark.max' => 'La remarque ne peut pas dépasser '.PartnershipAgreement::REMARK_MAX.' caractères.',
        ];
    }

    private function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
