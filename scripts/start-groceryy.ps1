# Starts the whole Groceryy system and opens it in the browser.
# The "Groceryy" desktop shortcut runs this. Safe to click again: if it is already running,
# it just opens the browser.
#
#   1. Starts Docker Desktop if needed, then the database and email catcher (docker compose).
#   2. Applies any new database migrations (never deletes data).
#   3. Rebuilds the shared package, API and website only if their code changed.
#   4. Starts the API (port 4000) and website (port 3000) hidden in the background.
#
# Logs: logs\api.log and logs\web.log.  Stop everything: scripts\stop-groceryy.ps1

# Continue: native tools (docker, prisma) write progress to stderr, which PowerShell 5.1 would
# otherwise treat as fatal. Every step checks its exit code instead.
$ErrorActionPreference = "Continue"
$Root = Split-Path -Parent $PSScriptRoot
$Api = Join-Path $Root "apps\api"
$Web = Join-Path $Root "apps\web"
$Shared = Join-Path $Root "packages\shared"
$Logs = Join-Path $Root "logs"
$Url = "http://localhost:3000"
$Node = (Get-Command node -ErrorAction SilentlyContinue).Source
$Host.UI.RawUI.WindowTitle = "Groceryy - starting"

function Say($text) { Write-Host "  $text" }
function Fail($text) {
    Write-Host ""
    Write-Host "  Groceryy could not start: $text" -ForegroundColor Red
    Write-Host "  Logs are in $Logs"
    Write-Host ""
    Read-Host "  Press Enter to close"
    exit 1
}
function Test-Up($u) {
    try { (Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200 } catch { $false }
}
function Wait-Up($u, $seconds) {
    $deadline = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $deadline) { if (Test-Up $u) { return $true }; Start-Sleep -Milliseconds 700 }
    return $false
}
# Newest file time under the given folders (skipping build output and dependencies).
function Get-Newest([string[]]$paths) {
    $newest = [datetime]::MinValue
    foreach ($p in $paths) {
        if (-not (Test-Path $p)) { continue }
        $item = Get-Item $p
        if (-not $item.PSIsContainer) { if ($item.LastWriteTime -gt $newest) { $newest = $item.LastWriteTime }; continue }
        Get-ChildItem $p -Recurse -File -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -notmatch '\\(node_modules|\.next|dist|generated)\\' } |
            ForEach-Object { if ($_.LastWriteTime -gt $newest) { $newest = $_.LastWriteTime } }
    }
    return $newest
}
function Test-Stale($marker, [string[]]$sources) {
    if (-not (Test-Path $marker)) { return $true }
    return (Get-Newest $sources) -gt (Get-Item $marker).LastWriteTime
}
function Invoke-Step($what, $dir, [string[]]$nodeArgs) {
    Say $what
    Push-Location $dir
    try {
        & $Node @nodeArgs *> (Join-Path $Logs "build.log")
        if ($LASTEXITCODE -ne 0) { Fail "$what failed (see logs\build.log)" }
    } finally { Pop-Location }
}

$ApiSources = @((Join-Path $Api "src"), (Join-Path $Api "prisma\schema.prisma"), (Join-Path $Shared "src"))
$WebSources = @((Join-Path $Web "src"), (Join-Path $Web "public"), (Join-Path $Web "next.config.ts"), (Join-Path $Web "package.json"), (Join-Path $Shared "src"))
function Get-PortStart($port) {
    $c = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $c) { return [datetime]::MinValue }
    try { (Get-Process -Id $c.OwningProcess).StartTime } catch { [datetime]::MinValue }
}
function Stop-Port($port) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}

# Already running? Restart anything whose code changed since it was built, otherwise just open it.
if ((Test-Up "http://127.0.0.1:4000/health") -and (Test-Up "http://127.0.0.1:3000/")) {
    # A server is out of date when its code (or its build) changed after it was started.
    $apiOld = (Get-PortStart 4000) -lt (Get-Newest ($ApiSources + (Join-Path $Api "dist\main.js")))
    $webOld = (Get-PortStart 3000) -lt (Get-Newest ($WebSources + (Join-Path $Web ".next\BUILD_ID")))
    if (-not $apiOld -and -not $webOld) {
        Start-Process $Url
        exit 0
    }
    Write-Host ""
    Write-Host "  Groceryy was updated: restarting with the new version..." -ForegroundColor Green
    if ($apiOld) { Stop-Port 4000 }
    if ($webOld) { Stop-Port 3000 }
    Start-Sleep -Seconds 1
}

