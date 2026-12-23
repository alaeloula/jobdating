<?php

/**
 * Données FICTIVES du test de charge (T-51). Lancé par loadtest/serveur.sh dans le conteneur php :
 *   php < donnees.php        (mot de passe commun lu dans CHARGE_MOT_DE_PASSE)
 *
 * Jamais inclus dans les images. Refusé hors d'une base marquée « recette », ou si elle contient déjà un compte.
 */

use App\Enums\Role;
use App\Models\Company;
use App\Models\Evaluation;
use App\Models\Event;
use App\Models\EventCompany;
use App\Models\EventLearner;
use App\Models\Learner;
use App\Models\Passage;
use App\Models\Referentials\Campus;
use App\Models\Referentials\Filiere;
use App\Models\Referentials\OpportunityType;
use App\Models\Referentials\Promotion;
use App\Models\Referentials\SchoolClass;
use App\Models\User;
use App\Services\Cv\CvService;
use App\Support\Deployment\Instance;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;

require '/var/www/html/vendor/autoload.php';
$app = require '/var/www/html/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

const APPRENANTS = 224;
const ENTREPRISES = 40;
const CME = 7;
const PASSAGES = 1500;
const CV_OCTETS = 1_000_000;

$secret = (string) getenv('CHARGE_MOT_DE_PASSE');
if (! app()->environment('staging') || Instance::current() !== Instance::RECETTE || User::query()->exists() || strlen($secret) < 16) {
    fwrite(STDERR, "Refusé : base non marquée « recette », déjà peuplée, ou mot de passe absent.\n");
    exit(1);
}

// Une seule empreinte pour tous les comptes (même coût de vérification qu'en vrai à la connexion).
$hash = Hash::make($secret);
$account = function (Role $role, string $first, string $last, ?string $email, ?string $username) use ($hash): User {
    $user = new User;
    $user->forceFill(['first_name' => $first, 'last_name' => $last, 'email' => $email, 'username' => $username, 'password' => $hash, 'activated_at' => now()])->save();
    $user->setRole($role);

    return $user;
};

/** PDF d'une page, valide, rempli jusqu'à la taille voulue (octets aléatoires : contenu non compressible). */
$pdf = function (string $name): string {
    $text = "BT /F1 24 Tf 72 720 Td (CV fictif {$name}) Tj ET";
    $objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
        '<< /Length '.strlen($text)." >>\nstream\n{$text}\nendstream",
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];
    $fill = bin2hex(random_bytes(intdiv(CV_OCTETS, 2)));
    $objects[] = '<< /Length '.strlen($fill)." >>\nstream\n{$fill}\nendstream";
    $out = "%PDF-1.4\n";
    $offsets = [];
    foreach ($objects as $i => $body) {
        $offsets[] = strlen($out);
        $out .= ($i + 1)." 0 obj\n{$body}\nendobj\n";
    }
    $xref = strlen($out);
    $out .= "xref\n0 ".(count($objects) + 1)."\n0000000000 65535 f \n";
    foreach ($offsets as $offset) {
        $out .= sprintf("%010d 00000 n \n", $offset);
    }

    return $out.'trailer << /Size '.(count($objects) + 1)." /Root 1 0 R >>\nstartxref\n{$xref}\n%%EOF\n";
};

mt_srand(51);
$today = Event::today();
$event = Event::query()->forceCreate([
    'name' => 'JobDating Charge', 'school_year' => Event::schoolYearFor($today), 'date' => $today, 'location' => 'Campus fictif', 'is_current' => true,
]);
$campuses = array_map(fn (string $n) => Campus::query()->create(['name' => "Campus {$n}"]), ['Nord', 'Sud']);
$promotion = Promotion::query()->create(['label' => 'Promotion fictive']);
$classes = array_map(fn (string $c) => SchoolClass::query()->create(['name' => "CLASSE-{$c}", 'filiere_id' => Filiere::query()->create(['code' => $c, 'label' => "Filière {$c}"])->id]), ['JAV', 'PHP', 'DAT', 'IA']);

$admin = $account(Role::Administrateur, 'Admin', 'Charge', 'admin@charge.test', null);
$account(Role::Direction, 'Direction', 'Charge', 'direction@charge.test', null);
for ($i = 1; $i <= CME; $i++) {
    $account(Role::Cme, 'Cme', "Charge {$i}", "cme{$i}@charge.test", null);
}

$companies = [];
for ($i = 1; $i <= ENTREPRISES; $i++) {
    $user = $account(Role::Entreprise, 'Entreprise', "Charge {$i}", null, "entreprise{$i}");
    $companies[] = $company = Company::query()->forceCreate(['user_id' => $user->id, 'name' => "Entreprise fictive {$i}", 'credentials_version' => 1]);
    EventCompany::query()->create(['event_id' => $event->id, 'company_id' => $company->id, 'floor' => (string) (1 + $i % 3), 'table_label' => "T{$i}"]);
}

$cvs = app(CvService::class);
$learners = [];
for ($i = 1; $i <= APPRENANTS; $i++) {
    $user = $account(Role::Apprenant, "Prénom {$i}", "Fictif {$i}", "apprenant{$i}@charge.test", null);
    $learners[] = $learner = Learner::query()->forceCreate([
        'user_id' => $user->id, 'cnie' => 'CH'.str_pad((string) $i, 6, '0', STR_PAD_LEFT),
        'campus_id' => $campuses[$i % 2]->id, 'promotion_id' => $promotion->id, 'class_id' => $classes[$i % 4]->id,
    ]);
    EventLearner::query()->create(['event_id' => $event->id, 'learner_id' => $learner->id, 'enrolled_at' => now()]);
    if ($cvs->import($learner, $pdf((string) $i), $admin)['status'] === 'invalid') {
        fwrite(STDERR, "CV fictif refusé.\n");
        exit(1);
    }
}

// Passages déjà faits dans la journée : listes et statistiques ont un volume de fin de journée.
$opportunity = OpportunityType::query()->where('active', true)->orderBy('id')->firstOrFail();
$outcomes = array_keys(Evaluation::OUTCOMES);
$start = Carbon::parse("{$today} 00:05", Event::TIMEZONE);
$minutes = max(30, (int) $start->diffInMinutes(now()) - 30);
for ($i = 0; $i < PASSAGES; $i++) {
    $company = $companies[$i % ENTREPRISES];
    $at = $start->copy()->addMinutes(mt_rand(0, $minutes));
    $passage = new Passage;
    $passage->forceFill([
        'event_id' => $event->id, 'company_id' => $company->id, 'learner_id' => $learners[mt_rand(0, APPRENANTS - 1)]->id,
        'started_at' => $at, 'ended_at' => $at->copy()->addMinutes(10), 'status' => Passage::EVALUATED, 'created_by' => $company->user_id,
    ])->save();
    (new Evaluation)->forceFill([
        'passage_id' => $passage->id, 'outcome' => $outcomes[$i % count($outcomes)], 'level_technical' => mt_rand(1, 4), 'level_communication' => mt_rand(1, 4),
        'comment' => 'Commentaire fictif.', 'opportunity_type_id' => $opportunity->id, 'updated_by' => $company->user_id,
    ])->save();
}
echo 'comptes='.User::query()->count().' cv='.APPRENANTS.' passages='.Passage::query()->count().' jour='.$today."\n";
