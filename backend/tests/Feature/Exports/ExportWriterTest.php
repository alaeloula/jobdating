<?php

namespace Tests\Feature\Exports;

use App\Services\Exports\XlsxExportWriter;
use App\Support\PrivateTemp;
use Tests\Support\ExportFile;
use Tests\TestCase;

/**
 * Mentions de l'Excel au-delà de la limite d'une cellule (revue du code T-61, constat 4). Données fictives.
 */
class ExportWriterTest extends TestCase
{
    public function test_filtre_tres_long_reparti_sans_perte_ni_ligne_comptee(): void
    {
        // 200 valeurs fictives distinctes de 200 caractères : plus de 40 000 caractères une fois jointes.
        $values = array_map(fn (int $i) => str_pad("Entreprise fictive {$i} ", 200, 'x'), range(1, 200));
        self::assertGreaterThan(40000, mb_strlen(implode(', ', $values)));

        $dir = PrivateTemp::allocate();
        try {
            $path = $dir->file('mentions.xlsx');
            $writer = new XlsxExportWriter($path, $dir->path);
            $writer->mentions('Export fictif', [['label' => 'Entreprise', 'values' => $values], ['label' => 'Campus', 'values' => ['=Campus piège']]], '08/12/2026 à 14:05 (heure du Maroc)', 'Admin Fictif');
            $writer->sheet('Données', ['Valeur']);
            $writer->row([1]);
            $writer->close();

            self::assertSame(1, $writer->dataRows());
            $rows = ExportFile::read($path)['Filtres appliqués'];
        } finally {
            $dir->release();
        }

        $entreprise = array_values(array_filter($rows, fn (array $r) => in_array($r[0] ?? null, ['Entreprise', 'Entreprise (suite)'], true)));
        self::assertGreaterThan(1, count($entreprise));
        self::assertSame('Entreprise (suite)', $entreprise[1][0]);
        foreach ($entreprise as $row) {
            self::assertLessThanOrEqual(XlsxExportWriter::CELL_LIMIT, mb_strlen((string) $row[1]));
        }
        // Toutes les valeurs relues, la dernière comprise, dans l'ordre.
        self::assertSame($values, explode(', ', implode(', ', array_column($entreprise, 1))));
        self::assertContains(['Campus', "'=Campus piège"], $rows);
    }

    public function test_relecture_d_un_classeur_recu_sans_fichier_restant(): void
    {
        // 4e contre-revue du code T-61, constat 1 : le fichier créé par tempnam() ne doit jamais rester.
        $dir = PrivateTemp::allocate();
        try {
            $writer = new XlsxExportWriter($dir->file('x.xlsx'), $dir->path);
            $writer->mentions('Export fictif', [], '14/12/2026 à 10:00 (heure du Maroc)', 'Admin Fictif');
            $writer->sheet('Données', ['Valeur']);
            $writer->row([7]);
            $writer->close();
            $bytes = (string) file_get_contents($dir->file('x.xlsx'));
        } finally {
            $dir->release();
        }
        $before = glob(sys_get_temp_dir().DIRECTORY_SEPARATOR.'export*') ?: [];

        self::assertSame([['Valeur'], [7]], ExportFile::readXlsxBytes($bytes)['Données']);
        self::assertSame($before, glob(sys_get_temp_dir().DIRECTORY_SEPARATOR.'export*') ?: []);
    }

    public function test_decoupage_des_valeurs(): void
    {
        self::assertSame([''], XlsxExportWriter::chunks([]));
        self::assertSame(['a, b'], XlsxExportWriter::chunks(['a', 'b']));
        $long = str_repeat('é', XlsxExportWriter::CELL_LIMIT);
        self::assertSame([$long, 'b'], XlsxExportWriter::chunks([$long, 'b']));
        // Une valeur seule plus longue que la limite est coupée en morceaux.
        self::assertSame([$long, 'éé'], XlsxExportWriter::chunks([$long.'éé']));
    }
}
