# Copie hors serveur des sauvegardes (T-01, plan v1.2, § 2.7), depuis le PC, VPN connecté.
#
#   powershell -File deploy\pull-backup.ps1 -Instance prod -Serveur <serveur> -Destination D:\Sauvegardes-JobDating
#
# Copie la sauvegarde la plus récente dans un dossier de travail, vérifie la présence et l'empreinte des trois
# fichiers, PUIS seulement lui donne son nom définitif. Une copie déjà présente est revérifiée à chaque fois.
# Les fichiers restent CHIFFRÉS : la clé Laravel et la phrase de sauvegarde sont gardées à part, jamais à côté.
param(
    [Parameter(Mandatory = $true)][ValidateSet('recette', 'prod')][string]$Instance,
    [Parameter(Mandatory = $true)][string]$Serveur,
    [Parameter(Mandatory = $true)][string]$Destination,
    [int]$Port = 4222,
    [string]$Utilisateur = 'root'
)
$ErrorActionPreference = 'Stop'
$expected = @('db.sql.gpg', 'manifest.txt', 'storage.tar.gpg')

function Test-Backup([string]$Folder) {
    $sums = Join-Path $Folder 'SHA256SUMS'
    if (-not (Test-Path -LiteralPath $sums -PathType Leaf)) { return "SHA256SUMS absent" }
    $known = @{}
    foreach ($line in Get-Content -LiteralPath $sums) {
        if ($line -match '^([0-9a-f]{64}) [ *](.+)$') { $known[$Matches[2]] = $Matches[1] }
    }
    foreach ($name in $expected) {
        $file = Join-Path $Folder $name
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { return "$name absent" }
        if (-not $known.ContainsKey($name)) { return "empreinte de $name absente" }
        if ((Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash.ToLower() -ne $known[$name]) { return "empreinte INCORRECTE pour $name" }
    }
    return ''
}
function Stop-Copy([string]$Message) { Write-Output "ÉCHEC : $Message"; exit 1 }

$remote = "/opt/jobdating/$Instance/backups"
$list = ssh -p $Port "$Utilisateur@$Serveur" "ls -1 $remote"
if ($LASTEXITCODE -ne 0) { Stop-Copy "serveur injoignable ou dossier absent (code $LASTEXITCODE). VPN connecté ?" }
$latest = @($list | ForEach-Object { "$_".Trim() } | Where-Object { $_ -match '^20\d{6}-\d{6}$' } | Sort-Object)[-1]
if (-not $latest) { Stop-Copy "aucune sauvegarde terminée sur le serveur pour $Instance." }

$folder = Join-Path $Destination $Instance
$target = Join-Path $folder $latest
$work = Join-Path $folder ".en-cours-$latest"
New-Item -ItemType Directory -Force $folder | Out-Null

if (Test-Path -LiteralPath $target) {
    $problem = Test-Backup $target
    if ($problem) { Stop-Copy "la copie existante $target est inutilisable ($problem). La renommer ou la supprimer, puis relancer." }
    Write-Output "Déjà copiée, revérifiée à l'instant : $target"
} else {
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
    New-Item -ItemType Directory $work | Out-Null
    # scp copie des FICHIERS (aucun tuyau PowerShell : les octets ne sont pas altérés).
    foreach ($name in $expected + 'SHA256SUMS') {
        scp -q -P $Port "${Utilisateur}@${Serveur}:$remote/$latest/$name" $work
        if ($LASTEXITCODE -ne 0) { Stop-Copy "copie interrompue ($name, code $LASTEXITCODE). Relancer : rien n'est validé." }
    }
    $problem = Test-Backup $work
    if ($problem) { Stop-Copy "copie incomplète ($problem). Relancer : rien n'est validé." }
    Move-Item -LiteralPath $work -Destination $target
    Write-Output "Copiée et vérifiée : $target"
}
"$latest vérifiée le $(Get-Date -Format 'dd/MM/yyyy HH:mm')" | Set-Content -Encoding utf8 -LiteralPath (Join-Path $folder 'derniere-copie-verifiee.txt')
Write-Output "Dernière copie vérifiée : $latest"
exit 0
