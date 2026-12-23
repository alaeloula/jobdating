<?php

namespace App\Http\Controllers;

use App\Enums\AlertList;
use App\Models\User;
use App\Services\Alerts\AlertAudience;
use App\Services\Alerts\AlertBoard;
use App\Services\Alerts\AlertChecker;
use App\Services\Alerts\AlertSettingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Alertes (NOTIF-02, STAT-06 ; T-42, DECISIONS 23/12). Rôle ET permission vérifiés par les routes : lecture pour
 * l'administrateur, la CME et la Direction ; envoi pour l'administrateur et la CME ; réglages pour l'administrateur.
 */
class AlertController extends Controller
{
    /** Nombres seuls (tableau de bord), ou avec une liste et ses filtres (page « Alertes »). */
    public function index(Request $request, AlertBoard $board): JsonResponse
    {
        $data = $request->validate([
            'list' => ['nullable', Rule::enum(AlertList::class)],
            ...AlertAudience::rules(),
        ], ['list.*' => 'Liste d’alerte inconnue.', '*_ids.*' => 'Filtre invalide.']);

        return response()->json($board->read(isset($data['list']) ? AlertAudience::from($data) : null));
    }

    public function preview(Request $request, AlertChecker $checker): JsonResponse
    {
        return response()->json($checker->preview($this->user($request)));
    }

    public function notify(Request $request, AlertChecker $checker): JsonResponse
    {
        $data = $request->validate([
            'attempt_id' => ['required', 'uuid'],
            'event_id' => ['required', 'integer', 'min:1'],
            'below' => ['required', 'integer', 'min:1'],
        ]);
        $message = $checker->notifyNow($this->user($request), strtolower((string) $data['attempt_id']), (int) $data['event_id'], (int) $data['below']);

        return response()->json(['data' => ['id' => $message->id, 'recipients_count' => $message->recipients_count]], $message->wasRecentlyCreated ? 201 : 200);
    }

    public function updateSettings(Request $request, AlertSettingsService $settings): JsonResponse
    {
        $number = fn (int $min, int $max) => ['required', 'integer', "between:{$min},{$max}"];
        $data = $request->validate([
            'enabled' => ['required', 'boolean'],
            'every_hours' => ['required', 'integer', Rule::in([1, 2, 3, 4])],
            'start_hour' => $number(0, 23),
            'end_hour' => [...$number(0, 23), 'gte:start_hour'],
            'notify_below' => $number(1, 10),
            'few_passages_below' => $number(2, 10),
            'low_level' => ['required', 'numeric', 'between:1.5,4', 'multiple_of:0.5'],
            'rejected_rate' => $number(10, 100),
            'to_evaluate_from' => $number(1, 50),
            'company_passages_below' => $number(1, 50),
        ], [
            '*.required' => 'Remplissez ce réglage.',
            'every_hours.*' => 'Choisissez 1, 2, 3 ou 4 heures.',
            'end_hour.gte' => 'L’heure de fin doit être après l’heure de début.',
            'low_level.*' => 'Choisissez un niveau entre 1,5 et 4.',
            '*.integer' => 'Écrivez un nombre entier.',
            '*.between' => 'Écrivez un nombre entre :min et :max.',
        ]);

        $values = array_map('intval', array_diff_key($data, ['enabled' => true, 'low_level' => true]));
        $saved = $settings->update($values + [
            'enabled' => $request->boolean('enabled'),
            'low_level_tenths' => (int) round((float) $data['low_level'] * 10),
        ], $this->user($request));

        return response()->json(['data' => AlertBoard::settings($saved)]);
    }

    private function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
