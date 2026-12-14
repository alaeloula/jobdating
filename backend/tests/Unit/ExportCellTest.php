<?php

namespace Tests\Unit;

use App\Services\Exports\ExportCell;
use App\Services\Exports\SheetName;
use App\Services\Imports\PasswordFileExporter;
use Illuminate\Support\Carbon;
use PHPUnit\Framework\TestCase;

/** Neutralisation des cellules (RG-EXP-05) et noms d'onglets (plan T-61 v1.4, décisions 6 et 14). */
class ExportCellTest extends TestCase
{
    public function test_textes_dangereux_neutralises_nombres_conserves(): void
    {
        foreach (['=SOMME(A1)', '+33 6', '-1+1', '@cmd', "\tTab", "\rCR"] as $value) {
            self::assertSame("'".$value, ExportCell::value($value), $value);
        }
        self::assertSame('Texte normal', ExportCell::value('Texte normal'));
        self::assertSame(-3, ExportCell::value(-3));
        self::assertSame(2.5, ExportCell::value(2.5));
        self::assertNull(ExportCell::value(null));
        self::assertSame(['Oui', 'Non'], [ExportCell::value(true), ExportCell::value(false)]);
        self::assertSame('15/12/2026 09:00', ExportCell::value(Carbon::parse('2026-12-15 09:00:00', 'Africa/Casablanca')));
        self::assertSame('15/12/2026 09:00', ExportCell::value(Carbon::parse('2026-12-15 09:00:00', 'Africa/Casablanca')->utc()));
        // Règle unique : le fichier des mots de passe garde exactement le même comportement.
        self::assertSame("'=1", PasswordFileExporter::neutralize('=1'));
    }

    public function test_noms_d_onglets_surs_et_uniques(): void
    {
        $names = new SheetName;
        self::assertSame('Indicateurs', $names->make('Indicateurs'));
        self::assertSame('Croisé – Rabat - Centre', $names->make('Croisé – Rabat / Centre'));
        self::assertSame('Campus- -A--', $names->make('Campus: [A]?'));
        self::assertSame('INDICATEURS (2)', $names->make('INDICATEURS'));

        $long = $names->make(str_repeat('a', 40));
        self::assertSame(31, mb_strlen($long));
        self::assertSame(mb_substr(str_repeat('a', 40), 0, 27).' (2)', $names->make(str_repeat('a', 40)));

        // 31e caractère = apostrophe intérieure : le nom final ne finit jamais par une apostrophe.
        $quote = $names->make(str_repeat('b', 30)."'cd");
        self::assertTrue(SheetName::valid($quote));
        self::assertSame(str_repeat('b', 30), $quote);

        self::assertSame("Fin d'année", $names->make("'Fin d'année'"));
        // Libellé vide après nettoyage : nom de repli.
        self::assertSame('Campus', $names->make(" '' ", 'Campus'));
        foreach (['', "'a", "a'", str_repeat('x', 32), 'a/b', ' a'] as $bad) {
            self::assertFalse(SheetName::valid($bad), $bad);
        }
    }
}
