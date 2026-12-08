<?php

namespace Tests\Fixtures;

use App\Enums\EvaluationTagType;
use App\Enums\Role;
use App\Models\Company;
use App\Models\CvDocument;
use App\Models\Evaluation;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\EventLearner;
use App\Models\Learner;
use App\Models\Passage;
use App\Models\Referentials\Campus;
use App\Models\Referentials\EvaluationTag;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\OpportunityType;
use App\Models\Referentials\Promotion;
use App\Models\Referentials\SchoolClass;
use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * Jeu de référence des statistiques (plan T-60 v1.2, § 2.4 ; décision 8). DONNÉES FICTIVES uniquement.
 *
 * Exemple du CDC 5.1 réparti sur deux événements : A rencontre X trois fois (2 au premier événement, 1 au
 * second) et Y une fois ; B rencontre X une fois. Avec les deux événements : X 4/2/1, Y 1/1/1, A 4/1/2,
 * B 1/1/1, global 5/2/2.
 *
 * E1 (15/12/2026, courant) : X, Y, Z (Z sans passage) ; inscrits A, B, C (sans passage), D (compte
 *   désactivé, sans passage), F (compte supprimé, un passage ANNULÉ seulement), G (RETIRÉ : jamais compté).
 *   p1 A–X 09:00 Évalué, Retenu, Stage + Emploi, technique 4, communication 3, forts Rigueur + Curiosité,
 *      à améliorer Oral, commentaire, entretien complémentaire ;
 *   p2 A–X 10:00 À évaluer, Retenu, Stage (« à évaluer » avec une suite) ;
 *   p3 B–X 14:00 Évalué, À l'étude, Emploi, communication 2, à améliorer Oral ;
 *   p4 A–Y 09:30 Évalué, Retenu, technique 2, fort Rigueur ;
 *   c1 F–X 15:00 ANNULÉ (évaluation Non retenu, technique 1 : jamais comptée).
 * E2 (10/12/2025) : X ; inscrits A et D. p5 A–X 11:00 Évalué, Retenu, technique 3.
 * E3 (12/12/2024) : Y ; inscrit C ; aucun passage.
 * CV : seul A en a un.
 */
final class StatsReference
{
    public Event $e1;

    public Event $e2;

    public Event $e3;

    public Company $x;

    public Company $y;

    public Company $z;

    public Learner $a;

    public Learner $b;

    public Learner $c;

    public Learner $d;

    public Learner $f;

    public Learner $g;

    public OpportunityType $stage;

    public OpportunityType $emploi;

    public EvaluationTag $rigueur;

    public EvaluationTag $curiosite;

    public EvaluationTag $oral;

    /** @var array<string, Filiere> */
    public array $filiere = [];

    /** @var array<string, SchoolClass> */
    public array $class = [];

    /** @var array<string, Campus> */
    public array $campus = [];

    /** @var array<string, Passage> */
    public array $p = [];

    private int $sequence = 0;

    public static function build(): self
    {
        $ref = new self;
        $ref->referentials();

        $ref->e1 = $ref->event('2026-12-15', current: true);
        $ref->e2 = $ref->event('2025-12-10');
        $ref->e3 = $ref->event('2024-12-12');

        $ref->x = $ref->company('Entreprise X fictive', [$ref->e1, $ref->e2]);
        $ref->y = $ref->company('Entreprise Y fictive', [$ref->e1, $ref->e3]);
        $ref->z = $ref->company('Entreprise Z fictive', [$ref->e1]);

        $ref->a = $ref->learner('A', 'JAV', 'Nord', [$ref->e1, $ref->e2]);
        $ref->b = $ref->learner('B', 'PHP', 'Sud', [$ref->e1]);
        $ref->c = $ref->learner('C', 'JAV', 'Sud', [$ref->e1, $ref->e3]);
        $ref->d = $ref->learner('D', 'PHP', 'Nord', [$ref->e1, $ref->e2]);
        $ref->f = $ref->learner('F', 'JAV', 'Nord', [$ref->e1]);
        $ref->g = $ref->learner('G', 'PHP', 'Sud', [$ref->e1]);
        EventLearner::query()->where('learner_id', $ref->g->id)->update(['removed_at' => now()]);

        $ref->p['p1'] = $ref->passage($ref->a, $ref->x, $ref->e1, '09:00', Passage::EVALUATED, [
            'outcome' => Evaluation::RETAINED, 'level_technical' => 4, 'level_communication' => 3,
            'comment' => 'Commentaire fictif', 'followup_requested' => true,
        ], [$ref->stage, $ref->emploi], [$ref->rigueur, $ref->curiosite, $ref->oral]);
        $ref->p['p2'] = $ref->passage($ref->a, $ref->x, $ref->e1, '10:00', Passage::TO_EVALUATE, ['outcome' => Evaluation::RETAINED], [$ref->stage]);
        $ref->p['p3'] = $ref->passage($ref->b, $ref->x, $ref->e1, '14:00', Passage::EVALUATED,
            ['outcome' => Evaluation::CONSIDERING, 'level_communication' => 2], [$ref->emploi], [$ref->oral]);
        $ref->p['p4'] = $ref->passage($ref->a, $ref->y, $ref->e1, '09:30', Passage::EVALUATED,
            ['outcome' => Evaluation::RETAINED, 'level_technical' => 2], [], [$ref->rigueur]);
        $ref->p['c1'] = $ref->passage($ref->f, $ref->x, $ref->e1, '15:00', Passage::CANCELLED,
            ['outcome' => Evaluation::REJECTED, 'level_technical' => 1]);
        $ref->p['p5'] = $ref->passage($ref->a, $ref->x, $ref->e2, '11:00', Passage::EVALUATED,
            ['outcome' => Evaluation::RETAINED, 'level_technical' => 3]);

        CvDocument::query()->forceCreate([
            'learner_id' => $ref->a->id, 'source' => CvDocument::SOURCE_UPLOAD, 'added_at' => now(),
            'path' => 'cvs/fictif-a.pdf', 'sha256' => str_repeat('a', 64), 'size' => 1000, 'mime' => 'application/pdf', 'version' => 1,
        ]);

        // Comptes : désactivé (D) et supprimé (F), APRÈS la création des passages.
        $ref->d->user->forceFill(['deactivated_at' => now()])->save();
        $ref->f->user->delete();

        return $ref;
    }

