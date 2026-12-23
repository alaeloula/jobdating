<?php

namespace App\Enums;

/**
 * Listes d'alerte (STAT-06, T-42 ; DECISIONS 23/12). `BelowNotify` n'est pas une septième alerte : c'est la liste
 * ouverte par la notification quand son seuil ne correspond ni à « sans aucun passage » ni à « peu de passages ».
 */
enum AlertList: string
{
    case NoPassage = 'sans_passage';
    case FewPassages = 'peu_de_passages';
    case LowLevel = 'faiblement_evalues';
    case OftenRejected = 'souvent_non_adequats';
    case ToEvaluate = 'entreprises_a_relancer';
    case FewCompanyPassages = 'entreprises_peu_actives';
    case BelowNotify = 'sous_seuil';

    public function aboutCompanies(): bool
    {
        return $this === self::ToEvaluate || $this === self::FewCompanyPassages;
    }

    /** Écrire aux apprenants : jamais pour une liste liée aux évaluations, le message révélerait un avis. */
    public function writable(): bool
    {
        return $this === self::NoPassage || $this === self::FewPassages;
    }
}
