<?php

namespace App\Services\Evaluations;

use App\Contracts\TagUsage;
use App\Models\Referentials\EvaluationTag;
use Illuminate\Support\Facades\DB;

/**
 * Une étiquette est « utilisée » dès qu'une évaluation la référence, passages annulés compris
 * (historique) : son type ne peut plus changer (règle T-02). Remplace `NoTagUsage` (T-31).
 */
final class EvaluationTagUsage implements TagUsage
{
    public function isUsed(EvaluationTag $tag): bool
    {
        return DB::table('evaluation_tags')->where('tag_id', $tag->id)->exists();
    }
}
