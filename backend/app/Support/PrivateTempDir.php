<?php

namespace App\Support;

use Illuminate\Support\Facades\File;

/**
 * Dossier temporaire privé alloué par `PrivateTemp::allocate()`. Son propriétaire (préparation, puis envoi
 * de la réponse) appelle `release()` une fois ; les appels suivants sont sans effet.
 */
final class PrivateTempDir
{
    private bool $released = false;

    public function __construct(public readonly string $path) {}

    public function file(string $name): string
    {
        return $this->path.DIRECTORY_SEPARATOR.$name;
    }

    public function release(): void
    {
        if ($this->released) {
            return;
        }
        $this->released = true;
        File::deleteDirectory($this->path);
    }

    public function exists(): bool
    {
        return is_dir($this->path);
    }
}
