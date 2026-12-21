<?php

namespace App\Console\Commands;

use App\Enums\Role;
use App\Models\Company;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\EventLearner;
use App\Models\Learner;
use App\Models\Referentials\Campus;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\Promotion;
use App\Models\Referentials\SchoolClass;
use App\Models\User;
use App\Support\Deployment\Instance;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * `php artisan recette:seed` (T-01, plan v1.2, § 2.3) : jeu FICTIF borné pour la recette de l'équipe CME.
 *
 * Refusé hors APP_ENV=staging, sur une base qui n'est pas marquée « recette » (`instance:init recette`),
 * et sur une base qui contient déjà des comptes autres qu'administrateur. Les mots de passe sont générés
 * AU HASARD à l'exécution et affichés une seule fois à l'opérateur : aucun mot de passe connu du dépôt
 * public (contrairement à DemoAccountsSeeder, réservé au local).
 */
class RecetteSeed extends Command
{
    protected $signature = 'recette:seed {--date= : OBLIGATOIRE : jour de la recette (AAAA-MM-JJ) ; les entretiens ne sont ouverts que ce jour-là}';

    protected $description = 'Crée le jeu fictif de la recette (comptes à mots de passe aléatoires).';

    /** @var list<array{0: string, 1: string}> */
    private const LEARNERS = [
        ['Amina', 'Fictive'], ['Yassine', 'Exemple'], ['Salma', 'Démo'], ['Omar', 'Essai'],
        ['Kenza', 'Recette'], ['Mehdi', 'Fictif'], ['Hiba', 'Exemple'], ['Anas', 'Démo'],
    ];

    /** @var list<string> */
    private const COMPANIES = ['Acme Fictive', 'Nova Solutions Démo', 'Orion Conseil Fictif'];

    public function handle(): int
    {
        if (! app()->environment('staging')) {
            $this->error('Refusé : recette:seed exige APP_ENV=staging.');

            return self::FAILURE;
        }
        if (Instance::current() !== Instance::RECETTE) {
            $this->error('Refusé : cette base n’est pas marquée « recette » (php artisan instance:init recette).');

            return self::FAILURE;
        }
        $others = User::query()->whereDoesntHave('roles', fn ($q) => $q->where('name', Role::Administrateur->value))->count();
        if ($others > 0) {
            $this->error('Refusé : la base contient déjà des comptes autres qu’administrateur.');

            return self::FAILURE;
        }
        // Date explicite (revue du code, constat 4) : un jeu créé la veille avec la date du jour fermerait
        // les entretiens pendant la recette.
        $date = (string) $this->option('date');
        if (preg_match('/\A(\d{4})-(\d{2})-(\d{2})\z/', $date, $m) !== 1 || ! checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
            $this->error('Jour de la recette obligatoire et valide : --date=AAAA-MM-JJ.');

            return self::FAILURE;
        }
        if ($date < now(Event::TIMEZONE)->toDateString()) {
            $this->error('Refusé : ce jour est déjà passé (heure du Maroc), les entretiens seraient fermés.');

            return self::FAILURE;
        }

        $accounts = DB::transaction(function () use ($date): array {
            $accounts = [];
            $account = function (Role $role, string $first, string $last, ?string $email, ?string $username) use (&$accounts): User {
                $password = Str::password(16, symbols: false);
                $user = new User;
                $user->forceFill([
                    'first_name' => $first, 'last_name' => $last, 'email' => $email, 'username' => $username,
                    'password' => $password, 'activated_at' => now(),
                ])->save();
                $user->setRole($role);
                $accounts[] = [$role->label(), $email ?? $username, $password];

                return $user;
            };

            $account(Role::Administrateur, 'Admin', 'Recette', 'admin.recette@example.test', null);
            $account(Role::Cme, 'Chargé', 'Recette', 'cme.recette@example.test', null);
            $account(Role::Direction, 'Direction', 'Recette', 'direction.recette@example.test', null);

            $filiere = Filiere::query()->create(['code' => 'REC', 'label' => 'Filière Recette']);
            $campus = Campus::query()->create(['name' => 'Campus Recette']);
            $promotion = Promotion::query()->create(['label' => 'Promotion Recette']);
            $class = SchoolClass::query()->create(['name' => 'CLASSE-RECETTE', 'filiere_id' => $filiere->id]);
            $event = Event::query()->forceCreate([
                'name' => 'JobDating Recette', 'school_year' => Event::schoolYearFor($date), 'date' => Carbon::parse($date),
                'location' => 'Campus Recette', 'is_current' => true,
            ]);

            foreach (self::COMPANIES as $i => $name) {
                $user = $account(Role::Entreprise, 'Entreprise', 'Recette '.($i + 1), null, 'entreprise-recette-'.($i + 1));
                $company = Company::query()->forceCreate(['user_id' => $user->id, 'name' => $name, 'credentials_version' => 1]);
                EventCompany::query()->create(['event_id' => $event->id, 'company_id' => $company->id]);
            }

            foreach (self::LEARNERS as $i => [$first, $last]) {
                $user = $account(Role::Apprenant, $first, $last, 'apprenant'.($i + 1).'.recette@example.test', null);
                $learner = Learner::query()->forceCreate([
                    'user_id' => $user->id, 'cnie' => 'RECETTE'.str_pad((string) ($i + 1), 3, '0', STR_PAD_LEFT),
                    'campus_id' => $campus->id, 'promotion_id' => $promotion->id, 'class_id' => $class->id,
                ]);
                EventLearner::query()->create(['event_id' => $event->id, 'learner_id' => $learner->id, 'enrolled_at' => now()]);
            }

            return $accounts;
        });

        $this->info('Jeu de recette créé (événement du '.$date.'). Identifiants, affichés UNE SEULE FOIS :');
        $this->table(['Rôle', 'Identifiant', 'Mot de passe'], $accounts);
        $this->warn('Transmettez-les par un canal privé ; ils disparaissent avec l’installation de recette.');

        return self::SUCCESS;
    }
}
