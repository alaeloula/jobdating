<?php

namespace App\Services\Cv;

use App\Support\PrivateTemp;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Sleep;
use Throwable;

/**
 * Client HTTP de l'API des CV de la plateforme CME (plan T-22 v1.2, § 2.1 ; revue Codex, constats 4 à 6).
 *
 * - interrupteur, jeton et HTTPS contrôlés avant CHAQUE envoi (contre-revue, N3) ;
 * - redirections désactivées (une 3xx est une indisponibilité) ; TLS vérifié ;
 * - corps de la réponse écrit sur disque PENDANT la réception, interrompu au-delà de la limite ;
 * - 404 = absent (un apprenant) ou tous absents (lot), sans nouvel essai ;
 * - un seul nouvel essai après 2 s sur réseau, 429, 502, 503, 504 ; 401 / 403 sans nouvel essai ;
 * - erreurs : `CmeUnavailable` avec un code interne, jamais de contenu externe.
 */
final class HttpCmeCvClient implements CmeCvClient
{
    /** Un seul CV : 5 Mo plus la marge d'en-tête. */
    public const ONE_MAX_BYTES = 6 * 1024 * 1024;

    private const CHUNK = 1024 * 1024;

    /** Clé du conteneur pour un transport simulé, réservée aux tests. */
    public const TEST_HANDLER = 'cme_cv.test_http_handler';

    private const RETRY_STATUSES = [429, 502, 503, 504];

    public function fetchOne(string $cnie, string $email): ?string
    {
        return PrivateTemp::run(function (string $dir) use ($cnie, $email): ?string {
            $file = $this->send(['cnie' => $cnie, 'email' => $email], $dir.DIRECTORY_SEPARATOR.'cv.bin', self::ONE_MAX_BYTES);

            return $file === null ? null : (string) file_get_contents($file);
        });
    }

    public function fetchMany(array $students, string $directory): ?string
    {
        return $this->send(['students' => $students], $directory.DIRECTORY_SEPARATOR.'cvs.zip', (int) config('services.cme_cv.max_bytes'));
    }

    /**
     * @param  array<string, mixed>  $body
     */
    private function send(array $body, string $target, int $maxBytes): ?string
    {
        $attempt = 0;
        while (true) {
            $attempt++;
            if ($attempt === 2) {
                Sleep::for(2)->seconds();
            }
            // Revue Codex T-22, constat 4 : interrupteur, jeton et HTTPS relus juste avant CHAQUE envoi.
            [$url, $token] = $this->guard();
            @unlink($target);
            try {
                $pending = Http::withToken($token)
                    ->accept('application/pdf, application/zip, application/json')
                    ->timeout((int) config('services.cme_cv.timeout', 30))
                    ->withOptions(['allow_redirects' => false, 'verify' => true, 'stream' => true]);
                // Tests seulement : transport Guzzle simulé (la simulation de Laravel ne suit jamais les
                // redirections et ne prouverait donc pas leur refus). Jamais lié en production.
                if (app()->bound(self::TEST_HANDLER)) {
                    $pending->setHandler(app(self::TEST_HANDLER));
                }
                $response = $pending->post($url, $body);
            } catch (ConnectionException) {
                if ($attempt === 1) {
                    continue;
                }
                throw new CmeUnavailable(CmeUnavailable::UNAVAILABLE);
            } catch (Throwable) {
                throw new CmeUnavailable(CmeUnavailable::UNAVAILABLE);
            }

            $status = $response->status();
            if ($status === 404) {
                return null;
            }
            if ($status === 401 || $status === 403) {
                throw new CmeUnavailable(CmeUnavailable::ACCESS_DENIED);
            }
            if (in_array($status, self::RETRY_STATUSES, true) && $attempt === 1) {
                continue;
            }
            if ($status !== 200) {
                throw new CmeUnavailable(CmeUnavailable::UNAVAILABLE);
            }
            // Revue Codex T-22, constat 5 : une coupure PENDANT la réception (flux) compte dans le même
            // budget de deux tentatives ; fichier partiel effacé. Trop volumineux et disque : sans nouvel essai.
            if (! $this->copyBody($response, $target, $maxBytes)) {
                @unlink($target);
                if ($attempt === 1) {
                    continue;
                }
                throw new CmeUnavailable(CmeUnavailable::UNAVAILABLE);
            }

            return $target;
        }
    }

    /**
     * Interrupteur, jeton et HTTPS, relus à chaque envoi (configuration courante du processus).
     *
     * @return array{0: string, 1: string}
     */
    private function guard(): array
    {
        if (! (bool) config('services.cme_cv.enabled')) {
            throw new CmeUnavailable(CmeUnavailable::DISABLED);
        }
        $token = (string) config('services.cme_cv.token', '');
        $url = (string) config('services.cme_cv.url', '');
        if ($token === '' || ! str_starts_with($url, 'https://')) {
            throw new CmeUnavailable(CmeUnavailable::NOT_CONFIGURED);
        }

        return [$url, $token];
    }

    /**
     * Copie bornée du corps dans un fichier privé, même sans `Content-Length`. Renvoie `false` si la
     * LECTURE du flux échoue (coupure ou délai pendant la réception : nouvel essai possible) ; lève
     * `CmeUnavailable` pour une réponse trop volumineuse ou une erreur locale d'écriture (sans nouvel essai).
     */
    private function copyBody(Response $response, string $target, int $maxBytes): bool
    {
        $length = $response->header('Content-Length');
        if ($length !== '' && (int) $length > $maxBytes) {
            throw new CmeUnavailable(CmeUnavailable::TOO_LARGE);
        }
        $stream = $response->toPsrResponse()->getBody();
        $out = fopen($target, 'wb');
        if ($out === false) {
            throw new CmeUnavailable(CmeUnavailable::UNAVAILABLE);
        }
        $written = 0;
        try {
            while (true) {
                try {
                    if ($stream->eof()) {
                        return true;
                    }
                    $chunk = $stream->read(self::CHUNK);
                } catch (Throwable) {
                    return false;
                }
                $written += strlen($chunk);
                if ($written > $maxBytes) {
                    throw new CmeUnavailable(CmeUnavailable::TOO_LARGE);
                }
                if (fwrite($out, $chunk) !== strlen($chunk)) {
                    throw new CmeUnavailable(CmeUnavailable::UNAVAILABLE);
                }
            }
        } finally {
            fclose($out);
            try {
                $stream->close();
            } catch (Throwable) {
                // Flux déjà rompu : rien à libérer de plus.
            }
        }
    }
}
