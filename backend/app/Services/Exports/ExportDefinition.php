<?php

namespace App\Services\Exports;

/**
 * Un export (statistiques, « Mes passages », journal d'audit). `write()` s'exécute DANS l'instantané de
 * lecture (décision 13) : toutes ses lectures, mentions comprises, voient la même base.
 */
interface ExportDefinition
{
    /** `statistiques`, `mes_passages`, `journal_audit`. */
    public function type(): string;

    /** Vue exportée (ex. `complet`, `passages`, `companies`), ou `null`. */
    public function view(): ?string;

    /** `xlsx` ou `csv`. */
    public function format(): string;

    /** Début du nom de fichier, ex. `jobdating-statistiques`. */
    public function fileStem(): string;

    /**
     * Écrit mentions et tableaux ; renvoie le résumé des filtres pour le journal (TRA-02).
     *
     * @return list<array{label: string, values: list<string>}>
     */
    public function write(ExportWriter $writer, ExportContext $context): array;
}
