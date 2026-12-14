<?php

namespace App\Services\Exports;

use App\Enums\AuditAction;
use App\Models\Event;
use App\Models\ExportLog;
use App\Models\User;
use App\Services\AuditLogger;
use App\Support\PrivateTemp;
use Carbon\CarbonImmutable;
use Illuminate\Database\Connection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use LogicException;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

/**
 * SEUL chemin de sortie des exports (plan T-61 v1.4, décisions 10, 11 et 13) :
 *
 * 0. gardes : HEAD → 405 ; transaction déjà ouverte → refus (rien n'est alloué, la transaction de
 *    l'appelant n'est ni validée ni annulée) ;
 * 1. préparation COMPLÈTE dans un dossier privé, dans un instantané de lecture cohérent (REPEATABLE READ,
 *    READ ONLY, transaction possédée par Laravel, PDO vérifié) ; writer fermé ; fichier rouvert et mesuré ;
 * 2. ligne `export_logs` validée dans une courte transaction d'écriture, une seule tentative ;
 * 3. seulement alors la réponse : `X-Export-Size` et `Content-Length` exacts ; le dossier est remis au
 *    callback, qui le supprime après l'envoi.
 *
 * Tout échec en 1 ou 2 : dossier supprimé, aucun octet du fichier, réponse JSON 500. La ligne du journal
 * signifie « fichier préparé pour téléchargement », jamais « reçu ».
 */
class ExportRunner
{
    public const CHUNK = 65536;

    public const FAILED = 'L’export n’a pas pu être préparé. Réessayez dans quelques instants.';

    public function download(ExportDefinition $definition, User $author, Request $request): Response
    {
        if ($request->isMethod('HEAD')) {
            return new JsonResponse(['message' => 'Méthode non autorisée.'], 405, ['Allow' => 'GET']);
        }
        if (DB::connection()->transactionLevel() > 0) {
            report(new LogicException('Export demandé alors qu’une transaction est ouverte : refusé.'));

            return self::failure();
        }

        try {
            $prepared = $this->prepare($definition, $author);
        } catch (ExportOutdated $e) {
            // Événement courant changé depuis l'affichage : refus explicite, dossier déjà libéré par prepare().
            return new JsonResponse(['message' => $e->getMessage(), 'code' => ExportOutdated::CODE], 409);
        } catch (Throwable $e) {
            report($e);

            return self::failure();
        }

        $handle = null;
        try {
            $handle = fopen($prepared->path, 'rb');
            if ($handle === false) {
                throw new RuntimeException('Fichier d’export illisible.');
            }
            DB::connection()->transaction(function () use ($author, $definition, $prepared): void {
                $log = ExportLog::query()->forceCreate([
                    'user_id' => $author->id,
                    'actor_label' => (new ExportContext($author, $prepared->generatedAt))->authorLabel(),
                    'type' => $definition->type(),
                    'view' => $definition->view(),
                    'format' => $definition->format(),
                    'filters' => $prepared->filters,
                    'row_count' => $prepared->rowCount,
                    'created_at' => $prepared->generatedAt,
                ]);
                // Même action dans le journal d'audit (TRA-01, « Imports et exports ») : auteur, IP, ligne
                // d'export ; jamais les données du fichier. Validée avec la ligne du journal des exports.
                app(AuditLogger::class)->record(AuditAction::ExportPrepared, $log, new: [
                    'type' => $log->type, 'view' => $log->view, 'format' => $log->format, 'row_count' => $log->row_count,
                ], actor: $author);
            }, 1);
        } catch (Throwable $e) {
            report($e);
            if (is_resource($handle)) {
                fclose($handle);
            }
            $prepared->dir->release();

            return self::failure();
        }

        $name = $definition->fileStem().'-'.$prepared->generatedAt->setTimezone(Event::TIMEZONE)->format('Ymd-Hi').'.'.$prepared->extension;
        $dir = $prepared->dir;

        return new StreamedResponse(function () use ($handle, $dir): void {
            try {
                while (! feof($handle)) {
                    echo fread($handle, self::CHUNK);
                    flush();
                }
            } finally {
                fclose($handle);
                $dir->release();
            }
        }, 200, [
            'Content-Type' => $prepared->contentType,
            'Content-Disposition' => 'attachment; filename="'.$name.'"',
            'Content-Length' => (string) $prepared->size,
            'X-Export-Size' => (string) $prepared->size,
            'Cache-Control' => 'no-store, private',
            'Access-Control-Expose-Headers' => 'Content-Disposition, X-Export-Size',
        ]);
    }

    /**
     * Étape 1 seule (utilisable dans un test sous transaction externe : l'instantané n'est alors pas réglé).
     * Le dossier appartient à l'appelant tant que le résultat n'est pas remis à une réponse.
     */
    public function prepare(ExportDefinition $definition, User $author): PreparedExport
    {
        $dir = PrivateTemp::allocate();
        $writer = null;
        try {
            $context = new ExportContext($author, CarbonImmutable::now());
            $extension = $definition->format() === 'xlsx' ? 'xlsx' : 'csv';
            $path = $dir->file('export.'.$extension);
            $writer = $this->makeWriter($extension, $path, $dir->path);

            $filters = $this->snapshot(DB::connection(), fn () => $definition->write($writer, $context));
            $closing = $writer;
            $writer = null;
            $closing->close();

            clearstatcache(true, $path);
            $size = filesize($path);
            if ($size === false || $size === 0) {
                throw new RuntimeException('Fichier d’export vide ou absent.');
            }

            return new PreparedExport($dir, $path, $size, $closing->dataRows(), $filters,
                $closing->extension(), $closing->contentType(), $context->generatedAt);
        } catch (Throwable $e) {
            if ($writer !== null) {
                try {
                    $writer->close();
                } catch (Throwable) {
                    // fermeture impossible : le dossier est supprimé juste après
                }
            }
            $dir->release();
            throw $e;
        }
    }

    /**
     * Instantané cohérent (décision 13). Au niveau 0 : `SET TRANSACTION … REPEATABLE READ, READ ONLY` (pour
     * la seule transaction suivante), puis transaction ouverte par Laravel, une tentative, PDO vérifié avant
     * la première lecture. Sous une transaction externe (tests de préparation) : lecture telle quelle.
     *
     * @template T
     *
     * @param  callable(): T  $read
     * @return T
     */
    private function snapshot(Connection $db, callable $read): mixed
    {
        if ($db->transactionLevel() > 0) {
            return $read();
        }

        $db->statement('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
        $pdo = $db->getPdo();

        return $db->transaction(function () use ($db, $pdo, $read) {
            if ($db->getPdo() !== $pdo) {
                throw new RuntimeException('Connexion remplacée avant la lecture de l’export : export annulé.');
            }

            return $read();
        }, 1);
    }

    /** Création du fichier (remplaçable dans les tests pour simuler une panne à la fermeture). */
    protected function makeWriter(string $extension, string $path, string $tempFolder): ExportWriter
    {
        return $extension === 'xlsx' ? new XlsxExportWriter($path, $tempFolder) : new CsvExportWriter($path);
    }

    private static function failure(): JsonResponse
    {
        return new JsonResponse(['message' => self::FAILED], 500);
    }
}
