<?php

namespace App\Http\Middleware;

use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Cookie;

/**
 * Contrôle CSRF de Laravel, inchangé, avec un cookie au nom propre à JobDating.
 *
 * Un autre site Laravel du même domaine parent peut poser « XSRF-TOKEN » pour tous les sous-domaines :
 * le navigateur envoie alors deux cookies du même nom, l'écran lit le mauvais et toute écriture finit en 419.
 */
class VerifyCsrfCookie extends ValidateCsrfToken
{
    /** Même nom dans `frontend/src/lib/api.ts` et `loadtest/charge.mjs`. */
    public const COOKIE = 'JOBDATING-XSRF';

    /**
     * @param  Request  $request
     * @param  array<string, mixed>  $config
     */
    protected function newCookie($request, $config): Cookie
    {
        $cookie = parent::newCookie($request, $config);

        return new Cookie(
            self::COOKIE,
            $cookie->getValue(),
            $cookie->getExpiresTime(),
            $cookie->getPath(),
            $cookie->getDomain(),
            $cookie->isSecure(),
            $cookie->isHttpOnly(),
            $cookie->isRaw(),
            $cookie->getSameSite(),
            $cookie->isPartitioned(),
        );
    }
}
