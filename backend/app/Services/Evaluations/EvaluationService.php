<?php

namespace App\Services\Evaluations;

use App\Enums\AuditAction;
use App\Enums\EvaluationTagType;
use App\Models\Company;
use App\Models\CompanyRecruiter;
use App\Models\Evaluation;
use App\Models\EvaluationSave;
use App\Models\Passage;
use App\Models\Referentials\EvaluationTag;
use App\Models\Referentials\OpportunityType;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Events\EventRuleException;
use App\Services\Passages\PassageRuleException;
use App\Services\Passages\PassageService;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Sauvegarde automatique de la grille d'évaluation (ENT-05, RG-PAS-11 ; plan T-31 v1.2, § 2.2).
 *
 * Chaque appel porte un identifiant (`save_id`) et seulement les rubriques changées, en VALEURS ABSOLUES
 * (ensembles complets par rubrique). Un renvoi identique (même passage, même contenu) n'est jamais
 * rejoué ; un identifiant réutilisé ailleurs est refusé (décision 10).
 *
 * ORDRE DES VERROUS : `events` (partagé) → `passages` (exclusif) → `evaluation_saves` (lecture
 * verrouillante) → `companies` (exclusif, seulement si un recruteur est choisi : pris AVANT toute écriture
 * qui vérifie la clé vers `users`, comme `CompanyService` qui verrouille l'entreprise puis son compte) →
 * `evaluations` (exclusif) → `opportunity_types` puis `evaluation_tags_ref` nouvellement ajoutées, par
 * identifiant croissant (partagé, protocole `TagUsage`) → `company_recruiters` choisi (partagé).
 * L'heure qui décide du jour J est prise APRÈS ces verrous.
 *
 * Deux auteurs, UNE seule règle de grille (T-43) : l'entreprise, le jour J, sur ses passages de l'événement
 * courant (`save`) ; l'administrateur, à partir du jour J, sur un événement non archivé (`saveAsAdmin`).
 * Seuls le périmètre, la fermeture et le recruteur habituel de l'entreprise les distinguent.
 */
class EvaluationService
{
    private const ATTEMPTS = 3;

    /** Rubriques acceptées (§ 2.2). */
    public const FIELDS = [
        'outcome', 'level_technical', 'level_communication', 'level_motivation', 'level_fit', 'comment',
        'opportunity_id', 'opportunity_other', 'strength_ids', 'improvement_ids', 'followup_requested', 'recruiter_id',
    ];

    /** Relations rendues à l'écran, lues avec l'évaluation. */
    private const SHOWN = ['opportunity', 'tags', 'recruiter'];

    private const SETS = ['strength_ids', 'improvement_ids'];

    /** Textes libres : espaces de bord retirés, vide → null. */
    private const TEXTS = ['comment', 'opportunity_other'];

    public function __construct(private readonly AuditLogger $audit, private readonly PassageService $passages) {}

    /**
     * Sauvegarde par l'ENTREPRISE. `$shownLearnerId` : apprenant affiché ; refus si l'administration l'a changé (T-43).
     *
     * @param  array<string, mixed>  $changes  rubriques VALIDÉES en forme (contrôleur), clés de FIELDS seulement
     * @return array{passage: Passage, evaluation: Evaluation|null, replayed: bool}
     */
    public function save(User $actor, int $passageId, string $saveId, array $changes, ?int $shownLearnerId = null): array
    {
        return $this->run($actor, $this->passages->companyOf($actor), $passageId, $saveId, $changes, $shownLearnerId);
    }

    /**
     * Sauvegarde par l'ADMINISTRATEUR (ADM-10, T-43) : rôle et permission vérifiés par la route.
     *
     * @param  array<string, mixed>  $changes
     * @return array{passage: Passage, evaluation: Evaluation|null, replayed: bool}
     */
    public function saveAsAdmin(User $admin, int $passageId, string $saveId, array $changes, int $shownLearnerId): array
    {
        return $this->run($admin, null, $passageId, $saveId, $changes, $shownLearnerId);
    }

    /**
     * @param  Company|null  $owner  entreprise du compte ; null : administrateur
     * @param  array<string, mixed>  $changes
     * @return array{passage: Passage, evaluation: Evaluation|null, replayed: bool}
     */
    private function run(User $actor, ?Company $owner, int $passageId, string $saveId, array $changes, ?int $shownLearnerId): array
    {
        $changes = self::canonical($changes);
        $hash = hash('sha256', (string) json_encode($changes, JSON_UNESCAPED_UNICODE));
        // Administrateur : événement du passage lu AVANT la transaction (voir `PassageService::target`).
        $target = $owner === null ? PassageService::target($passageId) : null;
        $run = fn () => $this->guarded(fn () => DB::transaction(
            fn () => $this->saveLocked($actor, $owner, $target, $passageId, $saveId, $hash, $changes, $shownLearnerId),
            self::ATTEMPTS,
        ));

        try {
            return $run();
        } catch (UniqueConstraintViolationException) {
            // Création concurrente (évaluation ou identifiant) : la transaction perdante est entièrement
            // annulée, puis une NOUVELLE transaction relit (le renvoi est alors reconnu).
            return $run();
        }
    }

    /**
     * Forme canonique : rubriques triées, ensembles triés sans doublon, commentaire sans espaces de bord
     * (vide → null). L'empreinte d'un renvoi identique ne dépend ni de l'ordre ni de l'état courant.
     *
     * @param  array<string, mixed>  $changes
     * @return array<string, mixed>
     */
    public static function canonical(array $changes): array
    {
        $out = [];
        foreach (self::FIELDS as $field) {
            if (! array_key_exists($field, $changes)) {
                continue;
            }
            $value = $changes[$field];
            if (in_array($field, self::SETS, true)) {
                $ids = array_values(array_unique(array_map('intval', (array) $value)));
                sort($ids);
                $value = $ids;
            } elseif (in_array($field, self::TEXTS, true)) {
                $value = $value === null ? null : (trim((string) $value) === '' ? null : trim((string) $value));
            } elseif ($field === 'followup_requested') {
                $value = (bool) $value;
            } elseif ($value !== null && $field !== 'outcome') {
                $value = (int) $value;
            }
            $out[$field] = $value;
        }
        ksort($out);

        return $out;
    }

    /**
     * @param  array<string, mixed>  $changes
     * @return array{passage: Passage, evaluation: Evaluation|null, replayed: bool}
     */
    private function saveLocked(User $actor, ?Company $owner, ?Passage $target, int $passageId, string $saveId, string $hash, array $changes, ?int $shownLearnerId): array
    {
        // 1. Périmètre (404 identique) : passage de l'entreprise du compte, dans l'événement courant ; pour
        // l'administrateur, tout passage, avec SON événement. Même ordre de verrous.
        [$event, $passage] = $owner !== null ? $this->passages->lockOwned($owner, $passageId)
            : PassageService::lockTarget($target ?? PassageService::target($passageId));
        $companyId = $passage->company_id;

        // 2. Renvoi, AVANT toute création.
        $known = EvaluationSave::query()->where('user_id', $actor->getKey())->where('save_id', $saveId)->lockForUpdate()->first();
        if ($known !== null) {
            // Apprenant d'abord : l'évaluation du nouvel apprenant n'est jamais rendue à l'écran de l'ancien (T-43).
            PassageService::assertLearner($passage, $shownLearnerId);
            if ($known->passage_id !== $passage->id || ! hash_equals($known->payload_hash, $hash)) {
                throw new SaveConflictException;
            }

            return ['passage' => $passage, 'evaluation' => $passage->evaluation()->with(self::SHOWN)->first(), 'replayed' => true];
        }

        // 3. Fermeture (heure contrôlée plus bas, après tous les verrous). Un passage « Évalué » reste
        // modifiable le jour J (ENT-06, plan T-32 décision 4) : seule l'évaluation change, jamais le passage.
        if ($passage->isCancelled()) {
            throw PassageRuleException::cancelled();
        }
        PassageService::assertLearner($passage, $shownLearnerId);

        // Parents des clés étrangères verrouillés AVANT le contrôle de l'heure (revue du code T-31, constat 1) :
        // une insertion ne doit plus attendre après ce contrôle. Ordre de T-11 : entreprise, puis compte.
        // Entreprise en exclusif seulement si elle choisit un recruteur (préférence, décision 13) : le choix de
        // l'administrateur ne devient jamais le choix habituel de l'entreprise (T-43).
        $choosesRecruiter = ($changes['recruiter_id'] ?? null) !== null;
        $companyRow = Company::query()->whereKey($companyId);
        $lockedCompany = $choosesRecruiter && $owner !== null ? $companyRow->lockForUpdate()->firstOrFail() : null;
        if ($lockedCompany === null) {
            $companyRow->sharedLock()->firstOrFail();
        }
        User::query()->withTrashed()->whereKey($actor->getKey())->sharedLock()->firstOrFail();

        $evaluation = Evaluation::query()->where('passage_id', $passage->id)->lockForUpdate()->first();
        $before = $this->state($evaluation);

        // 4. Effets automatiques, puis 5. validation (erreurs réunies, levées après le contrôle du jour J).
        $after = array_merge($before, array_intersect_key($changes, array_flip(self::FIELDS)));
        $errors = [];
        // Opportunité (T-65, plan § 2.3) : la suite d'abord, puis le texte « Autre » sur l'état FUSIONNÉ.
        if (! in_array($after['outcome'], Evaluation::OUTCOMES_WITH_OPPORTUNITIES, true)) {
            if (($changes['opportunity_id'] ?? null) !== null) {
                $errors['opportunity_id'] = 'L’opportunité ne se choisit qu’avec la décision « Adéquat » ou « À l’étude ».';
            }
            $after['opportunity_id'] = null;
        }
        // Opportunité NOUVELLEMENT choisie : relue sous verrou partagé, active exigée ; une valeur déjà
        // enregistrée et désactivée depuis reste valable tant qu'on ne la change pas.
        $opportunity = null;
        if ($after['opportunity_id'] !== null) {
            $isNew = $after['opportunity_id'] !== $before['opportunity_id'];
            $query = OpportunityType::query()->whereKey($after['opportunity_id']);
            $opportunity = $isNew ? $query->sharedLock()->first() : $query->first();
            if ($isNew && ($opportunity === null || ! $opportunity->active)) {
                $errors['opportunity_id'] = 'L’opportunité choisie n’est plus proposée : actualisez la liste.';
            }
        }
        if (! ($opportunity?->isOther() ?? false)) {
            // Texte non vide ENVOYÉ sans « Autre » : refusé ; texte omis : vidé automatiquement.
            if (($changes['opportunity_other'] ?? null) !== null) {
                $errors['opportunity_other'] = 'Le texte ne s’applique qu’à l’opportunité « Autre ».';
            }
            $after['opportunity_other'] = null;
        }
        if (! $after['followup_requested']) {
            if ($choosesRecruiter) {
                $errors['recruiter_id'] = 'Activez d’abord la demande d’entretien complémentaire.';
            }
            $after['recruiter_id'] = null;
        }
        if (array_key_exists('outcome', $changes) && $changes['outcome'] !== null && ! array_key_exists($changes['outcome'], Evaluation::OUTCOMES)) {
            $errors['outcome'] = 'Suite envisagée inconnue.';
        }
        foreach (array_keys(Evaluation::CRITERIA) as $level) {
            $value = $changes[$level] ?? null;
            if ($value !== null && ($value < 1 || $value > 4)) {
                $errors[$level] = 'Le niveau doit être compris entre 1 et 4.';
            }
        }
        if (array_key_exists('comment', $changes) && $changes['comment'] !== null && mb_strlen($changes['comment']) > Evaluation::COMMENT_MAX) {
            $errors['comment'] = 'Le commentaire ne peut pas dépasser 2 000 caractères.';
        }
        if (($changes['opportunity_other'] ?? null) !== null && mb_strlen($changes['opportunity_other']) > Evaluation::OPPORTUNITY_OTHER_MAX) {
            $errors['opportunity_other'] = 'Le texte ne peut pas dépasser 150 caractères.';
        }

        // Une étiquette n'appartient qu'à une rubrique (revue du code T-31, constat 4).
        if (array_intersect($after['strength_ids'], $after['improvement_ids']) !== []) {
            $errors[array_key_exists('improvement_ids', $changes) ? 'improvement_ids' : 'strength_ids'] = 'Une étiquette ne peut pas être à la fois un point fort et un point à améliorer.';
        }
        // Chaque couple rubrique / étiquette ajoutée est contrôlé sur la ligne verrouillée.
        $addedPairs = [];
        foreach (['strength_ids' => EvaluationTagType::Strength, 'improvement_ids' => EvaluationTagType::Improvement] as $field => $type) {
            foreach (array_diff($after[$field], $before[$field]) as $id) {
                $addedPairs[] = [(int) $id, $field, $type];
            }
        }
        if ($addedPairs !== []) {
            $ids = array_values(array_unique(array_column($addedPairs, 0)));
            sort($ids);
            $rows = EvaluationTag::query()->whereIn('id', $ids)->orderBy('id')->sharedLock()->get()->keyBy('id');
            foreach ($addedPairs as [$id, $field, $type]) {
                /** @var EvaluationTag|null $row */
                $row = $rows->get($id);
                if ($row === null || $row->type !== $type || ! $row->active) {
                    $errors[$field] = 'Une étiquette choisie n’est plus proposée : actualisez la liste.';
                }
            }
        }
        $recruiter = null;
        if ($choosesRecruiter && ! isset($errors['recruiter_id'])) {
            $recruiter = CompanyRecruiter::query()->whereKey($changes['recruiter_id'])->where('company_id', $companyId)->sharedLock()->first();
            if ($recruiter === null) {
                $errors['recruiter_id'] = 'Ce recruteur n’existe pas.';
            }
        }

        // Jour J, avec l'heure prise après le dernier verrou susceptible d'attendre.
        $now = now();
        $owner !== null ? PassageService::assertOpen($event, $now) : PassageService::assertCorrectable($event, $now);
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        // 6. Application.
        $changed = array_keys(array_filter($after, fn ($value, $key) => $value !== $before[$key], ARRAY_FILTER_USE_BOTH));
        if ($changed !== []) {
            $evaluation ??= new Evaluation;
            $columns = array_diff_key($after, array_flip(self::SETS));
            // Champ d'API `opportunity_id` → colonne `opportunity_type_id` (T-65).
            $columns['opportunity_type_id'] = $columns['opportunity_id'];
            unset($columns['opportunity_id']);
            $evaluation->forceFill($columns + ['passage_id' => $passage->id, 'updated_by' => $actor->getKey()])->save();
            if (array_intersect(['strength_ids', 'improvement_ids'], $changed) !== []) {
                $evaluation->tags()->sync(array_merge($after['strength_ids'], $after['improvement_ids']));
            }
        }
        if ($changed !== [] && $owner === null) {
            $passage->forceFill(['admin_updated_at' => $now])->save();
        }
        if ($lockedCompany !== null && $recruiter !== null && $lockedCompany->last_recruiter_id !== $recruiter->id) {
            $lockedCompany->forceFill(['last_recruiter_id' => $recruiter->id])->save();
        }

        $mark = new EvaluationSave;
        $mark->forceFill([
            'passage_id' => $passage->id, 'user_id' => $actor->getKey(), 'save_id' => $saveId,
            'payload_hash' => $hash, 'created_at' => $now,
        ])->save();

        // 7. Journal : une ligne par sauvegarde qui change quelque chose.
        if ($changed !== []) {
            $labels = new EvaluationLabels;
            $old = [];
            $new = [];
            foreach ($changed as $field) {
                $old[$field] = $labels->describe($field, $before[$field]);
                $new[$field] = $labels->describe($field, $after[$field]);
            }
            $this->audit->record(AuditAction::EvaluationUpdated, $passage, $old, $new, actor: $actor);
        }

        // Réponse lue SOUS le verrou du passage : une écriture suivante n'y change rien. Aucune évaluation si
        // rien n'a été rempli.
        return ['passage' => $passage, 'evaluation' => $evaluation?->fresh(self::SHOWN), 'replayed' => false];
    }

    /**
     * État comparable d'une évaluation (absente = tout vide).
     *
     * @return array<string, mixed>
     */
    public function state(?Evaluation $evaluation): array
    {
        if ($evaluation === null) {
            return [
                'outcome' => null, 'level_technical' => null, 'level_communication' => null, 'level_motivation' => null,
                'level_fit' => null, 'comment' => null, 'followup_requested' => false, 'recruiter_id' => null,
                'opportunity_id' => null, 'opportunity_other' => null, 'strength_ids' => [], 'improvement_ids' => [],
            ];
        }
        $tags = $evaluation->tags()->orderBy('evaluation_tags_ref.id')->get(['evaluation_tags_ref.id', 'evaluation_tags_ref.type']);
        $ids = fn (EvaluationTagType $type) => $tags->filter(fn (EvaluationTag $t) => $t->type === $type)->pluck('id')->map(fn ($id) => (int) $id)->values()->all();

        return [
            'outcome' => $evaluation->outcome,
            'level_technical' => $evaluation->level_technical,
            'level_communication' => $evaluation->level_communication,
            'level_motivation' => $evaluation->level_motivation,
            'level_fit' => $evaluation->level_fit,
            'comment' => $evaluation->comment,
            'followup_requested' => $evaluation->followup_requested,
            'recruiter_id' => $evaluation->recruiter_id,
            'opportunity_id' => $evaluation->opportunity_type_id,
            'opportunity_other' => $evaluation->opportunity_other,
            'strength_ids' => $ids(EvaluationTagType::Strength),
            'improvement_ids' => $ids(EvaluationTagType::Improvement),
        ];
    }

    /**
     * Interblocage ou attente trop longue après les reprises : 409 « réessayez », rien n'est modifié.
     *
     * @template T
     *
     * @param  callable(): T  $operation
     * @return T
     */
    private function guarded(callable $operation): mixed
    {
        try {
            return $operation();
        } catch (QueryException $e) {
            if (! $e instanceof UniqueConstraintViolationException && in_array((int) ($e->errorInfo[1] ?? 0), [1213, 1205], true)) {
                throw EventRuleException::busy();
            }
            throw $e;
        }
    }
}
