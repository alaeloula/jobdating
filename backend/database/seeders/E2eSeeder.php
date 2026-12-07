<?php

namespace Database\Seeders;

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
use App\Services\Cv\CvService;
use App\Support\E2e\IsolationCheck;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Jeu de données FICTIF du test de bout en bout (T-34, plan v1.2, § 4). Seconde garde : refuse hors de
 * l'environnement e2e ou hors de la base jobdating_e2e (la première est `php artisan e2e:check`).
 */
class E2eSeeder extends Seeder
{
    public const COMPANY_USERNAME = 'e2e-entreprise';

    /** Mot de passe de TEST, propre à la base e2e (jamais un mot de passe réel). */
    public const PASSWORD = 'E2e-JobDating-2026!';

    public function run(CvService $cvs): void
    {
        if (! app()->environment(IsolationCheck::ENVIRONMENT) || DB::connection()->getDatabaseName() !== IsolationCheck::DATABASE) {
            throw new RuntimeException('E2eSeeder : refusé hors de l’environnement e2e et de la base '.IsolationCheck::DATABASE.'.');
        }

        $this->call([RolesAndPermissionsSeeder::class, ReferentialsSeeder::class]);

        $campus = Campus::query()->create(['name' => 'Campus E2E']);
        $promotion = Promotion::query()->create(['label' => 'Promotion E2E']);
        $class = SchoolClass::query()->create(['name' => 'CLASSE-E2E', 'filiere_id' => Filiere::query()->create(['code' => 'E2E', 'label' => 'JAVA E2E'])->id]);

        // Événement COURANT daté du jour, heure du Maroc (le parcours est celui du jour J).
        $today = Event::today();
        $event = Event::query()->forceCreate([
            'name' => 'JobDating E2E', 'school_year' => Event::schoolYearFor($today), 'date' => $today,
            'location' => 'Campus E2E', 'is_current' => true,
        ]);

        $admin = $this->account(Role::Administrateur, 'Admin', 'E2E', 'admin.e2e@example.test', null);

        $owner = $this->account(Role::Entreprise, 'Entreprise', 'E2E', null, self::COMPANY_USERNAME);
        $company = Company::query()->forceCreate(['user_id' => $owner->id, 'name' => 'Entreprise E2E', 'credentials_version' => 1]);
        EventCompany::query()->create(['event_id' => $event->id, 'company_id' => $company->id, 'floor' => '1', 'table_label' => 'E2E-1']);

        foreach (['Un', 'Deux', 'Trois'] as $i => $suffix) {
            $user = $this->account(Role::Apprenant, 'Prénom', "E2E {$suffix}", 'apprenant.e2e.'.strtolower($suffix).'@example.test', null);
            $learner = Learner::query()->forceCreate([
                'user_id' => $user->id, 'cnie' => 'E2E00'.($i + 1),
                'campus_id' => $campus->id, 'promotion_id' => $promotion->id, 'class_id' => $class->id,
            ]);
            EventLearner::query()->create(['event_id' => $event->id, 'learner_id' => $learner->id, 'enrolled_at' => now()]);

            // CV validé de « Prénom E2E Un » : PDF factice enregistré par le service CV RÉEL (disque, chiffrement).
            if ($suffix === 'Un') {
                $result = $cvs->import($learner, self::fakePdf(), $admin);
                if ($result['status'] === 'invalid') {
                    throw new RuntimeException('E2eSeeder : le CV factice a été refusé.');
                }
            }
        }
    }

    private function account(Role $role, string $first, string $last, ?string $email, ?string $username): User
    {
        $user = new User;
        $user->forceFill([
            'first_name' => $first, 'last_name' => $last, 'email' => $email, 'username' => $username,
            'password' => self::PASSWORD, 'activated_at' => now(),
        ])->save();
        $user->setRole($role);

        return $user;
    }

    /** PDF d'une page, valide et lisible (« CV fictif E2E »), construit avec ses vraies positions. */
    public static function fakePdf(): string
    {
        $text = 'BT /F1 24 Tf 72 720 Td (CV fictif E2E) Tj ET';
        $objects = [
            '<< /Type /Catalog /Pages 2 0 R >>',
            '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
            '<< /Length '.strlen($text)." >>\nstream\n{$text}\nendstream",
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        ];
        $pdf = "%PDF-1.4\n";
        $offsets = [];
        foreach ($objects as $i => $body) {
            $offsets[] = strlen($pdf);
            $pdf .= ($i + 1)." 0 obj\n{$body}\nendobj\n";
        }
        $xref = strlen($pdf);
        $pdf .= "xref\n0 ".(count($objects) + 1)."\n0000000000 65535 f \n";
        foreach ($offsets as $offset) {
            $pdf .= sprintf("%010d 00000 n \n", $offset);
        }

        return $pdf.'trailer << /Size '.(count($objects) + 1)." /Root 1 0 R >>\nstartxref\n{$xref}\n%%EOF\n";
    }
}
