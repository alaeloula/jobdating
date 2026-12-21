<?php

/**
 * Essai des compteurs de limite (T-51) : plusieurs processus effacent et recréent le même compteur en même
 * temps, pour provoquer les interblocages MySQL rares de l'arrivée du matin.
 *   php < compteurs.php     (durée en secondes : CHARGE_DUREE, 20 par défaut)
 */

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\RateLimiter;

require '/var/www/html/vendor/autoload.php';
$app = require '/var/www/html/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

$until = microtime(true) + (float) (getenv('CHARGE_DUREE') ?: 20);
$hits = 0;
$errors = [];
while (microtime(true) < $until) {
    try {
        // Compteur remis à zéro par l'un pendant que les autres le recréent : ce qui arrive à la fin de chaque minute.
        RateLimiter::clear('essai-charge');
        RateLimiter::hit('essai-charge', 60);
        $hits++;
    } catch (Throwable $e) {
        $code = $e->errorInfo[1] ?? $e::class;
        $errors[$code] = ($errors[$code] ?? 0) + 1;
    }
}
echo json_encode(['comptages' => $hits, 'erreurs' => $errors])."\n";
