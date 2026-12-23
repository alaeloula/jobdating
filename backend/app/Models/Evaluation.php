<?php

namespace App\Models;

use App\Models\Referentials\EvaluationTag;
use App\Models\Referentials\OpportunityType;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Support\Carbon;

/**
 * Évaluation d'un passage (ENT-05, RG-EVA-01 à 15). Au plus une par passage ; tous les champs facultatifs.
 * Écrite uniquement par `EvaluationService` (plan T-31 v1.2). Jamais visible par l'apprenant (RG-EVA-04).
 *
 * Libellés FIXES validés (PC-23, décision 9) : les suites et les niveaux ne sont pas des référentiels.
 *
 * @property int $id
 * @property int $passage_id
 * @property string|null $outcome
 * @property int|null $opportunity_type_id
 * @property string|null $opportunity_other
 * @property int|null $level_technical
 * @property int|null $level_communication
 * @property int|null $level_motivation
 * @property int|null $level_fit
 * @property string|null $comment
 * @property bool $followup_requested
 * @property int|null $recruiter_id
 * @property int $updated_by
 * @property Carbon $updated_at
 * @property-read Passage $passage
 * @property-read CompanyRecruiter|null $recruiter
 * @property-read OpportunityType|null $opportunity
 */
class Evaluation extends Model
{
    public const RETAINED = 'retenu';

    public const CONSIDERING = 'a_l_etude';

    public const REJECTED = 'non_retenu';

    /** Suites envisagées (rubrique 1). */
    public const OUTCOMES = [
        self::RETAINED => 'Adéquat',
        self::CONSIDERING => 'À l’étude',
        self::REJECTED => 'Non adéquat',
    ];

    /** Suites qui ouvrent la rubrique 2 « Opportunité envisagée » (RG-EVA-07). */
    public const OUTCOMES_WITH_OPPORTUNITIES = [self::RETAINED, self::CONSIDERING];

    /** Critères (rubrique 3) : colonne => [libellé, niveaux 1 à 4]. */
    public const CRITERIA = [
        'level_technical' => ['Compétences techniques', [1 => 'Insuffisantes pour nos besoins', 2 => 'Bases à consolider', 3 => 'Opérationnel avec accompagnement', 4 => 'Autonome']],
        'level_communication' => ['Communication', [1 => 'Difficile à suivre', 2 => 'Correcte', 3 => 'Claire et structurée', 4 => 'Très convaincante']],
        'level_motivation' => ['Motivation pour l’entreprise', [1 => 'Faible', 2 => 'Moyenne', 3 => 'Réelle', 4 => 'Très forte, s’est renseigné sur l’entreprise']],
        'level_fit' => ['Adéquation au poste', [1 => 'Faible', 2 => 'Partielle', 3 => 'Bonne', 4 => 'Excellente']],
    ];

    public const COMMENT_MAX = 2000;

    /** Texte libre de l'opportunité « Autre » (DECISIONS 16/12, T-65). */
    public const OPPORTUNITY_OTHER_MAX = 150;

    /** Aucun champ assignable en masse : tout passe par le service. */
    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'passage_id' => 'integer',
            'level_technical' => 'integer',
            'level_communication' => 'integer',
            'level_motivation' => 'integer',
            'level_fit' => 'integer',
            'followup_requested' => 'boolean',
            'recruiter_id' => 'integer',
            'opportunity_type_id' => 'integer',
            'updated_by' => 'integer',
        ];
    }

    /** @return BelongsTo<Passage, $this> */
    public function passage(): BelongsTo
    {
        return $this->belongsTo(Passage::class);
    }

    /** @return BelongsTo<CompanyRecruiter, $this> */
    public function recruiter(): BelongsTo
    {
        return $this->belongsTo(CompanyRecruiter::class);
    }

    /**
     * Opportunité envisagée (rubrique 2) : un seul choix depuis T-65 (DECISIONS 16/12).
     *
     * @return BelongsTo<OpportunityType, $this>
     */
    public function opportunity(): BelongsTo
    {
        return $this->belongsTo(OpportunityType::class, 'opportunity_type_id');
    }

    /** Libellé d'affichage commun (plan T-65, décision 8) : « Autre : texte », « Autre » ou le libellé. */
    public function opportunityLabel(): ?string
    {
        $opportunity = $this->opportunity;

        return $opportunity === null ? null : self::formatOpportunity($opportunity->label, $opportunity->isOther(), $this->opportunity_other);
    }

    /** Même règle pour une ligne lue en SQL (listes, exports). */
    public static function formatOpportunity(?string $label, bool $isOther, ?string $other): ?string
    {
        if ($label === null) {
            return null;
        }

        return $isOther && $other !== null && $other !== '' ? $label.' : '.$other : $label;
    }

    /** @return BelongsToMany<EvaluationTag, $this> */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(EvaluationTag::class, 'evaluation_tags', 'evaluation_id', 'tag_id');
    }
}
