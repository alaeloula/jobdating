<?php

namespace App\Services\Alerts;

use App\Enums\AuditAction;
use App\Models\AlertSettings;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Support\Facades\DB;

/** Changement des réglages des alertes (T-42) : administrateur seulement (route), inscrit au journal d'audit. */
final class AlertSettingsService
{
    public function __construct(private readonly AuditLogger $audit) {}

    /** @param array<string, bool|int> $values champs de `AlertSettings::FIELDS`, déjà validés */
    public function update(array $values, User $actor): AlertSettings
    {
        return DB::transaction(function () use ($values, $actor): AlertSettings {
            $settings = AlertSettings::current(lock: true);
            $before = $settings->values();
            $settings->forceFill($values);
            $changed = array_keys($settings->getDirty());
            if ($changed === []) {
                return $settings;
            }
            if (array_intersect($changed, AlertSettings::SCHEDULE) !== []) {
                $settings->forceFill(['schedule_changed_at' => now()]);
            }
            $settings->save();
            $named = [];
            foreach ($changed as $field) {
                $named['old'][AlertSettings::FIELDS[$field]] = $before[$field];
                $named['new'][AlertSettings::FIELDS[$field]] = $settings->values()[$field];
            }
            $this->audit->record(AuditAction::AlertSettingsUpdated, $settings, $named['old'], $named['new'], $actor);

            return $settings;
        });
    }
}
