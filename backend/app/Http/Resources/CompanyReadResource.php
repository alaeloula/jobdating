<?php

namespace App\Http\Resources;

use App\Models\Company;
use App\Models\CompanyRecruiter;
use App\Models\Referentials\Competence;
use App\Models\Referentials\Filiere;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Fiche entreprise en CONSULTATION pour la Direction (CDC 3.1, plan T-62 v1.3, § 2.2). Liste blanche :
 * aucune donnée du compte (identifiant de connexion, état, identifiants). Toute nouvelle colonne de
 * `CompanyResource` doit être ajoutée ici explicitement, si la Direction doit la voir.
 *
 * @mixin Company
 */
class CompanyReadResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var Company $company */
        $company = $this->resource;

        return [
            'id' => $company->id,
            'name' => $company->name,
            'sector' => $company->sector !== null
                ? ['id' => $company->sector->id, 'label' => $company->sector->label, 'active' => $company->sector->active]
                : null,
            'description' => $company->description,
            'website' => $company->website,
            'contact_name' => $company->contact_name,
            'contact_email' => $company->contact_email,
            'has_logo' => $company->logo_path !== null,
            'filieres' => $company->filieres->map(fn (Filiere $f) => ['id' => $f->id, 'label' => $f->displayLabel(), 'active' => $f->active])->values(),
            'competences' => $company->competences->map(fn (Competence $c) => ['id' => $c->id, 'label' => $c->label, 'active' => $c->active])->values(),
            // Tout le carnet des recruteurs (décision 9 du plan, 17/12).
            'recruiters' => $company->recruiters->map(fn (CompanyRecruiter $r) => [
                'id' => $r->id, 'name' => $r->name, 'email' => $r->email, 'phone' => $r->phone, 'job_title' => $r->job_title,
            ])->values(),
        ];
    }
}
