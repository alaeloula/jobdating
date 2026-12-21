<?php

namespace App\Support\E2e;

use Illuminate\Support\Facades\DB;

final class MysqlProbe implements DatabaseProbe
{
    public function currentDatabase(string $connection): ?string
    {
        $value = DB::connection($connection)->selectOne('SELECT DATABASE() AS name')?->name;

        return is_string($value) ? $value : null;
    }

    public function visibleDatabases(string $connection): array
    {
        return array_values(array_map(fn (object $row) => (string) (array_values((array) $row)[0] ?? ''), DB::connection($connection)->select('SHOW DATABASES')));
    }
}