    // ------------------------------------------------------------------ Outils réutilisables par les tests

    public function event(string $date, bool $current = false): Event
    {
        return Event::query()->forceCreate(['name' => 'JobDating', 'school_year' => Event::schoolYearFor($date),
            'date' => $date, 'location' => 'Campus fictif', 'is_current' => $current]);
    }

    /** @param list<Event> $events */
    public function company(string $name, array $events): Company
    {
        $n = ++$this->sequence;
        $user = User::factory()->withRole(Role::Entreprise)->create(['email' => null, 'username' => "stats-entreprise-{$n}"]);
        $company = Company::query()->forceCreate(['user_id' => $user->id, 'name' => $name, 'credentials_version' => 1]);
        foreach ($events as $event) {
            EventCompany::query()->create(['event_id' => $event->id, 'company_id' => $company->id, 'floor' => '1', 'table_label' => "T{$n}"]);
        }

        return $company;
    }

    /** @param list<Event> $events */
    public function learner(string $letter, string $filiere, string $campus, array $events): Learner
    {
        $n = ++$this->sequence;
        $account = User::factory()->withRole(Role::Apprenant)->create([
            'first_name' => "Prénom {$letter}", 'last_name' => "Fictif-{$letter}", 'email' => "stats-apprenant-{$n}@example.test",
        ]);
        $learner = Learner::query()->forceCreate([
            'user_id' => $account->id, 'cnie' => 'ST'.str_pad((string) $n, 6, '0', STR_PAD_LEFT),
            'campus_id' => $this->campus[$campus]->id,
            'promotion_id' => Promotion::query()->firstOrCreate(['label' => 'Promotion fictive'])->id,
            'class_id' => $this->class[$filiere]->id,
        ]);
        foreach ($events as $event) {
            EventLearner::query()->create(['event_id' => $event->id, 'learner_id' => $learner->id, 'enrolled_at' => now()]);
        }

        return $learner;
    }

    /**
     * @param  array<string, mixed>|null  $evaluation  null : aucune évaluation enregistrée
     * @param  list<OpportunityType>  $opportunities
     * @param  list<EvaluationTag>  $tags
     */
    public function passage(Learner $learner, Company $company, Event $event, string $time, string $status, ?array $evaluation = null, array $opportunities = [], array $tags = []): Passage
    {
        $start = Carbon::parse($event->date->toDateString()." {$time}", Event::TIMEZONE);
        $passage = new Passage;
        $passage->forceFill([
            'event_id' => $event->id, 'company_id' => $company->id, 'learner_id' => $learner->id,
            'started_at' => $start, 'status' => $status, 'created_by' => $company->user_id,
            'ended_at' => $status === Passage::EVALUATED ? $start->copy()->addMinutes(20) : null,
            'cancelled_at' => $status === Passage::CANCELLED ? $start->copy()->addMinutes(5) : null,
            'cancelled_by' => $status === Passage::CANCELLED ? $company->user_id : null,
        ])->save();

        if ($evaluation !== null) {
            $model = new Evaluation;
            $model->forceFill($evaluation + ['passage_id' => $passage->id, 'updated_by' => $company->user_id])->save();
            $model->opportunities()->attach(array_map(fn (OpportunityType $o) => $o->id, $opportunities));
            $model->tags()->attach(array_map(fn (EvaluationTag $t) => $t->id, $tags));
        }

        return $passage;
    }

    private function referentials(): void
    {
        foreach (['JAV' => 'Java fictif', 'PHP' => 'PHP fictif'] as $code => $label) {
            $this->filiere[$code] = Filiere::query()->create(['code' => $code, 'label' => $label]);
            $this->class[$code] = SchoolClass::query()->create(['name' => "CLASSE-{$code}", 'filiere_id' => $this->filiere[$code]->id]);
        }
        foreach (['Nord', 'Sud'] as $name) {
            $this->campus[$name] = Campus::query()->create(['name' => "Campus {$name}"]);
        }
        $this->stage = OpportunityType::query()->create(['label' => 'Stage fictif', 'position' => 1]);
        $this->emploi = OpportunityType::query()->create(['label' => 'Emploi fictif', 'position' => 2]);
        $this->rigueur = EvaluationTag::query()->create(['type' => EvaluationTagType::Strength, 'label' => 'Rigueur fictive', 'position' => 1]);
        $this->curiosite = EvaluationTag::query()->create(['type' => EvaluationTagType::Strength, 'label' => 'Curiosité fictive', 'position' => 2]);
        $this->oral = EvaluationTag::query()->create(['type' => EvaluationTagType::Improvement, 'label' => 'Oral fictif', 'position' => 1]);
    }
}
