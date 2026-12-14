<?php

namespace App\Services\Exports;

use LogicException;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\CSV\Options;
use OpenSpout\Writer\CSV\Writer;

/**
 * CSV (plan T-61 v1.4, décisions 3 et 9) : une seule feuille, séparateur `;`, UTF-8 avec BOM ; trois lignes
 * de mentions écrites par le MÊME encodeur que le tableau, une ligne vide, puis l'en-tête.
 */
final class CsvExportWriter implements ExportWriter
{
    private Writer $writer;

    private bool $sheetOpened = false;

    private int $rows = 0;

    public function __construct(string $path)
    {
        $this->writer = new Writer(new Options(FIELD_DELIMITER: ';', SHOULD_ADD_BOM: true));
        $this->writer->openToFile($path);
    }

    public function extension(): string
    {
        return 'csv';
    }

    public function contentType(): string
    {
        return 'text/csv; charset=UTF-8';
    }

    public function mentions(string $title, array $filters, string $generatedAt, string $author): void
    {
        $summary = implode(' ; ', array_map(fn (array $f) => $f['label'].' = '.implode(', ', $f['values']), $filters));
        foreach (["Export : {$title}", 'Filtres : '.($summary === '' ? 'aucun' : $summary), "Généré le {$generatedAt} par {$author}"] as $line) {
            $this->writer->addRow(Row::fromValues([ExportCell::value($line)]));
        }
        $this->writer->addRow(Row::fromValues(['']));
    }

    public function sheet(string $label, array $header): void
    {
        if ($this->sheetOpened) {
            throw new LogicException('Un CSV ne contient qu’un seul tableau.');
        }
        $this->sheetOpened = true;
        $this->writer->addRow(Row::fromValues(array_map(fn (string $h) => ExportCell::value($h), $header)));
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
}
