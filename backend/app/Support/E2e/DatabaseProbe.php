<?php

namespace App\Support\E2e;

/** Questions posées à la base, seulement APRÈS validation des paramètres (plan T-34 v1.2, § 2.3). */
interface DatabaseProbe
{
    /** Base réellement utilisée par la connexion (`SELECT DATABASE()`). */
    public function currentDatabase(string $connection): ?string;

    /**
     * Bases visibles par le compte connecté.
     *
     * @return list<string>
     */
    public function visibleDatabases(string $connection): array;
}