Write-Host ""
Write-Host "  Starting Groceryy. This window closes by itself when it's ready." -ForegroundColor Green
Write-Host ""
if (-not $Node) { Fail "Node.js is not installed." }
New-Item -ItemType Directory -Force $Logs | Out-Null

# 1. Docker and the database
docker info *> $null
if ($LASTEXITCODE -ne 0) {
    Say "Starting Docker Desktop (this can take a minute)..."
    $docker = Join-Path $env:LOCALAPPDATA "Programs\DockerDesktop\Docker Desktop.exe"
    if (-not (Test-Path $docker)) { $docker = Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe" }
    if (-not (Test-Path $docker)) { Fail "Docker Desktop is not installed." }
    Start-Process $docker
    $deadline = (Get-Date).AddMinutes(3)
    do { Start-Sleep -Seconds 3; docker info *> $null } until ($LASTEXITCODE -eq 0 -or (Get-Date) -gt $deadline)
    if ($LASTEXITCODE -ne 0) { Fail "Docker Desktop did not start within 3 minutes." }
}
Say "Starting the database..."
Push-Location $Root
docker compose up -d --wait *> (Join-Path $Logs "docker.log")
$ok = $LASTEXITCODE -eq 0
Pop-Location
if (-not $ok) { Fail "the database containers did not start (see logs\docker.log)" }

# 2. Database migrations (adds new tables/columns; never wipes anything)
$Prisma = Join-Path $Root "node_modules\prisma\build\index.js"
Invoke-Step "Updating the database..." $Api @($Prisma, "migrate", "deploy")

# 3. Rebuild what changed
if (Test-Stale (Join-Path $Shared "dist\index.js") @((Join-Path $Shared "src"))) {
    Invoke-Step "Building shared code..." $Shared @((Join-Path $Root "node_modules\typescript\bin\tsc"), "-p", "tsconfig.json")
}
$apiUp = Test-Up "http://127.0.0.1:4000/health"
if (-not $apiUp -and (Test-Stale (Join-Path $Api "dist\main.js") $ApiSources)) {
    Invoke-Step "Building the API..." $Api @($Prisma, "generate")
    Invoke-Step "Building the API..." $Api @((Join-Path $Root "node_modules\typescript\bin\tsc"), "-p", "tsconfig.build.json")
}
$webUp = Test-Up "http://127.0.0.1:3000/"
$NextBin = Join-Path $Root "node_modules\next\dist\bin\next"
if (-not $webUp -and (Test-Stale (Join-Path $Web ".next\BUILD_ID") $WebSources)) {
    Invoke-Step "Building the website (a minute or two, only after code changes)..." $Web @($NextBin, "build")
}

# 4. Start the servers hidden
if (-not $apiUp) {
    Say "Starting the API..."
    Start-Process $Node -ArgumentList "--env-file-if-exists=.env", "dist/main.js" -WorkingDirectory $Api -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $Logs "api.log") -RedirectStandardError (Join-Path $Logs "api.err.log")
    if (-not (Wait-Up "http://127.0.0.1:4000/health" 60)) { Fail "the API did not start (see logs\api.log and logs\api.err.log)" }
}
if (-not $webUp) {
    Say "Starting the website..."
    Start-Process $Node -ArgumentList "`"$NextBin`"", "start", "-p", "3000" -WorkingDirectory $Web -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $Logs "web.log") -RedirectStandardError (Join-Path $Logs "web.err.log")
    if (-not (Wait-Up "http://127.0.0.1:3000/" 90)) { Fail "the website did not start (see logs\web.log and logs\web.err.log)" }
}

Say "Ready. Opening $Url"
Start-Process $Url
Start-Sleep -Seconds 2
