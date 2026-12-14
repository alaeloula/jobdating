<?php

namespace App\Services\Exports;

/**
 * Écriture d'un export (plan T-61 v1.4, § 2.1). Ordre : `mentions()` une fois, puis `sheet()` et `row()`,
 * puis `close()`. Toutes les valeurs passent par `ExportCell`. `dataRows()` (décision 12) compte les
 * lignes de données, sans mentions, en-têtes ni lignes exclues (Total).
 */
interface ExportWriter
{
    public function extension(): string;

    public function contentType(): string;

    /**
     * Mentions RG-EXP-02 (décisions 9 et 15).
     *
     * @param  list<array{label: string, values: list<string>}>  $filters
     */
    public function mentions(string $title, array $filters, string $generatedAt, string $author): void;

    /** @param list<string> $header */
    public function sheet(string $label, array $header): void;

    /** @param list<mixed> $values */
    public function row(array $values, bool $counted = true): void;

    public function dataRows(): int;

    public function close(): void;
}
