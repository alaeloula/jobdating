<?php

namespace App\Services\Exports;

use OpenSpout\Common\Entity\Row;
use OpenSpout\Common\Entity\Style\Style;
use OpenSpout\Writer\XLSX\Options;
use OpenSpout\Writer\XLSX\Writer;

/**
 * Excel (plan T-61 v1.4, décisions 2, 14 et 15) : onglet « Filtres appliqués » puis un onglet par tableau,
 * en-têtes en gras ; noms d'onglets sûrs (`SheetName`). Fichiers intermédiaires dans le dossier privé.
 */
final class XlsxExportWriter implements ExportWriter
{
    private Writer $writer;

    private SheetName $names;

    private bool $first = true;

    private int $rows = 0;

    private Style $bold;

    public function __construct(string $path, string $tempFolder)
    {
        $this->writer = new Writer(new Options(tempFolder: $tempFolder));
        $this->writer->openToFile($path);
        $this->names = new SheetName;
        $this->bold = (new Style)->withFontBold(true);
    }

    public function extension(): string
    {
        return 'xlsx';
    }

    public function contentType(): string
    {
        return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    }

    public function mentions(string $title, array $filters, string $generatedAt, string $author): void
    {
        $this->open('Filtres appliqués');
        $this->writer->addRow(Row::fromValuesWithStyle(['Export', ExportCell::value($title)], $this->bold));
        $this->writer->addRow(Row::fromValues(['Généré le', ExportCell::value($generatedAt)]));
        $this->writer->addRow(Row::fromValues(['Par', ExportCell::value($author)]));
        $this->writer->addRow(Row::fromValues(['']));
        $this->writer->addRow(Row::fromValuesWithStyle(['Filtre', 'Valeurs'], $this->bold));
        if ($filters === []) {
            $this->writer->addRow(Row::fromValues(['Aucun filtre', '']));
        }
        foreach ($filters as $filter) {
            // Une cellule Excel garde 32 767 caractères au plus : valeurs réparties sur plusieurs lignes « (suite) »
            // plutôt que tronquées en silence (revue du code T-61, constat 4).
            foreach (self::chunks($filter['values']) as $i => $text) {
                $label = $i === 0 ? $filter['label'] : $filter['label'].' (suite)';
                $this->writer->addRow(Row::fromValues([ExportCell::value($label), ExportCell::value($text)]));
            }
        }
    }

    /** Longueur maximale du texte d'une cellule de mention (marge sous la limite Excel de 32 767). */
    public const CELL_LIMIT = 32000;

    /**
     * Valeurs jointes par « , » en morceaux d'au plus CELL_LIMIT caractères ; une valeur n'est jamais coupée,
     * sauf si elle dépasse seule la limite.
     *
     * @param  list<string>  $values
     * @return list<string>
     */
    public static function chunks(array $values): array
    {
        $chunks = [];
        $current = '';
        foreach ($values as $value) {
            foreach (mb_str_split($value, self::CELL_LIMIT) ?: [''] as $part) {
                $joined = $current === '' ? $part : $current.', '.$part;
                if ($current !== '' && mb_strlen($joined) > self::CELL_LIMIT) {
                    $chunks[] = $current;
                    $current = $part;
                } else {
                    $current = $joined;
                }
            }
        }
        $chunks[] = $current;

        return $chunks;
    }

    public function sheet(string $label, array $header): void
    {
        $this->open($label);
        $this->writer->addRow(Row::fromValuesWithStyle(array_map(fn (string $h) => ExportCell::value($h), $header), $this->bold));
    }

    public function row(array $values, bool $counted = true): void
    {
        $this->writer->addRow(Row::fromValues(array_map(fn ($v) => ExportCell::value($v), $values)));
        if ($counted) {
            $this->rows++;
        }
    }

    public function dataRows(): int
    {
        return $this->rows;
    }

    public function close(): void
    {
        $this->writer->close();
    }

    private function open(string $label): void
    {
        if (! $this->first) {
            $this->writer->addNewSheetAndMakeItCurrent();
        }
        $this->first = false;
        $this->writer->getCurrentSheet()->setName($this->names->make($label));
    }
}
