<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    // API des CV de la plateforme CME (T-22, contrat docs/reference/API-CV-PLATEFORME-CME.md).
    // Le jeton n'est JAMAIS dans le dépôt : uniquement dans backend/.env. L'import réel reste désactivé
    // tant que les responsables de la plateforme n'ont pas confirmé par écrit que seuls les CV validés
    // sont renvoyés (plan T-22, décision 11). Après un changement : config:clear puis queue:restart.
    'cme_cv' => [
        'enabled' => (bool) env('CME_CV_IMPORT_ENABLED', false),
        'url' => env('CME_CV_API_URL', 'https://cme.youcode.ma/api/jobdating/cvs'),
        'token' => env('CME_CV_API_TOKEN'),
        'timeout' => (int) env('CME_CV_API_TIMEOUT', 30),
        'max_bytes' => 300 * 1024 * 1024,
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
