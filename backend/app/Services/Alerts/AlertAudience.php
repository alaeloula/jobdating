<?php

namespace App\Services\Alerts;

use App\Enums\AlertList;

/**
 * Liste d'alerte réduite par campus et filière (OU dans un filtre, ET entre filtres, comme « Statistiques ») : ce que
 * l'écran affiche, et à qui le message est envoyé.
 */
final class AlertAudience
{
    /** Valeurs par filtre : le texte de `key()` tient toujours dans sa colonne. */
    public const MAX_VALUES = 20;

    /**
     * @param  list<int>  $campusIds  vide : tous les campus
     * @param  list<int>  $filiereIds  vide : toutes les filières
     */
    public function __construct(
        public readonly AlertList $list,
        public readonly array $campusIds = [],
        public readonly array $filiereIds = [],
    ) {}

    /** @return array<string, list<mixed>> règles des filtres, communes à la page et à l'envoi */
    public static function rules(): array
    {
        $rules = [];
        foreach (['campus_ids', 'filiere_ids'] as $key) {
            $rules[$key] = ['nullable', 'array', 'max:'.self::MAX_VALUES];
            $rules["{$key}.*"] = ['integer', 'between:1,4294967295', 'distinct'];
        }

        return $rules;
    }

    /** @param array<string, mixed> $data paramètres validés */
    public static function from(array $data): self
    {
        $ids = function (string $key) use ($data): array {
            $values = array_map('intval', array_values($data[$key] ?? []));
            sort($values);

            return $values;
        };

        return new self(AlertList::from($data['list']), $ids('campus_ids'), $ids('filiere_ids'));
    }

    /** Texte enregistré avec le message (`target_filter`) : un renvoi du même message est reconnu. */
    public function key(): string
    {
        return $this->list->value.':'.implode(',', $this->campusIds).':'.implode(',', $this->filiereIds);
    }
}
