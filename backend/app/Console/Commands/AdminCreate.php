<?php

namespace App\Console\Commands;

use App\Enums\PasswordTokenType;
use App\Enums\Role;
use App\Models\User;
use App\Notifications\PasswordLinkNotification;
use App\Services\Passwords\PasswordTokenService;
use Illuminate\Console\Command;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

/**
 * `php artisan admin:create` (T-01, plan v1.2, § 2.3 ; ARCHITECTURE, EXI-SEC-11) : premier administrateur
 * d'une installation neuve, sans compte ni mot de passe par défaut. Le compte est créé non activé, avec un
 * mot de passe inutilisable haché (comme StaffAccountService), et un LIEN D'ACTIVATION est affiché au seul
 * opérateur (terminal) : il n'est ni envoyé, ni journalisé. `--resend` réémet un lien pour le premier
 * administrateur s'il n'est pas encore activé (lien perdu ou expiré).
 */
class AdminCreate extends Command
{
    protected $signature = 'admin:create
        {--first-name= : Prénom}
        {--last-name= : Nom}
        {--email= : Adresse électronique}
        {--resend : Nouveau lien pour le premier administrateur non activé}';

    protected $description = 'Crée le premier administrateur (non activé) et affiche son lien d’activation.';

    public function handle(PasswordTokenService $tokens): int
    {
        if ($this->activeAdminExists()) {
            $this->error('Refusé : un administrateur actif existe déjà. Les autres comptes se créent depuis l’application.');

            return self::FAILURE;
        }

        if ($this->option('resend')) {
            return $this->resend($tokens);
        }

        if ($this->admins()->exists()) {
            $this->error('Refusé : un administrateur non activé existe déjà. Utilisez --resend pour un nouveau lien.');

            return self::FAILURE;
        }

        $data = [
            'first_name' => trim((string) ($this->option('first-name') ?? $this->ask('Prénom'))),
            'last_name' => trim((string) ($this->option('last-name') ?? $this->ask('Nom'))),
            'email' => Str::lower(trim((string) ($this->option('email') ?? $this->ask('Adresse électronique')))),
        ];
        $validator = Validator::make($data, [
            'first_name' => ['required', 'string', 'max:100'],
            'last_name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
        ]);
        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $message) {
                $this->error($message);
            }

            return self::FAILURE;
        }

        $user = DB::transaction(function () use ($data): User {
            $user = new User;
            $user->fill([
                'first_name' => $data['first_name'],
                'last_name' => $data['last_name'],
                'email' => $data['email'],
                // Personne ne connaît ce mot de passe : l'accès passe par le lien d'activation.
                'password' => Hash::make(Str::random(64)),
            ]);
            $user->save();
            $user->setRole(Role::Administrateur);

            return $user;
        });

        return $this->showLink($tokens, $user);
    }

    private function resend(PasswordTokenService $tokens): int
    {
        $pending = $this->admins()->whereNull('activated_at')->orderBy('id')->get();
        if ($pending->count() !== 1) {
            $this->error('Refusé : il faut exactement un administrateur non activé (trouvés : '.$pending->count().').');

            return self::FAILURE;
        }

        return $this->showLink($tokens, $pending->first());
    }

    private function showLink(PasswordTokenService $tokens, User $user): int
    {
        $token = $tokens->issue($user, PasswordTokenType::Activation);
        if ($token === null) {
            $this->error('Refusé : ce compte ne peut pas recevoir de lien d’activation.');

            return self::FAILURE;
        }

        $this->info('Administrateur prêt (non activé) : '.$user->email);
        $this->line('Lien d’activation, à ouvrir par cette personne seulement (valable '.PasswordTokenType::Activation->lifetimeMinutes().' min) :');
        $this->line((new PasswordLinkNotification(PasswordTokenType::Activation, $token))->url());

        return self::SUCCESS;
    }

    /** @return Builder<User> */
    private function admins(): Builder
    {
        return User::query()->whereHas('roles', fn ($q) => $q->where('name', Role::Administrateur->value));
    }

    private function activeAdminExists(): bool
    {
        return $this->admins()->whereNotNull('activated_at')->whereNull('deactivated_at')->exists();
    }
}
