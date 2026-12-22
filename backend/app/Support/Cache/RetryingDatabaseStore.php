<?php

namespace App\Support\Cache;

use Closure;
use Illuminate\Cache\DatabaseStore;
use Illuminate\Database\QueryException;

/**
 * Cache en base qui rejoue une écriture victime d'un interblocage MySQL (1213) (T-51).
 *
 * Les compteurs des limites (connexion, liens, exports) sont dans la table `cache`. Quand beaucoup de personnes
 * se connectent au même instant depuis la même adresse, MySQL peut annuler l'une des écritures : sans reprise,
 * cette personne recevait une erreur 500. L'écriture annulée n'a rien enregistré : la rejouer compte UNE fois.
 *
 * Jamais dans une transaction ouverte par l'appelant : MySQL l'a annulée en entier, c'est à elle de se rejouer.
 */
class RetryingDatabaseStore extends DatabaseStore
{
    public const ATTEMPTS = 5;

    private const DEADLOCK = 1213;

    /** @param  array<string, mixed>  $values */
    public function putMany(array $values, $seconds)
    {
        return $this->retrying(fn () => parent::putMany($values, $seconds));
    }

    public function add($key, $value, $seconds)
    {
        return $this->retrying(fn () => parent::add($key, $value, $seconds));
    }

    protected function incrementOrDecrement($key, $value, Closure $callback)
    {
        return $this->retrying(fn () => parent::incrementOrDecrement($key, $value, $callback));
    }

    /** @param  array<int, string>  $keys */
    protected function forgetMany(array $keys)
    {
        return $this->retrying(fn () => parent::forgetMany($keys));
    }

    /** @param  array<int, string>  $keys */
    protected function forgetManyIfExpired(array $keys, bool $prefixed = false)
    {
        return $this->retrying(fn () => parent::forgetManyIfExpired($keys, $prefixed));
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $operation
     * @return T
     */
    private function retrying(Closure $operation): mixed
    {
        for ($attempt = 1; ; $attempt++) {
            try {
                return $operation();
            } catch (QueryException $e) {
                if ($attempt >= self::ATTEMPTS || (int) ($e->errorInfo[1] ?? 0) !== self::DEADLOCK || $this->connection->transactionLevel() > 0) {
                    throw $e;
                }
                usleep(random_int(2, 10) * 1000 * $attempt); // attente courte et inégale : les deux ne repartent pas ensemble
            }
        }
    }
}
