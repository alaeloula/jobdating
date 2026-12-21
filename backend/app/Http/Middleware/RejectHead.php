<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Routes d'export (plan T-61 v1.4, décision 11 ; revue du code, constat 7) : HEAD refusé (405) AVANT toute
 * validation de paramètres et toute préparation. Laravel accepte sinon HEAD sur toute route GET.
 */
class RejectHead
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->isMethod('HEAD')) {
            return new JsonResponse(['message' => 'Méthode non autorisée.'], 405, ['Allow' => 'GET']);
        }

        return $next($request);
    }
}
