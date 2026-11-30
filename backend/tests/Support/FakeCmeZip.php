<?php

namespace Tests\Support;

use ZipArchive;

/** Réponse de lot FICTIVE de la plateforme CME (zip + manifest.json), construite par les tests. */
final class FakeCmeZip
{
    /**
     * @param  array<string, mixed>|string  $manifest  tableau encodé en JSON, ou contenu brut
     * @param  array<string, string>  $files  nom d'entrée → contenu
     */
    public static function build(array|string $manifest, array $files): string
    {
        $path = (string) tempnam(sys_get_temp_dir(), 'cme-zip');
        $zip = new ZipArchive;
        $zip->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE);
        if ($manifest !== '') {
            $zip->addFromString('manifest.json', is_string($manifest) ? $manifest : (string) json_encode($manifest));
        }
        foreach ($files as $name => $content) {
            $zip->addFromString($name, $content);
        }
        $zip->close();
        $bytes = (string) file_get_contents($path);
        unlink($path);

        return $bytes;
    }

    /**
     * Réponse « normale » : chaque couple envoyé est inclus avec un PDF fictif, sauf ceux de `$missing`.
     *
     * @param  list<array{cnie: string, email: string}>  $students
     * @param  list<string>  $missing  CNIE absentes
     */
    public static function forStudents(array $students, array $missing = []): string
    {
        $included = [];
        $absent = [];
        $files = [];
        foreach ($students as $s) {
            if (in_array($s['cnie'], $missing, true)) {
                $absent[] = ['cnie' => $s['cnie'], 'email' => $s['email']];

                continue;
            }
            $file = $s['cnie'].'-Fictif.pdf';
            $included[] = ['cnie' => $s['cnie'], 'email' => $s['email'], 'file' => $file];
            $files[$file] = FakePdf::classic('CV fictif '.$s['cnie']);
        }

        return self::build(['included' => $included, 'missing' => $absent], $files);
    }
}
