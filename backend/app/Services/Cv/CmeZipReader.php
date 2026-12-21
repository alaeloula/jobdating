<?php

namespace App\Services\Cv;

use App\Support\Cnie;
use ZipArchive;

/**
 * Lecture et RÉCONCILIATION d'une réponse de lot de la plateforme CME (plan T-22 v1.2, § 2.2 ; revue
 * Codex, constats 2 et 5). Le manifeste est lu d'abord ; toute ambiguïté rend le paquet entier
 * incohérent AVANT la moindre adoption ; l'identité n'est jamais tirée du nom d'un PDF.
 */
final class CmeZipReader
{
    public const MAX_ENTRIES = 101;

    public const MANIFEST = 'manifest.json';

    public const MANIFEST_MAX_BYTES = 1024 * 1024;

    public const ENTRY_MAX_BYTES = 5 * 1024 * 1024;

    public const TOTAL_MAX_BYTES = 300 * 1024 * 1024;

    /** Clé normalisée d'un couple (CNIE sans espaces, e-mail en minuscules sans espaces). */
    public static function key(string $cnie, string $email): string
    {
        return Cnie::normalize($cnie).'|'.mb_strtolower((string) preg_replace('/\s+/u', '', $email));
    }

    /**
     * @param  list<string>  $sentKeys  clés des couples envoyés (uniques)
     * @return array<string, string|null> par clé envoyée : nom de l'entrée du PDF, ou null (absent)
     *
     * @throws CmeUnavailable réponse invalide ou incohérente (paquet entier)
     */
    public function reconcile(string $zipPath, array $sentKeys): array
    {
        $zip = $this->open($zipPath);
        try {
            $entries = $this->checkEntries($zip);
            $manifest = $this->manifest($zip, $entries);
        } finally {
            $zip->close();
        }

        $sent = array_flip($sentKeys);
        $result = [];
        $files = [];
        foreach ($manifest['included'] as $row) {
            $key = self::key($row['cnie'], $row['email']);
            $file = $row['file'] ?? null;
            if (! isset($sent[$key]) || array_key_exists($key, $result) || ! is_string($file)
                || ! isset($entries[$file]) || $file === self::MANIFEST || isset($files[$file])) {
                throw new CmeUnavailable(CmeUnavailable::INVALID_RESPONSE);
            }
            $files[$file] = true;
            $result[$key] = $file;
        }
        foreach ($manifest['missing'] as $row) {
            $key = self::key($row['cnie'], $row['email']);
            if (! isset($sent[$key]) || array_key_exists($key, $result)) {
                throw new CmeUnavailable(CmeUnavailable::INVALID_RESPONSE);
            }
            $result[$key] = null;
        }

        return $result;
    }

    /** Octets d'un PDF du zip, lus avec une borne effective (pas seulement la taille annoncée). */
    public function read(string $zipPath, string $entry): string
    {
        $zip = $this->open($zipPath);
        try {
            $stream = $zip->getStream($entry);
            if ($stream === false) {
                throw new CmeUnavailable(CmeUnavailable::INVALID_RESPONSE);
            }
            $data = '';
            while (! feof($stream) && strlen($data) <= self::ENTRY_MAX_BYTES) {
                $data .= (string) fread($stream, 1024 * 1024);
            }
            fclose($stream);
            if (strlen($data) > self::ENTRY_MAX_BYTES) {
                throw new CmeUnavailable(CmeUnavailable::INVALID_RESPONSE);
            }

            return $data;
        } finally {
            $zip->close();
        }
    }

    private function open(string $zipPath): ZipArchive
    {
        $zip = new ZipArchive;
        if ($zip->open($zipPath, ZipArchive::RDONLY) !== true) {
            throw new CmeUnavailable(CmeUnavailable::INVALID_RESPONSE);
        }

        return $zip;
    }

    /**
     * Entrées : nombre, noms (uniques, sans chemin), chiffrement, tailles annoncées.
     *
     * @return array<string, true>
     */
    private function checkEntries(ZipArchive $zip): array
    {
        if ($zip->numFiles < 1 || $zip->numFiles > self::MAX_ENTRIES) {
            throw new CmeUnavailable(CmeUnavailable::INVALID_RESPONSE);
        }
        $names = [];
        $total = 0;
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $stat = $zip->statIndex($i);
            if ($stat === false) {
                throw new CmeUnavailable(CmeUnavailable::INVALID_RESPONSE);
            }
            $name = (string) $stat['name'];
            $limit = $name === self::MANIFEST ? self::MANIFEST_MAX_BYTES : self::ENTRY_MAX_BYTES;
            if (! self::safeName($name) || isset($names[$name]) || (int) $stat['encryption_method'] !== 0 || (int) $stat['size'] > $limit) {
                throw new CmeUnavailable(CmeUnavailable::INVALID_RESPONSE);
            }
            $total += (int) $stat['size'];
            $names[$name] = true;
        }
        if ($total > self::TOTAL_MAX_BYTES) {
            throw new CmeUnavailable(CmeUnavailable::TOO_LARGE);
        }

        return $names;
    }

    /**
     * @param  array<string, true>  $entries
     * @return array{included: list<array{cnie: string, email: string, file?: mixed}>, missing: list<array{cnie: string, email: string}>}
     */
    private function manifest(ZipArchive $zip, array $entries): array
    {
        if (! isset($entries[self::MANIFEST])) {
            throw new CmeUnavailable(CmeUnavailable::INVALID_RESPONSE);
        }
        $raw = $zip->getFromName(self::MANIFEST, self::MANIFEST_MAX_BYTES + 1);
        $data = is_string($raw) && strlen($raw) <= self::MANIFEST_MAX_BYTES ? json_decode($raw, true) : null;
        if (! is_array($data) || ! is_array($data['included'] ?? null) || ! is_array($data['missing'] ?? null)
            || ! array_is_list($data['included']) || ! array_is_list($data['missing'])) {
            throw new CmeUnavailable(CmeUnavailable::INVALID_RESPONSE);
        }
        foreach ([...$data['included'], ...$data['missing']] as $row) {
            if (! is_array($row) || ! is_string($row['cnie'] ?? null) || ! is_string($row['email'] ?? null)) {
                throw new CmeUnavailable(CmeUnavailable::INVALID_RESPONSE);
            }
        }

        /** @var array{included: list<array{cnie: string, email: string, file?: mixed}>, missing: list<array{cnie: string, email: string}>} $data */
        return $data;
    }

    /** Nom d'entrée sûr : non vide, sans `/`, `\`, `..` ni caractère de contrôle (rejeté, jamais corrigé). */
    private static function safeName(string $name): bool
    {
        return $name !== '' && ! str_contains($name, '/') && ! str_contains($name, '\\') && ! str_contains($name, '..')
            && preg_match('/[\x00-\x1F\x7F]/', $name) !== 1;
    }
}
