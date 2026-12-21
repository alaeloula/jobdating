<?php

namespace App\Http\Middleware;

use App\Enums\Permission;
use App\Enums\Role;
use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Lecture des entreprises (liste et fiche ; plan T-62 v1.3, § 2.2). Deux voies :
 * - gestion : `companies.manage` ou `companies.profiles.manage` (administrateur, CME) → fiche complète ;
 * - consultation : rôle Direction ET `companies.view` (CDC 3.1) → fiche sans aucune donnée du compte.
 * L'entreprise et l'apprenant, qui ont `companies.view` pour leur propre périmètre, restent refusés (rôle).
 * La voie retenue est transmise au contrôleur (attribut `companies.projection`).
 */
class CompaniesReadAccess
{
    public const ATTRIBUTE = 'companies.projection';

    public const MANAGE = 'manage';

    public const READ = 'read';

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        abort_unless($user instanceof User, 403);

        $projection = match (true) {
            $user->can(Permission::CompaniesManage->value), $user->can(Permission::CompaniesProfilesManage->value) => self::MANAGE,
            $user->hasRole(Role::Direction->value) && $user->can(Permission::CompaniesView->value) => self::READ,
            default => null,
        };
        abort_if($projection === null, 403);
        $request->attributes->set(self::ATTRIBUTE, $projection);

        return $next($request);
    }
}
