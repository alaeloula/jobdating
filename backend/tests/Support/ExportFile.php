<?php

namespace Tests\Support;

use OpenSpout\Reader\CSV\Options as CsvOptions;
use OpenSpout\Reader\CSV\Reader as CsvReader;
use OpenSpout\Reader\XLSX\Options as XlsxOptions;
use OpenSpout\Reader\XLSX\Reader as XlsxReader;

/**
 * Relecture d'un fichier d'export dans les tests (plan T-61 v1.4, § 2.5) : onglet → lignes (valeurs brutes).
 * Un CSV donne un seul onglet nommé `csv`. Les cellules vides deviennent `null`.
 */
final class ExportFile
{
    /** @return array<string, list<list<mixed>>> */
    public static function read(string $path): array
    {
        $isXlsx = str_ends_with($path, '.xlsx');
        $reader = $isXlsx
            ? new XlsxReader(new XlsxOptions(SHOULD_PRESERVE_EMPTY_ROWS: true))
            : new CsvReader(new CsvOptions(SHOULD_PRESERVE_EMPTY_ROWS: true, FIELD_DELIMITER: ';'));
        $reader->open($path);
        $sheets = [];
        try {
            foreach ($reader->getSheetIterator() as $sheet) {
                $rows = [];
                foreach ($sheet->getRowIterator() as $row) {
                    $rows[] = array_map(fn ($v) => $v === '' ? null : $v, $row->toArray());
                }
                $sheets[$isXlsx ? $sheet->getName() : 'csv'] = $rows;
            }
        } finally {
            $reader->close();
        }

        return $sheets;
    }

    /**
     * Relit un classeur Excel reçu en octets. Le fichier créé par `tempnam()` est RENOMMÉ en `.xlsx` (le lecteur
     * exige l'extension) puis toujours supprimé : rien ne reste, même vide (4e contre-revue du code T-61, constat 1).
     *
     * @return array<string, list<list<mixed>>>
     */
    public static function readXlsxBytes(string $content): array
    {
        $created = tempnam(sys_get_temp_dir(), 'export');
        if ($created === false) {
            throw new \RuntimeException('Fichier temporaire de test impossible à créer.');
        }
        $file = $created.'.xlsx';
        try {
            if (! rename($created, $file)) {
                throw new \RuntimeException('Fichier temporaire de test impossible à renommer.');
            }
            file_put_contents($file, $content);

            return self::read($file);
        } finally {
            @unlink($created);
            @unlink($file);
        }
    }

    /**
     * Lignes d'un tableau : après l'en-tête (Excel : 1re ligne ; CSV : 3 mentions + ligne vide + en-tête).
     *
     * @param  list<list<mixed>>  $rows
     * @return array{header: list<mixed>, rows: list<list<mixed>>}
     */
    public static function table(array $rows, bool $csv = false): array
    {
        $offset = $csv ? 4 : 0;

        return ['header' => $rows[$offset], 'rows' => array_slice($rows, $offset + 1)];
    }
}
